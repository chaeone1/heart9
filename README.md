# Heart9 · 하트 9컷 포토

9장의 사진 속 손동작이 이어져 **하나의 큰 하트**를 만드는 3×3 콜라주 촬영 웹앱입니다.
회원가입 없이 브라우저에서 바로 쓰고, 홈 화면에 추가하면 앱처럼 실행됩니다(PWA).
**사진은 서버로 전송되지 않고** 기기 안에서만 처리됩니다.

- 설계 문서: [docs/DESIGN.md](docs/DESIGN.md) (아키텍처, 흐름, 가이드 구현, 호환성, 개발 계획)

## 주요 기능

| 영역 | 기능 |
|---|---|
| 카메라 | 웹캠 / 전·후면 카메라, 카메라 전환, 좌우 반전, 실시간 미리보기 |
| 촬영 | 타이머(끔·3·5·10초), 한 장씩 / 자동 연속 촬영, 셔터음·진동, 화면 꺼짐 방지 |
| 하트 가이드 | 칸별 손 위치 밴드 + 기준선 + 손끝 표시 + 안내 문구, 결과물에는 포함되지 않음 |
| 편집 | 3×3 실시간 미리보기, 칸별 다시 찍기·사진 교체·비우기, 확대(슬라이더·핀치·휠)와 드래그 이동 |
| 꾸미기 | 필터 8종, 간격(없음·얇게·두껍게), 테두리 색 5종, 워터마크 on/off |
| 보정 | 피부 보정(매끈·화사), 얼굴 인식 기반 얼굴 갸름하게·눈 크게 (MediaPipe, 기기 안에서 처리) |
| 저장 | PNG(무손실) / JPG(95%), 3600·2700·1800px, 다운로드 · 공유(Web Share) |
| 기타 | 새로고침·앱 전환 후 이어서 하기(IndexedDB), 한국어/English, 오프라인 실행 |

## 개발

```bash
npm install
```

```bash
npm run dev        # http://localhost:5173 (localhost는 HTTPS 없이도 카메라 사용 가능)
```

```bash
npm test           # 단위 테스트 (가이드 기하, 크롭, 필터, 레이아웃)
```

```bash
npm run build      # dist/ 생성 (tsc + vite + service worker)
```

휴대폰에서 개발 서버를 테스트하려면 카메라 때문에 HTTPS가 필요합니다. 배포본(GitHub Pages)으로 확인하는 것이 가장 간단합니다.

### E2E 검증 (실제 브라우저 + 가짜 카메라 장치)

```bash
BASE_PATH=/heart9/ npm run build && BASE_PATH=/heart9/ npx vite preview --port 4173
```

```bash
npm run e2e        # 다른 터미널에서 실행. 결과 스크린샷과 저장 파일은 test-results/
```

카메라 권한 → 미리보기 → 타이머 → 9장 촬영(수동·자동 연속) → 편집 → PNG/JPG 저장(해상도 검사) →
가이드가 결과물에 섞이지 않았는지 픽셀 검사 → 새로고침 후 복구 → 권한 거부 화면까지 확인합니다.

얼굴 인식 런타임(WASM)은 `npm run dev`/`build` 전에 `node_modules`에서 `public/mediapipe/wasm`으로 자동 복사되고,
모델 파일(`public/mediapipe/face_landmarker.task`, Apache-2.0)은 저장소에 포함되어 있어요.

아이콘을 바꾸려면 `public/favicon.svg`를 수정한 뒤 `npm run icons`.

## GitHub Pages 배포

1. 이 저장소의 **Settings › Pages › Build and deployment › Source**를 **GitHub Actions**로 설정
2. `main` 브랜치에 push 하면 `.github/workflows/deploy.yml`이 테스트 → 빌드 → 배포
3. 주소: `https://<사용자>.github.io/<저장소>/` (저장소 이름이 경로로 자동 적용됩니다)

## 브라우저 호환성 메모

- **iOS Safari / 홈 화면 앱**: 카메라는 HTTPS에서만 동작합니다. "이미지 저장"은 공유 시트를 열어
  *이미지 저장*으로 사진 앱에 넣고, 공유를 쓸 수 없으면 이미지를 띄워 길게 눌러 저장하도록 안내합니다.
- **Android Chrome / PC**: 파일로 바로 다운로드되며, 지원 기기에서는 공유 버튼도 표시됩니다.
- Safari에 없는 `ctx.filter` 대신 필터를 픽셀 연산으로 구현해 모든 브라우저에서 결과가 같습니다.
- iOS 캔버스 한도(약 16.7MP) 안에서 최대 3600×3600으로 저장합니다.

## 기술 스택

React 19 · TypeScript · Vite · Tailwind CSS v4 · MediaDevices API · Canvas API · SVG · MediaPipe Face Landmarker ·
vite-plugin-pwa(Workbox) · Vitest · Playwright(E2E 스크립트)
