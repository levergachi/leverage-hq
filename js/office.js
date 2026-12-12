/*
 * 픽셀 가상 오피스 (HTML5 Canvas, 외부 이미지 없음)
 * - 논리 해상도 192x112 픽셀을 기기 픽셀 정수배로 키워 선명하게 그린다(devicePixelRatio 대응).
 * - 바닥·벽·가구는 낮/밤 두 장을 미리 그려 두고, 매 프레임엔 캐릭터·모니터·조명만 그린다.
 * - 12fps로 돌고, 탭이 백그라운드거나 화면 밖이면 멈춘다(배터리 절약).
 */
(function () {
  'use strict';
  const CFG = window.LHQ_CONFIG;
  const D = window.LHQ_DATA;
  const U = window.LHQUI;

  const W = 192;
  const H = 112;
  const HALL_Y = 53;
  const FPS = 12;
  const SPEED = 24; // 논리 픽셀/초

  const ZONES = [
    { id: 'ceo', name: '대표실·비서실', short: '대표실', x: 0, y: 10, w: 38, h: 38, door: 19, top: true, f: ['#e3c89f', '#dcc094'] },
    { id: 'plan', name: '전략기획팀', short: '기획팀', x: 38, y: 10, w: 46, h: 38, door: 61, top: true, dept: 'plan', f: ['#e9e4f6', '#e2dcf2'] },
    { id: 'make', name: '콘텐츠제작팀', short: '제작팀', x: 84, y: 10, w: 64, h: 38, door: 116, top: true, dept: 'make', f: ['#f3e8da', '#ede0cf'] },
    { id: 'data', name: '주식데이터팀', short: '데이터팀', x: 148, y: 10, w: 44, h: 38, door: 165, top: true, dept: 'data', f: ['#dcf1ec', '#d3ebe5'] },
    { id: 'sns', name: 'SNS채널팀 방송국', short: 'SNS팀', x: 0, y: 58, w: 58, h: 54, door: 29, top: false, dept: 'sns', f: ['#f6e2e7', '#f0d9df'] },
    { id: 'meet', name: '중앙 회의실', short: '회의실', x: 58, y: 58, w: 76, h: 54, door: 96, top: false, f: ['#e3e9f1', '#dbe3ec'] },
    { id: 'cafe', name: '휴게·커피존', short: '커피존', x: 134, y: 58, w: 58, h: 54, door: 150, top: false, f: ['#ecd9b8', '#e5d0ac'] }
  ];

  const SEATS = {
    ceo: [13, 41], sec: [30, 42],
    muse: [53, 41], gpt: [73, 41],
    pickle: [95, 41], typecast: [113, 41], eleven: [131, 41],
    claude: [157, 41], bot: [170, 45], gemini: [183, 45], ant: [178, 91],
    blog: [12, 92], yt: [29, 92], ig: [45, 92]
  };
  const MEET_SEATS = [[70, 96], [122, 96], [78, 84], [86, 84], [94, 84], [102, 84], [110, 84], [78, 108], [86, 108], [94, 108], [102, 108], [110, 108], [70, 107], [122, 107]];
  const WANDER = [[146, 78], [160, 86], [176, 76], [152, 102], [172, 100], [186, 90], [24, 53], [72, 53], [112, 53], [140, 53]];

  // 책상과 모니터 위치 (모니터 화면 색은 매 프레임 상태에 따라 바뀐다)
  const DESKS = [
    { x: 4, y: 23, w: 18, dept: 'ceo' }, { x: 25, y: 24, w: 11, dept: 'sec' },
    { x: 46, y: 24, w: 14, dept: 'plan' }, { x: 66, y: 24, w: 14, dept: 'plan' },
    { x: 88, y: 24, w: 14, dept: 'make' }, { x: 106, y: 24, w: 14, dept: 'make' }, { x: 124, y: 24, w: 14, dept: 'make' },
    { x: 150, y: 24, w: 14, dept: 'data' },
    { x: 5, y: 74, w: 20, dept: 'sns' }, { x: 30, y: 74, w: 18, dept: 'sns' }
  ];
  const MONITORS = DESKS.map((d) => ({ x: d.x + Math.floor(d.w / 2) - 3, y: d.y - 4, dept: d.dept }));
  const LAMPS = DESKS.map((d) => ({ x: d.x + d.w - 2, y: d.y - 3 })).concat([{ x: 96, y: 80 }, { x: 160, y: 70 }, { x: 30, y: 100 }]);
  const RACKS = [{ x: 172, y: 12 }, { x: 181, y: 12 }];

  /* ---------- 픽셀 도구 ---------- */
  function px(c, x, y, w, h, col) { c.fillStyle = col; c.fillRect(x, y, w, h); }
  function mapDraw(c, rows, pal, ox, oy) {
    rows.forEach((row, y) => {
      for (let x = 0; x < row.length; x++) {
        const col = pal[row[x]];
        if (col) px(c, ox + x, oy + y, 1, 1, col);
      }
    });
  }
  function offscreen(w, h) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const x = c.getContext('2d');
    x.imageSmoothingEnabled = false;
    return [c, x];
  }

  /* ---------- 캐릭터 스프라이트 (12x14 문자맵, 14x18 캔버스) ---------- */
  const HUMAN = [
    '...HHHHHH...',
    '..HHHHHHHh..',
    '..HSSSSSSh..',
    '..SSKSSKSs..',
    '..SSSMMSSs..',
    '...SSSSSs...',
    '..TTTTTTTt..',
    '.TTTTTTTTTt.',
    '.ATTTTTTTtA.',
    '.ATTTTTTTtA.',
    '..TTTTTTTt..',
    '...PP..Pp...',
    '...PP..Pp...',
    '...BB..BB...'
  ];
  const LEGS_WALK = ['..PP....Pp..', '..PP....Pp..', '..BB....BB..'];
  const ARMS_TYPE = ['.TTTTTTTTTt.', 'ATTTTTTTTTtA'];

  const PICKLE = [
    '....GGGG....',
    '...GGgGGG...',
    '..GGGGGGgG..',
    '..GKGGGGKG..',
    '..GGGMMGGG..',
    '..GDDDDDDG..',
    '..GGDGGDGG..',
    '..GGDGGDGG..',
    '..GGDGGDGG..',
    '..GDDDDDDG..',
    '..GgGGGGGd..',
    '...GGGGgd...',
    '...GG..Gd...',
    '...BB..BB...'
  ];
  const ROBOT = [
    '.....Y......',
    '.....N......',
    '..MMMMMMMm..',
    '..MCCMMCCm..',
    '..MMMMMMMm..',
    '..MMRRRRMm..',
    '...MMMMMm...',
    '.MMWWWWWWMm.',
    '.MWWWWWWLWm.',
    '.MWLWWWLWWm.',
    '.MWWLWLWWWm.',
    '..MM....Mm..',
    '..MM....Mm..',
    '..DD....DD..'
  ];
  const ANT = [
    '............',
    '..A......A..',
    '...A....A...',
    '....OOOO....',
    '...OKOOKO...',
    '....OOOO....',
    '..L..OO..L..',
    '...LLOOLL...',
    '..L..OO..L..',
    '...OOOOOO...',
    '..OOoOOOOd..',
    '..OOOOOOod..',
    '...OOOOOd...',
    '..L......L..'
  ];

  function shade(hex, f) {
    const n = parseInt(hex.slice(1), 16);
    const ch = (v) => Math.max(0, Math.min(255, Math.round(v * f)));
    return `rgb(${ch((n >> 16) & 255)},${ch((n >> 8) & 255)},${ch(n & 255)})`;
  }

  // 투명 픽셀 중 캐릭터와 맞닿은 곳에 어두운 외곽선을 그린다
  function outline(c) {
    const w = c.width;
    const h = c.height;
    const ctx = c.getContext('2d');
    const img = ctx.getImageData(0, 0, w, h);
    const d = img.data;
    const a = (x, y) => (x >= 0 && y >= 0 && x < w && y < h ? d[(y * w + x) * 4 + 3] : 0);
    const add = [];
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (!a(x, y) && (a(x - 1, y) > 100 || a(x + 1, y) > 100 || a(x, y - 1) > 100 || a(x, y + 1) > 100)) add.push(y * w + x);
      }
    }
    add.forEach((i) => { d[i * 4] = 7; d[i * 4 + 1] = 9; d[i * 4 + 2] = 13; d[i * 4 + 3] = 235; });
    ctx.putImageData(img, 0, 0);
  }

  // 머리 모양·안경·소품·팀장 배지
  function decorate(c, L) {
    const p = (x, y, col) => px(c, 1 + x, 4 + y, 1, 1, col);
    const H = L.hair || '#222222';
    const Hs = shade(H, 0.7);
    const hat = L.hat || '#dc2626';
    if (L.style === 'long') [3, 4, 5, 6].forEach((y) => { p(2, y, H); p(9, y, Hs); });
    if (L.style === 'bun') { p(5, -2, H); p(6, -2, Hs); [4, 5, 6, 7].forEach((x) => p(x, -1, x > 5 ? Hs : H)); }
    if (L.style === 'spiky') { [3, 5, 7, 8].forEach((x) => p(x, -1, H)); p(4, -2, H); p(7, -2, Hs); }
    if (L.style === 'cap') {
      for (let x = 3; x <= 8; x++) p(x, 0, hat);
      for (let x = 2; x <= 9; x++) p(x, 1, x === 9 ? shade(hat, 0.7) : hat);
      for (let x = 7; x <= 10; x++) p(x, 2, shade(hat, 0.75));
    }
    if (L.style === 'beanie') {
      for (let x = 4; x <= 7; x++) p(x, -1, hat);
      for (let x = 3; x <= 8; x++) p(x, 0, hat);
      for (let x = 2; x <= 9; x++) p(x, 1, shade(hat, 1.25));
      p(5, -2, '#f8fafc'); p(6, -2, '#e2e8f0');
    }
    if (L.glasses) { p(3, 3, '#1f2937'); p(5, 3, '#1f2937'); p(6, 3, '#1f2937'); p(8, 3, '#1f2937'); }
    (L.acc || []).forEach((acc) => {
      if (acc === 'crown') {
        [4, 6, 8].forEach((x) => p(x, -3, '#f5c542'));
        for (let x = 3; x <= 8; x++) p(x, -2, '#f5c542');
        for (let x = 3; x <= 8; x++) p(x, -1, x === 5 || x === 6 ? '#dc2626' : '#d69e2e');
      } else if (acc === 'tie') {
        p(5, 6, '#e5e7eb'); p(6, 6, '#e5e7eb');
        for (let y = 7; y <= 9; y++) { p(5, y, '#dc2626'); p(6, y, '#b91c1c'); }
      } else if (acc === 'headset') {
        for (let x = 3; x <= 8; x++) p(x, -1, '#374151');
        p(2, 2, '#111827'); p(2, 3, '#111827'); p(9, 2, '#111827'); p(9, 3, '#111827');
        p(8, 4, '#9ca3af'); p(7, 5, '#f87171');
      } else if (acc === 'tablet') {
        for (let y = 8; y <= 10; y++) for (let x = 6; x <= 9; x++) p(x, y, '#1f2937');
        p(7, 8, '#60a5fa'); p(8, 8, '#93c5fd'); p(7, 9, '#2dd4bf'); p(8, 9, '#60a5fa');
      } else if (acc === 'star') {
        const st = '#f0abfc';
        p(6, -4, st);
        for (let x = 5; x <= 7; x++) p(x, -3, st);
        for (let x = 4; x <= 8; x++) p(x, -2, st);
        p(5, -1, st); p(7, -1, st);
      } else if (acc === 'spark') {
        const o = '#e8772e';
        p(6, 7, o); p(5, 8, o); p(6, 8, o); p(7, 8, o); p(6, 9, o); p(5, 7, '#f6ad55'); p(7, 9, '#f6ad55');
      } else if (acc === 'ring') {
        for (let x = 5; x <= 7; x++) { p(x, 7, '#ecfeff'); p(x, 9, '#ecfeff'); }
        p(5, 8, '#ecfeff'); p(7, 8, '#ecfeff');
      } else if (acc === 'headphones') {
        for (let x = 3; x <= 8; x++) p(x, -1, '#60a5fa');
        [2, 3, 4].forEach((y) => { p(1, y, '#1d4ed8'); p(10, y, '#1d4ed8'); });
      } else if (acc === 'wave') {
        [1, 3, 2, 4, 2, 1].forEach((hgt, i) => { for (let y = 10 - hgt + 1; y <= 10; y++) p(3 + i, y, i % 2 ? '#a5f3fc' : '#e5e7eb'); });
      } else if (acc === 'magnifier') {
        [[10, 5], [11, 5], [9, 6], [12, 6], [9, 7], [12, 7], [10, 8], [11, 8]].forEach(([x, y]) => p(x, y, '#e5e7eb'));
        p(10, 6, '#bfdbfe'); p(11, 6, '#dbeafe'); p(10, 7, '#93c5fd'); p(11, 7, '#bfdbfe');
        p(9, 9, '#92400e'); p(8, 10, '#78350f');
      } else if (acc === 'laptop') {
        for (let y = 8; y <= 10; y++) for (let x = 3; x <= 8; x++) p(x, y, '#cbd5e1');
        p(4, 9, '#16a34a'); p(5, 9, '#16a34a'); p(6, 9, '#22c55e'); p(7, 9, '#16a34a');
        for (let x = 2; x <= 9; x++) p(x, 11, '#6b7280');
      } else if (acc === 'mic') {
        p(11, 6, '#111827'); p(11, 7, '#374151'); p(11, 8, '#9ca3af'); p(11, 9, '#9ca3af');
      } else if (acc === 'camera') {
        for (let y = 8; y <= 10; y++) for (let x = 3; x <= 8; x++) p(x, y, '#d1d5db');
        p(5, 9, '#111827'); p(6, 9, '#111827'); p(4, 8, '#f9a8d4'); p(8, 8, '#6b7280');
      } else if (acc === 'beret') {
        for (let x = 3; x <= 8; x++) p(x, -1, '#9f1239');
        for (let x = 4; x <= 8; x++) p(x, -2, '#be123c');
        p(6, -3, '#881337');
      }
    });
    if (L.lead) { p(3, 7, '#f5c542'); p(3, 8, '#b7791f'); }
  }

  function buildSprites(agent) {
    const L = agent.look || {};
    const frames = {};
    const make = (rows, pal) => {
      const [c, x] = offscreen(14, 18);
      mapDraw(x, rows, pal, 1, 4);
      decorate(x, L);
      outline(c);
      return c;
    };
    if (L.type === 'pickle') {
      const pal = { G: '#3fae4f', g: '#7ddc6f', d: '#2b7a37', D: '#14532d', K: '#0b0f14', M: '#14532d', B: '#1f3b22' };
      frames.stand = make(PICKLE, pal);
      frames.walk = make(PICKLE.slice(0, 12).concat(['..GG....Gd..', '..BB....BB..']), pal);
      frames.type = make(PICKLE.slice(0, 10).concat(['.GgGGGGGGd..', '...GGGGgGd..']).concat(PICKLE.slice(12)), pal);
    } else if (L.type === 'robot') {
      const pal = { Y: '#f87171', N: '#9ca3af', M: '#94a3b8', m: '#64748b', C: '#22d3ee', R: '#334155', W: '#0f172a', L: '#34d399', D: '#475569' };
      frames.stand = make(ROBOT, pal);
      frames.walk = make(ROBOT.slice(0, 11).concat(['.MM......Mm.', '.MM......Mm.', '.DD......DD.']), pal);
      frames.type = make(ROBOT, Object.assign({}, pal, { Y: '#fde047' }));
    } else if (L.type === 'ant') {
      const pal = { O: '#e7b53b', o: '#fde68a', d: '#b7861f', K: '#0b0f14', A: '#8a6a1f', L: '#7c5e1a' };
      frames.stand = make(ANT, pal);
      const walk = ANT.slice();
      walk[6] = '...L.OO.L...';
      walk[8] = '...L.OO.L...';
      walk[13] = '...L....L...';
      frames.walk = make(walk, pal);
      frames.type = frames.walk;
    } else {
      const top = L.top || '#555555';
      const pants = L.pants || '#1f2937';
      const hair = L.hair || '#222222';
      const pal = { H: hair, h: shade(hair, 0.7), S: '#f1c7a0', s: '#d9a77f', K: '#0b0f14', M: '#b4533a', T: top, t: shade(top, 0.72), A: '#f1c7a0', P: pants, p: shade(pants, 0.7), B: '#0d1117' };
      frames.stand = make(HUMAN, pal);
      frames.walk = make(HUMAN.slice(0, 11).concat(LEGS_WALK), pal);
      frames.type = make(HUMAN.slice(0, 8).concat(ARMS_TYPE).concat(HUMAN.slice(10)), pal);
    }
    return frames;
  }

  /* ---------- 배경 (낮/밤 미리 그리기) ---------- */
  function drawFurniture(c) {
    const desk = (x, y, w) => { px(c, x, y, w, 4, '#ffffff'); px(c, x, y, w, 1, '#f8fafc'); px(c, x, y + 4, w, 2, '#cbd5e1'); px(c, x, y + 6, 1, 2, '#64748b'); px(c, x + w - 1, y + 6, 1, 2, '#64748b'); };
    const chair = (x, y) => { px(c, x, y, 6, 3, '#475569'); px(c, x, y, 6, 1, '#64748b'); px(c, x + 1, y + 3, 4, 1, '#334155'); };
    const plant = (x, y) => { px(c, x - 1, y, 6, 4, '#2f9e5b'); px(c, x, y - 2, 4, 2, '#3fbf6f'); px(c, x + 1, y + 1, 1, 1, '#5ad98a'); px(c, x, y + 4, 4, 3, '#8b5a2b'); px(c, x, y + 4, 4, 1, '#a0693a'); };
    const shelf = (x, y, w, h) => {
      px(c, x, y, w, h, '#b07d4f');
      const cols = ['#ef4444', '#3b82f6', '#f59e0b', '#10b981', '#a78bfa', '#e5e7eb'];
      for (let r = y + 1; r < y + h - 1; r += 4) for (let i = x + 1; i < x + w - 1; i++) px(c, i, r, 1, 3, cols[(i * 7 + r) % cols.length]);
    };
    const monitorBody = (m) => { px(c, m.x, m.y, 6, 4, '#0f141b'); px(c, m.x + 2, m.y + 4, 2, 1, '#4b5563'); };
    const lamp = (l) => { px(c, l.x, l.y + 1, 1, 3, '#9ca3af'); px(c, l.x - 1, l.y, 3, 1, '#f5b942'); };

    // 대표실·비서실
    px(c, 3, 30, 22, 14, '#1e3a5f'); px(c, 4, 31, 20, 12, '#25476f'); px(c, 3, 30, 22, 1, '#f5c542');
    shelf(2, 11, 6, 10);
    desk(4, 23, 18);
    chair(10, 31);
    desk(25, 24, 11);
    chair(27, 32);
    px(c, 33, 12, 3, 5, '#e5e7eb'); px(c, 33, 12, 3, 1, '#9ca3af');
    plant(2, 39);
    // 기획·전략실
    px(c, 41, 11, 32, 8, '#ffffff'); px(c, 41, 11, 32, 1, '#94a3b8'); px(c, 41, 18, 32, 1, '#94a3b8');
    [['#fde68a', 43], ['#c4b5fd', 48], ['#fca5a5', 53], ['#c4b5fd', 60], ['#a7f3d0', 66]].forEach(([col, x], i) => px(c, x, 13 + (i % 2) * 2, 3, 3, col));
    desk(46, 24, 14); desk(66, 24, 14);
    chair(50, 32); chair(70, 32);
    plant(78, 38);
    // 콘텐츠 제작실
    desk(88, 24, 14); desk(106, 24, 14); desk(124, 24, 14);
    chair(92, 32); chair(110, 32); chair(128, 32);
    px(c, 141, 22, 1, 10, '#4b5563'); px(c, 139, 31, 5, 1, '#4b5563'); px(c, 139, 19, 5, 3, '#111827'); px(c, 140, 20, 1, 1, '#ef4444');
    shelf(86, 12, 20, 7);
    // 데이터·봇 연구실
    RACKS.forEach((r) => { px(c, r.x, r.y, 7, 28, '#111827'); px(c, r.x, r.y, 7, 1, '#374151'); for (let y = r.y + 2; y < r.y + 27; y += 3) px(c, r.x + 1, y, 5, 1, '#1f2937'); });
    desk(150, 24, 14);
    chair(154, 32);
    // 채널 방송국
    px(c, 4, 61, 18, 5, '#1f2937');
    desk(5, 74, 20); desk(30, 74, 18);
    px(c, 36, 71, 6, 3, '#cbd5e1'); px(c, 37, 72, 4, 1, '#16a34a');
    px(c, 26, 84, 1, 8, '#6b7280'); px(c, 25, 82, 3, 2, '#111827');
    plant(52, 103);
    // 중앙 회의실
    px(c, 62, 60, 68, 11, '#05070a'); px(c, 62, 60, 68, 1, '#475569'); px(c, 62, 70, 68, 1, '#475569');
    px(c, 76, 86, 40, 9, '#ffffff'); px(c, 76, 86, 40, 1, '#f8fafc'); px(c, 76, 95, 40, 2, '#94a3b8'); px(c, 90, 89, 12, 3, '#d1fae5');
    [80, 90, 100, 110].forEach((x) => { px(c, x - 3, 81, 6, 3, '#334155'); px(c, x - 3, 98, 6, 3, '#334155'); });
    px(c, 66, 94, 4, 5, '#334155'); px(c, 120, 94, 4, 5, '#334155');
    // 휴게·커피존
    px(c, 138, 63, 50, 5, '#f8fafc'); px(c, 138, 63, 50, 1, '#e2e8f0'); px(c, 138, 68, 50, 2, '#a8a29e');
    px(c, 142, 59, 6, 4, '#9ca3af'); px(c, 143, 60, 4, 2, '#111827'); px(c, 147, 59, 1, 1, '#ef4444');
    px(c, 150, 60, 3, 3, '#f3f4f6'); px(c, 155, 60, 3, 3, '#f3f4f6');
    px(c, 142, 97, 28, 8, '#0f766e'); px(c, 142, 97, 28, 2, '#14b8a6'); px(c, 145, 99, 6, 4, '#2dd4bf'); px(c, 153, 99, 6, 4, '#2dd4bf'); px(c, 161, 99, 6, 4, '#2dd4bf');
    px(c, 176, 80, 7, 4, '#ffffff'); px(c, 176, 84, 7, 1, '#94a3b8'); px(c, 160, 80, 7, 4, '#ffffff'); px(c, 160, 84, 7, 1, '#94a3b8');
    plant(186, 103); plant(137, 103);
    // 오락기(개미시티)와 빈백
    px(c, 183, 71, 7, 12, '#5b21b6'); px(c, 184, 72, 5, 4, '#fde68a'); px(c, 185, 73, 1, 1, '#b45309'); px(c, 187, 74, 1, 1, '#b45309');
    px(c, 184, 78, 5, 2, '#1f2937'); px(c, 185, 78, 1, 1, '#ef4444'); px(c, 187, 78, 1, 1, '#22d3ee');
    px(c, 170, 88, 8, 6, '#f472b6'); px(c, 171, 88, 6, 2, '#f9a8d4');
    // 복도 표지
    for (let x = 84; x < 108; x += 3) px(c, x, 50, 2, 1, '#2dd4bf');

    MONITORS.forEach(monitorBody);
    LAMPS.slice(0, DESKS.length).forEach(lamp);
  }

  function drawBase(c, night) {
    px(c, 0, 0, W, H, '#cfd8e3');
    ZONES.forEach((z) => {
      for (let y = z.y; y < z.y + z.h; y += 4) for (let x = z.x; x < z.x + z.w; x += 4) px(c, x, y, 4, 4, z.f[((x + y) / 4) % 2]);
    });
    for (let x = 0; x < W; x += 4) { px(c, x, 48, 4, 5, x % 8 ? '#f1f4f7' : '#e8edf2'); px(c, x, 53, 4, 5, x % 8 ? '#e8edf2' : '#f1f4f7'); }
    // 윗벽과 창문
    px(c, 0, 0, W, 10, '#f5f7fa'); px(c, 0, 8, W, 1, '#e2e8f0'); px(c, 0, 9, W, 1, '#b8c4d2');
    ZONES.filter((z) => z.top).forEach((z) => {
      const wx = z.x + 4;
      const ww = z.w - 8;
      px(c, wx, 2, ww, 6, '#94a3b8');
      if (night) {
        px(c, wx + 1, 3, ww - 2, 4, '#0b1633');
        for (let i = 0; i < ww / 6; i++) px(c, wx + 2 + ((i * 11 + z.x) % (ww - 3)), 3 + (i % 3), 1, 1, '#cbd5e1');
      } else {
        px(c, wx + 1, 3, ww - 2, 4, '#a5dcff');
        px(c, wx + 1, 3, ww - 2, 1, '#cdeeff');
        px(c, wx + 3, 4, 5, 1, '#ffffff'); px(c, wx + ww - 10, 5, 4, 1, '#ffffff');
      }
      for (let x = wx + 8; x < wx + ww - 2; x += 8) px(c, x, 3, 1, 4, '#94a3b8');
    });
    // 칸막이 (문 자리는 비운다)
    const wall = '#9fc3d8';
    [38, 84, 148].forEach((x) => px(c, x, 10, 1, 38, wall));
    [58, 134].forEach((x) => px(c, x, 58, 1, 54, wall));
    for (let x = 0; x < W; x++) {
      const topGap = ZONES.some((z) => z.top && Math.abs(x - z.door) <= 5);
      const botGap = ZONES.some((z) => !z.top && Math.abs(x - z.door) <= 5);
      if (!topGap) px(c, x, 47, 1, 1, wall);
      if (!botGap) px(c, x, 58, 1, 1, wall);
    }
    px(c, 0, 0, 1, H, '#94a3b8'); px(c, W - 1, 0, 1, H, '#94a3b8'); px(c, 0, H - 1, W, 1, '#94a3b8');
    drawFurniture(c);
  }

  /* ---------- 길찾기: 방 → 문 → 복도 → 문 → 방 ---------- */
  function zoneAt(x, y) {
    if (y >= 47.5 && y <= 58.5) return null;
    return ZONES.find((z) => x >= z.x && x < z.x + z.w && y >= z.y && y < z.y + z.h) || null;
  }
  function inner(z, p) {
    // 회의실 아래쪽 좌석은 테이블을 돌아서 간다
    if (z.id === 'meet' && p[1] > 90) {
      const side = p[0] < 96 ? 68 : 126;
      return [[side, p[1]], [side, 74]];
    }
    return [];
  }
  function route(from, to) {
    const zf = zoneAt(from[0], from[1]);
    const zt = zoneAt(to[0], to[1]);
    if (zf && zt && zf.id === zt.id && zf.id !== 'meet') return [to];
    const pts = [];
    if (zf) {
      pts.push(...inner(zf, from));
      const iy = zf.top ? 44 : 63;
      pts.push([zf.door, iy], [zf.door, HALL_Y]);
    } else {
      pts.push([from[0], HALL_Y]);
    }
    if (zt) {
      const iy = zt.top ? 44 : 63;
      pts.push([zt.door, HALL_Y], [zt.door, iy]);
      pts.push(...inner(zt, to).reverse());
    } else {
      pts.push([to[0], HALL_Y]);
    }
    pts.push(to);
    return pts;
  }

  /* ---------- 눌러서 쓰는 물건 ---------- */
  const HOTSPOTS = [
    { id: 'coffee', name: '커피 머신 · 오늘의 인사이트', x: 140, y: 57, w: 12, h: 8, stand: [146, 74] },
    { id: 'board', name: '전광판 · 성적표 열기', x: 62, y: 60, w: 68, h: 11, stand: [96, 76] },
    { id: 'rack', name: '서버랙 · 콜 기록', x: 171, y: 11, w: 18, h: 30, stand: [168, 44] },
    { id: 'onair', name: '방송국 · 주간 발행', x: 3, y: 60, w: 20, h: 7, stand: [24, 70] },
    { id: 'desk', name: '대표 책상 · 결재함', x: 7, y: 17, w: 24, h: 13, stand: [19, 41] },
    { id: 'whiteboard', name: '화이트보드 · 업무 보드', x: 40, y: 10, w: 34, h: 10, stand: [57, 30] },
    { id: 'arcade', name: '오락기 · 개미시티', x: 182, y: 70, w: 9, h: 14, stand: [178, 86] },
    { id: 'table', name: '회의 테이블 · 전사 회의', x: 76, y: 85, w: 40, h: 11, stand: [96, 101] }
  ];

  /* ---------- 본체 ---------- */
  function mount(wrap, opts) {
    const canvas = document.createElement('canvas');
    canvas.className = 'office-canvas';
    canvas.tabIndex = 0;
    canvas.setAttribute('role', 'application');
    canvas.setAttribute('aria-label', '레버가치 가상 오피스. 바닥을 누르면 대표가 걸어가고, 직원을 누르면 대화합니다. 방향키로도 움직일 수 있습니다.');
    wrap.appendChild(canvas);
    const ctx = canvas.getContext('2d');
    const tip = document.getElementById('tooltip');

    const [bgDay, bgDayCtx] = offscreen(W, H);
    const [bgNight, bgNightCtx] = offscreen(W, H);
    drawBase(bgDayCtx, false);
    drawBase(bgNightCtx, true);

    const chars = CFG.agents.map((a, i) => {
      const seat = SEATS[a.id] || [96, 53];
      const boss = a.id === 'ceo';
      return { a, x: seat[0], y: seat[1], path: [], mode: boss ? 'player' : 'desk', key: '', phase: i * 0.37, idle: Math.random() * 2, frames: buildSprites(a), after: null, speed: boss ? 48 : (a.id === 'sec' ? 40 : SPEED) };
    });
    const ceo = chars.find((c) => c.a.id === 'ceo');
    const sec = chars.find((c) => c.a.id === 'sec');
    const notices = {};

    let ds = 1;
    let dpr = 1;
    let k = 1;
    let running = false;
    let visible = true;
    let inView = true;
    let last = 0;
    let acc = 0;
    let t = 0;
    let selected = null;
    let hover = null;
    let meeting = null;
    let near = null;
    let marker = null;
    let bubble = null;
    let nextBubble = 3;
    const keys = new Set();
    const confetti = [];

    const statusOf = (dept) => (dept ? opts.getStatus(dept) : '가동');
    const isNight = () => {
      const m = opts.getDayMode();
      if (m === 'day') return false;
      if (m === 'night') return true;
      const h = new Date().getHours();
      return h < 6 || h >= 19;
    };
    const walkable = (x, y) => x >= 2 && x <= W - 3 && y >= 12 && y <= H - 2;

    function resize() {
      dpr = Math.min(window.devicePixelRatio || 1, 3);
      const cssW = Math.max(200, wrap.clientWidth);
      const maxH = Math.max(220, Math.min(window.innerHeight * 0.62, 600));
      ds = Math.floor((cssW * dpr) / W);
      ds = Math.min(ds, Math.floor((maxH * dpr) / H));
      if (ds / dpr < 1.5) ds = (cssW * dpr) / W;
      ds = Math.max(1, ds);
      canvas.width = Math.round(W * ds);
      canvas.height = Math.round(H * ds);
      k = ds / dpr;
      canvas.style.width = (canvas.width / dpr) + 'px';
      canvas.style.height = (canvas.height / dpr) + 'px';
      ctx.imageSmoothingEnabled = false;
      draw();
    }

    function targetFor(ch) {
      if (meeting && meeting.seats[ch.a.id]) return { mode: 'meet', pos: meeting.seats[ch.a.id] };
      if (ch === ceo) return { mode: 'player', pos: null };
      if (!ch.a.dept) return { mode: 'desk', pos: SEATS[ch.a.id] };
      const st = statusOf(ch.a.dept);
      if (st === '대기') return { mode: 'wander', pos: null };
      return { mode: 'desk', pos: SEATS[ch.a.id] };
    }

    function plan() {
      chars.forEach((ch) => {
        if (ch.mode === 'dispatch') return;
        const tg = targetFor(ch);
        const key = tg.mode + (tg.pos ? tg.pos.join(',') : '');
        if (key === ch.key) return;
        ch.key = key;
        ch.mode = tg.mode;
        if (tg.mode === 'player') return;
        ch.after = null;
        if (tg.pos) ch.path = route([ch.x, ch.y], tg.pos);
        else { ch.path = route([ch.x, ch.y], WANDER[Math.floor(Math.random() * WANDER.length)]); ch.idle = 1 + Math.random() * 3; }
      });
    }

    function walkCeo(x, y, after) {
      if (meeting) return;
      const tx = Math.max(3, Math.min(W - 4, x));
      const ty = Math.max(14, Math.min(H - 3, y));
      ceo.path = route([ceo.x, ceo.y], [tx, ty]);
      ceo.after = after || null;
      marker = { x: tx, y: ty, until: t + 1.2 };
      start();
    }

    // 방향키 이동: 방 사이는 문으로만 지나간다
    function stepKeys(dt) {
      if (!keys.size || meeting) return;
      let dx = 0;
      let dy = 0;
      if (keys.has('left')) dx -= 1;
      if (keys.has('right')) dx += 1;
      if (keys.has('up')) dy -= 1;
      if (keys.has('down')) dy += 1;
      if (!dx && !dy) return;
      ceo.path = [];
      ceo.after = null;
      const len = Math.hypot(dx, dy);
      const nx = ceo.x + (dx / len) * ceo.speed * dt;
      const ny = ceo.y + (dy / len) * ceo.speed * dt;
      const ok = (x, y) => {
        if (!walkable(x, y)) return false;
        const a = zoneAt(ceo.x, ceo.y);
        const b = zoneAt(x, y);
        if (a === b) return true;
        if (a && b) return false;
        const z = a || b;
        return Math.abs(x - z.door) <= 5;
      };
      if (ok(nx, ny)) { ceo.x = nx; ceo.y = ny; } else if (ok(nx, ceo.y)) ceo.x = nx; else if (ok(ceo.x, ny)) ceo.y = ny;
      ceo.moving = true;
    }

    function update(dt) {
      t += dt;
      ceo.moving = false;
      stepKeys(dt);
      chars.forEach((ch) => {
        if (ch.path.length) {
          const [tx, ty] = ch.path[0];
          const dx = tx - ch.x;
          const dy = ty - ch.y;
          const dist = Math.hypot(dx, dy);
          const step = ch.speed * dt;
          if (dist <= step) {
            ch.x = tx; ch.y = ty; ch.path.shift();
            if (!ch.path.length && ch.after) { const f = ch.after; ch.after = null; f(); }
          } else { ch.x += (dx / dist) * step; ch.y += (dy / dist) * step; }
        } else if (ch.mode === 'wander') {
          ch.idle -= dt;
          if (ch.idle <= 0) {
            ch.path = route([ch.x, ch.y], WANDER[Math.floor(Math.random() * WANDER.length)]);
            ch.idle = 2 + Math.random() * 4;
          }
        }
      });
      if (meeting && !meeting.done) {
        const arrived = chars.every((ch) => !meeting.seats[ch.a.id] || !ch.path.length);
        if (arrived || t - meeting.start > 9) { meeting.done = true; meeting.resolve(); }
      }
      // 대표 근처 직원
      let best = null;
      let bd = 15;
      chars.forEach((ch) => {
        if (ch === ceo) return;
        const d = Math.hypot(ch.x - ceo.x, ch.y - ceo.y);
        if (d < bd) { bd = d; best = ch.a; }
      });
      const id = best ? best.id : null;
      if (id !== (near && near.id)) { near = best; opts.onNear(best); }
      // 혼잣말 말풍선
      if (bubble && t > bubble.until) bubble = null;
      if (!bubble && t > nextBubble && !meeting) {
        const pool = chars.filter((c) => c !== ceo);
        const ch = pool[Math.floor(Math.random() * pool.length)];
        const line = opts.getLine(ch.a);
        if (line) bubble = { id: ch.a.id, text: line, until: t + 3.2 };
        nextBubble = t + 5 + Math.random() * 4;
      }
      // 축하 꽃가루
      for (let i = confetti.length - 1; i >= 0; i--) {
        const p = confetti[i];
        p.vy += 40 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt;
        if (p.life <= 0 || p.y > H) confetti.splice(i, 1);
      }
    }

    function text(str, wx, wy, size, color, align, stroke) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.font = `700 ${size}px -apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", "Malgun Gothic", "Noto Sans KR", sans-serif`;
      ctx.textAlign = align || 'left';
      ctx.textBaseline = 'top';
      const x = wx * k;
      const y = wy * k;
      if (stroke) { ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(255,255,255,.92)'; ctx.strokeText(str, x, y); }
      ctx.fillStyle = color;
      ctx.fillText(str, x, y);
      ctx.setTransform(ds, 0, 0, ds, 0, 0);
    }

    function speech(str, wx, wy, strong) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const size = Math.max(10, Math.round(3.2 * k));
      ctx.font = `700 ${size}px -apple-system, "Apple SD Gothic Neo", "Malgun Gothic", "Noto Sans KR", sans-serif`;
      const w = ctx.measureText(str).width + 10;
      const h = size + 8;
      let x = wx * k - w / 2;
      const y = wy * k - h - 4;
      x = Math.max(2, Math.min(canvas.width / dpr - w - 2, x));
      ctx.fillStyle = '#334155';
      ctx.fillRect(x - 1, y - 1, w + 2, h + 2);
      ctx.fillStyle = strong ? '#fef3c7' : '#ffffff';
      ctx.fillRect(x, y, w, h);
      ctx.fillRect(wx * k - 3, y + h, 6, 3);
      ctx.fillStyle = '#0b0f14';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(str, x + 5, y + h / 2 + 1);
      ctx.setTransform(ds, 0, 0, ds, 0, 0);
    }

    function drawBoard() {
      const msg = opts.getBoardText();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const size = Math.max(9, Math.round(5 * k));
      ctx.font = `800 ${size}px -apple-system, "Apple SD Gothic Neo", "Malgun Gothic", "Noto Sans KR", sans-serif`;
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'left';
      const bx = 63 * k;
      const by = 61 * k;
      const bw = 66 * k;
      const bh = 9 * k;
      const tw = ctx.measureText(msg).width;
      ctx.save();
      ctx.beginPath(); ctx.rect(bx, by, bw, bh); ctx.clip();
      ctx.fillStyle = '#34d399';
      if (tw <= bw - 8) {
        ctx.textAlign = 'center';
        ctx.fillText(msg, bx + bw / 2, by + bh / 2);
      } else {
        const gap = 48;
        const off = (t * 30) % (tw + gap);
        ctx.fillText(msg, bx + 4 - off, by + bh / 2);
        ctx.fillText(msg, bx + 4 - off + tw + gap, by + bh / 2);
      }
      ctx.restore();
      ctx.setTransform(ds, 0, 0, ds, 0, 0);
    }

    function monitorColor(m, i) {
      const st = statusOf(m.dept === 'ceo' || m.dept === 'sec' ? null : m.dept);
      const flick = Math.sin(t * 7 + i * 1.7) > 0;
      if (m.dept === 'ceo' || m.dept === 'sec') return flick ? '#2dd4bf' : '#14b8a6';
      if (st === '가동') return flick ? '#60a5fa' : '#3b82f6';
      if (st === '막힘') return Math.sin(t * 6) > 0 ? '#ef4444' : '#7f1d1d';
      return '#1e3a5f';
    }

    function draw() {
      if (!canvas.width) return;
      const night = isNight();
      ctx.setTransform(ds, 0, 0, ds, 0, 0);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(night ? bgNight : bgDay, 0, 0);

      MONITORS.forEach((m, i) => px(ctx, m.x + 1, m.y + 1, 4, 2, monitorColor(m, i)));
      RACKS.forEach((r, ri) => {
        for (let y = r.y + 3; y < r.y + 27; y += 3) {
          const on = Math.sin(t * 9 + y * 1.3 + ri * 2) > -0.2;
          px(ctx, r.x + 5, y, 1, 1, on ? (statusOf('data') === '막힘' ? '#ef4444' : '#34d399') : '#14532d');
          if ((y + ri) % 2) px(ctx, r.x + 3, y, 1, 1, Math.sin(t * 5 + y) > 0.3 ? '#f5b942' : '#3f2d0b');
        }
      });
      const onAir = statusOf('sns') === '가동' && Math.sin(t * 4) > -0.3;
      px(ctx, 5, 62, 16, 3, onAir ? '#ef4444' : '#5b1219');
      if (Math.sin(t * 3) > 0) { px(ctx, 144, 57, 1, 1, '#cbd5e1'); px(ctx, 145, 56, 1, 1, '#94a3b8'); }
      px(ctx, 184, 72, 5, 4, Math.sin(t * 5) > 0 ? '#fde68a' : '#fbbf24');
      if (meeting) { ctx.globalAlpha = 0.25 + 0.15 * Math.sin(t * 4); px(ctx, 75, 85, 42, 11, '#f5b942'); ctx.globalAlpha = 1; }
      if (marker && t < marker.until) {
        const mx = Math.round(marker.x);
        const my = Math.round(marker.y);
        px(ctx, mx - 2, my - 2, 1, 1, '#f5c542'); px(ctx, mx + 2, my - 2, 1, 1, '#f5c542'); px(ctx, mx, my, 1, 1, '#f5c542'); px(ctx, mx - 2, my + 2, 1, 1, '#f5c542'); px(ctx, mx + 2, my + 2, 1, 1, '#f5c542');
      }
      if (hover && hover.startsWith('hs:')) {
        const h = HOTSPOTS.find((x) => 'hs:' + x.id === hover);
        if (h) { ctx.globalAlpha = 0.35; px(ctx, h.x, h.y, h.w, 1, '#f5c542'); px(ctx, h.x, h.y + h.h - 1, h.w, 1, '#f5c542'); px(ctx, h.x, h.y, 1, h.h, '#f5c542'); px(ctx, h.x + h.w - 1, h.y, 1, h.h, '#f5c542'); ctx.globalAlpha = 1; }
      }

      const order = chars.slice().sort((a, b) => a.y - b.y);
      order.forEach((ch) => {
        const walking = ch.path.length > 0 || ch.moving;
        const st = statusOf(ch.a.dept);
        const beat = Math.floor((t + ch.phase) * (walking ? 6 : 4)) % 2;
        let frame = ch.frames.stand;
        let bob = 0;
        if (walking) { frame = beat ? ch.frames.walk : ch.frames.stand; bob = beat ? -1 : 0; }
        else if (ch.mode === 'desk' && st === '가동') frame = beat ? ch.frames.type : ch.frames.stand;
        else if (ch.mode === 'meet') bob = Math.floor((t + ch.phase) * 1.5) % 2 ? -1 : 0;
        const x = Math.round(ch.x);
        const y = Math.round(ch.y);
        const hl = selected === ch.a.id || hover === ch.a.id || (near && near.id === ch.a.id);
        if (hl || ch === ceo) {
          ctx.globalAlpha = ch === ceo ? 0.5 : 0.8;
          px(ctx, x - 6, y, 12, 2, ch === ceo ? '#2dd4bf' : '#f5c542');
          px(ctx, x - 4, y + 2, 8, 1, ch === ceo ? '#2dd4bf' : '#f5c542');
          ctx.globalAlpha = 1;
        } else {
          ctx.globalAlpha = 0.18; px(ctx, x - 5, y, 10, 2, '#0f172a'); ctx.globalAlpha = 1;
        }
        ctx.drawImage(frame, x - 7, y - 17 + bob);
      });

      if (night) {
        ctx.fillStyle = 'rgba(12,22,48,0.42)';
        ctx.fillRect(0, 10, W, H - 10);
        ctx.globalCompositeOperation = 'lighter';
        const glow = (x, y, r, col) => {
          const g = ctx.createRadialGradient(x, y, 0, x, y, r);
          g.addColorStop(0, col);
          g.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = g;
          ctx.fillRect(x - r, y - r, r * 2, r * 2);
        };
        LAMPS.forEach((l) => glow(l.x, l.y + 3, 13, 'rgba(255,190,90,0.32)'));
        MONITORS.forEach((m) => glow(m.x + 3, m.y + 2, 8, 'rgba(90,160,255,0.28)'));
        glow(96, 65, 24, 'rgba(52,211,153,0.14)');
        glow(186, 76, 9, 'rgba(253,230,138,0.25)');
        glow(ceo.x, ceo.y - 8, 14, 'rgba(45,212,191,0.18)');
        ctx.globalCompositeOperation = 'source-over';
      }

      chars.forEach((ch) => {
        const st = statusOf(ch.a.dept);
        const x = Math.round(ch.x);
        const y = Math.round(ch.y);
        if (notices[ch.a.id] && t < notices[ch.a.id] && Math.sin(t * 8) > -0.4) {
          px(ctx, x - 3, y - 28, 7, 8, '#fde047'); px(ctx, x - 1, y - 20, 2, 1, '#fde047');
          px(ctx, x, y - 27, 1, 4, '#0b0f14'); px(ctx, x, y - 22, 1, 1, '#0b0f14');
          return;
        }
        if (ch === ceo) {
          if (opts.getPending() > 0 && Math.sin(t * 5) > -0.2) { px(ctx, x + 5, y - 21, 4, 4, '#f5c542'); px(ctx, x + 6, y - 20, 2, 2, '#0b0f14'); }
          return;
        }
        if (!ch.a.dept) return;
        if (st === '가동' && ch.mode === 'desk') px(ctx, x + 5, y - 18, 2, 2, '#34d399');
        if (st === '막힘' && Math.sin(t * 6) > -0.3) {
          px(ctx, x - 3, y - 27, 7, 8, '#ffffff'); px(ctx, x - 1, y - 19, 2, 1, '#ffffff');
          px(ctx, x, y - 26, 1, 4, '#ef4444'); px(ctx, x, y - 21, 1, 1, '#ef4444');
        }
        if (ch.mode === 'wander' && !ch.path.length) { px(ctx, x + 6, y - 9, 3, 3, '#7c4a1e'); px(ctx, x + 6, y - 9, 3, 1, '#a16207'); px(ctx, x + 9, y - 8, 1, 1, '#7c4a1e'); }
      });
      confetti.forEach((p) => px(ctx, Math.round(p.x), Math.round(p.y), 1, 1, p.col));

      const lab = Math.max(9, Math.round(3 * k));
      const wide = k >= 2.4;
      ZONES.forEach((z) => text(wide ? z.name : z.short, z.x + 2, z.y + 1 + (z.id === 'meet' ? 13 : 0), lab, '#475569', 'left', true));
      drawBoard();
      if (wide) chars.forEach((ch) => { if (!meeting || ch === ceo || ch === sec) text(ch.a.name, ch.x, ch.y + 2, Math.max(9, Math.round(2.6 * k)), ch === ceo ? '#0f766e' : '#0f172a', 'center', true); });
      else {
        text('나', ceo.x, ceo.y + 2, 10, '#0f766e', 'center', true);
        const sel = chars.find((c) => c !== ceo && c.a.id === (selected || hover || (near && near.id)));
        if (sel) text(sel.a.name, sel.x, sel.y + 2, 11, '#92400e', 'center', true);
      }
      if (near && !meeting) {
        const n = chars.find((c) => c.a.id === near.id);
        if (n && !(bubble && bubble.id === n.a.id)) speech('대화하기', n.x, n.y - 20, true);
      }
      if (bubble) {
        const b = chars.find((c) => c.a.id === bubble.id);
        if (b) speech(bubble.text, b.x, b.y - 20, false);
      }
    }

    function frame(now) {
      if (!running) return;
      const dt = Math.min(0.25, (now - last) / 1000);
      last = now;
      acc += dt;
      if (acc >= 1 / FPS) {
        update(acc);
        acc = 0;
        draw();
      }
      requestAnimationFrame(frame);
    }
    function start() {
      if (running || !visible || !inView || !opts.isActive()) return;
      running = true;
      last = performance.now();
      requestAnimationFrame(frame);
    }
    function stop() { running = false; keys.clear(); }

    /* ---------- 입력 ---------- */
    function toWorld(ev) {
      const r = canvas.getBoundingClientRect();
      return [((ev.clientX - r.left) / r.width) * W, ((ev.clientY - r.top) / r.height) * H];
    }
    function pick(wx, wy) {
      const hits = chars.filter((ch) => wx >= ch.x - 8 && wx <= ch.x + 8 && wy >= ch.y - 20 && wy <= ch.y + 3).sort((a, b) => b.y - a.y);
      if (hits[0]) return { type: 'agent', agent: hits[0].a, ch: hits[0] };
      const h = HOTSPOTS.find((s) => wx >= s.x && wx <= s.x + s.w && wy >= s.y && wy <= s.y + s.h);
      if (h) return { type: 'hotspot', hotspot: h };
      if (walkable(wx, wy)) return { type: 'floor', x: wx, y: wy };
      return null;
    }
    let down = null;
    canvas.addEventListener('pointerdown', (ev) => { down = [ev.clientX, ev.clientY]; });
    canvas.addEventListener('pointerup', (ev) => {
      if (!down || Math.hypot(ev.clientX - down[0], ev.clientY - down[1]) > 12) { down = null; return; }
      down = null;
      const [wx, wy] = toWorld(ev);
      const p = pick(wx, wy);
      if (!p) return;
      if (p.type === 'agent') {
        if (p.ch === ceo) { opts.onPick({ type: 'ceo' }); return; }
        selected = p.agent.id;
        const side = p.ch.x > ceo.x ? -9 : 9;
        walkCeo(p.ch.x + side, p.ch.y + 1);
        opts.onPick({ type: 'agent', agent: p.agent });
      } else if (p.type === 'hotspot') {
        walkCeo(p.hotspot.stand[0], p.hotspot.stand[1]);
        opts.onPick({ type: 'hotspot', id: p.hotspot.id });
      } else {
        selected = null;
        walkCeo(p.x, p.y);
      }
      draw();
    });
    canvas.addEventListener('pointermove', (ev) => {
      if (ev.pointerType !== 'mouse') return;
      const [wx, wy] = toWorld(ev);
      const p = pick(wx, wy);
      const id = p ? (p.type === 'agent' ? p.agent.id : p.type === 'hotspot' ? 'hs:' + p.hotspot.id : null) : null;
      canvas.style.cursor = p && p.type !== 'floor' ? 'pointer' : 'crosshair';
      if (id !== hover) { hover = id; if (!running) draw(); }
      if (!tip) return;
      if (p && p.type === 'agent') {
        const a = p.agent;
        tip.textContent = a.id === 'ceo' ? `나 (${a.name} 대표) · 결재 대기 ${opts.getPending()}건` : a.id === 'sec' ? `${a.name} ${a.title} · 누르면 명령` : `${a.name} · ${a.title} · ${statusOf(a.dept)} · 누르면 대화`;
      } else if (p && p.type === 'hotspot') tip.textContent = p.hotspot.name;
      else { tip.hidden = true; return; }
      tip.hidden = false;
      tip.style.left = (ev.clientX + 14) + 'px';
      tip.style.top = (ev.clientY + 14) + 'px';
    });
    canvas.addEventListener('pointerleave', () => { hover = null; if (tip) tip.hidden = true; });

    const KEYMAP = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down', a: 'left', d: 'right', w: 'up', s: 'down', A: 'left', D: 'right', W: 'up', S: 'down' };
    document.addEventListener('keydown', (ev) => {
      const dir = KEYMAP[ev.key];
      if (!dir || !opts.isActive() || !opts.keysAllowed()) return;
      const tag = (ev.target.tagName || '').toLowerCase();
      if (['input', 'textarea', 'select'].includes(tag) || ev.target.isContentEditable) return;
      ev.preventDefault();
      keys.add(dir);
      start();
    });
    document.addEventListener('keyup', (ev) => { const dir = KEYMAP[ev.key]; if (dir) keys.delete(dir); });
    window.addEventListener('blur', () => keys.clear());

    const ro = new ResizeObserver(() => resize());
    ro.observe(wrap);
    const io = new IntersectionObserver((entries) => {
      inView = entries[0].isIntersecting;
      if (inView) start(); else stop();
    });
    io.observe(canvas);
    document.addEventListener('visibilitychange', () => {
      visible = !document.hidden;
      if (visible) start(); else stop();
    });
    window.addEventListener('orientationchange', () => setTimeout(resize, 250));

    plan();
    chars.forEach((ch) => { if (ch.mode === 'desk') { const s = ch.path[ch.path.length - 1]; if (s) { ch.x = s[0]; ch.y = s[1]; ch.path = []; } } });
    resize();
    start();

    return {
      refresh() { plan(); if (!running) draw(); },
      select(id) { selected = id; if (!running) draw(); },
      wake() { start(); },
      sleep() { stop(); },
      nearAgent: () => near,
      // 비서가 담당자 자리로 걸어가 지시를 전달하고 돌아온다
      dispatch(ids) {
        const targets = ids.map((id) => chars.find((c) => c.a.id === id)).filter(Boolean);
        if (!sec || meeting || !targets.length) { targets.forEach((c) => { notices[c.a.id] = t + 6; }); start(); return; }
        sec.mode = 'dispatch';
        sec.key = 'dispatch';
        let i = 0;
        const next = () => {
          if (i >= targets.length) { sec.mode = 'desk'; sec.key = ''; plan(); return; }
          const ch = targets[i++];
          const side = ch.x > sec.x ? -9 : 9;
          sec.path = route([sec.x, sec.y], [ch.x + side, ch.y + 1]);
          sec.after = () => {
            notices[ch.a.id] = t + 6;
            bubble = { id: 'sec', text: `${ch.a.name}, 새 지시요!`, until: t + 1.6 };
            next();
          };
        };
        next();
        start();
      },
      celebrate() {
        const cols = ['#f5c542', '#2dd4bf', '#f472b6', '#60a5fa', '#34d399', '#f87171'];
        for (let i = 0; i < 70; i++) confetti.push({ x: ceo.x + (Math.random() - 0.5) * 20, y: ceo.y - 20, vx: (Math.random() - 0.5) * 70, vy: -30 - Math.random() * 50, col: cols[i % cols.length], life: 1.5 + Math.random() });
        start();
      },
      callMeeting(dept) {
        const ids = chars.filter((ch) => (dept ? ch.a.dept === dept : true)).map((ch) => ch.a.id);
        if (dept) ids.push('ceo', 'sec');
        const seats = {};
        ids.forEach((id, i) => { seats[id] = MEET_SEATS[i % MEET_SEATS.length]; });
        ceo.path = []; ceo.after = null;
        if (meeting && !meeting.done) meeting.resolve();
        return new Promise((resolve) => {
          meeting = { seats, dept: dept || null, start: t, done: false, resolve };
          plan();
          start();
        });
      },
      endMeeting() {
        if (!meeting) return;
        if (!meeting.done) meeting.resolve();
        meeting = null;
        plan();
        if (!running) draw();
      },
      inMeeting: () => Boolean(meeting)
    };
  }

  const avatarCache = {};
  function avatar(id) {
    if (avatarCache[id]) return avatarCache[id];
    const a = CFG.agents.find((x) => x.id === id);
    if (!a) return '';
    try { avatarCache[id] = buildSprites(a).stand.toDataURL('image/png'); } catch (e) { avatarCache[id] = ''; }
    return avatarCache[id];
  }

  window.LHQOffice = { mount, ZONES, HOTSPOTS, avatar };
})();
