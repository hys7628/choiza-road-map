// 멀리서 볼 때 쓰는 미니어처 아이콘을 3D 모형으로 한 번 찍어 둔다 (음식 종류별 가게, 여러 곳 묶음)
import { AmbientLight, Color, DirectionalLight, HemisphereLight, Mesh, MeshLambertMaterial, OrthographicCamera, Scene, WebGLRenderer } from 'three';
import { rect, type Pt } from './geo.ts';
import { addBuilding, addSign, cityFaces, cityMaterials, foliage, trunk, type CityFaces } from './models.ts';
import { CATEGORY_COLOR } from './theme.ts';

const SIZE = 176;

export function renderIcons(): Map<string, ImageData> {
  const out = new Map<string, ImageData>();
  const renderer = new WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
  renderer.setSize(SIZE, SIZE, false);
  renderer.shadowMap.enabled = true;
  const camera = new OrthographicCamera(-13, 13, 13, -13, 1, 200);
  camera.up.set(0, 0, 1);
  camera.position.set(26, -50, 44);
  camera.lookAt(0, 0, 7);
  const mats = cityMaterials();
  const prop = new MeshLambertMaterial({ vertexColors: true });
  const leaf = { round: foliage(false), tall: foliage(true), trunk: trunk() };

  const shoot = (name: string, base: string, build: (f: CityFaces) => void, trees: (Pt & { tall: boolean; size: number })[]) => {
    const scene = new Scene();
    const sun = new DirectionalLight('#fff3df', 2.7);
    sun.position.set(-26, -34, 49);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.normalBias = 0.1;
    Object.assign(sun.shadow.camera, { left: -20, right: 20, top: 20, bottom: -20, far: 150 });
    const sky = new HemisphereLight('#ffffff', '#e2d8cc', 1.7);
    sky.position.set(0, 0, 1);
    scene.add(sun, sky, new AmbientLight('#eef0ff', 0.9));
    const f = cityFaces();
    const disc = Array.from({ length: 40 }, (_, i) => ({ x: Math.cos((i / 40) * 2 * Math.PI) * 11, y: Math.sin((i / 40) * 2 * Math.PI) * 11 }));
    disc.forEach((p, i) => {
      const q = disc[(i + 1) % 40]!;
      f.plain.quad([p.x, p.y, -1.4], [q.x, q.y, -1.4], [q.x, q.y, 0], [p.x, p.y, 0], '#f4f2ee');
    });
    f.plain.flat(disc, [], 0, base);
    build(f);
    for (const k of Object.keys(f) as (keyof CityFaces)[]) {
      const m = new Mesh(f[k].geometry(), mats[k]);
      m.castShadow = m.receiveShadow = true;
      scene.add(m);
    }
    for (const t of trees)
      for (const g of [t.tall ? leaf.tall : leaf.round, leaf.trunk]) {
        const mat = g === leaf.trunk ? prop : prop.clone();
        if (g !== leaf.trunk) mat.color = new Color(t.tall ? '#17805a' : '#9ccc2f');
        const m = new Mesh(g, mat);
        m.castShadow = m.receiveShadow = true;
        m.position.set(t.x, t.y, 0);
        m.scale.setScalar(t.size);
        scene.add(m);
      }
    renderer.render(scene, camera);
    const c = document.createElement('canvas');
    c.width = c.height = SIZE;
    const ctx = c.getContext('2d')!;
    ctx.drawImage(renderer.domElement, 0, 0);
    out.set(name, ctx.getImageData(0, 0, SIZE, SIZE));
  };
  const block = (f: CityFaces, x: number, y: number, w: number, d: number, height: number, wall: string, awning?: string) =>
    addBuilding(f, { ring: rect({ x, y }, 0, w, d), holes: [], height, wall, detail: true, seed: 0.2, ...(awning ? { awning } : {}) });

  for (const [cat, col] of Object.entries(CATEGORY_COLOR))
    shoot(
      `shop-${cat}`,
      '#b5d63d',
      (f) => {
        block(f, -0.5, 0.5, 10, 8.5, 8.4, '#ffffff', col);
        addSign(f.plain, { x: -0.5, y: 0.5 }, 8.4, col, 4.2);
      },
      [
        { x: 7.6, y: -3.6, tall: false, size: 6.5 },
        { x: -8, y: -3.2, tall: true, size: 7.5 },
      ],
    );
  shoot(
    'cluster',
    '#dddcda',
    (f) => {
      block(f, -3.4, 3.4, 6.5, 6, 15, '#ffffff');
      block(f, 4.4, 2.6, 6, 6, 9, '#d8cbb8');
      block(f, -2.8, -4.4, 8, 4.6, 5, '#fbfaf7', '#e4472f');
    },
    [
      { x: 4.6, y: -4.2, tall: false, size: 6.5 },
      { x: 8, y: -2, tall: true, size: 7 },
      { x: -8.6, y: -1.6, tall: true, size: 7 },
    ],
  );
  renderer.dispose();
  renderer.forceContextLoss();
  return out;
}
