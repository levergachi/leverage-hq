# 레버가치 HQ

콜장부 성적표와 회사 운영판을 한 화면에서 보는 정적 웹앱입니다. 빌드 과정이 없어서 파일을 그대로 올리면 됩니다. 외부 API나 라이브러리를 쓰지 않습니다.

- `#score` 성적표: 블로그 237편, 메인 콜 173건의 채점 결과 (정의서 v1.1, 채점 기준일 2026-12-12)
- `#hq` 운영판: 조직도, 부서 상태(가동/대기/막힘), 부서별 지시·보고 기록

## 파일 구조

```
leverage-hq/
├── index.html          화면 뼈대
├── css/style.css       다크 테마, 반응형 스타일
├── js/data.js          ★ 성적표 숫자와 조직 구성 (갱신할 때 이 파일만 수정)
├── js/storage.js       저장소 어댑터 (지금은 localStorage, 나중에 Google Sheets)
├── js/ui.js            숫자 표시, 토스트, 확인 모달
├── js/charts.js        차트 (라이브러리 없이 HTML/CSS)
├── js/scorecard.js     화면 1 성적표
├── js/hq.js            화면 2 운영판
├── js/app.js           화면 전환
├── apps-script/Code.gs Google Sheets 연동용 Apps Script 예시 (2차)
└── README.md
```

## GitHub Pages 배포 (PC 브라우저에서, 명령어 없이)

1. github.com에 levergachi 계정으로 로그인 → 오른쪽 위 `+` → **New repository**
2. Repository name: `leverage-hq`, **Public** 선택 → **Create repository**
3. 새 저장소 화면의 **uploading an existing file** 링크 클릭
4. 압축을 푼 `leverage-hq` 폴더 **안의** 파일과 폴더(index.html, css, js, apps-script, README.md)를 한꺼번에 끌어다 놓기 → **Commit changes**
   - index.html이 저장소 맨 위에 있어야 합니다. `leverage-hq/leverage-hq/index.html`처럼 한 단계 더 들어가면 404가 납니다.
5. 저장소 **Settings → Pages** → Source: **Deploy from a branch** → Branch: `main`, 폴더 `/ (root)` → **Save**
6. 1~3분 뒤 `https://levergachi.github.io/leverage-hq/` 접속

### 서브패스(base 경로) 주의

- GitHub Pages 주소는 `/leverage-hq/` 아래에 붙습니다. 이 앱은 모든 경로를 `./css/...`, `./js/...` 처럼 상대경로로 써서 그대로 동작합니다.
- 경로를 `/css/style.css`처럼 `/`로 시작하게 바꾸면 `levergachi.github.io/css/...`를 찾다가 화면이 깨집니다.
- 화면 전환은 `#score`, `#hq` 해시를 써서 새로고침해도 404가 나지 않습니다.
- 개미시티가 쓰는 `levergachi.github.io/min/`과 주소가 겹치지 않습니다.

### 공개 범위

- GitHub 무료 Pages는 공개 저장소에서만 됩니다. 성적표 숫자(data.js)는 누구나 볼 수 있습니다.
- 운영판 기록은 저장소가 아니라 각자 브라우저에 저장되므로, 주소를 아는 사람이 들어와도 내 기록은 보이지 않습니다.

## Vercel 배포 (대안)

1. vercel.com → GitHub로 로그인 → **Add New → Project**
2. `leverage-hq` 저장소 **Import**
3. Framework Preset: **Other**, Build Command와 Output Directory는 **비워 둠**
4. **Deploy** → `https://leverage-hq.vercel.app` 같은 주소 발급 (루트 경로라 base 문제 없음)
5. 이후 GitHub에 파일을 고쳐 올리면 자동으로 다시 배포됩니다.

## 숫자 갱신

GitHub 저장소에서 `js/data.js` → 연필 아이콘 → 숫자 수정 → **Commit changes**. 1~3분 뒤 반영됩니다. 폰에서 이전 화면이 보이면 새로고침하세요.

## 운영판 저장 방식

- 지금은 쓰는 기기의 브라우저(localStorage)에만 저장됩니다. **폰과 PC는 자동으로 공유되지 않습니다.**
- 옮기려면 한쪽에서 **내보내기**(JSON 파일 저장) → 다른 쪽에서 **가져오기**.
- 브라우저 데이터를 지우면 기록도 지워지니 가끔 내보내기로 백업하세요.
- Google Sheets 저장은 `js/storage.js`의 주석과 `apps-script/Code.gs`에 구조와 엔드포인트 예시를 남겨 두었습니다. 엔드포인트 주소와 토큰은 코드에 적지 마세요.
