/*
 * 브리핑 플레이어: 일시정지·재개·정지, 속도 0.8~1.5(재생 중 바로 반영),
 * 지금 읽는 문장 강조 + 자동 스크롤, 위에는 핵심 SNS 숫자 고정.
 * 문장 하나씩 읽는다. 브라우저가 소리를 못 내거나 "자막만"을 켜면 같은 속도로 자막만 넘어간다.
 */
(function () {
  'use strict';
  const CFG = window.LHQ_CONFIG;
  const Store = window.LHQStore;
  const Voice = window.LHQVoice;
  const U = window.LHQUI;
  const { esc } = U;
  const RATES = [0.8, 1, 1.25, 1.5];
  const DAYS = ['일', '월', '화', '수', '목', '금', '토'];
  const fmt = (n) => Number(n || 0).toLocaleString('ko-KR');

  const P = { items: [], i: -1, state: 'idle', rate: 1, mute: false, token: 0, timer: null, watchdog: null, noVoice: false, dept: null, meeting: false };
  try {
    const r = Number(localStorage.getItem('lhq.briefRate'));
    if (RATES.includes(r)) P.rate = r;
    P.mute = localStorage.getItem('lhq.briefMute') === '1';
  } catch (e) { /* 저장 불가 */ }

  /* ---------- 대본 ---------- */
  function script(dept) {
    const A = window.LHQAuto;
    const d = new Date();
    const out = [];
    const teamName = dept ? (CFG.teams.find((t) => t.id === dept) || {}).name : '';
    out.push(`${dept ? teamName + ' 회의' : '레버가치'} 브리핑입니다. ${d.getMonth() + 1}월 ${d.getDate()}일 ${DAYS[d.getDay()]}요일.`);
    const h = A.health();
    const t = A.today();
    out.push(h.state === 'off' ? '자동 가동은 지금 일시정지 상태입니다.' : `회사는 ${h.label === '자동 가동 중' ? '자동으로 돌고 있습니다' : h.label}. 마지막 자율 실행은 ${h.last ? U.ago(h.last) : '기록 없음'}.`);
    out.push(`오늘 자율로 기획 ${t.planned}건, 제작 ${t.made}건, 발행 ${t.published}건${t.score != null ? `, 평균 반응 점수 ${t.score}점` : ''}.`);
    const open = Store.openEscalations();
    out.push(open.length ? `대표님 결정이 필요한 건이 ${open.length}건 있습니다.` : '대표님이 결정할 일은 없습니다.');
    open.slice(0, 3).forEach((e) => out.push(`${CFG.escKinds[e.kind].label}, ${e.title}. 추천은 ${e.options[e.recommend].label}.`));
    const top = A.topics()[0];
    if (top) out.push(`가장 반응 좋은 주제는 ${top.topic}, ${top.avg}점${top.verdict === 'push' ? '이라 후속편으로 밀고 있습니다' : ''}.`);
    const items = Store.get().items.filter((x) => (!dept || (CFG.agents.find((a) => a.id === x.owners[0]) || {}).dept === dept) && (x.status === 'stuck' || x.status === 'failed'));
    items.slice(0, 2).forEach((x) => out.push(`${x.status === 'failed' ? '실패' : '멈춤'}, ${x.title}. 사유는 ${x.stuck ? x.stuck.reason : '미기록'}.`));
    if (!dept || dept === 'sns' || dept === 'make') {
      Store.channelRows().filter((r) => r.kind === 'reach').forEach((r) => {
        out.push(r.next ? `${r.ch} ${r.label} ${fmt(r.value)}${r.unit}, 다음 목표 ${fmt(r.next)}${r.unit}까지 ${fmt(r.next - r.value)}${r.unit}.` : `${r.ch} ${r.label} ${fmt(r.value)}${r.unit}.`);
      });
      const w = Store.prodStats('week');
      out.push(`이번 주 발행 ${w.publishTotal}건.`);
    }
    if (!dept) out.push(`오늘 대표 루틴 ${Store.routineToday().length}/${CFG.routine.length}.`);
    out.push('이상입니다.');
    return out;
  }

  /* ---------- 화면 ---------- */
  function numbers() {
    const rows = Store.channelRows();
    const w = Store.prodStats('week');
    const t = Store.get().prod.targets;
    const target = CFG.formats.reduce((a, p) => a + (t[p.id] || 0), 0);
    const short = { yt_subs: '유튜브 구독', yt_views28: '유튜브 28일 조회', ig_followers: '인스타', blog_neighbors: '블로그 이웃', cafe_avg: '카페 평균 조회', tg_subs: '신호봇' };
    return `<div class="bnums">${rows.map((r) => `<div><span>${esc(short[r.id] || r.label)}</span><b class="num">${fmt(r.value)}</b></div>`).join('')}
      <div class="hl"><span>이번 주 발행</span><b class="num">${w.publishTotal}${target ? '/' + target : ''}</b></div>
      <div class="hl"><span>대표 결정 대기</span><b class="num">${Store.openEscalations().length}</b></div></div>`;
  }
  function controls() {
    const playing = P.state === 'playing';
    const I = {
      play: '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M7 4v16l13-8z"/></svg>',
      pause: '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M6 4h4v16H6zM14 4h4v16h-4z"/></svg>',
      stop: '<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path fill="currentColor" d="M5 5h14v14H5z"/></svg>'
    };
    const main = playing ? ['pause', I.pause + '일시정지'] : P.state === 'paused' ? ['resume', I.play + '이어 듣기'] : ['play', I.play + (P.state === 'ended' ? '처음부터' : '재생')];
    return `<div class="bctl">
      <button type="button" class="btn primary" data-brief-act="${main[0]}">${main[1]}</button>
      <button type="button" class="btn" data-brief-act="stop" ${P.state === 'idle' ? 'disabled' : ''}>${I.stop}정지</button>
      <div class="seg" role="group" aria-label="읽기 속도">${RATES.map((r) => `<button type="button" data-brief-rate="${r}" class="${P.rate === r ? 'on' : ''}" aria-pressed="${P.rate === r}">${r === 1 ? '1.0' : r}×</button>`).join('')}</div>
      <label class="bmute"><input type="checkbox" id="briefMute" data-brief-mute ${P.mute ? 'checked' : ''}> 자막만</label>
    </div>
    <p class="bprog muted small" id="briefProg">${progText()}</p>`;
  }
  function progText() {
    const n = P.items.length;
    const now = P.i < 0 ? 0 : Math.min(P.i + 1, n);
    const label = { idle: '대기', playing: P.mute || P.noVoice || !Voice.canSpeak() ? '자막 재생 중' : '읽는 중', paused: '일시정지', ended: '끝' }[P.state];
    return `${label} · ${now}/${n} 문장 · ${P.rate === 1 ? '1.0' : P.rate}배속${!Voice.canSpeak() ? ' · 이 브라우저는 소리 읽기 미지원' : ''}`;
  }
  function html() {
    return `<div class="brief2">
      <div class="bsticky">${numbers()}<div id="briefCtl">${controls()}</div></div>
      <ol class="bscript" id="briefScript">${P.items.map((t, i) => `<li data-bi="${i}" class="${i === P.i && P.state !== 'idle' ? 'now' : i < P.i ? 'past' : ''}">${esc(t)}</li>`).join('')}</ol>
      ${P.meeting ? '<div class="btn-row end"><button type="button" class="btn primary" data-end-meeting>회의 종료</button></div>' : ''}
    </div>`;
  }
  // 문장 강조와 버튼만 바꾼다 (전체를 다시 그리지 않음)
  function paint(scroll) {
    const ol = document.getElementById('briefScript');
    if (!ol) return;
    ol.querySelectorAll('li').forEach((li) => {
      const i = Number(li.dataset.bi);
      li.className = i === P.i && P.state !== 'idle' ? 'now' : i < P.i ? 'past' : '';
    });
    const ctl = document.getElementById('briefCtl');
    if (ctl) {
      const keep = ctl.contains(document.activeElement) ? document.activeElement.dataset : null;
      ctl.innerHTML = controls();
      if (keep && keep.briefAct) { const nb = ctl.querySelector('[data-brief-act]'); if (nb) nb.focus(); }
    }
    if (scroll) {
      // 위에 고정된 숫자·버튼 아래 남은 칸의 가운데로 지금 문장을 옮긴다
      const li = ol.querySelector('li.now');
      const body = document.getElementById('sheetBody');
      const top = document.querySelector('.bsticky');
      if (li && body) {
        const br = body.getBoundingClientRect();
        const r = li.getBoundingClientRect();
        const stickyH = top ? top.getBoundingClientRect().bottom - br.top : 0;
        const room = br.height - stickyH;
        const delta = (r.top - br.top) - stickyH - Math.max(0, (room - r.height) / 2);
        body.scrollTo({ top: Math.max(0, body.scrollTop + delta), behavior: 'smooth' });
      }
    }
  }

  /* ---------- 재생 엔진 ---------- */
  function clearTimers() { clearTimeout(P.timer); clearTimeout(P.watchdog); P.timer = null; P.watchdog = null; }
  function cancelVoice() { if (Voice.canSpeak()) { try { window.speechSynthesis.cancel(); } catch (e) { /* 무시 */ } } }
  const dur = (t) => Math.max(1400, t.length * 95) / P.rate;

  function playCurrent() {
    const my = ++P.token;
    clearTimers();
    cancelVoice();
    P.state = 'playing';
    paint(true);
    const text = P.items[P.i];
    const viaTimer = () => { P.timer = setTimeout(() => { if (my === P.token) next(); }, dur(text)); };
    if (P.mute || P.noVoice || !Voice.canSpeak()) { viaTimer(); return; }
    let started = false;
    try {
      const u = new SpeechSynthesisUtterance(Voice.speakable(text));
      u.lang = 'ko-KR';
      u.rate = P.rate;
      const v = Voice.koVoice();
      if (v) u.voice = v;
      u.onstart = () => { started = true; };
      u.onend = () => { if (my === P.token) next(); };
      u.onerror = () => { if (my !== P.token) return; P.noVoice = true; clearTimers(); viaTimer(); paint(false); };
      window.speechSynthesis.speak(u);
      // 소리가 시작되지 않으면 자막만으로 넘어간다 (음성 엔진이 없는 기기)
      P.watchdog = setTimeout(() => {
        if (my !== P.token || started || window.speechSynthesis.speaking) return;
        P.noVoice = true;
        cancelVoice();
        viaTimer();
        paint(false);
      }, 1800);
    } catch (e) {
      P.noVoice = true;
      viaTimer();
    }
  }
  function next() {
    if (P.i + 1 >= P.items.length) { finish(); return; }
    P.i += 1;
    playCurrent();
  }
  function finish() {
    P.token += 1;
    clearTimers();
    P.state = 'ended';
    P.i = P.items.length;
    paint(false);
  }
  function play() { P.i = 0; playCurrent(); }
  function pause() { P.token += 1; clearTimers(); cancelVoice(); P.state = 'paused'; paint(false); }
  function resume() { if (P.i < 0 || P.i >= P.items.length) P.i = 0; playCurrent(); }
  function stop() { P.token += 1; clearTimers(); cancelVoice(); P.state = 'idle'; P.i = -1; paint(false); }

  function open(dept, opts) {
    const o = opts || {};
    stop();
    P.items = script(dept || null);
    P.dept = dept || null;
    P.meeting = Boolean(o.meeting);
    P.noVoice = false;
    P.state = 'idle';
    P.i = -1;
    const title = o.meeting ? (dept ? `${(CFG.teams.find((t) => t.id === dept) || {}).name} 회의 브리핑` : '전사 회의 브리핑') : '브리핑';
    U.sheet.open(title, html, () => { stop(); if (o.onClose) o.onClose(); }, 'brief');
    if (o.autoplay !== false) play();
  }

  function onClick(ev) {
    const b = ev.target.closest('button, input[data-brief-mute]');
    if (!b) return;
    const d = b.dataset;
    if (d.briefAct) {
      if (d.briefAct === 'play') play();
      else if (d.briefAct === 'pause') pause();
      else if (d.briefAct === 'resume') resume();
      else if (d.briefAct === 'stop') stop();
      return;
    }
    if (d.briefRate) {
      P.rate = Number(d.briefRate);
      try { localStorage.setItem('lhq.briefRate', String(P.rate)); } catch (e) { /* 무시 */ }
      if (P.state === 'playing') playCurrent(); else paint(false);
      return;
    }
    if (d.briefMute !== undefined) {
      P.mute = b.checked;
      try { localStorage.setItem('lhq.briefMute', P.mute ? '1' : '0'); } catch (e) { /* 무시 */ }
      if (P.state === 'playing') playCurrent(); else paint(false);
    }
  }
  document.addEventListener('click', onClick);

  window.LHQBrief = { open, stop, script, state: () => ({ state: P.state, i: P.i, n: P.items.length, rate: P.rate, mute: P.mute, noVoice: P.noVoice }) };
})();
