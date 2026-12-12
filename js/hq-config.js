/*
 * 레버가치 HQ 회사 설정: 조직(사장 → 비서 → 팀 → 팀장·팀원), 캐릭터 외형, 말투,
 * 자율 순환 루프, 에스컬레이션 종류, 자동 운영 규칙, 지시서 양식, 성장 규칙.
 * 숫자 기준값(SNS 지표·포맷 목표)과 예시 세계는 data.js에 있다.
 */
(function () {
  'use strict';
  const D = window.LHQ_DATA;

  /* ---------- 팀 ---------- */
  // kw: 비서가 명령을 어느 팀에 보낼지 판단할 때 쓰는 단어
  const teams = [
    {
      id: 'plan', name: '전략기획팀', short: '기획', color: '#a78bfa', lead: 'muse', status: '가동',
      role: '포지셔닝, 콘텐츠 주제·시리즈 기획, 전략 문서, 카피',
      kw: /기획|전략|주제|아이디어|포지셔닝|콘셉트|컨셉|시리즈|로드맵|방향성|계획서|카피|훅|제목|트렌드/g
    },
    {
      id: 'make', name: '콘텐츠제작팀', short: '제작', color: '#fb923c', lead: 'pickle', status: '대기',
      role: '롱폼·쇼츠·릴스 영상, AI 성우 내레이션, 카드뉴스 디자인',
      kw: /제작|영상|쇼츠|릴스|편집|대본|자막|성우|내레이션|더빙|목소리|카드\s*뉴스|썸네일|렌더|촬영|디자인|롱폼/g
    },
    {
      id: 'data', name: '주식데이터팀', short: '데이터', color: '#2dd4bf', lead: 'claude', status: '가동',
      role: '종목 분석·팩트체크, 신호봇 스코어, 개미시티, 숫자 검증',
      kw: /종목|주가|실적|차트|데이터|백테스트|스코어|수익률|검증|분석|리서치|조사|팩트|시세|레버리지|ETF|목표가|손절|숫자|\b[A-Z]{2,5}\b/g
    },
    {
      id: 'sns', name: 'SNS채널팀', short: 'SNS', color: '#f472b6', lead: 'blog', status: '대기',
      role: '블로그·카페·유튜브·인스타·스레드 발행, 댓글·구독자 관리',
      kw: /업로드|게시|올려|발행|댓글|구독|팔로워|이웃|해시태그|채널|블로그|카페|유튜브|인스타|스레드|공지|반응|조회수/g
    }
  ];
  const deptColors = {};
  teams.forEach((t) => { deptColors[t.id] = t.color; });
  const leadIds = teams.map((t) => t.lead);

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

    { id: 'claude', name: '클로드', title: '주식데이터팀장 · 분석·검증', dept: 'data', lead: true,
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

  /* ---------- 자율 순환 루프 ----------
   * 회사 전체는 6칸을 계속 돈다. 콘텐츠 건(item)은 기획 → 제작 → 검증 → 발행 → 학습(성과 측정)을 지난다.
   */
  const loop = [
    { id: 'scan', n: 1, name: '스캔', long: '트렌드·반응 스캔', who: ['gemini', 'gpt', 'bot'], desc: '유튜브 트렌드·댓글·검색어·신호봇에서 신호를 찾습니다' },
    { id: 'plan', n: 2, name: '기획', long: '자체 주제 기획', who: ['muse', 'gpt'], desc: '점수 높은 신호로 주제·포맷·훅을 정합니다' },
    { id: 'make', n: 3, name: '제작', long: '제작', who: ['pickle', 'typecast', 'eleven'], desc: '영상·카드뉴스·글을 만듭니다' },
    { id: 'check', n: 4, name: '검증', long: '교차검증·팀장 확인', who: ['claude', 'gpt'], desc: '숫자·출처·정책 문구를 서로 확인하고 팀장 2명이 승인합니다' },
    { id: 'publish', n: 5, name: '발행', long: '발행', who: ['blog', 'yt', 'ig'], desc: '채널에 올립니다 (롱폼은 기본으로 대표 승인)' },
    { id: 'learn', n: 6, name: '학습·확대', long: '성과 학습·확대', who: ['claude', 'muse'], desc: '반응을 재고, 잘 되는 건 후속편으로 밀고, 문제는 스스로 고칩니다' }
  ];
  const itemStages = ['plan', 'make', 'check', 'publish', 'learn'];
  const checkKinds = ['지적', '보완', '확인'];
  const triggers = ['정기 스캔', '정기 실행', '반응 급등', '성장 엔진', '대표 지시', '실패 재시도', '자체 개선', '정책 점검'];
  const results = ['성공', '실패', '보류', '건너뜀'];
  const origins = { auto: '자율', boost: '성장 엔진', ceo: '대표 지시', sheet: '시트' };

  // 에스컬레이션: 진짜 문제이거나 대표 결정이 꼭 필요한 것만
  const escKinds = {
    fail: { label: '발행 실패', color: '#e5303f' },
    delay: { label: '일정 지연', color: '#d97706' },
    drop: { label: '성과 급락', color: '#2563eb' },
    risk: { label: '정책 위험', color: '#b91c1c' },
    decide: { label: '대표 결정', color: '#7c3aed' },
    stall: { label: '자동 가동 멈춤', color: '#475569' }
  };

  // 자동 운영 규칙 (설정에서 바꿈, 시트 control 탭으로 피클맨에게 전달)
  const policyDefault = {
    autoPublish: ['short', 'reels', 'blog', 'card'],   // 롱폼은 대표 승인 후 발행
    dropPct: 30,          // 채널 지표가 이전 기록보다 30% 넘게 떨어지면
    lowScore: 25,         // 반응 점수가 25점 미만이면
    delayHours: 24,       // 한 단계에 24시간 넘게 머물면
    intervalMin: 60,      // 피클맨 스케줄러 실행 간격 (분)
    riskWords: ['무조건', '수익 보장', '원금 보장', '확정 수익', '몰빵', '리딩방', '100% 오른', '급등 확정', '지금 사라', '매수 추천']
  };

  // 명령 문장 → 포맷
  function formatOf(text) {
    const t = String(text || '');
    if (/롱폼|긴\s*영상|본편/.test(t)) return 'long';
    if (/릴스/.test(t)) return 'reels';
    if (/카드\s*뉴스/.test(t)) return 'card';
    if (/블로그|카페|글\s/.test(t)) return 'blog';
    return 'short';
  }

  // 단계별 기본 담당
  function ownersFor(stage, item) {
    const fmt = item && item.format;
    if (stage === 'plan') return ['muse', 'gpt'];
    if (stage === 'make') return fmt === 'blog' ? ['blog', 'gpt'] : fmt === 'card' ? ['pickle', 'muse'] : ['pickle', 'typecast'];
    if (stage === 'check') return ['claude', 'gpt'];
    if (stage === 'publish') return fmt === 'blog' ? ['blog'] : fmt === 'long' || fmt === 'short' ? ['yt'] : ['ig'];
    return ['claude', 'muse'];
  }

  // 성장 엔진: 잘 된 주제의 후속편 제목 틀
  const boostTemplates = [
    (t) => `${t} — 댓글 질문 답변편`,
    (t) => `${t} — 실전 사례편`,
    (t) => `${t} — 쇼츠 3부작 압축판`,
    (t) => `${t} — 반대 시나리오편`
  ];

  /* ---------- 지시서 ---------- */
  function handoff(item, toNames, stageName, baseline) {
    return [
      `[레버가치 HQ 지시서] ${item.code} · ${stageName}`,
      '보낸 사람: 레가 대표 (비서실장 레비 전달)',
      `받는 사람: ${toNames}`,
      `건: ${item.title} (${item.topic} · ${item.formatLabel})`,
      item.command ? `원래 명령: ${item.command}` : '',
      `우리 채널 현재 숫자: ${baseline}`,
      '숫자는 출처·기준일이 확인된 값만 씁니다. "무조건·수익 보장" 같은 표현은 쓰지 않습니다.',
      `결과는 구글 시트 runs 탭(실행 기록)과 pipeline 탭의 item_id ${item.code} 행에 남겨 주세요.`
    ].filter(Boolean).join('\n');
  }

  /* ---------- 말투 ---------- */
  const voice = {
    sec: { hi: '대표님 지시는 제가 알맞은 팀에 바로 나눠 드릴게요.', idle: ['결재 서류 정리 중', '일정 확인 중', '대표님 호출 대기'], busy: '지시 전달 중' },
    muse: { hi: '기획은 결론부터 드릴게요.', idle: ['다음 롱폼 주제 고민', '썸네일 문구 3안', '훅이 약한데…'], busy: '기획안 다듬는 중' },
    gpt: { hi: '다른 각도에서 한 번 더 볼게요.', idle: ['반론 정리 중', '카피 5안 뽑는 중', '제목 A/B 준비'], busy: '교차 검토 중' },
    pickle: { hi: '대본만 주시면 바로 찍어요!', idle: ['렌더링 기다리는 중', '자막 싱크 맞추는 중', '쇼츠 하나 더?'], busy: '편집 중' },
    typecast: { hi: '내레이션 톤부터 맞춰 볼게요.', idle: ['발음 체크 중', '톤 샘플 3개', '아 아 마이크 테스트'], busy: '녹음 중' },
    eleven: { hi: '목소리 더빙은 맡겨 주세요.', idle: ['음성 합성 중', '숨소리 다듬는 중', '영어판도 가능'], busy: '더빙 중' },
    claude: { hi: '숫자는 출처와 기준일까지 확인하겠습니다.', idle: ['출처 확인 중', '팩트체크 중', '숫자 다시 보기'], busy: '검증 중' },
    bot: { hi: '삐빅. 514종목 스코어 갱신 완료.', idle: ['저점 반전 스캔 중', '구독자 대기 중', '삐빅'], busy: '스코어 계산 중' },
    gemini: { hi: '자료는 제가 먼저 모아 올게요.', idle: ['자료 수집 중', '리포트 요약 중', '출처 정리'], busy: '조사 중' },
    ant: { hi: '개미시티 주민들이 대표님을 기다려요.', idle: ['개미들 출근 중', '원복 계산기 점검', '버티는 개미'], busy: '맵 업데이트 중' },
    blog: { hi: '블로그와 카페는 제가 챙깁니다.', idle: ['이웃 관리 중', '카페 글 반응 확인', '다음 글 목차'], busy: '글 발행 준비' },
    yt: { hi: '썸네일이 조회수의 반이에요.', idle: ['구독 100 가자', '롱폼 업로드 대기', '댓글 답장 중'], busy: '업로드 준비' },
    ig: { hi: '릴스는 첫 1초 승부입니다.', idle: ['카드뉴스 표지 고민', '해시태그 정리', '스레드 한 줄'], busy: '게시물 준비' }
  };

  /* ---------- 성장 규칙 ---------- */
  const levels = ['1인 창업', '시드', '프리A', '시리즈A', '시리즈B', '시리즈C', '예비 유니콘', '유니콘', '데카콘'];
  const xpRule = { item: 2, step: 2, publish: 10, decide: 10, boost: 5, weekGoal: 50, metrics: 5, checkin: 3, routine: 2, routineAll: 10 };

  // 대표가 매일 하는 최소 루틴 (나머지는 회사가 알아서)
  const routine = [
    { id: 'esc', label: '결정 대기 확인 (OK·보류)' },
    { id: 'comment', label: '댓글·DM 직접 답장 5개' },
    { id: 'idea', label: '콘텐츠 아이디어 1개 메모' },
    { id: 'signal', label: '신호봇 오늘 신호 확인' },
    { id: 'metrics', label: '채널 숫자 훑어보기' }
  ];
  const badges = {
    first_decide: '첫 결정',
    first_boost: '첫 성장 엔진 확대',
    week_goal: '주간 발행 목표 달성',
    pub10: '자율 발행 10건',
    streak7: '7일 연속 출근',
    yt100: '유튜브 구독 100',
    tg1000: '신호봇 구독 1,000'
  };

  window.LHQ_CONFIG = {
    teams, agents, aliases, deptColors, leadIds,
    loop, itemStages, checkKinds, triggers, results, origins, escKinds, policyDefault, formatOf, ownersFor, boostTemplates, handoff,
    voice, channels: D.channels, formats: D.formats, asOf: D.meta.asOf, sample: D.sample,
    levels, xpRule, routine, badges
  };
})();
