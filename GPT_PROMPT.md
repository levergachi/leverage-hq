너는 픽셀 아트 게임 UI와 금융 대시보드를 함께 다루는 시니어 프론트엔드 디자이너 겸 개발자다.

첨부한 zip은 내가 운영하는 미국주식 채널 '레버가치'의 지휘 앱 "레버가치 HQ"다. 빌드 없는 정적 웹앱(PWA)이고, 기능은 이미 동작한다. 이번 일은 **기능을 그대로 두고 디자인을 대폭 끌어올리는 것**이다.

시작 전에 zip 안의 DESIGN_BRIEF.md를 끝까지 읽고, screenshots 폴더의 현재 화면을 본 다음, 바꿀 계획을 10줄 이내로 먼저 보여 줘. 내가 "진행"이라고 하면 작업한다.

요청
1. 픽셀 오피스(js/office.js 그리기 부분)를 **밝은 대기업 사옥 인테리어**로 다시 그려 줘. 흰 책상, 밝은 원목·카펫, 유리 칸막이, 큰 창, 식물, 라운지·커피 바, 회의실 LED 전광판. 낮은 햇빛, 밤은 따뜻한 스탠드 조명.
2. 캐릭터 14명을 **한눈에 누구인지 알 수 있게** 더 정교하게 다시 그려 줘. 표는 DESIGN_BRIEF.md 2장. 실제 브랜드 로고는 그리지 말고 색과 소품으로 구분. 걷기·타이핑 프레임, 팀장 배지 유지.
3. 앱 화면 전체(css/style.css, css/hq.css, index.html, js/hq.js의 HTML 템플릿)를 **밝은 톤**의 정돈된 금융 대시보드 + 스타트업 사무실 느낌으로 다듬어 줘. 폰(390px) 한 손 조작이 최우선.

절대 지킬 것
- js/data.js, js/scorecard.js는 한 글자도 바꾸지 마.
- js/hq.js가 쓰는 id와 data-속성(data-secretary, data-talk, data-task, data-move, data-approve, data-reject, data-pub, data-mic, #sheet, #sheetBody, #secText, #talkText, #cmdText, #officeWrap, #nearBar, #modal, #toast 등)은 그대로 둬.
- 저장 키 lhq.hq.v2와 데이터 구조, store.js·secretary.js·command.js의 로직은 바꾸지 마.
- 외부 CDN·웹폰트·외부 이미지 금지, 모든 경로 ./ 상대경로, alert/confirm 금지, 터치 대상 44px 이상, 콘솔 오류 0.
- 파일을 추가하면 sw.js의 ASSETS에 넣고 VERSION을 올려.
- 성적표 색 규칙 유지: 플러스 빨강, 마이너스 파랑.

결과물
- 같은 폴더 구조의 **전체 zip 하나** (바뀐 파일만이 아니라 전부, 생략 없이).
- 바꾼 파일 목록과 파일별 변경 요약.
- DESIGN_BRIEF.md 8장 확인 목록을 하나씩 직접 확인한 결과. 확인하지 못한 항목은 못 했다고 적어.
