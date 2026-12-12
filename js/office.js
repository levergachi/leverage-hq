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
  const SEP = 10; // 직원끼리 이 거리보다 가까우면 서로 밀어낸다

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
  const LAMPS = DESKS.map((d) => ({ x: d.x + d.w - 2, y: d.y - 3 })).concat([{ x: 96, y: 80 }, { x: 167, y: 61 }, { x: 29, y: 95 }]);
  const RACKS = [{ x: 172, y: 12 }, { x: 181, y: 12 }];

  /* ---------- 픽셀 도구 ---------- */
  function px(c, x, y, w, h, col) { c.fillStyle = col; c.fillRect(x, y, w, h); }
  function offscreen(w, h) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const x = c.getContext('2d');
    x.imageSmoothingEnabled = false;
    return [c, x];
  }

  function shade(hex, f) {
    const n = parseInt(hex.slice(1), 16);
    const ch = (v) => Math.max(0, Math.min(255, Math.round(v * f)));
    return `rgb(${ch((n >> 16) & 255)},${ch((n >> 8) & 255)},${ch(n & 255)})`;
  }

  // Portraits share their foot anchor with the original world coordinates.
  function buildSprites({id,look:L}) {
    const ink='#19283d', skin='#ffdaaf', gold='#ffbe36', white='#fffdf3';
    function frame(mode) {
      const [canvas,c]=offscreen(16,20);
      const walk=mode==='walk', typing=mode==='type';
      const r=(x,y,w,h,col)=>px(c,x,y,w,h,col);
      const box=(x,y,w,h,col)=>{r(x,y,w,h,ink);r(x+1,y+1,w-2,h-2,col);};
      const dot=(x,y,col)=>r(x,y,1,1,col);
      const star=(x,y,col)=>{r(x-1,y,3,1,col);r(x,y-1,1,3,col);dot(x,y,white);};
      const coat=L.top||({bot:'#85acbf',pickle:'#62bc46',ant:gold})[id];
      for(const side of [0,1]){
        const x=side?8:4, step=walk?(side?1:-1):0;
        r(x+step,16,4,walk&&!side?3:4,ink);
        r(x+step+1,16,2,2,L.pants||coat);
        dot(x+step+1,18,walk&&!side?ink:'#698098');
      }
      box(3,10,10,7,coat);
      r(4,15,8,1,shade(coat,.72));
      for(const x of [1,11]){
        box(x,12,4,4,coat);
        r(x+1,typing?13:15,2,1,L.type?coat:skin);
      }
      if(id==='bot'){
        r(7,2,2,3,ink);box(6,0,4,4,typing?gold:'#ff625c');
        box(1,4,14,9,'#a9cada');r(3,5,9,1,white);r(3,6,10,5,ink);
        [1,2,3,2,4].forEach((h,i)=>r(3+i*2,11-h,1,h,i===3?'#ff6278':'#46f5b7'));
        r(6,14,4,1,'#1e4767');dot(10,14,gold);
      }else if(id==='ant'){
        for(const x of [2,12]){
          r(x,1,2,2,ink);r(x===2?4:11,3,1,3,ink);
          for(const y of [12,15])r(x-1,y,4,1,ink);
        }
        box(2,5,12,7,gold);r(4,4,8,2,ink);r(5,5,6,2,'#fff18c');
        for(const x of [4,9]){r(x,7,3,3,ink);dot(x,7,white);}
        r(6,11,4,2,'#ae601c');r(4,14,8,1,ink);
      }else if(id==='pickle'){
        box(3,4,10,12,'#59bf43');r(4,6,1,8,'#b7ec65');r(10,6,2,10,'#308044');
        r(4,2,9,3,ink);r(6,1,5,2,'#871343');r(5,2,7,2,'#d63c67');dot(8,0,ink);
        for(const x of [6,9])r(x,7,1,2,ink);
        r(7,9,2,1,ink);r(5,11,6,1,white);r(5,14,6,1,white);
        for(const x of [6,9])r(x,12,1,2,white);
        dot(8,5,'#b8ef67');dot(11,10,'#195c32');
      }else{
        const hair=L.hair, dark=shade(hair,.57);
        if(L.style==='bun'){box(6,0,7,5,hair);r(8,1,3,1,'#ffffff70');r(7,3,5,1,gold);}
        if(L.style==='long'){box(1,6,14,10,dark);r(4,12,8,4,coat);}
        box(2,4,12,7,dark);r(4,3,8,2,ink);r(3,5,10,3,hair);
        r(4,4,8,2,hair);r(5,4,3,1,'#ffffff60');
        r(4,7,8,4,skin);r(5,11,6,1,ink);r(6,11,4,1,'#e89876');
        r(4,7,1,1,hair);dot(6,6,skin);dot(11,7,hair);
        if(L.style==='spiky')for(const x of [3,6,9,12]){r(x,2+x%2,2,3,hair);dot(x,2,'#526178');}
        if(L.glasses){box(3,7,5,3,'#cbf2ff');box(8,7,5,3,'#cbf2ff');}
        for(const x of [6,9]){r(x,8,1,L.glasses?1:2,ink);dot(x,10,'#f4997e');}
        r(7,10,2,1,'#9c473d');r(5,12,2,1,white);r(9,12,2,1,white);
        if(id==='ceo'){
          r(4,2,8,2,gold);for(const x of [4,7,11])r(x,1,1,2,gold);
          dot(7,2,'#ee454a');r(7,12,2,4,'#ec3950');dot(7,13,'#ffaaa1');
        }
        if(id==='sec'||id==='typecast'){
          for(const x of [1,12])box(x,6,3,5,id==='sec'?'#3c687b':'#51e5ff');
          if(id==='sec'){r(10,10,4,1,ink);box(8,12,6,5,'#4cbbdb');r(9,13,3,1,white);}
          else {r(4,3,8,1,'#7ffbff');r(6,13,4,1,'#73b9ff');}
        }
        if(id==='muse'){star(8,1,gold);r(2,8,1,7,'#bf80ff');star(8,14,white);}
        if(id==='gpt'){box(6,12,4,4,coat);r(6,12,4,1,white);r(6,15,4,1,white);for(const x of [6,9])r(x,13,1,2,white);}
        if(id==='eleven') [1,3,5,3,1].forEach((h,i)=>r(6+i,14-(h>>1),1,h,'#9af6ff'));
        if(id==='claude'){star(8,14,'#f16c33');r(3,5,2,2,'#ffab5e');}
        if(id==='gemini'){box(10,10,6,5,'#8de7ff');r(9,15,2,2,ink);dot(11,11,white);}
        if(L.hat){r(3,3,10,3,L.hat);r(5,2,6,1,L.hat);r(2,5,id==='yt'?14:12,2,shade(L.hat,.75));r(5,3,3,1,'#ffffff66');}
        if(id==='blog'){box(4,12,10,5,'#8ea6be');r(4,16,10,1,white);dot(8,14,white);}
        if(id==='yt'){r(11,12,2,5,ink);box(10,10,4,4,'#a8c0d0');}
        if(id==='ig'){box(5,12,8,5,'#596079');box(7,12,5,5,'#9adeff');dot(6,13,white);star(3,5,'#ff79ad');}
      }
      if(typing){r(3,16,10,2,ink);r(4,16,8,1,'#b6daef');for(const x of [4,10])r(x,15,2,1,L.type?coat:skin);}
      if(L.lead){box(1,11,4,4,gold);dot(2,12,white);dot(3,15,'#c37a15');}
      return canvas;
    }
    return {stand:frame('stand'),walk:frame('walk'),type:frame('type')};
  }

  // Static half-unit tiles, cached separately for day and night.
  function drawBase(c,night) {
    c.scale(2,2);
    const r=(...args)=>px(c,...args);
    const navy='#263c58', white='#fffefa', oak='#dbac7a', steel='#839cb4';
    const shadow=(x,y,w,h)=>r(x+1,y+1,w,h,'#14325824');
    function plant(x,y,s=1){
      c.save();c.translate(x,y);c.scale(s,s);
      shadow(-2,-1,6,1);
      r(0,-7,.5,5,'#318562');
      for(const [i,j,col] of [[0,-9,'#39976d'],[-2,-7,'#186e60'],[2,-7,'#4ab283'],[-3,-5,'#42ad76'],[1,-5,'#187768']]){
        r(i-1,j,2,2.5,col);r(i-1.5,j+.5,3,1.5,col);r(i-.5,j+.5,.5,1,'#a2e68d');
      }
      r(-2,-3,4,3,'#b4c5d2');r(-2,-3,3,2.5,white);r(-2.5,-3.5,5,1,'#fdf4da');
      c.restore();
    }
    function slab(x,y,w,h,col=white){
      shadow(x,y,w,h+1);r(x,y,w,h+1,'#92a6ba');r(x,y,w,h,col);r(x,y,w,.5,white);
    }
    r(0,0,W,H,'#f5ead8');
    for(let x=0;x<W;x+=8)r(x,48,.5,10,'#e9d9c4');
    for(const z of ZONES){
      const wood=['ceo','cafe'].includes(z.id);
      c.save();c.beginPath();c.rect(z.x,z.y,z.w,z.h);c.clip();
      r(z.x,z.y,z.w,z.h,wood?'#f2d6af':({plan:'#dcdcf0',make:'#ebdfd8',sns:'#f2dfe4',data:'#cde8e2',meet:'#d5e2ec'})[z.id]);
      for(let j=z.y;j<z.y+z.h;j+=wood?3:6){
        r(z.x,j,z.w,.5,'#4446660d');
        for(let i=z.x+(wood?j%13:0);i<z.x+z.w;i+=wood?17:6){
          r(i,j,.5,wood?3:6,'#4446660b');r(i+1,j+1,wood?7:4,.5,'#ffffff33');
        }
      }
      if(z.top&&!night)for(let j=0;j<34;j++)r(z.x+7+Math.floor(j/2),10+j,17,1,'#fffbe669');
      // Frosted glass with a half-height rail and clear door opening
      const y=z.top?47:58;
      for(const [x,w] of [[z.x,z.door-z.x-6],[z.door+6,z.x+z.w-z.door-6]]){
        r(x,y-3,w,4,'#8ed5ed45');r(x,y-3,w,.5,white);r(x,y,w,1,'#88acbf');
        for(let i=x;i<x+w;i+=10)r(i,y-3,.5,4,steel);
      }
      r(z.x,z.y,1.5,z.h,'#86a9bf');r(z.x+.5,z.y,.5,z.h,white);
      r(z.x+2,z.y,1,z.h,'#1038640d');c.restore();
    }
    // Skyline, stepped towers and sunlit window reflections
    r(0,0,W,10,night?'#182754':'#99ddff');
    for(let i=0;i<W;i+=3){
      const h=2+(i*13%11)/2;
      r(i,10-h,3,h,night?'#334472':'#c7edfc');
      r(i,11-h,2,h-1,night?'#22375e':'#abd4ea');
      for(let j=11-h;j<9;j+=1.5)r(i+.5,j,1,.5,night?(i%2?'#ffc975':'#629bdb'):white);
    }
    for(let x=0;x<W;x+=12){
      r(x,0,1,10,steel);r(x+1,0,.5,10,white);
      for(let j=0;j<9;j++)r(x+8-Math.floor(j/2),j,2,1,'#ffffff30');
    }
    r(0,9,W,1,white);r(0,10,W,1,'#92a8bf');
    slab(40,11,34,7);
    for(let i=0;i<7;i++)r(53+i*3,12+i%3,2,2,['#ffbf45','#9a87e0','#37c9b6'][i%3]);
    for(const x of [4,94,113,131,153]){
      r(x,16,13,1,oak);
      for(let i=0;i<6;i++)r(x+i*2,12+i%3,1.5,4-i%3,[navy,white,'#ff9869','#5fbcb9'][i%4]);
    }
    for(const {x,y,w} of DESKS){
      r(x+1,y+3,1,5,steel);r(x+w-2,y+3,1,5,steel);
      slab(x,y,w,4);r(x+1,y+4,w-2,.5,oak);
      const a=x+Math.floor(w/2)-3;
      r(a-1,y-4.5,8,5,navy);r(a,y-4,6,4,'#547694');
      r(a+2,y,2,1,steel);r(a,y+1.5,6,1,'#c7d3df');
      r(x+w-2,y-3,.5,4,navy);r(x+w-3.5,y-3,3.5,1.5,night?'#fff1a4':'#edac51');
      r(x+1,y+1,1.5,1.5,'#5ac0b4');
      slab(a,y+6,6,2,'#69829e');
    }
    for(const {x,y} of RACKS){
      slab(x,y,8,28,navy);
      for(let j=2;j<28;j+=3){r(x+1,y+j,6,2,'#142940');r(x+1,y+j,2,.5,'#6088ab');}
    }
    // Studio lights, camera, cyclorama
    r(3,60,20,7,navy);r(27,60,27,7,'#bb8fab');
    for(let i=28;i<54;i+=2)r(i,60,1,7,'#966f94');
    for(const x of [3,50,140]){
      const y=x===140?21:69;r(x+2,y,1,10,navy);r(x,y+9,5,1,navy);
      r(x,y,5,4,navy);r(x+.5,y+.5,4,3,'#fff7d4');
    }
    for(const x of [11,39]){slab(x,99,9,5,navy);r(x+2,100,4,3,'#60bcdb');r(x+4,104,1,5,navy);r(x+1,108,7,1,navy);}
    // Boardroom
    slab(61,59,70,12,navy);r(62,60,68,11,'#0a2135');
    for(let i=63;i<130;i+=2)r(i,60,.5,11,'#1c3545');
    r(62,70,68,.5,'#43ddbd');
    r(68,79,56,25,'#adc5d7');r(69,80,54,23,'#bdcfdf');
    for(let x=76;x<=112;x+=8)for(const y of [81,98])slab(x,y,5,3,'#425878');
    for(const x of [69,118])slab(x,88,5,5,navy);
    slab(75,85,42,11,oak);slab(76,85,40,9);
    r(86,88,20,3,'#8fb9bc');r(87,88,18,2,'#b2e4d6');
    for(const x of [78,110]){r(x,87,4,5,'#d3e1ef');r(x,88,3,.5,steel);}
    // Espresso bar and lounge
    r(136,59,54,11,'#b58256');
    for(let x=137;x<190;x+=2)r(x,59,1,11,oak);
    slab(136,64,54,2);slab(140,57,12,8,navy);
    r(141,58,10,2,'#869fb3');r(144,60,3,2,steel);r(144,62,3,2,white);r(147,62,1,1,white);
    for(let x=155;x<175;x+=4){r(x,62,2,2,white);r(x+2,62,1,1,white);}
    for(const x of [158,168,178]){r(x,55,.5,5,navy);r(x-1,59,3,1,navy);r(x-2,60,5,1,'#ffbf69');}
    for(const x of [142,152,162,172])slab(x,72,5,2,'#9d6c53');
    r(140,83,37,22,'#e6b184');r(141,84,35,20,'#fff1d5');
    for(let x=143;x<176;x+=4)r(x,84,.5,20,'#ecd4b4');
    slab(143,96,31,8,'#258c87');
    for(let x=144;x<173;x+=10)slab(x,96,9,5,'#59c3b3');
    r(145,97,4,3,'#ffda94');r(168,97,4,3,white);
    slab(151,87,14,5);r(154,88,4,3,'#90b6da');r(161,89,2,2,oak);
    slab(182,70,9,14,'#62569b');r(183,71,7,6,navy);r(182,78,9,2,'#f88993');r(184,77,1,2,navy);
    for(const [x,y] of [[4,43],[41,43],[81,43],[144,43],[4,109],[53,108],[63,106],[129,106],[138,91],[186,107],[185,64],[80,20]])plant(x,y);
    // Studio camera on tripod, ring light and sound panels
    for(let x=5;x<54;x+=3)r(x,94,2,0.5,'#c58da955');
    for(let j=0;j<6;j++){
      r(28-Math.floor(j/2),101+j,1,1,navy);
      r(29+Math.floor(j/2),101+j,1,1,navy);
    }
    r(25,97,8,5,navy);r(33,98,2,3,steel);r(34,97,1.5,5,navy);
    r(26,98,4,2,'#7dbdf0');r(31,98,1,1,'#ff5f5f');
    r(25,96,3,1,steel);r(28,95,4,1,navy);
    for(let i=0;i<3;i++){
      const x=94+i*6;
      r(x,79,1,2,steel);r(x-1,79,3,1,'#ffe193');
    }
    // Brewing controls and pendant pools
    r(142,58.5,1,1,'#5af5cc');r(149,58.5,1,1,'#ffad72');
    if(night)for(const x of [158,168,178])for(let j=0;j<7;j++)r(x-2-j/2,61+j,5+j,1,'#ffde8626');
    r(0,110,W,2,steel);r(0,110,W,.5,white);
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

    const [bgDay, bgDayCtx] = offscreen(W*2, H*2);
    const [bgNight, bgNightCtx] = offscreen(W*2, H*2);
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

    // 배회 목적지는 다른 직원이 가 있거나 향하는 자리를 피해 고른다 (한 자리에 겹쳐 서지 않게)
    function pickWander(ch) {
      const taken = chars.filter((o) => o !== ch).map((o) => o.wt).filter(Boolean);
      const free = WANDER.filter((w) => taken.every((tk) => Math.hypot(tk[0] - w[0], tk[1] - w[1]) > 12));
      const pool = free.length ? free : WANDER;
      ch.wt = pool[Math.floor(Math.random() * pool.length)];
      return ch.wt;
    }

    function plan() {
      chars.forEach((ch) => {
        if (ch.mode === 'dispatch') return;
        const tg = targetFor(ch);
        const key = tg.mode + (tg.pos ? tg.pos.join(',') : '');
        if (key === ch.key) return;
        ch.key = key;
        ch.mode = tg.mode;
        if (tg.mode !== 'wander') ch.wt = null;
        if (tg.mode === 'player') return;
        ch.after = null;
        if (tg.pos) ch.path = route([ch.x, ch.y], tg.pos);
        else { ch.path = route([ch.x, ch.y], pickWander(ch)); ch.idle = 1 + Math.random() * 3 + chars.indexOf(ch) * 0.6; }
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
            ch.path = route([ch.x, ch.y], pickWander(ch));
            ch.idle = 2 + Math.random() * 4;
          }
        }
      });
      // 겹침 방지: 문·복도에서 만난 직원끼리 살짝 밀어내 서로 가리지 않게 한다 (회의 착석·대표 조작은 제외)
      for (let i = 0; i < chars.length; i++) {
        for (let j = i + 1; j < chars.length; j++) {
          const a = chars[i];
          const b = chars[j];
          const seatedA = !a.path.length && a.mode !== 'wander';
          const seatedB = !b.path.length && b.mode !== 'wander';
          if (seatedA && seatedB) continue;
          let dx = b.x - a.x;
          let dy = b.y - a.y;
          const d = Math.hypot(dx, dy);
          if (d >= SEP) continue;
          if (d < 0.01) { dx = j % 2 ? 1 : -1; dy = 0.6; } else { dx /= d; dy /= d; }
          const amt = (SEP - d) * Math.min(1, dt * 12);
          // 세로 방향(복도 폭)을 우선해 비켜 선다
          const ox = dx * 0.5;
          const oy = dy === 0 ? (j % 2 ? 0.6 : -0.6) : dy + (Math.abs(dy) < 0.3 ? (j % 2 ? 0.5 : -0.5) : 0);
          const ol = Math.hypot(ox, oy) || 1;
          const mvA = a !== ceo && !seatedA;
          const mvB = b !== ceo && !seatedB;
          const share = (mvA ? 1 : 0) + (mvB ? 1 : 0);
          if (!share) continue;
          const k2 = amt / share;
          const nudge = (c, sx, sy) => {
            const nx = c.x + sx * k2;
            const ny = c.y + sy * k2;
            if (walkable(nx, ny)) { c.x = nx; c.y = ny; }
          };
          if (mvA) nudge(a, -ox / ol, -oy / ol);
          if (mvB) nudge(b, ox / ol, oy / ol);
        }
      }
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
      ctx.drawImage(night ? bgNight : bgDay, 0, 0, W, H);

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

      if(night){
        ctx.fillStyle='rgba(18,29,65,.34)';
        ctx.fillRect(0,10,W,H-10);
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
        if (ch.mode==='meet' && !walking) ctx.drawImage(frame,x-4,y-9+bob,8,10);
        else ctx.drawImage(frame,x-8,y-19+bob);
      });

      if (night) {
        ctx.fillStyle = 'rgba(12,22,48,0.11)';
        ctx.fillRect(0, 10, W, H - 10);
        ctx.globalCompositeOperation = 'lighter';
        const glow = (x, y, r, col) => {
          const g = ctx.createRadialGradient(x, y, 0, x, y, r);
          g.addColorStop(0, col);
          g.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = g;
          ctx.fillRect(x - r, y - r, r * 2, r * 2);
        };
        LAMPS.forEach((l) => glow(l.x, l.y + 3, 17, 'rgba(255,177,65,0.47)'));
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
          if (!meeting && opts.getPending() > 0 && Math.sin(t * 5) > -0.2) { px(ctx, x + 5, y - 21, 4, 4, '#f5c542'); px(ctx, x + 6, y - 20, 2, 2, '#0b0f14'); }
          return;
        }
        if (!ch.a.dept) return;
        if (st === '가동' && ch.mode === 'desk') px(ctx, x + 5, y - 18, 2, 2, '#34d399');
        if (st === '막힘' && !meeting && Math.sin(t * 6) > -0.3) {
          px(ctx, x - 3, y - 27, 7, 8, '#ffffff'); px(ctx, x - 1, y - 19, 2, 1, '#ffffff');
          px(ctx, x, y - 26, 1, 4, '#ef4444'); px(ctx, x, y - 21, 1, 1, '#ef4444');
        }
        if (ch.mode === 'wander' && !ch.path.length) { px(ctx, x + 6, y - 9, 3, 3, '#7c4a1e'); px(ctx, x + 6, y - 9, 3, 1, '#a16207'); px(ctx, x + 9, y - 8, 1, 1, '#7c4a1e'); }
      });
      confetti.forEach((p) => px(ctx, Math.round(p.x), Math.round(p.y), 1, 1, p.col));

      const lab = Math.max(9, Math.round(3 * k));
      const wide = k >= 2.4;
      ZONES.forEach((z) => text(wide ? z.name : z.short, z.x + (z.id==='cafe'?20:z.id==='sns'?25:2), z.y + 1 + (z.id === 'meet' ? 13 : 0), lab, '#475569', 'left', true));
      text('ON AIR',13,62,Math.max(7,Math.round(2.7*k)),'#fff','center',false);
      drawBoard();
      if (wide) chars.forEach((ch) => { if (!meeting && (ch===ceo || ch===sec || !chars.some(o=>o!==ch && Math.abs(ch.x-o.x)<12 && Math.abs(ch.y-o.y)<4))) text(ch.a.name, ch.x, ch.y + 2, Math.max(9, Math.round(2.6 * k)), ch === ceo ? '#0f766e' : '#0f172a', 'center', true); });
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
    function pick(wx, wy, touch = false) {
      // Resolve the visible object first. Extend small targets into unused floor on touch.
      if (touch) {
        const half = 22 / k;
        const candidates = [];
        const add = (x,y,w,h,p) => {
          const dx = Math.abs(wx-x), dy = Math.abs(wy-y);
          if (dx<=Math.max(w/2,half) && dy<=Math.max(h/2,half)) {
            candidates.push({p, direct:dx<=w/2 && dy<=h/2, dist:Math.hypot(dx,dy)});
          }
        };
        chars.forEach(ch=>{
          const seated=ch.mode==='meet' && !ch.path.length;
          add(ch.x,ch.y-(seated?5:9),seated?8:16,seated?10:22,{type:'agent',agent:ch.a,ch});
        });
        HOTSPOTS.forEach(h=>add(h.x+h.w/2,h.y+h.h/2,h.w,h.h,{type:'hotspot',hotspot:h}));
        candidates.sort((a,b)=>Number(b.direct)-Number(a.direct) || a.dist-b.dist);
        if(candidates.length) return candidates[0].p;
      }
      const hits = chars.filter((ch) => wx >= ch.x - 8 && wx <= ch.x + 8 && wy >= ch.y - 20 && wy <= ch.y + 3).sort((a, b) => b.y - a.y);
      if (hits[0]) return { type: 'agent', agent: hits[0].a, ch: hits[0] };
      const h = HOTSPOTS.find((s) => wx >= s.x && wx <= s.x + s.w && wy >= s.y && wy <= s.y + s.h);
      if (h) return { type: 'hotspot', hotspot: h };
      if (walkable(wx, wy)) return { type: 'floor', x: wx, y: wy };
      return null;
    }
    let down = null;
    // Suppress the synthetic click on the newly opened sheet backdrop after a canvas tap.
    let handledTap = false;
    canvas.addEventListener('touchend', ev => {
      if (handledTap && ev.cancelable) ev.preventDefault();
      handledTap = false;
    }, {passive:false});
    canvas.addEventListener('pointerdown', (ev) => { handledTap = false; down = [ev.clientX, ev.clientY]; });
    canvas.addEventListener('pointerup', (ev) => {
      if (!down || Math.hypot(ev.clientX - down[0], ev.clientY - down[1]) > 12) { down = null; return; }
      down = null;
      const [wx, wy] = toWorld(ev);
      const p = pick(wx, wy, ev.pointerType === 'touch');
      if (!p) return;
      if (ev.pointerType === 'touch') handledTap = true;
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
