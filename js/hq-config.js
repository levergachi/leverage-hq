/*
 * 레버가치 HQ 회사 설정: 조직(사장 → 비서 → 팀 → 팀장·팀원), 캐릭터 외형, 말투, 지시서 양식, 성장 규칙.
 * 성적표 숫자는 data.js에서 읽기만 한다. data.js는 수정하지 않는다.
 */
(function () {
  'use strict';
  const D = window.LHQ_DATA;
  const SC = D.scorecard;
  const U = window.LHQUI;

  /* ---------- 팀 ---------- */
  // kw: 비서가 명령을 어느 팀에 보낼지 판단할 때 쓰는 단어
  const teams = [
    {
      id: 'plan', name: '전략기획팀', short: '기획', color: '#a78bfa', lead: 'muse', status: '가동',
      role: '포지셔닝, 콘텐츠 주제·시리즈 기획, 전략 문서, 카피',
      kw: /기획|전략|주제|아이디어|포지셔닝|콘셉트|컨셉|시리즈|로드맵|방향성|계획서|카피|훅|제목/g
    },
    {
      id: 'make', name: '콘텐츠제작팀', short: '제작', color: '#fb923c', lead: 'pickle', status: '대기',
      role: '롱폼·쇼츠·릴스 영상, AI 성우 내레이션, 카드뉴스 제작',
      kw: /제작|영상|쇼츠|릴스|편집|대본|자막|성우|내레이션|더빙|목소리|카드\s*뉴스|썸네일|렌더|촬영/g
    },
    {
      id: 'data', name: '주식데이터팀', short: '데이터', color: '#2dd4bf', lead: 'claude', status: '가동',
      role: '종목 분석·검증, 콜장부 채점, 신호봇 스코어, 개미시티',
      kw: /종목|주가|실적|차트|데이터|채점|콜\s*장부|백테스트|스코어|수익률|검증|분석|리서치|조사|팩트|시세|레버리지|ETF|목표가|손절|숫자|\b[A-Z]{2,5}\b/g
    },
    {
      id: 'sns', name: 'SNS채널팀', short: 'SNS', color: '#f472b6', lead: 'blog', status: '대기',
      role: '블로그·카페·유튜브·인스타·스레드 발행, 댓글·구독자 관리',
      kw: /업로드|게시|올려|발행|댓글|구독|팔로워|이웃|해시태그|채널|블로그|카페|유튜브|인스타|스레드|공지|반응|조회수/g
    }
  ];
  const deptColors = {};
  teams.forEach((t) => { deptColors[t.id] = t.color; });

  /* ---------- 캐릭터 ----------
   * look: hair(머리색) style(short|long|bun|spiky|cap|beanie) hat(모자색) skin top pants
   *       acc(소품 목록) glasses lead(팀장 배지) type(pickle|robot|ant: 사람이 아닌 캐릭터)
   */
  const agents = [
    { id: 'ceo', name: '레가', title: '대표', dept: null,
      look: { hair: '#24242c', style: 'short', top: '#1e2a4a', pants: '#121827', acc: ['crown', 'tie'] } },
    { id: 'sec', name: '레비', title: '비서실장', dept: null,
      look: { hair: '#4a2c1d', style: 'bun', top: '#e2e8f0', pants: '#334155', acc: ['headset', 'tablet'] } },

    { id: 'muse', name: '뮤즈', title: '전략기획팀장 · 콘텐츠 기획', dept: 'plan', lead: true,
      look: { hair: '#7c3aed', style: 'long', top: '#a78bfa', pants: '#3b2a66', acc: ['star'], lead: true } },
    { id: 'gpt', name: 'GPT', title: '아이디어 · 카피 · 교차 검토', dept: 'plan',
      look: { hair: '#1f2937', style: 'spiky', top: '#34d3b4', pants: '#1f3b36', acc: ['ring'] } },

    { id: 'pickle', name: '피클맨', title: '콘텐츠제작팀장 · 영상·릴스', dept: 'make', lead: true,
      look: { type: 'pickle', acc: ['beret'], lead: true } },
    { id: 'typecast', name: '타입캐스트', title: 'AI 성우 · 내레이션', dept: 'make',
      look: { hair: '#2563eb', style: 'short', top: '#1e3a8a', pants: '#172554', acc: ['headphones'] } },
    { id: 'eleven', name: '일레븐랩스', title: '음성 · 더빙', dept: 'make',
      look: { hair: '#d1d5db', style: 'long', top: '#111827', pants: '#1f2937', acc: ['wave'] } },

    { id: 'claude', name: '클로드', title: '주식데이터팀장 · 분석·검증·채점', dept: 'data', lead: true,
      look: { hair: '#d9773b', style: 'short', top: '#f3e7da', pants: '#5b4636', acc: ['spark'], glasses: true, lead: true } },
    { id: 'bot', name: '신호봇', title: '텔레그램 신호봇 · 514종목 스코어', dept: 'data', url: 'https://t.me/lever_stock_bot', look: { type: 'robot' } },
    { id: 'gemini', name: '제미나이', title: '리서치 · 자료 조사', dept: 'data',
      look: { hair: '#6366f1', style: 'bun', top: '#93c5fd', pants: '#1e3a8a', acc: ['magnifier'] } },
    { id: 'ant', name: '개미시티', title: '3D 웹게임 · 원복 계산기', dept: 'data', url: 'https://levergachi.github.io/min/', look: { type: 'ant' } },

    { id: 'blog', name: '블로그', title: 'SNS채널팀장 · 네이버 블로그·카페 미주미', dept: 'sns', lead: true, url: 'https://blog.naver.com/leverage_expert',
      look: { hair: '#14532d', style: 'beanie', hat: '#22c55e', top: '#166534', pants: '#1f2937', acc: ['laptop'], glasses: true, lead: true } },
    { id: 'yt', name: '유튜브', title: '@lega_value 롱폼·쇼츠', dept: 'sns', url: 'https://www.youtube.com/@lega_value',
      look: { hair: '#2a1a1a', style: 'cap', hat: '#dc2626', top: '#ef4444', pants: '#3a1414', acc: ['mic'] } },
    { id: 'ig', name: '인스타', title: '@lega_value 릴스·카드뉴스·스레드', dept: 'sns', url: 'https://www.instagram.com/lega_value/',
      look: { hair: '#3f1d2b', style: 'long', top: '#ec4899', pants: '#3a1a2c', acc: ['camera'] } }
  ];

  // 이름으로 바로 부를 때 (위에서부터 먼저 맞는 것)
  const aliases = [
    { re: /뮤즈|muse/i, agent: 'muse', dept: 'plan' },
    { re: /지피티|챗\s*지피티|chat\s*gpt|\bgpt/i, agent: 'gpt', dept: 'plan' },
    { re: /피클맨|피클/, agent: 'pickle', dept: 'make' },
    { re: /타입\s*캐스트|typecast|성우|내레이션/i, agent: 'typecast', dept: 'make' },
    { re: /일레븐\s*랩스|일레븐|elevenlabs|더빙/i, agent: 'eleven', dept: 'make' },
    { re: /클로드|claude/i, agent: 'claude', dept: 'data' },
    { re: /신호\s*봇|텔레그램\s*봇|스코어/, agent: 'bot', dept: 'data' },
    { re: /제미나이|제미니|gemini|리서치|자료\s*조사/i, agent: 'gemini', dept: 'data' },
    { re: /개미\s*시티|원복\s*계산기/, agent: 'ant', dept: 'data' },
    { re: /블로그|카페|미주미|네이버/, agent: 'blog', dept: 'sns' },
    { re: /유튜브|롱폼\s*업로드/, agent: 'yt', dept: 'sns' },
    { re: /인스타|스레드|릴스\s*업로드/, agent: 'ig', dept: 'sns' }
  ].concat(teams.map((t) => ({ re: new RegExp(t.kw.source), agent: null, dept: t.id })));

  const autonomyRule = {
    '자율': '끝까지 진행하고 결과만 보고합니다.',
    '확인 후': '착수 전에 계획 3줄을 먼저 보고하고, 대표 확인 후 진행합니다.',
    '대표 결재': '최종본을 내기 전에 대표 결재를 요청합니다. 결재 전에는 게시·발송하지 않습니다.'
  };

  function baseline() {
    const s = SC.summary;
    const f = SC.funnel;
    return `메인 콜 ${f.mainCalls} · 채점 ${f.scored} · 진행중 ${f.open} · 적중률 ${U.pct(s.hitRate)} · 평균 방향수익 ${U.pct(s.avgDirReturn, null, true)} · 시장 대비 ${U.pp(s.avgExcess)} · 시장 승률 ${U.pct(s.marketWinRate)}`;
  }

  // 지시서: 각 AI에 그대로 붙여 넣는 문안
  function handoff(task, agentName, deptName) {
    const m = D.meta;
    return [
      `[레버가치 HQ 지시서] ${task.code}`,
      `보낸 사람: 레가 대표 (비서실장 레비 전달)`,
      `받는 사람: ${agentName || deptName + ' 담당'} (${deptName})`,
      `지시: ${task.text}`,
      `우선순위: ${task.priority} · 마감: ${task.due || '미정'} · 자율성: ${task.autonomy}`,
      `진행 규칙: ${autonomyRule[task.autonomy]}`,
      `기준 숫자 (콜장부 정의서 ${m.definitionVersion}, 채점 기준일 ${m.scoredAt}): ${baseline()}`,
      '숫자는 위 기준과 출처·기준일이 확인된 값만 씁니다. 추정은 "추정"이라고 표시합니다.',
      '',
      '보고 양식:',
      '1. 결론 한 줄',
      '2. 근거 숫자 (출처·기준일)',
      '3. 대표가 결정할 것 (선택지 2개 이내)',
      '4. 다음 행동과 예상 소요 시간'
    ].join('\n');
  }

  // 처음 실행할 때 넣는 업무: 대표가 이미 정한 일과 data.js 숫자로만 만든다
  function seedTasks() {
    const s = SC.summary;
    const f = SC.funnel;
    const h = SC.halves;
    const best = SC.bestCalls[0];
    const worst = SC.worstCalls[0];
    const r = SC.repeat;
    return [
      {
        text: `${f.posts}편 콜 성적표 요약`, dept: 'data', agent: 'claude', priority: '높음', autonomy: '대표 결재', col: 'review',
        report: [
          `결론: 메인 콜 ${f.mainCalls}건 중 ${f.scored}건 채점, 적중률 ${U.pct(s.hitRate)}(보합 제외), 평균 방향수익 ${U.pct(s.avgDirReturn, null, true)}, 시장 대비 ${U.pp(s.avgExcess)}.`,
          `시장 대비 승률 ${U.pct(s.marketWinRate)}, ${s.wins}승 ${s.losses}패 ${s.flats}보합, 진행중 ${f.open}건.`,
          `반기 적중률: ${h.map((x) => `${x.label} ${U.pct(x.hitRate)}`).join(' → ')}.`,
          `최고 단건 ${best.ticker} ${U.pct(best.ret, null, true)}, 최악 단건 ${worst.ticker} ${U.pct(worst.ret, null, true)}.`,
          `재언급 콜은 적중률 ${U.pct(r.hitRate)}, 평균 ${U.pct(r.avgDirReturn, null, true)}로 첫 콜보다 낮음.`,
          '결정 필요: 월말 성적표를 이 수치 그대로 공개할지.'
        ].join('\n')
      },
      {
        text: '전략 계획서 v2', dept: 'plan', agent: 'muse', priority: '높음', autonomy: '대표 결재', col: 'review',
        report: "포지셔닝: '시장의 다음 장면을 읽다'\n신뢰 장치: 콜 장부와 월말 성적표(과거 콜 사후 채점)\n롱폼: 대중 주제 1편 + 심층 검증 1편\n주간 제작량: 롱폼 2 · 쇼츠 3~4 · 카드뉴스 2\n종목명 게이팅 폐기\n결정 필요: v2 확정 여부"
      },
      {
        text: '이번 주 채널 발행 계획', dept: 'sns', agent: 'blog', priority: '보통', autonomy: '대표 결재', col: 'review',
        report: '목표: 롱폼 2 · 쇼츠 3~4 · 카드뉴스 2 (전략 v2 기준).\n편별 주제는 전략기획팀 확정 후 배정.\n결정 필요: 첫 롱폼 주제 확정.'
      },
      { text: '엔비디아 판정편 숫자 채우기 (콜장부 엔비디아 콜 성적 반영)', dept: 'data', agent: 'claude', priority: '높음', autonomy: '확인 후', col: 'todo' },
      { text: '제작 첫 편 기획: SOXL 적립 검증', dept: 'plan', agent: 'muse', priority: '보통', autonomy: '확인 후', col: 'todo' }
    ];
  }

  /* ---------- 말투 ---------- */
  const voice = {
    sec: { hi: '대표님 지시는 제가 알맞은 팀에 바로 나눠 드릴게요.', idle: ['결재 서류 정리 중', '일정 확인 중', '대표님 호출 대기'], busy: '지시 전달 중' },
    muse: { hi: '기획은 결론부터 드릴게요.', idle: ['다음 롱폼 주제 고민', '썸네일 문구 3안', '훅이 약한데…'], busy: '기획안 다듬는 중' },
    gpt: { hi: '다른 각도에서 한 번 더 볼게요.', idle: ['반론 정리 중', '카피 5안 뽑는 중', '제목 A/B 준비'], busy: '교차 검토 중' },
    pickle: { hi: '대본만 주시면 바로 찍어요!', idle: ['렌더링 기다리는 중', '자막 싱크 맞추는 중', '쇼츠 하나 더?'], busy: '편집 중' },
    typecast: { hi: '내레이션 톤부터 맞춰 볼게요.', idle: ['발음 체크 중', '톤 샘플 3개', '아 아 마이크 테스트'], busy: '녹음 중' },
    eleven: { hi: '목소리 더빙은 맡겨 주세요.', idle: ['음성 합성 중', '숨소리 다듬는 중', '영어판도 가능'], busy: '더빙 중' },
    claude: { hi: '숫자는 출처와 기준일까지 확인하겠습니다.', idle: ['정의서 v1.1 기준', '출처 확인 중', '채점표 점검'], busy: '검증 중' },
    bot: { hi: '삐빅. 514종목 스코어 갱신 완료.', idle: ['저점 반전 스캔 중', '구독자 617명 대기', '삐빅'], busy: '스코어 계산 중' },
    gemini: { hi: '자료는 제가 먼저 모아 올게요.', idle: ['실적 자료 수집 중', '리포트 요약 중', '출처 정리'], busy: '조사 중' },
    ant: { hi: '개미시티 주민들이 대표님을 기다려요.', idle: ['개미들 출근 중', '원복 계산기 점검', '버티는 개미'], busy: '맵 업데이트 중' },
    blog: { hi: '블로그와 카페는 제가 챙깁니다.', idle: ['이웃 3,214명 관리', '카페 글 반응 확인', '다음 글 목차'], busy: '글 발행 준비' },
    yt: { hi: '썸네일이 조회수의 반이에요.', idle: ['구독 100 가자', '롱폼 업로드 대기', '댓글 답장 중'], busy: '업로드 준비' },
    ig: { hi: '릴스는 첫 1초 승부입니다.', idle: ['카드뉴스 표지 고민', '해시태그 정리', '스레드 한 줄'], busy: '게시물 준비' }
  };

  /* ---------- 채널 지표 (대표가 직접 갱신, 초기값은 2026-12-12 대표 입력값) ---------- */
  const metrics = [
    { id: 'yt_subs', ch: '유튜브', label: '구독자', value: 60, steps: [100, 300, 1000, 3000, 10000] },
    { id: 'yt_views28', ch: '유튜브', label: '28일 조회', value: 11000, steps: [20000, 50000, 100000] },
    { id: 'ig_followers', ch: '인스타', label: '팔로워', value: 103, steps: [200, 500, 1000, 5000] },
    { id: 'blog_neighbors', ch: '블로그', label: '이웃', value: 3214, steps: [4000, 5000, 10000] },
    { id: 'cafe_avg', ch: '카페', label: '내 글 평균 조회', value: 4600, steps: [5000, 7000, 10000] },
    { id: 'tg_subs', ch: '텔레그램', label: '신호봇 구독자', value: 617, steps: [1000, 2000, 5000] }
  ];
  const metricsAsOf = '2026-12-12';

  // 주간 발행 목표 (전략 v2: 롱폼 2 · 쇼츠 3~4 · 카드뉴스 2)
  const publish = [
    { id: 'long', label: '롱폼', target: 2 },
    { id: 'short', label: '쇼츠', target: 3, stretch: 4 },
    { id: 'card', label: '카드뉴스', target: 2 }
  ];

  const levels = ['1인 창업', '시드', '프리A', '시리즈A', '시리즈B', '시리즈C', '예비 유니콘', '유니콘', '데카콘'];
  const xpRule = { task: 2, report: 5, approve: 20, publish: 10, weekGoal: 50, call: 5, metrics: 5, checkin: 3, routine: 2, routineAll: 10 };

  // 매일 반복하는 인플루언서 루틴 (구독자 성장의 기본기)
  const routine = [
    { id: 'signal', label: '신호봇 오늘 신호 확인' },
    { id: 'post', label: '블로그·카페 글 1편' },
    { id: 'short', label: '쇼츠·릴스 1편' },
    { id: 'reply', label: '댓글·DM 답장' },
    { id: 'call', label: '콜 기록 남기기' }
  ];
  const badges = {
    first_approve: '첫 결재',
    week_goal: '주간 발행 목표 달성',
    calls5: '콜 5건 기록',
    streak7: '7일 연속 출근',
    yt100: '유튜브 구독 100',
    tg1000: '신호봇 구독 1,000'
  };

  function insights() {
    const s = SC.summary;
    const r = SC.repeat;
    const lev = SC.segments.find((x) => x.id === 'type').rows[0];
    const dn = SC.segments.find((x) => x.id === 'direction').rows[1];
    const h = SC.halves;
    return [
      `첫 콜 적중률 ${U.pct(s.hitRate)}, 재언급 콜 ${U.pct(r.hitRate)}. 같은 종목 반복 언급보다 첫 콜에 집중.`,
      `레버리지 콜은 적중률 ${U.pct(lev.hitRate)}인데 평균 ${U.pct(lev.avgReturn, null, true)}. 진입보다 손절선이 먼저.`,
      `하락 콜 ${dn.calls}건, 시장 승률 ${U.pct(dn.winRate)}. 표본이 적으니 더 쌓아서 확인.`,
      `반기 적중률 ${h.map((x) => U.pct(x.hitRate)).join(' → ')}. 최근 구간이 가장 약하다.`,
      '원칙: 저점 기반 상승 전환을 확인하고 들어간다.',
      '원칙: 지지선을 깨면 손절한다. 예외를 만들지 않는다.',
      '원칙: 목표가 대비 할인된 우량 종목만 본다.',
      `시장 대비 승률 ${U.pct(s.marketWinRate)}. 시장보다 잘한 콜이 절반이 안 된다는 뜻.`
    ];
  }

  window.LHQ_CONFIG = { routine, teams, agents, aliases, deptColors, autonomyRule, handoff, baseline, seedTasks, voice, metrics, metricsAsOf, publish, levels, xpRule, badges, insights };
})();
