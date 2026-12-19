// MapLibre 지도 위에 three.js로 장난감 도시를 그리는 레이어
import type { CustomLayerInterface, CustomRenderMethodInput, Map as MapLibreMap } from 'maplibre-gl';
import {
  AmbientLight, Camera, DirectionalLight, Group, HemisphereLight, InstancedMesh, Matrix4, Mesh, MeshLambertMaterial,
  PCFShadowMap, PlaneGeometry, Quaternion, Scene, ShadowMaterial, Vector3, Vector4, Color, WebGLRenderer, type BufferGeometry,
} from 'three';
import { localAt, toLocal, type Local } from './geo.ts';
import { addBuilding, addSign, bus, car, cityFaces, cityMaterials, foliage, personBody, personHead, trunk, type CityFaces } from './models.ts';
import { planCity, type Item, type Plan, type Shop } from './plan.ts';
import { groundColor } from './style.ts';
import { CITY, TOY_ZOOM } from './theme.ts';
import { loadCity } from './tiles.ts';

const RADIUS = 760;
const DETAIL = 400;
const GROW_MS = 700;
const UP = new Vector3(0, 0, 1);

export class DioramaLayer implements CustomLayerInterface {
  readonly id = 'diorama';
  readonly type = 'custom' as const;
  readonly renderingMode = '3d' as const;

  private map!: MapLibreMap;
  private renderer!: WebGLRenderer;
  private readonly camera = new Camera();
  private readonly scene = new Scene();
  private readonly city = new Group();
  private readonly sun = new DirectionalLight('#fff8ec', 2.6);
  private readonly materials = cityMaterials();
  private readonly propMaterial = new MeshLambertMaterial({ vertexColors: true });
  private readonly models = { round: foliage(false), tall: foliage(true), trunk: trunk(), car: car(), bus: bus(), body: personBody(), head: personHead() };
  private local: Local | null = null;
  private building = 0; // 진행 중인 제작 번호 (늦게 끝난 이전 작업은 버린다)
  private grownAt = 0;
  private shops: Shop[] = [];
  private selectedId: string | null = null;
  private labels = new Map<string, { el: HTMLButtonElement; pos: Vector4 }>();

  constructor(
    private readonly labelRoot: HTMLElement,
    private readonly onSelect: (id: string) => void,
    private readonly onError: (message: string | null) => void,
  ) {}

  onAdd(map: MapLibreMap, gl: WebGLRenderingContext | WebGL2RenderingContext) {
    this.map = map;
    this.renderer = new WebGLRenderer({ canvas: map.getCanvas(), context: gl as WebGL2RenderingContext, antialias: true });
    this.renderer.autoClear = false;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;
    this.renderer.shadowMap.autoUpdate = false; // 움직이는 것이 없으니 도시를 만들 때만 그림자를 계산

    const size = matchMedia('(pointer: coarse)').matches ? 2048 : 4096;
    this.sun.position.set(-330, -430, 620); // 보는 쪽 벽이 밝도록 왼쪽 앞에서 비춘다
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(size, size);
    this.sun.shadow.radius = 2.5;
    this.sun.shadow.normalBias = 0.6;
    const c = this.sun.shadow.camera;
    [c.left, c.right, c.bottom, c.top, c.near, c.far] = [-620, 620, -620, 620, 50, 1800];
    const floor = new Mesh(new PlaneGeometry(RADIUS * 2, RADIUS * 2), new ShadowMaterial({ color: '#3a4064', opacity: 0.22, depthWrite: false }));
    floor.position.z = 0.08;
    floor.receiveShadow = true;
    floor.frustumCulled = false;
    const fill = new HemisphereLight('#ffffff', '#e2d8cc', 1.7);
    fill.position.copy(UP);
    this.scene.add(this.sun, this.sun.target, fill, new AmbientLight('#eef0ff', 0.9), floor, this.city);

    map.on('moveend', this.refresh);
    this.refresh();
  }

  onRemove() {
    this.map.off('moveend', this.refresh);
    this.building++;
    this.clearCity();
    for (const m of Object.values(this.models)) m.dispose();
    for (const m of Object.values(this.materials)) {
      m.map?.dispose();
      m.dispose();
    }
    this.propMaterial.dispose();
    this.renderer.dispose();
    this.labelRoot.replaceChildren();
  }

  setShops(shops: Shop[]) {
    this.shops = shops;
    this.local = null;
    if (this.map) this.refresh();
  }

  setSelected(id: string | null) {
    this.selectedId = id;
    for (const [k, l] of this.labels) l.el.setAttribute('aria-current', String(k === id));
  }

  /** 지도가 멈췄을 때, 화면 중심이 만들어 둔 도시에서 멀어졌으면 새로 만든다 */
  private refresh = () => {
    const zoom = this.map.getZoom();
    this.labelRoot.hidden = zoom < TOY_ZOOM;
    if (zoom < TOY_ZOOM) return;
    const center = this.map.getCenter();
    const moved = this.local ? Math.hypot(...Object.values(toLocal(this.local, center))) : Infinity;
    if (moved < 170) return;
    const local = localAt(center);
    const id = ++this.building;
    loadCity(local, RADIUS)
      .then((data) => {
        if (id !== this.building) return;
        this.rebuild(planCity(data, this.shops, local, RADIUS, DETAIL));
        if (moved > 900 && !matchMedia('(prefers-reduced-motion: reduce)').matches) this.grownAt = performance.now() + GROW_MS;
        this.local = local;
        this.renderer.shadowMap.needsUpdate = true;
        this.onError(null);
        this.map.triggerRepaint();
      })
      .catch((e: unknown) => {
        if (id === this.building) this.onError(e instanceof Error ? `3D 지도를 불러오지 못했습니다 (${e.message})` : '3D 지도를 불러오지 못했습니다');
      });
  };

  private clearCity() {
    for (const o of [...this.city.children]) {
      if (o instanceof InstancedMesh) o.dispose();
      else if (o instanceof Mesh) (o.geometry as BufferGeometry).dispose();
      this.city.remove(o);
    }
  }

  private rebuild(plan: Plan) {
    this.clearCity();
    this.map.setPaintProperty('ground', 'background-color', groundColor(plan.urban));
    const faces = cityFaces();
    for (const b of plan.buildings) addBuilding(faces, b);
    for (const g of plan.lawns) faces.plain.flat(g, [], 0.05, CITY.lawn);
    for (const s of plan.signs) addSign(faces.plain, s.at, s.z, s.color);
    for (const k of Object.keys(faces) as (keyof CityFaces)[]) this.add(new Mesh(faces[k].geometry(), this.materials[k]));

    const { round, tall, trunk: stem, car: carModel, bus: busModel, body, head } = this.models;
    this.scatter(round, plan.roundTrees);
    this.scatter(tall, plan.tallTrees);
    this.scatter(stem, [...plan.roundTrees, ...plan.tallTrees], false);
    this.scatter(carModel, plan.cars);
    this.scatter(busModel, plan.buses);
    this.scatter(body, plan.people);
    this.scatter(head, plan.people, false);

    this.labels.clear();
    this.labelRoot.replaceChildren();
    for (const s of plan.signs) {
      const shop = this.shops.find((x) => x.id === s.id)!;
      const el = document.createElement('button');
      el.type = 'button';
      el.className = 'shop-label';
      el.textContent = shop.name;
      el.style.setProperty('--shop', shop.color);
      el.setAttribute('aria-current', String(s.id === this.selectedId));
      el.addEventListener('click', () => this.onSelect(s.id));
      this.labelRoot.append(el);
      this.labels.set(s.id, { el, pos: new Vector4(s.at.x, s.at.y, s.z + 8.5, 1) });
    }
  }

  private add(mesh: Mesh) {
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.frustumCulled = false; // 투영을 지도가 정하므로 three의 화면 밖 판정을 쓰지 않는다
    this.city.add(mesh);
  }

  private scatter(model: BufferGeometry, items: Item[], tint = true) {
    if (!items.length) return;
    const mesh = new InstancedMesh(model, this.propMaterial, items.length);
    const m = new Matrix4();
    const q = new Quaternion();
    const c = new Color();
    items.forEach((it, i) => {
      m.compose(new Vector3(it.x, it.y, 0), q.setFromAxisAngle(UP, it.angle), new Vector3().setScalar(it.scale));
      mesh.setMatrixAt(i, m);
      if (tint) mesh.setColorAt(i, c.set(it.color));
    });
    this.add(mesh);
  }

  render = (_gl: WebGLRenderingContext | WebGL2RenderingContext, args: CustomRenderMethodInput) => {
    if (!this.local || this.map.getZoom() < TOY_ZOOM) return;
    const { mx, my, metersPerUnit } = this.local;
    const s = 1 / metersPerUnit;
    const model = new Matrix4().makeTranslation(mx, my, 0).scale(new Vector3(s, -s, s));
    this.camera.projectionMatrix.fromArray(args.defaultProjectionData.mainMatrix as unknown as number[]).multiply(model);
    this.camera.projectionMatrixInverse.copy(this.camera.projectionMatrix).invert();

    // 처음 들어간 동네에서는 건물이 바닥에서 솟아오른다
    const left = Math.max(0, this.grownAt - performance.now()) / GROW_MS;
    this.city.scale.z = Math.max(0.01, 1 - left ** 3);
    if (left > 0 || this.renderer.shadowMap.needsUpdate) this.renderer.shadowMap.needsUpdate = true;

    const canvas = this.map.getCanvas();
    this.renderer.resetState();
    this.renderer.setViewport(0, 0, canvas.width, canvas.height);
    this.renderer.render(this.scene, this.camera);
    this.renderer.resetState();
    if (left > 0) this.map.triggerRepaint();
    this.placeLabels(canvas.clientWidth, canvas.clientHeight);
  };

  private placeLabels(w: number, h: number) {
    const v = new Vector4();
    for (const { el, pos } of this.labels.values()) {
      v.copy(pos).applyMatrix4(this.camera.projectionMatrix);
      const x = (v.x / v.w / 2 + 0.5) * w;
      const y = (0.5 - v.y / v.w / 2) * h;
      el.hidden = v.w <= 0 || x < -80 || x > w + 80 || y < 0 || y > h + 40;
      el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%)`;
      el.style.zIndex = String(Math.round(y));
    }
  }
}
