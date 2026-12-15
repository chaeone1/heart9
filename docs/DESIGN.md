# Heart9 설계 문서

> 9장의 사진 속 손동작이 이어져 하나의 큰 하트를 만드는 3×3 콜라주 촬영 웹앱.
> 프론트엔드 전용, 사진은 기기 밖으로 전송되지 않음.

---

## 1. 전체 프로젝트 아키텍처

```
┌──────────────────────────── Browser (PWA) ────────────────────────────┐
│                                                                       │
│  React UI (screens)        State (useReducer + Context)               │
│  ├─ Home                   ├─ shots[9]   : Shot | null                │
│  ├─ Camera  ─────────────▶ ├─ current    : 0..8 (촬영 대상 칸)        │
│  └─ Studio (편집·저장)      ├─ settings   : timer/mode/mirror/guide…   │
│                            └─ style      : filter/gap/frame/watermark │
│        │                                                              │
│        ▼                                                              │
│  lib (순수 로직, 프레임워크 무관)                                       │
│  ├─ heartGuide.ts  : 300×300 좌표계의 큰 하트 경로 + 칸별 가이드 정보   │
│  ├─ camera.ts      : getUserMedia 래퍼, 오류 분류, 카메라 전환          │
│  ├─ capture.ts     : <video> 프레임 → 정사각형 캔버스 (반전 포함)       │
│  ├─ crop.ts        : 확대/이동(cover-fit) 계산                         │
│  ├─ filters.ts     : 4×5 컬러 매트릭스 필터 (픽셀 연산)                 │
│  ├─ compose.ts     : 칸 렌더링 + 콜라주 합성 + 워터마크                 │
│  ├─ exporter.ts    : toBlob, 다운로드, Web Share                       │
│  ├─ persist.ts     : IndexedDB 임시 저장 (새로고침/앱 전환 복구)         │
│  └─ i18n           : ko / en 사전                                     │
│                                                                       │
│  Service Worker (vite-plugin-pwa / Workbox) : 정적 자원 프리캐시, 오프라인 │
└───────────────────────────────────────────────────────────────────────┘
        ▲  GitHub Actions → vite build → GitHub Pages (정적 호스팅, HTTPS)
```

- **백엔드 없음**: 촬영·합성·저장 모두 Canvas API로 기기 내부에서 처리.
- **라우터 없음**: 화면이 3개뿐이라 상태(`screen`)로 전환 → GitHub Pages의 SPA 404 문제 회피.
- **렌더링 일관성**: 미리보기와 최종 저장이 같은 `compose.ts` 함수를 사용하므로
  화면에서 본 그대로 저장됨(WYSIWYG).

## 2. 사용자 이용 흐름

```
[Home] ─ 시작하기 ─▶ [Camera] 권한 요청
                       │  ├ 거부/카메라 없음 → 안내 + "갤러리에서 불러오기"로 대체
                       ▼
            1번 칸 가이드 표시 → (타이머) → 촬영 → 2번 칸 …
            · 수동 모드: 셔터를 누를 때마다 1장
            · 자동 연속 모드: 셔터 1번 → 9칸이 빌 때까지 타이머·촬영 반복
            · 미니 그리드에서 칸을 눌러 특정 칸만 다시 촬영 / 업로드
                       │ 9장 완료 (또는 "편집" 버튼)
                       ▼
                    [Studio]
            · 칸 선택 → 확대/이동, 다시 찍기, 사진 교체, 비우기
            · 필터, 테두리(간격·색), 워터마크
            · PNG/JPG, 해상도 선택 → 저장 / 공유
            · 전체 초기화
```

촬영 중인 사진은 IndexedDB에 임시 저장되어, 모바일에서 앱을 전환했다가 페이지가
다시 로드되어도 "이어서 하기"로 복구할 수 있습니다(외부 전송 없음, 초기화 시 삭제).

## 3. 화면별 UI 구성

컬러: 크림 `#FBF6EE`, 연핑크 `#F7D6DC`/`#EFA7B5`, 화이트, 포인트 로즈 `#D9677F`, 텍스트 `#4A3B3F`.
둥근 모서리(16–28px), 150–300ms ease 애니메이션, 그라데이션 최소화.

### Home
- 로고 + 한 줄 소개, 하트 9칸 샘플 일러스트(SVG)
- 3단계 사용법(가이드에 맞춰 손 배치 → 9장 촬영 → 저장)
- `촬영 시작`(주 버튼), `갤러리 사진으로 만들기`, 언어 전환(KO/EN)
- 이전 작업이 있으면 `이어서 하기` 배너

### Camera
| 모바일(세로) | PC·태블릿 가로 |
|---|---|
| 상단: 뒤로, 진행 `3 / 9`, 편집 버튼 | 좌: 큰 카메라 화면 |
| 옵션 칩 줄: 타이머 · 모드 · 반전 · 가이드 · 소리 | 우: 진행 상황, 3×3 미리보기, 옵션, 안내 |
| 정사각형 카메라 + 가이드 오버레이 + 카운트다운 | 하단: 셔터 |
| 현재 칸 안내 문구 | |
| 하단(엄지 영역): 미니 3×3 그리드 · **셔터** · 카메라 전환 | |

### Studio
- 큰 콜라주 미리보기(칸 탭으로 선택, 드래그로 위치 이동, 휠/핀치 확대)
- 선택한 칸 도구: 확대 슬라이더, 원위치, 다시 찍기, 사진 교체, 비우기
- 탭: `필터` / `테두리` / `저장`
- 저장 패널: 형식(PNG·JPG), 크기(1800·2700·3600px), 워터마크, `저장`, `공유`

## 4. 9컷 하트 촬영 가이드 구현 방식

### 4.1 참고 이미지 분석
| 칸 | 손 모양 | 큰 하트에서의 역할 |
|---|---|---|
| 1 | 한 손, 왼쪽 아래 → 오른쪽 위로 둥글게, 손끝은 오른쪽 | 왼쪽 볼록한 윗부분 |
| 2 | 두 손, 위쪽 바깥에서 가운데 아래로 모아 손끝이 맞닿음 | 가운데 오목한 부분(∨) |
| 3 | 1번의 좌우 대칭 | 오른쪽 볼록한 윗부분 |
| 4 | 한 손을 왼쪽에 세움, 손끝은 위 | 왼쪽 옆선 |
| 5 | 두 손으로 작은 하트를 만들어 얼굴을 감쌈 | 가운데 포인트 |
| 6 | 4번의 대칭 | 오른쪽 옆선 |
| 7 | 오른쪽 위 구석에 손을 사선으로 | 왼쪽 아래로 내려오는 선 |
| 8 | 두 손목을 아래 가운데에 붙이고 손끝을 바깥 위로(V) | 하트 아래 꼭짓점 |
| 9 | 7번의 대칭 | 오른쪽 아래로 내려오는 선 |

### 4.2 하나의 경로를 9칸으로 자르기
연결이 끊기지 않는 것이 핵심이므로, 칸마다 따로 그리지 않고 **300×300 좌표계에 큰 하트
경로 하나**를 정의한 뒤 각 칸의 SVG `viewBox`를 `(col×100, row×100, 100, 100)`으로
잘라 보여줍니다. 칸 경계에서 선이 수학적으로 정확히 이어집니다.

```
M150,282 C95,230 18,175 18,105  C18,50 55,22 92,22  C120,22 140,40 150,72
         C160,40 180,22 208,22  C245,22 282,50 282,105 C282,175 205,230 150,282
```
이 경로는 5번 칸(100–200, 100–200)을 지나지 않으므로, 5번 칸에는 손하트용 작은 하트를 별도로 그립니다.
결과적으로 7·9번 칸은 위쪽 구석에 짧은 사선만 지나가는데, 이는 참고 이미지와 일치합니다.

### 4.3 오버레이 표현
- **손 영역 밴드**: 경로를 두께 20(칸 폭의 약 20%)의 반투명 핑크 선으로 → "여기에 손을 대세요"
- **중심선**: 흰색 점선 → 손 날(가장자리)의 기준
- **손끝 표시**: 칸별 손끝 위치에 깜빡이는 점
- **미니맵**: 전체 하트에서 현재 칸 위치를 보여주는 작은 3×3 아이콘
- 안내 문구(ko/en)
- 오버레이는 `<video>` 위의 DOM SVG이므로 캡처(video→canvas)에 **절대 포함되지 않음**.
- 가이드 표시/숨김, 투명도는 사용자 설정.

### 4.4 좌우 반전과 가이드 좌표
미리보기에 보이는 화면 = 저장되는 사진(WYSIWYG). 반전을 켜면 캡처도 반전하여 저장하므로
가이드 좌표는 항상 "최종 결과물 기준"이며, 안내 문구는 "왼손/오른손"이 아니라 "화면 왼쪽"처럼
위치 기준으로 작성합니다.

## 5. 카메라 촬영 및 이미지 합성 로직

### 촬영
1. `getUserMedia({ video: { facingMode, width:{ideal:1920}, height:{ideal:1080} }, audio:false })`
   - 실패(OverconstrainedError) 시 `{ video: true }`로 재시도
2. `<video playsinline muted autoplay>`에 연결, 미리보기는 정사각형 컨테이너 + `object-fit: cover`
   (= 프레임 중앙 정사각형)
3. 셔터 → (타이머 카운트다운) → `videoWidth/Height`의 중앙 정사각형을 캔버스로 복사.
   반전 시 `translate + scale(-1,1)`. 한 변은 최대 1600px로 제한(iOS 메모리 보호).
4. 원본 캔버스를 메모리에 보관(재압축 손실 없음), IndexedDB에는 JPEG 0.95로 백업.
5. 화면 플래시 + 셔터음(WebAudio, 끌 수 있음) → 다음 빈 칸으로 이동.

### 확대/이동 (crop.ts)
각 사진은 `{ zoom ≥ 1, cx, cy }`(원본 기준 중심점, 0–1)를 가짐.
`side = min(w,h)/zoom`, 원본 사각형 `(cx·w − side/2, cy·h − side/2, side, side)`를 경계 안으로
보정해 칸에 그림. 업로드한 직사각형 사진도 같은 방식(cover-fit)으로 처리.

### 합성 (compose.ts)
```
S = 출력 한 변, g = 간격(0 / S×0.5% / S×1.2%)
cell = (S − 4g) / 3   (간격이 0이면 S/3)
배경색 채우기 → 9칸: drawImage(crop) → 필터(getImageData → 컬러 매트릭스 → putImageData)
→ 워터마크(좌하단 "Heart9 ♥") → toBlob(PNG | JPEG 0.95)
```
- 필터는 `ctx.filter`가 iOS Safari에서 지원되지 않아 **픽셀 단위 컬러 매트릭스**로 직접 구현.
- 미리보기는 칸별 결과를 캐시하여 드래그 중에는 선택된 칸만 다시 그림.

### 저장/공유 (exporter.ts)
- 설정이 바뀌면 백그라운드에서 미리 Blob을 생성해 둠 → 버튼 클릭 시 즉시 공유
  (iOS Safari는 사용자 제스처 직후가 아니면 `navigator.share`를 거부하기 때문)
- 데스크톱/Android: `<a download>`로 파일 저장
- iOS: `navigator.share({ files })` → 공유 시트의 "이미지 저장"으로 사진 앱에 저장.
  미지원·실패 시 결과 이미지를 띄우고 "길게 눌러 저장" 안내

### 보정 (beauty.ts · retouch.ts · faceDetect.ts)
- **피부 보정**: 2배씩 축소했다 늘린 캔버스로 흐린 사본을 만들고, YCbCr 피부색 확률 × (1 − 디테일 정도)만큼
  흐린 사본 쪽으로 섞은 뒤 피부만 살짝 밝힘. 눈·눈썹·입술처럼 대비가 큰 부분은 유지. AI 모델 불필요.
- **얼굴 인식 보정**: MediaPipe Face Landmarker(478점)를 처음 사용할 때만 지연 로드(약 8MB, 앱이 직접 호스팅).
  - 갸름하게: 얼굴 양쪽 턱선 중심을 얼굴 중심선 쪽으로 당기는 부드러운 국소 이동 변형
  - 눈 크게: 눈 중심 기준 국소 확대
  - 변형 강도는 이미지가 접히지 않는 범위(야코비안 > 0)로 제한하고 단위 테스트로 검증
  - 손에 가려 얼굴을 못 찾은 사진은 얼굴형 보정만 건너뛰고 안내
- 보정은 원본 해상도 사본에 한 번 적용해 캐시 → 미리보기·저장에 같은 결과 사용. 크롭/이동은 원본 기준 유지.

## 6. 모바일 및 PC 브라우저 호환성

| 항목 | 대응 |
|---|---|
| HTTPS 필수 | GitHub Pages는 HTTPS. `isSecureContext`가 아니면 안내 |
| iOS 인라인 재생 | `playsinline` + `muted` + `autoplay`, `play()` 명시 호출 |
| iOS 카메라 1개 제한 | 전환 시 기존 트랙 `stop()` 후 새로 요청 |
| 카메라 전환 | 모바일: `facingMode` user↔environment, PC: `deviceId` 순환 |
| 권한 거부/장치 없음/사용 중 | 오류 종류별 안내 + 갤러리 업로드로 대체 |
| `ctx.filter` 미지원(Safari) | 컬러 매트릭스 픽셀 연산 |
| iOS 캔버스 한계(약 16.7MP) | 최대 3600×3600(12.96MP), 촬영 원본 1600px 제한 |
| 이미지 저장 | 위 5절 참고. iOS 홈화면 앱에서도 공유 시트 사용 |
| EXIF 회전 | 최신 브라우저의 `<img>` 디코딩이 회전 적용 → 그대로 캔버스에 그림 |
| HEIC 업로드 | iOS는 자동 JPEG 변환. 디코딩 실패 시 안내 |
| 백그라운드 전환 | `visibilitychange`에서 카메라 정지/재개, IndexedDB로 사진 복구 |
| 화면 꺼짐 | Screen Wake Lock API(지원 시) |
| 노치/홈바 | `viewport-fit=cover` + `env(safe-area-inset-*)` |
| PWA | manifest, 192/512/maskable 아이콘, `apple-touch-icon`, Workbox 프리캐시 |

## 7. 프로젝트 디렉터리 구조

```
heart9/
├─ .github/workflows/deploy.yml     # GitHub Pages 자동 배포
├─ docs/DESIGN.md
├─ public/
│  ├─ favicon.svg
│  └─ icons/ (icon-192.png, icon-512.png, maskable-512.png, apple-touch-icon.png)
├─ scripts/
│  ├─ generate-icons.cjs            # SVG → PNG 아이콘 생성
│  └─ e2e.cjs                       # 가짜 카메라로 실제 촬영·저장 검증
├─ src/
│  ├─ main.tsx, App.tsx, index.css
│  ├─ i18n/ (index.tsx, ko.ts, en.ts)
│  ├─ state/store.tsx               # reducer, 타입, 영구 저장 연동
│  ├─ lib/ heartGuide.ts camera.ts capture.ts crop.ts filters.ts shot.ts
│  │       compose.ts exporter.ts persist.ts image.ts device.ts sound.ts
│  ├─ hooks/ useCamera.ts useExport.ts useWakeLock.ts
│  ├─ components/ GuideOverlay.tsx(+HeartBoard) CollagePreview.tsx ShotCanvas.tsx
│  │              MiniGrid.tsx Icons.tsx ui.tsx
│  └─ screens/ Home.tsx Camera.tsx Studio.tsx
├─ tests/ (vitest 단위 테스트)
├─ index.html, vite.config.ts, tsconfig*.json, package.json, README.md
```

## 8. 단계별 개발 계획

| 단계 | 내용 | 상태 |
|---|---|---|
| 0 | 설계 문서, 프로젝트 셋업(Vite·React·TS·Tailwind) | MVP |
| 1 | 카메라: 미리보기, 전·후면 전환, 반전, 오류 처리 | MVP |
| 2 | 하트 가이드 오버레이(경로 분할, 손끝, 미니맵, 문구) | MVP |
| 3 | 촬영: 타이머 3/5/10, 수동·자동 연속, 플래시·소리, 진행 표시 | MVP |
| 4 | 3×3 미리보기, 칸 선택 재촬영, 갤러리 업로드 | MVP |
| 5 | Studio: 확대/이동, 필터, 테두리, 워터마크, 초기화 | MVP |
| 6 | 저장: PNG/JPG, 해상도, 다운로드/공유, iOS 대체 경로 | MVP |
| 7 | PWA(매니페스트, 아이콘, 서비스 워커), i18n ko/en | MVP |
| 8 | GitHub Actions 배포, 단위 테스트, 가짜 카메라 E2E 검증 | MVP |
| 9 | 실기기 검증(iOS Safari, Android Chrome), 가이드 굵기·위치 미세 조정 | 다음 |
| 9-1 | 보정: 피부 보정, 얼굴 인식 기반 갸름하게·눈 크게 | 완료 |
| 10 | 확장: 칸별 밝기 보정, 손 인식(MediaPipe)으로 자동 셔터, 실시간 보정 미리보기 | 이후 |
