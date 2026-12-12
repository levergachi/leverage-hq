/*
 * 레버가치 HQ 기준값 · 예시 세계
 * ------------------------------------------------------------
 * - channels: SNS 지표 시작값(2026-12-12 대표 입력). 이후에는 앱의 성장 → 수치 갱신, 또는 시트 metrics 탭.
 * - formats: 콘텐츠 포맷과 주간 목표(전략 v2: 롱폼 2 · 쇼츠 3~4 · 카드뉴스 2). null = 목표 없이 건수만.
 * - sample: 처음 열면 보이는 예시 세계(분 단위 '몇 분 전'). 모두 "예시" 표시, 설정에서 한 번에 지움.
 *   예시 숫자(조회수 등)는 화면 동작을 보여 주기 위한 가상의 값입니다.
 */
window.LHQ_DATA = {
  meta: { asOf: '2026-12-12', source: '대표 직접 입력 (각 앱 통계 화면)' },

  channels: [
    { id: 'yt_subs', ch: '유튜브', label: '구독자', unit: '명', kind: 'reach', value: 60, goals: [100, 300, 1000, 3000, 10000] },
    { id: 'yt_views28', ch: '유튜브', label: '28일 조회수', unit: '회', kind: 'view', value: 11000, goals: [20000, 50000, 100000, 300000] },
    { id: 'ig_followers', ch: '인스타', label: '팔로워', unit: '명', kind: 'reach', value: 103, goals: [200, 500, 1000, 5000] },
    { id: 'blog_neighbors', ch: '블로그', label: '이웃', unit: '명', kind: 'reach', value: 3214, goals: [4000, 5000, 10000] },
    { id: 'cafe_avg', ch: '카페', label: '글 평균 조회수', unit: '회', kind: 'view', value: 4600, goals: [5000, 7000, 10000] },
    { id: 'tg_subs', ch: '텔레그램', label: '신호봇 구독자', unit: '명', kind: 'reach', value: 617, goals: [1000, 2000, 5000] }
  ],

  formats: [
    { id: 'long', label: '롱폼', video: true, week: 2, ch: '유튜브' },
    { id: 'short', label: '쇼츠', video: true, week: 3, ch: '유튜브' },
    { id: 'reels', label: '릴스', video: true, week: null, ch: '인스타' },
    { id: 'blog', label: '블로그', video: false, week: null, ch: '블로그·카페' },
    { id: 'card', label: '카드뉴스', video: false, week: 2, ch: '인스타' }
  ],

  // 예시 세계: m = 몇 분 전
  sample: {
    cycle: 12,
    items: [
      { code: 'C-001', title: '엔비디아 실적 1분 요약', topic: '실적 시즌 1분 요약', format: 'short', origin: 'auto', stage: 'learn', status: 'done', m: 1560, made: 1500, pub: 1440, done: 120, perf: { views: 4200, likes: 310, comments: 42, saves: 88 } },
      { code: 'C-002', title: '테슬라 실적 1분 요약', topic: '실적 시즌 1분 요약', format: 'short', origin: 'auto', stage: 'learn', status: 'done', m: 1400, made: 1300, pub: 1260, done: 110, perf: { views: 3100, likes: 190, comments: 20, saves: 40 } },
      { code: 'C-003', title: '레버리지 ETF 원복 계산법', topic: '레버리지 원복 계산', format: 'reels', origin: 'auto', stage: 'learn', status: 'done', m: 1700, made: 1650, pub: 1600, done: 100, perf: { views: 6800, likes: 520, comments: 95, saves: 310 } },
      { code: 'C-004', title: '개미 심리 밈 카드뉴스', topic: '개미 심리 밈', format: 'card', origin: 'auto', stage: 'learn', status: 'done', m: 1500, made: 1450, pub: 1380, done: 95, perf: { views: 900, likes: 30, comments: 2, saves: 5 } },
      { code: 'C-005', title: '원복 계산 2편: 댓글 질문 답변', topic: '레버리지 원복 계산', format: 'reels', origin: 'boost', parent: 'C-003', stage: 'check', status: 'work', m: 90, made: 20, signal: 'S-2',
        checks: [{ by: 'gpt', kind: '지적', m: 8, text: '"원금 회복까지 필요한 상승률" 표에 계산식 한 줄 필요' }, { by: 'claude', kind: '보완', m: 3, text: '계산식 추가, 숫자 4개 재계산 확인' }] },
      { code: 'C-006', title: '3배 레버리지의 진실 (롱폼)', topic: '레버리지 원복 계산', format: 'long', origin: 'boost', parent: 'C-003', stage: 'publish', status: 'wait', m: 300, made: 70,
        checks: [{ by: 'claude', kind: '확인', m: 60, text: '숫자·출처 확인 완료' }], leads: [{ by: 'pickle', m: 50 }, { by: 'muse', m: 45 }] },
      { code: 'C-007', title: '이번 주 반도체 일정 정리', topic: '주간 일정', format: 'blog', origin: 'auto', stage: 'make', status: 'work', m: 130 },
      { code: 'C-008', title: 'AI 대장주 무조건 오른다? 팩트체크', topic: 'AI 대장주', format: 'short', origin: 'auto', stage: 'plan', status: 'work', m: 40, signal: 'S-3' },
      { code: 'C-009', title: '실적 시즌 1분 요약: 마이크론', topic: '실적 시즌 1분 요약', format: 'short', origin: 'boost', parent: 'C-001', stage: 'make', status: 'work', m: 60, signal: 'S-1' }
    ],
    signals: [
      { code: 'S-1', m: 75, source: '유튜브 트렌드', score: 82, text: '실적 발표 시즌, "1분 요약" 형식 쇼츠 조회 상승', used: 'C-009' },
      { code: 'S-2', m: 95, source: '댓글', score: 91, text: '댓글 질문 급증: "원복까지 몇 % 올라야 하나요?"', used: 'C-005' },
      { code: 'S-3', m: 45, source: '검색어', score: 70, text: '검색어 상승: "AI 대장주 전망"', used: 'C-008' },
      { code: 'S-4', m: 12, source: '신호봇', score: 64, text: '신호봇: 반도체 저점 반전 신호 3종목', used: null },
      { code: 'S-5', m: 12, source: '경쟁 채널', score: 58, text: '경쟁 채널: "3배 레버리지 위험" 영상 반응 증가', used: null }
    ],
    runs: [
      { m: 3, trigger: '정기 실행', stage: 'check', actor: 'claude', result: '성공', item: 'C-005', summary: 'C-005 숫자·계산식 교차검증, GPT 지적 1건 반영' },
      { m: 8, trigger: '정기 실행', stage: 'check', actor: 'gpt', result: '성공', item: 'C-005', summary: 'C-005 원고 검토, 계산식 누락 지적' },
      { m: 12, trigger: '정기 스캔', stage: 'scan', actor: 'gemini', result: '성공', summary: '트렌드·댓글·신호봇 스캔: 새 신호 2건 (64·58점)' },
      { m: 20, trigger: '정기 실행', stage: 'make', actor: 'pickle', result: '성공', item: 'C-005', summary: 'C-005 릴스 초안 40초 렌더 완료' },
      { m: 40, trigger: '정기 실행', stage: 'plan', actor: 'muse', result: '성공', item: 'C-008', summary: '신호 S-3으로 C-008 기획 (쇼츠)' },
      { m: 45, trigger: '정책 점검', stage: 'check', actor: 'claude', result: '보류', item: 'C-008', summary: 'C-008 제목에 "무조건" 포함 → 대표 확인 요청' },
      { m: 60, trigger: '성장 엔진', stage: 'plan', actor: 'muse', result: '성공', item: 'C-009', summary: '실적 1분 요약 후속 C-009 자동 기획' },
      { m: 70, trigger: '정기 실행', stage: 'make', actor: 'pickle', result: '성공', item: 'C-006', summary: 'C-006 롱폼 편집본 완성 (12분)' },
      { m: 90, trigger: '성장 엔진', stage: 'learn', actor: 'claude', result: '성공', item: 'C-003', summary: '레버리지 원복 계산 반응 점수 1위 → 후속 2건(C-005·C-006) 자동 확대' },
      { m: 95, trigger: '자체 개선', stage: 'learn', actor: 'pickle', result: '성공', item: 'C-004', summary: '카드뉴스 반응 낮음 → 표지 문구를 질문형으로 바꾸는 개선 적용' },
      { m: 100, trigger: '정기 실행', stage: 'learn', actor: 'claude', result: '성공', item: 'C-003', summary: 'C-003 성과 측정: 조회 6,800 · 저장 310' },
      { m: 130, trigger: '정기 실행', stage: 'make', actor: 'pickle', result: '성공', item: 'C-007', summary: 'C-007 블로그 초안 작성 시작' },
      { m: 200, trigger: '실패 재시도', stage: 'publish', actor: 'ig', result: '성공', item: 'C-004', summary: '인스타 예약 발행 실패 → 즉시 발행으로 재시도 성공' },
      { m: 210, trigger: '정기 실행', stage: 'publish', actor: 'ig', result: '실패', item: 'C-004', summary: '인스타 예약 발행 실패 (예약 시간 초과)' }
    ],
    improvements: [
      { code: 'I-1', m: 300, by: 'muse', problem: '쇼츠 첫 3초 이탈이 많음', action: '첫 1초 훅 템플릿 3종으로 교체', status: '적용 중' },
      { code: 'I-2', m: 95, by: 'pickle', problem: '카드뉴스 반응 점수 낮음 (C-004)', action: '표지 문구를 질문형으로 바꿈', status: '적용 중' },
      { code: 'I-3', m: 200, by: 'ig', problem: '인스타 예약 발행 실패', action: '예약 대신 즉시 발행 + 실패 시 1회 재시도', status: '완료' }
    ]
  }
};
