# 최자로드 맛집 지도

최자로드에 소개된 **국내** 음식점을 전부 모아 장난감 도시 같은 3D 지도 위에 보여주는 개인용 웹페이지.
매일 자동으로 새 회차를 반영하고, 폐업한 가게는 지도에서 뺀다.

## 확정된 요구사항

| 항목 | 결정 |
|---|---|
| 결과물 | 직접 만든 웹페이지 (지도 + 목록 + 필터) |
| 지도 | 미니어처 도시 스타일의 3D 지도: MapLibre GL + OpenFreeMap 타일(OpenStreetMap, 무료·키 없음) + three.js. 카카오맵은 기울기·3D·색 변경이 안 돼 화면 표시에서 뺐고, 검색·길찾기 링크로만 쓴다. 상호·주소·좌표·영업상태는 행정안전부 인허가 API(공공데이터포털, 무료) |
| 웹 기술 | React + Vite + TypeScript |
| 수집 스크립트 | TypeScript (Node, `tsx`로 실행). 웹과 같은 언어·같은 타입 정의 사용 |
| 데이터 출처 | ① YouTube Data API: 최자로드 영상 제목·설명란 (주 출처) ② 구글 검색 결과에 보이는 최자 인스타그램 게시글 미리보기 (보조 출처) |
| 기능 | 지역 필터, 음식 종류 필터, 마커 → 해당 회차 유튜브 영상(가능하면 타임스탬프)으로 이동, 신규 회차 자동 반영 |
| 폐업 처리 | 가게마다 3개월(90일)에 한 번 자동 점검. 행정안전부 인허가 대장의 영업상태로 확인. 폐업이면 지도·목록에서 즉시 제외하고 `data/closed.json`에 보관 |
| 범위 | 국내만. 해외 편은 수집 단계에서 제외 |
| 배포 | GitHub Pages (GitHub Actions가 매일 수집 → 점검 → 빌드 → 배포) |

### 하지 않는 것 (요청 없이 추가하지 말 것)
- 방문 체크·평점·메모 등 개인 기록 기능, 로그인, DB
- 해외 맛집, 구글 지도 표시
- 구글 Places API (유료 부담으로 제외, 사용자 결정)
- 카카오 로컬 API 검색 결과 저장 (아래 4의 이유로 금지)
- 인스타그램 직접 접속·크롤링 (instagram.com에 요청 보내지 않음. 약관 위반·로그인 필요)
- 페이지를 열 때마다 하는 실시간 영업 확인 (쿼터·로딩 문제로 배치 점검으로 결정됨. 주기는 가게별 90일)

## 구조

```
/
├─ CLAUDE.md
├─ package.json            # 웹과 스크립트를 한 패키지로 관리 (Node 22+)
├─ .env.example            # 필요한 키 목록 (값 없이)
├─ public/                 # og.jpg(카톡 미리보기 그림 1200×630), favicon.svg
├─ src/                    # React 웹앱
│  ├─ App.tsx              # data/restaurants.json을 번들에 포함해 읽음
│  ├─ components/          # MapView(따로 불러옴), FilterBar, RestaurantList, RestaurantCard, ShareButton
│  ├─ lib/diorama/         # 3D 지도: style(바탕 지도), tiles(타일 읽기), plan(무엇을 어디에 놓을지), models(모형), layer(three.js 레이어), icons(멀리서 볼 때 아이콘), geo(계산), theme(색)
│  ├─ lib/filters.ts       # 필터·선택지 계산, 유튜브/카카오 링크 (순수 함수)
│  ├─ lib/share.ts         # 공개 주소, 가게별 공유 주소, 제보 링크
│  └─ types.ts             # 웹·스크립트 공용 타입 (data/*.json 형태)
├─ scripts/                # 데이터 파이프라인 (tsx로 실행)
│  ├─ collect-youtube.ts   # 새 영상 수집 → data/videos.json
│  ├─ collect-instagram.ts # 구글 검색 결과 스니펫 수집 → data/instagram.json
│  ├─ config.ts            # 수집할 유튜브 채널·재생목록 (최자로드 + 라꼰즈)
│  ├─ extract.ts           # 영상 설명·스니펫에서 상호/주소/타임스탬프 추출
│  ├─ research.ts          # data/research.json(사람·Claude가 조사한 가게)을 후보로 변환
│  ├─ geocode.ts           # 인허가 API로 장소 확정, restaurants 목록 생성
│  ├─ check-status.ts      # 인허가 대장으로 영업 여부 확인 → 폐업이면 closed.json으로 이동
│  ├─ pipeline.ts          # 위 단계를 순서대로 실행
│  ├─ share-pages.ts       # 빌드 때 가게별 공유 페이지(dist/s/관리번호/)와 미리보기 태그 생성 (Vite 플러그인)
│  ├─ lib/                 # env(.env 로딩), io(data/ 읽기·쓰기), http(재시도), license(인허가 API·좌표 변환), normalize
│  └─ *.test.ts            # vitest
├─ data/
│  ├─ videos.json          # 수집한 영상 원본 캐시 (videoId 기준, 재수집 방지)
│  ├─ instagram.json       # 수집한 인스타 게시글 스니펫 캐시
│  ├─ geocode-cache.json   # 후보 key → 인허가 업소 확정 결과. 같은 후보를 다시 검색하지 않음
│  ├─ restaurants.json     # 지도에 표시할 영업 중인 가게 (웹이 읽는 유일한 파일)
│  ├─ closed.json          # 폐업 명단. 여기 있는 가게는 재수집돼도 다시 추가하지 않음
│  ├─ research.json        # 설명란에 상호가 없는 영상을 조사한 결과 (출처 URL 필수, 아래 3-1)
│  ├─ research-todo.json   # 파이프라인이 만드는 "아직 조사 안 된 영상" 목록
│  ├─ overrides.json       # 사람이 직접 고친 값 (exclude / pin / patch, src/types.ts의 Override). 자동 수집보다 우선
│  └─ review-queue.json    # 자동으로 확정하지 못한 항목. 추측해서 채우지 말고 여기로
└─ .github/workflows/daily.yml
```

## 명령어

```bash
npm run dev                    # 웹 개발 서버 (http://localhost:5173)
npm run build                  # 타입 검사 + 정적 빌드 (dist/)
npm run pipeline               # 수집 → 추출 → 장소 확정 → 영업 점검. 키가 없는 단계는 경고 후 건너뜀
npm run pipeline -- --strict   # 키가 없으면 실패 (GitHub Actions에서 사용)
npm run collect                # 유튜브·인스타 수집만
npm run check-status           # 영업 점검만
npm run typecheck && npm run lint && npm test
```

로컬에서는 `.env.example`을 `.env`로 복사해 키를 채우면 스크립트가 자동으로 읽는다.

`restaurants.json`은 매 실행마다 영상·스니펫 캐시와 geocode-cache로부터 **다시 만들어진다**. 손으로 고친 내용은 사라지므로 수정은 overrides.json으로 한다.

## 데이터 모델

`src/types.ts`에 정의하고 웹·스크립트가 같이 쓴다.

```ts
type Appearance = {
  source: 'youtube' | 'instagram';
  url: string;              // 근거 링크 (영상 또는 게시글)
  videoId?: string;
  title: string;
  publishedAt: string;      // ISO 날짜
  timestampSec?: number;    // 설명란 챕터에서 찾은 등장 시점
};

type Restaurant = {
  id: string;               // 인허가 관리번호. 없으면 확정되지 않은 것이므로 restaurants.json에 넣지 않음
  name: string;             // 영상에 나온 상호(간판). 등록 상호는 license.name
  category: string;         // 정규화한 음식 종류 (고기, 국밥, 일식, 중식, 분식, 해산물, 양식, 술집, 디저트, 기타 …)
  bizType: string;          // 인허가 원본 업태구분명
  sido: string;             // 시·도 (지역 필터용)
  sigungu: string;
  address: string;          // 도로명 주소
  lat: number;
  lng: number;
  license: { service: 'general' | 'rest'; orgCode: string; name: string; roadAddress: string }; // 영업 점검 때 다시 찾는 값
  appearances: Appearance[]; // 한 가게가 여러 회차에 나올 수 있음
  lastCheckedAt?: string;    // 마지막 영업 점검 시각
};

type ClosedRestaurant = Restaurant & {
  closedAt: string;
  evidence: { status: string; closedOn?: string }; // 인허가 대장의 영업상태와 폐업일자
};
```

## 데이터 출처의 실제 모습 (2026-12-17 확인)

- 채널: CHOIZA ROAD - 최자로드 `@choizaroad_official` (`UCYdUe6y0F8TQS6siNVS7QMw`). 채널 링크의 인스타는 `choiza11`.
- **시즌1~9 본편은 라꼰즈(옛 더밥스튜디오, `UCgiO7Kxib0SZEG0DoeuBkdQ`) 채널 영상**이고, 최자로드 채널에는 재생목록으로만 묶여 있다. 그래서 업로드 목록만 읽으면 본편이 빠진다.
- 설명란에 상호가 있는지는 시리즈마다 다르다:

| 재생목록 | 영상 | 설명란 상호 | 형식 |
|---|---|---|---|
| 최자로드 온더웨이 | 27 | 26편 | `📍 상호`, `📍 #상호` |
| (다시 쓰는) 최자로드 | 6 | 5편 | `📍압구정 초원 도산대로점` |
| 최자로드 시즌9 | 17 | 대부분 | `첫번째 발견 [덕정 뒷고기]` |
| 강원특별자치도 특별편 | 2 | 전부 | `🔍 최자로드 강원특별자치도 특별편 \| EP1 [정선면옥]` |
| 로컬콜링 | 7 | 일부 | `00:41 📍 상호, 상호`, `📍 상호 https://naver.me/…` (관광지 섞임) |
| 최자로드 시즌1~8 | 약 110 | 거의 없음 | 지역·음식 해시태그만 (`#막국수 #을지로`) |
| 최자맛집 (쇼츠) | 68 | 일부 | 제목이 상호이고 설명란 첫 줄도 같은 상호(`하동진` / `하동진\n시큰달큰한…`). 나머지는 제목·자막에만 |
| 배부른 소리 (토크) | 11 | 없음 | 출연자가 말로 추천. 자막으로 조사 (3-1) |

- **설명란만으로는 시즌1~8과 쇼츠의 가게를 찾을 수 없다.** 이 영상들은 조사해서 `data/research.json`으로 채운다 (아래 3-1).
- 영상 챕터(시즌8은 `00:34 모래내 시장 닭내장집 소개`처럼 상호가 나옴)와 자동 생성 자막이 가장 확실한 근거다. 외부 블로그·리뷰 사이트의 "최자로드" 태그는 회차를 특정하지 못하므로 단독 근거로 쓰지 않는다.

## 파이프라인 규칙

### 1. 유튜브 수집 (`collect-youtube.ts`)
- 수집 대상은 `scripts/config.ts`의 `YOUTUBE_SOURCES`: 최자로드 채널의 **재생목록 전체** + 업로드 목록, 라꼰즈 채널의 이름에 "최자로드"가 들어간 재생목록(시즌1~9, 흑백요리사 등). 다른 채널 영상도 재생목록에 있으면 포함한다. 영상마다 재생목록 이름을 `series`로 남긴다.
- `search.list`는 쿼터 비용이 100이라 쓰지 않는다.
- `data/videos.json`에 이미 있는 videoId는 다시 받지 않는다. 새 영상만 `videos.list`로 설명란·태그를 가져온다.
- 쿼터: 하루 10,000 유닛. 매일 실행해도 재생목록·업로드 목록 읽기에 30 유닛 안팎.

### 2. 인스타그램 보조 수집 (`collect-instagram.ts`)
- 구글 Programmable Search(Custom Search JSON API)로 `site:instagram.com` + 최자 계정명 + 키워드를 검색해 **검색 결과의 제목·스니펫·URL만** 저장한다.
- instagram.com 페이지를 직접 열거나 크롤링하지 않는다.
- 인스타 단독 근거로 찾은 가게는 신뢰도가 낮으므로 인허가 대장에서 장소가 확정된 경우에만 추가하고, 애매하면 review-queue로.

### 3. 추출 (`extract.ts`)
- 위 표의 형식(`📍` 줄, `발견 [상호]`, 시·도로 시작하는 주소 줄, 쇼츠의 "제목 = 설명란 첫 줄")과 챕터 타임스탬프를 정규식으로 뽑는다. 한 영상에 가게가 여러 곳일 수 있다.
- "제목 = 설명란 첫 줄"은 10자 이하일 때만 상호로 본다 (`가장 제주스러운 음식` 같은 문장 제목 제외).
- 형식 사례는 `scripts/extract.test.ts`에 실제 설명란 줄로 남긴다. 새 형식을 발견하면 테스트부터 추가.
- 상호가 없는 영상은 정상이다 (위 표). 검토 목록에 올리지 않고 파이프라인 로그에 개수만 남긴다.
- 해외 편(제목에 일본·도쿄 등)은 제외한다. 판단이 애매하면 review-queue.
- **확실하지 않은 상호나 주소를 추측해서 채우지 않는다.** 모르면 review-queue에 근거(영상 링크, 원문)와 함께 넣는다.

### 3-1. 조사 결과 (`research.ts`, `data/research.json`)
- 설명란에 상호가 없는 영상(시즌1~8, 쇼츠 등)은 **Claude가 직접 조사해서** `data/research.json`에 채운다 (사용자 결정: "직접 입력 말고 너가 직접 찾아").
- 항목 형식은 `src/types.ts`의 `ResearchEntry`: 가게를 찾으면 `{ videoId, name, region, address?, confidence, sources[] }`, 못 찾으면 `{ videoId, notFound: true }`, 해외면 `{ videoId, overseas: true }`.
- `confidence`는 `high`(영상의 제목·챕터·자막·설명란에 상호가 나옴)와 `medium`(외부 자료가 지목하고 영상 속 지역·메뉴와 맞음, 또는 자동 자막·영어 자막의 발음으로 한글 상호를 옮긴 것)만 넣는다. "최자로드 태그가 붙은 가게"만으로는 넣지 않는다.
- 챕터에서 등장 시점을 찾았으면 `timestampSec`에 넣는다 (지도 카드의 "영상 보기"가 그 시점으로 열림).
- 자막은 브라우저에서 영상의 "스크립트 표시" 패널로 읽는다 (조사할 때만. 파이프라인은 자막을 받지 않는다). 시즌1~4는 영어 자막이 기본이라 `a place called …` 같은 줄에 상호가 나오고, 시즌4~7 한국어 자동 자막은 인식 품질이 낮아 상호를 알아보기 어렵다.
- 지역을 모르면 `region`을 빈 문자열로 둔다. 장소 확정에서 지역 근거가 없어 review-queue로 가며, 사람이 overrides의 pin으로 확정한다.
- **토크 시리즈(배부른 소리)**: 출연자가 좋아한다·추천한다·다녀왔다고 이름을 말한 국내 가게도 넣는다. 본인 사업 소개뿐이거나 지점을 알 수 없는 곳은 뺀다. 쇼츠의 화면 자막에 상호가 나오는 경우가 많으니 음성 자막이 깨지면 쇼츠로 확인한다.
- 본편의 클립(쇼츠)은 `{ videoId, notFound: true, note: "… 본편의 클립" }`으로 표시해 research-todo에서 뺀다.
- 등록 지점이 다르게 잡히면(예: 태극당) exclude하거나 pin으로 고친다.
- `sources`가 비어 있으면 후보로 쓰지 않고 review-queue로 간다. `region`은 장소 확정의 지역 근거로 쓰인다.
- 파이프라인은 설명란·조사 어디에도 없는 영상을 `data/research-todo.json`에 적는다. 새 회차가 이 파일에 쌓이면 조사해서 research.json에 추가한다.

### 4. 장소 확정 (`geocode.ts`, `lib/license.ts`)
- 행정안전부 **일반음식점**(data.go.kr 15154916)과 **휴게음식점**(15154921) 조회서비스에서 사업장명으로 찾는다. 무료, 서비스별 하루 3,000건, 이용허락범위 제한 없음(저장·공개 가능).
- **카카오 로컬 API로 대신하지 말 것.** 카카오는 장소 ID·URL 외의 검색 결과(상호·주소·좌표)를 저장하거나 정적 파일로 공개하는 것을 허용하지 않는다고 답변했다 (devtalk.kakao.com/t/api-id/152228, 2026-10).
- 좌표는 EPSG:5174(중부원점TM)이고 `proj4`로 위경도로 바꾼다. EPSG:2097로 풀면 약 250m 어긋난다(실제 위치와 비교해 확인). 좌표가 비어 있는 업소도 있다.
- 상호 비교는 `matchName`: 같거나 지점명만 다르면 exact, 4자 이상이 통째로 포함되면 partial. 짧은 이름이 우연히 포함된 것(미우 ⊂ 미우만두)은 다른 가게로 본다.
- 주소나 조사한 `region`이 있으면 시·도와 시·군·구가 같은 곳만 채택한다.
- **시·군·구를 모르면 상호가 exact이고 영상 제목·설명·태그에 그 가게의 구·동·도로 이름이 나올 때만 채택한다.** 전국에 한 곳뿐이어도 지역 근거가 없으면 확정하지 않는다. 상호 자체에 든 지명은 근거로 치지 않는다(여수식당 ≠ 여수). `#강남맛집` 같은 해시태그는 전국 검색 결과가 잘렸을 때만 주소 검색 조건으로 쓴다.
- 설명란에 건물 주소가 있으면 그 건물의 가게만 채택한다. 다른 지점이면 review-queue로(광화문국밥).
- "보은 김천식당"처럼 상호 앞에 지역이 붙은 이름은 지역을 떼고, 그 지역 안에서만 찾는다.
- 대장은 광주·전남을 "전남광주통합특별시"로 적는다. 구는 광주, 시·군은 전남으로 나눠 저장한다(`parseRegion`).
- 영상보다 늦게 인허가된 곳은 후보에서 먼저 뺀다.
- 남은 후보가 여러 개, 폐업 기록만 있음, 영상보다 늦게 인허가된 곳만 있음, 좌표 없음, 검색 결과가 500건을 넘어 잘림 → 채택하지 말고 review-queue로. 같은 건물이거나 60m 안에 같은 이름이 여러 건이면 한 가게로 보고 가장 오래된 인허가를 쓴다(별관·확장).
- 간판과 등록 상호가 다른 가게는 자동으로 찾지 못한다. `overrides.json`의 `pin`(사업장명 검색어 + 관리번호, 검색 결과가 너무 많으면 road, 좌표가 없으면 lat·lng)으로 확정한다. overrides 값이 항상 우선한다.
- 음식 종류는 대장의 업태가 대부분 "한식"이라 상호의 단어(국밥, 갈비 등)를 먼저 본다. 틀리면 overrides의 `patch`로 고친다.
- 결과는 geocode-cache.json에 남긴다. 확정 못 한 후보는 30일 뒤 다시 검색한다.

### 5. 영업 점검 (`check-status.ts`, 가게별 90일 주기)
- 파이프라인은 매일 돌지만, 가게마다 `lastCheckedAt`이 없거나 90일(`CHECK_INTERVAL_DAYS`)이 지난 가게만 점검한다 (사용자 결정: "3개월 한 번씩만"). 나머지는 그대로 두고 순서도 바꾸지 않는다.
- 이번에 점검하지 않은 가게의 기존 영업 검토 항목(review-queue의 `status`)은 지우지 않는다.
- 같은 지자체 안에서 등록 상호로 찾아 관리번호가 같은 기록을 본다. 상호가 바뀌어 안 나오면 도로명주소로 다시 찾는다.
- **폐업 판정 = 그 관리번호의 영업상태가 `폐업`일 때.** 이때 restaurants.json에서 빼고 closed.json으로 옮긴다(영업상태·폐업일자 기록). 휴업은 폐업이 아니다.
- 대장에서 찾지 못함, 취소·말소·정지, 폐업했지만 같은 자리·같은 이름의 새 인허가가 영업 중 → 지우지 말고 review-queue에 기록한다.
- API 오류·쿼터 초과·네트워크 실패는 폐업 신호로 취급하지 않는다. 실패하면 `lastCheckedAt`을 갱신하지 않으므로 다음 날 다시 본다.
- 한 번 실행에서 전체 가게 수의 10% 넘게 폐업으로 판정되면 API 이상으로 보고 아무것도 옮기지 말고 실패 처리한다. 단, 1곳만 폐업인 경우는 가게 수가 적어도 통과시킨다.
- 재수집 시 closed.json에 있는 관리번호는 다시 추가하지 않는다. 오판 복구는 closed.json에서 항목을 지우면 다음 실행 때 복원된다.

## 웹앱

- `data/restaurants.json`을 빌드 시 번들에 포함하거나 정적 파일로 읽는다. 런타임에 부르는 외부 주소는 지도 타일·글꼴(`tiles.openfreemap.org`)뿐이다.
- 배율 15.6(`TOY_ZOOM`)을 기준으로 멀면 미니어처 아이콘 + 묶음, 가까우면 3D 거리(건물·나무·차·사람)를 보여준다. 가게가 든 건물에는 음식 종류 색의 차양과 과녁 간판을 단다.
- 도로·건물 위치는 OpenStreetMap 그대로다. 단, 건물 데이터가 드문 동네는 장난감 집으로 채우고 높은 건물은 낮춰 그린다(`plan.ts`, `toyHeight`). 나무·차·사람은 장식이며, 같은 자리에는 항상 같은 것이 나와야 한다(좌표로 만든 난수).
- 지도 출처 표기(OpenFreeMap, OpenMapTiles, OpenStreetMap)는 지우지 않는다.
- 움직임·속도는 브라우저 패널이 화면에 보이는 상태에서만 잰다. 가려져 있으면 프레임이 멈춘다.
- 목록의 가게마다 오른쪽에 "자세히 보기"(카카오맵 검색 링크)를 둔다.
- 가게 클릭 시 카드: 상호, 음식 종류, 주소, 등장 회차 목록, "영상 보기"(`https://youtu.be/{videoId}?t={timestampSec}`), 카카오맵 검색·길찾기 링크(API 없이 URL만 사용).
- 필터: 지역(시·도 → 시·군·구), 음식 종류. 필터 결과가 지도와 목록에 동시에 반영.
- 공유: 카드의 "공유하기"는 `/s/{관리번호}/` 주소를 보낸다. 카카오톡 등은 스크립트를 실행하지 않으므로 미리보기 태그(og)는 빌드 때 만든 HTML에 들어 있어야 한다. 폐업한 가게의 링크는 404.html(같은 앱)이 받아 안내한다.
- 공개 주소가 바뀌면 `src/lib/share.ts`의 `SITE_URL`을 고친다. 빌드 경로와 미리보기 태그가 이 값을 쓴다.
- "팬이 만든 비공식 지도" 표시와 제보 링크(만든 사람의 인스타그램 DM)는 지우지 않는다.
- 모바일에서 맛집 가는 길에 여는 용도가 주력이므로 모바일 레이아웃을 우선한다.
- UI 문구는 한국어.

## API 키와 비밀값

| 이름 | 용도 | 위치 |
|---|---|---|
| `YOUTUBE_API_KEY` | 영상 수집 | GitHub Secrets / 로컬 `.env` |
| `INSTAGRAM_HANDLE` | 인스타 검색 대상 계정 (@ 없이) | GitHub Secrets / 로컬 `.env` |
| `DATA_GO_KR_API_KEY` | 장소 확정·영업 점검. 일반음식점·휴게음식점 두 서비스 모두 활용신청 필요 | GitHub Secrets / 로컬 `.env` |
| `GOOGLE_CSE_API_KEY`, `GOOGLE_CSE_ID` | 인스타 게시글 검색 | GitHub Secrets / 로컬 `.env` |

- 키를 코드·커밋·로그에 남기지 않는다. `.env`는 `.gitignore`에 넣고 `.env.example`만 커밋한다.
- 수집용 키는 스크립트(GitHub Actions)에서만 쓴다. 웹에는 키가 필요 없으므로 번들에 어떤 키도 들어가면 안 된다.

## 자동화 (`.github/workflows/daily.yml`)

- 매일 KST 04:00 (cron `0 19 * * *` UTC) + 수동 실행(`workflow_dispatch`). main에 코드를 push하면 수집 없이 빌드·배포만.
- 순서: `npm run pipeline -- --strict` → `data/` 변경이 있으면 커밋 → lint·test → `npm run build` → GitHub Pages 배포.
- 저장소: https://github.com/hys7628/choiza-road-map (공개), 주소: https://hys7628.github.io/choiza-road-map/ . Pages Source는 "GitHub Actions"로 설정됨. Secrets에 위 키가 있어야 한다. 지도에는 키가 필요 없다.
- 자동 수집이 data/를 커밋하므로 로컬에서 작업하기 전에 `git pull`부터 한다.
- 커밋 메시지에 추가·폐업·검토 대기 건수를 요약한다.
- 파이프라인이 실패하면 데이터를 커밋하지 않고 기존 배포를 유지한다.

## 작업할 때 지킬 것

- 가게 정보를 지어내지 않는다. restaurants.json의 모든 항목에는 근거 URL(appearances)과 인허가 관리번호가 있어야 한다.
- data/ 파일을 손으로 고쳐야 하면 restaurants.json이 아니라 overrides.json에 쓴다 (자동 수집이 덮어쓰지 않도록).
- 스크립트는 다시 실행해도 같은 결과가 나와야 한다 (멱등). 캐시(videos.json 등)를 활용해 API 호출을 최소화한다.
- 외부 API 응답 형식을 바꾸는 코드는 실제 응답 샘플로 테스트를 남긴다 (`scripts/__fixtures__/`).

## 아직 확인할 것

- [x] 최자로드 유튜브 채널 ID → `UCYdUe6y0F8TQS6siNVS7QMw`
- [x] 최자 인스타그램 계정명 → `choiza11` (최자로드 채널 링크로 확인)
- [x] 실제 설명란 형식 확인 → 위 "데이터 출처의 실제 모습"
- [x] 시즌1~8 본편과 최자맛집 쇼츠의 가게를 어떻게 채울지 → Claude가 챕터·자막·외부 자료로 조사해 `data/research.json`에 넣는다 (3-1)
- [x] 라꼰즈 채널의 최자로드 재생목록도 수집 → `scripts/config.ts`
- [x] 최자로드 채널 업로드 중 재생목록에 없는 영상 → 대부분 본편의 클립이라 `notFound` + note로 표시. 단독 쇼츠는 자막·화면 간판으로 조사해 research.json에 넣음
- [ ] 유튜브 고정 댓글에 가게 정보가 있는지 (브라우저에서는 댓글이 안 열려 미확인, `commentThreads.list`로 확인)
- [ ] 구글 Custom Search JSON API를 새로 발급받아 쓸 수 있는지, 안 되면 대체 방법
- [x] 영업 확인 방법 → 구글 Places 대신 행정안전부 인허가 API (무료, 사용자 결정)
- [x] 인허가 API 실제 응답 확인 (2026-12-19) → 명세와 같은 구조. `scripts/__fixtures__/license-info.json`의 앞 두 건은 실제 응답
- [x] 지역 근거만 없던 설명란 가게 15곳(스시스즈메, 모코시야 등) → 영상 화면·발언과 인허가 기록을 대조해 pin으로 확정. 원조신촌설렁탕은 현재 위치가 영상에 나오지 않아 review-queue에 남김
