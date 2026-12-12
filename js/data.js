/*
 * 레버가치 HQ 데이터 파일
 * ------------------------------------------------------------
 * 새로 채점하면 이 파일의 숫자만 바꾸면 됩니다. 다른 파일은 건드리지 않아도 됩니다.
 * - 비율·수익률은 % 단위 숫자입니다. 49.3 = 49.3%
 * - 초과수익(excess)은 %p 단위 숫자입니다. 0.66 = +0.66%p
 * - 값을 모르면 null 로 두면 화면에 '—'로 표시됩니다.
 * - 화면에 찍히는 소수 자릿수는 여기에 적은 자릿수를 따릅니다(3.85 → +3.85%, 0.9 → +0.9%).
 */
window.LHQ_DATA = {
  meta: {
    title: '레버가치 콜장부 성적표',
    definitionVersion: 'v1.1',
    scoredAt: '2026-12-12',
    source: '네이버 블로그 leverage_expert',
    postFrom: '2025-09-17',
    postTo: '2026-12-11',
    priceSource: '야후 파이낸스 일봉 분할조정 종가',
    benchmark: 'QQQ · KOSPI'
  },

  scorecard: {
    funnel: {
      posts: 237,
      nocallPosts: 98,
      callRecords: 474,
      excluded: [
        { label: '재언급', count: 293 },
        { label: '시세없음', count: 3 },
        { label: '티커미확인', count: 3 },
        { label: '조건미발동', count: 2 }
      ],
      mainCalls: 173,
      scored: 160,
      open: 13
    },

    summary: {
      hitRate: 49.3,          // 보합 제외
      hitRateWithFlat: 42.5,  // 보합 포함
      wins: 68,
      losses: 70,
      flats: 22,
      avgDirReturn: 3.85,
      avgExcess: 0.66,
      marketWinRate: 45.9
    },

    // 재언급 콜(집계 제외분)의 참고 성적
    repeat: {
      records: 293,
      scored: 265,
      hitRate: 42.3,
      avgDirReturn: -0.18,
      avgExcess: -1.16,
      marketWinRate: 40.4
    },

    market: {
      since: '2025-09-18',
      items: [
        { name: 'QQQ', ret: 7.6 },
        { name: 'KOSPI', ret: 46.3 }
      ]
    },

    nocall: [
      { label: '교육', count: 26 },
      { label: '봇공지', count: 23 },
      { label: '지수전망', count: 13 },
      { label: '기타', count: 11 },
      { label: '관망', count: 10 },
      { label: '뉴스요약', count: 7 },
      { label: '대량등급표', count: 5 },
      { label: '매매후기', count: 3 }
    ],

    halves: [
      { label: '25 하반기', sub: '9~12월 · 53콜', calls: 53, scored: 53, hitRate: 45.2, avgReturn: 0.9, excess: -1.39, winRate: 37.7 },
      { label: '26 상반기', sub: '89콜', calls: 89, scored: 89, hitRate: 56.9, avgReturn: 9.4, excess: 4.24, winRate: 53.5 },
      { label: '26 하반기', sub: '31콜 · 채점 18', calls: 31, scored: 18, hitRate: 23.5, avgReturn: -14.7, excess: -10.44, winRate: 33.3 }
    ],

    quarters: [
      { label: '25Q3', hitRate: 53.8, avgReturn: 5.0 },
      { label: '25Q4', hitRate: 41.4, avgReturn: -1.1 },
      { label: '26Q1', hitRate: 67.5, avgReturn: 21.3 },
      { label: '26Q2', hitRate: 46.2, avgReturn: -2.3 },
      { label: '26Q3', hitRate: 23.5, avgReturn: -14.7 },
      { label: '26Q4', sub: '11콜', calls: 11, hitRate: null, avgReturn: null, note: '진행중' }
    ],

    segments: [
      {
        id: 'confidence',
        title: '확신도별',
        rows: [
          { label: '강', calls: 19, hitRate: 58.8, avgReturn: 11.3 },
          { label: '보통', calls: 126, hitRate: 48.0, avgReturn: 2.8 },
          { label: '약', calls: 28, hitRate: 47.6, avgReturn: 3.0 }
        ]
      },
      {
        id: 'type',
        title: '레버리지 vs 일반주',
        rows: [
          { label: '레버리지', sub: '2x·3x', calls: 18, scored: 17, hitRate: 50.0, avgReturn: -4.4, excess: -5.14 },
          { label: '일반주', calls: 155, scored: 143, hitRate: 49.2, avgReturn: 4.8, excess: 1.36 }
        ]
      },
      {
        id: 'direction',
        title: '방향별',
        rows: [
          { label: '상승', calls: 156, hitRate: 49.2, avgReturn: 3.7 },
          { label: '하락', calls: 17, hitRate: 50.0, avgReturn: 5.6, excess: 12.6, winRate: 82.4 }
        ]
      }
    ],

    // 종목별 성적. calls(콜 수)는 stats_all.json의 메인 콜 집계값(2026-12-12).
    // scored(채점 건수)는 진행중이 있어 calls보다 작다. single: TOP은 최고 단건, WORST는 최악 단건.
    stocks: [
      { ticker: 'AMD', group: 'TOP', calls: 4, scored: 3, hitRate: 100, avgReturn: 65.6, single: 185.6 },
      { ticker: 'MU', group: 'TOP', calls: 5, scored: 4, hitRate: 75, avgReturn: 39.7, single: 125.9 },
      { ticker: 'MRVL', group: 'TOP', calls: 3, scored: 3, hitRate: 66.7, avgReturn: 23.5, single: 85.3 },
      { ticker: 'ANET', group: 'TOP', calls: 3, scored: 3, hitRate: 66.7, avgReturn: 17.6, single: null },
      { ticker: 'FIX', group: 'TOP', calls: 4, scored: 3, hitRate: 66.7, avgReturn: 15.9, single: null },
      { ticker: 'AMZN', group: 'TOP', calls: 5, scored: 5, hitRate: 66.7, avgReturn: 3.0, single: null },
      { ticker: 'PLTR', group: 'WORST', calls: 3, scored: 3, hitRate: 0, avgReturn: -8.5, single: null },
      { ticker: 'ORCL', group: 'WORST', calls: 3, scored: 3, hitRate: 0, avgReturn: -10.9, single: null },
      { ticker: 'CRDO', group: 'WORST', calls: 3, scored: 3, hitRate: 33.3, avgReturn: -18.9, single: null },
      { ticker: 'SNDK', group: 'WORST', calls: 3, scored: 3, hitRate: 33.3, avgReturn: -20.7, single: -53.0 }
    ],

    bestCalls: [
      { ticker: 'AMD', date: '2026-03-31', ret: 185.6 },
      { ticker: 'MU', date: '2026-03-18', ret: 125.9 },
      { ticker: 'CIEN', date: '2026-01-18', ret: 108.6 },
      { ticker: 'LLYX', date: '2025-09-19', ret: 91.1 },
      { ticker: 'MRVL', date: '2026-01-18', ret: 85.3 }
    ],

    worstCalls: [
      { ticker: 'MSTU', date: '2025-09-27', ret: -81.7 },
      { ticker: 'ORCX', date: '2026-05-29', ret: -60.8 },
      { ticker: 'KORU', date: '2026-05-13', ret: -54.5 },
      { ticker: 'SNDK', date: '2026-08-24', ret: -53.0 },
      { ticker: 'SPCH', date: '2026-06-15', ret: -52.9 }
    ]
  },

  // 운영판 기본 구성. 상태·지시·보고 기록은 브라우저 저장소에 따로 저장됩니다.
  hq: {
    ceo: { name: '민석', title: '대표 · 최종 승인' },
    metricsAsOf: '2026-12-12',
    departments: [
      {
        id: 'plan',
        name: '기획팀',
        role: '주제 선정, 전략 문서, 콘텐츠 기획안 작성',
        status: '대기',
        members: [
          { name: '뮤즈', short: '뮤즈', note: '메타 웹 에이전트 · 콘텐츠 기획' },
          { name: '전략', short: '전략', note: '포지셔닝 · 로드맵 · 우선순위' }
        ]
      },
      {
        id: 'make',
        name: '제작팀',
        role: '대본·영상·카드뉴스 제작과 숫자 검증',
        status: '대기',
        members: [
          { name: '클로드', short: '클로드', note: '설계 · 검증 · 채점' },
          { name: 'GPT', short: 'GPT', note: '교차 검토 · 카피' },
          { name: '피클맨', short: '피클맨', note: '릴스 · 영상 제작' }
        ]
      },
      {
        id: 'data',
        name: '데이터·봇팀',
        role: '신호봇 스코어 운영, 콜장부 채점 데이터, 개미시티 운영',
        status: '가동',
        members: [
          { name: '@lever_stock_bot', short: '신호봇', note: '514종목 스코어 · 구독 617', url: 'https://t.me/lever_stock_bot' },
          { name: '개미시티', short: '개미시티', note: '3D 웹게임', url: 'https://levergachi.github.io/min/' }
        ]
      },
      {
        id: 'channel',
        name: '채널팀',
        role: '업로드, 댓글·반응 관리, 채널 지표 기록',
        status: '대기',
        members: [
          { name: '유튜브 @lega_value', short: '유튜브', note: '구독 60 · 28일 조회 11,000', url: 'https://www.youtube.com/@lega_value' },
          { name: '인스타 @lega_value', short: '인스타', note: '팔로워 103 · 게시물 43', url: 'https://www.instagram.com/lega_value/' },
          { name: '네이버 블로그 leverage_expert', short: '블로그', note: '글 237 · 이웃 3,214', url: 'https://blog.naver.com/leverage_expert' }
        ]
      }
    ]
  }
};
