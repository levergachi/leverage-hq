/*
 * 운영판(지휘 화면): 오피스 홈, 업무 보드, 대표 결재함, 명령·부서·업무 패널.
 * 흐름: 명령(말·글) → 지시서 생성(복사해서 담당 AI에 전달) → 보드에서 진행 → 보고 붙여 넣기 → 결재(승인/반려)
 */
(function () {
  'use strict';
  const D = window.LHQ_DATA;
  const H = D.hq;
  const SC = D.scorecard;
  const CFG = window.LHQ_CONFIG;
  const Store = window.LHQStore;
  const Cmd = window.LHQCommand;
  const Voice = window.LHQVoice;
  const U = window.LHQUI;
  const { esc, pct, pp, tone } = U;

  const SHORT = {};
  CFG.teams.forEach((t) => { SHORT[t.id] = t.short; });
  const ST_CLS = { 가동: 'run', 대기: 'idle', 막힘: 'block' };
  const DAYS = ['일', '월', '화', '수', '목', '금', '토'];
  const MIC_SVG = '<svg viewBox="0 0 24 24" width="28" height="28" aria-hidden="true"><path fill="currentColor" d="M12 14a3 3 0 0 0 3-3V5a3 3 0 1 0-6 0v6a3 3 0 0 0 3 3Zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.92V21h2v-3.08A7 7 0 0 0 19 11h-2Z"/></svg>';

  const roots = {};
  let office = null;
  let mounted = false;
  let route = 'home';
  const board = { filter: 'all', col: 'todo' };
  const openRejects = new Set();
  let sheetRender = null;
  let sheetOnClose = null;
  let cmdDraft = null;
  let listening = false;
  const chats = {};
  let lastInsight = -1;

  /* ---------- 도우미 ---------- */
  const st = () => Store.get();
  const tasks = () => st().tasks;
  const deptOf = (id) => CFG.teams.find((d) => d.id === id);
  const deptName = (id) => (deptOf(id) || {}).name || id;
  const agentOf = (id) => CFG.agents.find((a) => a.id === id);
  const colName = (id) => Store.COLS.find((c) => c.id === id).name;
  const today = () => Store.localDate();
  const pending = () => tasks().filter((t) => t.col === 'review');
  const isOverdue = (t) => t.due && t.col !== 'done' && t.due < today();
  const deptStatus = (id) => (id ? (st().depts[id] || {}).status || '대기' : '가동');
  const teamAgents = (id) => CFG.agents.filter((a) => a.dept === id).sort((a, b) => (b.lead ? 1 : 0) - (a.lead ? 1 : 0));
  const av = (id, cls) => { const src = window.LHQOffice ? window.LHQOffice.avatar(id) : ''; return src ? `<img class="av ${cls || ''}" src="${src}" alt="" width="28" height="36">` : ''; };

  function dueLabel(t) {
    if (!t.due) return '';
    const d = new Date(t.due + 'T00:00:00');
    const diff = Math.round((d - new Date(today() + 'T00:00:00')) / 86400000);
    const md = `${d.getMonth() + 1}.${d.getDate()}(${DAYS[d.getDay()]})`;
    if (t.col !== 'done' && diff < 0) return `<span class="due late">지남 ${md}</span>`;
    if (diff === 0) return '<span class="due soon">오늘 마감</span>';
    if (diff === 1) return '<span class="due soon">내일 마감</span>';
    return `<span class="due">${md}</span>`;
  }
  const dchip = (dept) => `<span class="dchip" style="--c:${CFG.deptColors[dept]}">${esc(SHORT[dept] || dept)}</span>`;
  const pri = (p) => `<span class="pri p${['높음', '보통', '낮음'].indexOf(p)}">${esc(p)}</span>`;
  const agentLabel = (t) => (t.agent ? agentOf(t.agent).name : deptName(t.dept) + ' 전체');
  const reportAt = (t) => { const h = t.history.find((x) => x.kind === 'report'); return h ? U.fmtTime(h.at) : U.fmtTime(t.updatedAt); };

  async function copyText(txt) {
    try { await navigator.clipboard.writeText(txt); return true; } catch (e) {
      const ta = document.createElement('textarea');
      ta.value = txt; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      let ok = false;
      try { ok = document.execCommand('copy'); } catch (er) { ok = false; }
      ta.remove();
      return ok;
    }
  }

  function handoffText(t) {
    const a = t.agent ? agentOf(t.agent) : null;
    return CFG.handoff(t, a ? a.name : '', deptName(t.dept));
  }

  /* ---------- 패널(시트): 폰은 아래에서, PC는 오른쪽에서 ---------- */
  const $ = (id) => document.getElementById(id);

  function keepValues(container) {
    const m = {};
    container.querySelectorAll('textarea[id], input[id], select[id]').forEach((el) => { if (el.type !== 'file') m[el.id] = el.value; });
    return m;
  }
  function restoreValues(container, m) {
    Object.keys(m).forEach((id) => { const el = container.querySelector('#' + id); if (el && el.value !== m[id]) el.value = m[id]; });
  }

  function openSheet(title, render, onClose) {
    if (sheetOnClose) { const f = sheetOnClose; sheetOnClose = null; f(); }
    sheetRender = render;
    sheetOnClose = onClose || null;
    $('sheetTitle').textContent = title;
    $('sheetBody').innerHTML = render();
    $('sheet').hidden = false;
    $('sheetBackdrop').hidden = false;
    document.body.classList.add('sheet-open');
    $('sheetBody').scrollTop = 0;
  }
  function refreshSheet(clearIds) {
    if ($('sheet').hidden || !sheetRender) return;
    const body = $('sheetBody');
    const vals = keepValues(body);
    (clearIds || []).forEach((id) => { delete vals[id]; });
    const top = body.scrollTop;
    body.innerHTML = sheetRender();
    restoreValues(body, vals);
    body.scrollTop = top;
  }
  function closeSheet() {
    if ($('sheet').hidden) return;
    $('sheet').hidden = true;
    $('sheetBackdrop').hidden = true;
    document.body.classList.remove('sheet-open');
    sheetRender = null;
    if (listening) Voice.stop();
    if (office) office.select(null);
    if (sheetOnClose) { const f = sheetOnClose; sheetOnClose = null; f(); }
  }

  /* ---------- 홈 ---------- */
  function homeShell() {
    return `<section class="section office-sec">
      <div class="office-top"><h2>오피스</h2><div id="hud" class="hud"></div></div>
      <div class="office-wrap" id="officeWrap"></div>
      <div class="near-bar" id="nearBar"></div>
      <div class="office-ctl">
        <button type="button" class="btn primary" data-meeting="all">전사 회의 소집</button>
        <button type="button" class="btn" data-brief>브리핑 듣기</button>
        <div class="seg" role="group" aria-label="조명" id="daySeg"></div>
      </div>
      <div class="dept-chips" aria-label="대표와 팀 현황" id="deptChips"></div>
    </section>
    <div class="grid2" id="homeDyn"></div>`;
  }

  function daySegHtml() {
    const m = st().settings.dayMode;
    return [['auto', '자동'], ['day', '낮'], ['night', '밤']].map(([v, l]) => `<button type="button" data-daymode="${v}" class="${m === v ? 'on' : ''}" aria-pressed="${m === v}">${l}</button>`).join('');
  }

  function chipsHtml() {
    const p = pending().length;
    const ceo = `<button type="button" class="dept-chip" data-open-today>${av('ceo')}<span><b>레가 대표</b><small>결재 대기 ${p}건</small></span></button><button type="button" class="dept-chip sec" data-secretary>${av('sec')}<span><b>비서실장 레비</b><small>업무 지시하기</small></span></button>`;
    return ceo + CFG.teams.map((d) => {
      const s = deptStatus(d.id);
      const mine = tasks().filter((t) => t.dept === d.id);
      const doing = mine.filter((t) => t.col === 'doing' || t.col === 'todo').length;
      const rev = mine.filter((t) => t.col === 'review').length;
      return `<button type="button" class="dept-chip" data-open-dept="${d.id}" style="--c:${CFG.deptColors[d.id]}"><i class="dot ${ST_CLS[s]}"></i><span><b>${esc(d.name)}</b><small>${s} · 진행 ${doing} · 결재 ${rev}</small></span></button>`;
    }).join('');
  }

  function todayItems() {
    const items = [];
    const p = pending();
    if (p.length) items.push(`<li><button type="button" class="ti" data-route-go="inbox"><span class="ti-k gold">결재</span><span>결재 대기 <b>${p.length}건</b> · ${esc(p.slice(0, 2).map((t) => t.text).join(', '))}${p.length > 2 ? ' 외' : ''}</span></button></li>`);
    CFG.teams.filter((d) => deptStatus(d.id) === '막힘').forEach((d) => items.push(`<li><button type="button" class="ti" data-open-dept="${d.id}"><span class="ti-k red">막힘</span><span><b>${esc(d.name)}</b> 상태가 막힘입니다. 원인을 확인하세요</span></button></li>`));
    const open = tasks().filter((t) => t.col !== 'done');
    open.filter(isOverdue).forEach((t) => items.push(`<li><button type="button" class="ti" data-task="${t.id}"><span class="ti-k red">지연</span><span>${esc(t.text)} ${dueLabel(t)}</span></button></li>`));
    open.filter((t) => t.due === today()).forEach((t) => items.push(`<li><button type="button" class="ti" data-task="${t.id}"><span class="ti-k gold">오늘</span><span>${esc(t.text)}</span></button></li>`));
    open.filter((t) => t.priority === '높음' && t.col !== 'review' && !isOverdue(t) && t.due !== today()).slice(0, 3)
      .forEach((t) => items.push(`<li><button type="button" class="ti" data-task="${t.id}"><span class="ti-k acc">높음</span><span>${esc(t.text)} <small>${esc(colName(t.col))} · ${esc(agentLabel(t))}</small></span></button></li>`));
    return items;
  }

  function homeDynHtml() {
    const items = todayItems();
    const s = SC.summary;
    const f = SC.funnel;
    const d = new Date();
    return `${orgHtml()}<section class="section">
        <div class="section-head"><div><h2>오늘 확인할 것</h2><p>${d.getMonth() + 1}월 ${d.getDate()}일 (${DAYS[d.getDay()]})</p></div>
        <button type="button" class="btn primary" data-open-cmd>새 명령</button></div>
        <ul class="today">${items.length ? items.join('') : '<li class="empty">급한 일이 없습니다. 새 명령을 내려 보세요.</li>'}</ul>
      </section>
      <section class="section">
        <div class="section-head"><div><h2>콜 성적 한눈에</h2><p>정의서 ${esc(D.meta.definitionVersion)} · 채점 기준일 ${esc(D.meta.scoredAt)}</p></div>
        <a class="btn" href="#score">성적표</a></div>
        <div class="mini-kpi">
          <div><span>적중률</span><b class="num">${pct(s.hitRate)}</b></div>
          <div><span>평균 방향수익</span><b class="num ${tone(s.avgDirReturn)}">${pct(s.avgDirReturn, null, true)}</b></div>
          <div><span>시장 대비</span><b class="num ${tone(s.avgExcess)}">${pp(s.avgExcess)}</b></div>
          <div><span>시장 승률</span><b class="num">${pct(s.marketWinRate)}</b></div>
        </div>
        <p class="note">메인 콜 ${f.mainCalls} · 채점 ${f.scored} · 진행중 ${f.open} / 반기 적중률 ${SC.halves.map((h) => pct(h.hitRate)).join(' → ')}</p>
      </section>
      ${routineHtml()}
      ${publishHtml(true)}
      ${metricsHtml()}`;
  }

  function renderHome() {
    const r = roots.home;
    if (!r) return;
    if (!r.dataset.ready) {
      r.innerHTML = homeShell();
      r.dataset.ready = '1';
    }
    $('daySeg').innerHTML = daySegHtml();
    $('hud').innerHTML = hudHtml();
    $('deptChips').innerHTML = chipsHtml();
    $('homeDyn').innerHTML = homeDynHtml();
    renderNear();
    if (!office && route === 'home') {
      office = window.LHQOffice.mount($('officeWrap'), {
        getStatus: deptStatus,
        getDayMode: () => st().settings.dayMode,
        getCharScale: () => charScaleValue(),
        getPending: () => pending().length,
        isActive: () => route === 'home',
        keysAllowed: () => $('modal').hidden,
        getLine,
        getBoardText,
        onNear: (a) => { nearAgent = a; renderNear(); },
        onPick
      });
    }
  }

  let nearAgent = null;
  const CHAR_KEY = 'lhq.charScale';
  function charScaleValue() {
    try { const v = Number(localStorage.getItem(CHAR_KEY)); return v > 0 ? v : 0.7; } catch (e) { return 0.7; }
  }
  function charSegHtml() {
    const v = charScaleValue();
    return [[0.7, '작게'], [1, '보통']].map(([n, l]) => `<button type="button" data-charscale="${n}" class="${Math.abs(v - n) < 0.01 ? 'on' : ''}" aria-pressed="${Math.abs(v - n) < 0.01}">${l}</button>`).join('');
  }
  function renderNear() {
    const el = $('nearBar');
    if (!el) return;
    const a = nearAgent;
    if (a && a.id === 'sec') { el.innerHTML = `<span>${av('sec', 'sm')}<b>레비 실장</b> 옆입니다</span><div class="btn-row"><button type="button" class="btn primary" data-secretary>비서에게 명령</button></div>`; return; }
    el.innerHTML = a
      ? `<span>${av(a.id, 'sm')}<b>${esc(a.name)}</b> 옆에 있습니다</span><div class="btn-row"><button type="button" class="btn primary" data-talk="${a.id}">대화하기</button><button type="button" class="btn" data-open-cmd="${a.dept}" data-agent="${a.id}">지시</button></div>`
      : '<span class="muted">바닥을 눌러 이동, 직원을 누르면 대화. 커피머신·전광판·서버랙·ON AIR·오락기도 눌러 보세요.<em>방향키 · WASD</em></span>';
  }

  function onPick(p) {
    if (p.type === 'agent') return p.agent.id === 'sec' ? openSecretary() : openTalk(p.agent.id);
    if (p.type === 'ceo') return openToday();
    if (p.type !== 'hotspot') return;
    const go = (h) => setTimeout(() => { location.hash = h; }, 450);
    switch (p.id) {
      case 'coffee': coffeeBreak(); break;
      case 'board': go('#score'); break;
      case 'desk': go('#inbox'); break;
      case 'whiteboard': go('#board'); break;
      case 'rack': openCalls(); break;
      case 'onair': openPublish(); break;
      case 'table': callMeeting(null); break;
      case 'arcade': {
        const m = agentOf('ant');
        if (m && m.url) { const a = document.createElement('a'); a.href = m.url; a.target = '_blank'; a.rel = 'noopener'; document.body.appendChild(a); a.click(); a.remove(); }
        break;
      }
      default: break;
    }
  }

  /* ---------- 회사 성장(HUD), 발행, 채널, 콜 기록, 커피 ---------- */
  function hudHtml() {
    const g = st().game;
    const lvl = Store.levelOf(g.xp);
    const max = lvl >= CFG.levels.length;
    const prog = max ? 100 : g.xp % 100;
    return `<button type="button" class="hud-btn" data-open-badges aria-label="회사 성장 단계와 배지 보기">
      <span class="lvl">Lv.${lvl} ${esc(CFG.levels[lvl - 1])}</span>
      <span class="xp" aria-hidden="true"><i style="width:${prog}%"></i></span>
      <small class="num">${g.xp} XP</small>
      <span class="chip"><b class="num">${g.streak}</b>일 출근</span>
      <span class="chip">배지 <b class="num">${g.badges.length}</b></span>
    </button>`;
  }

  function getBoardText() {
    const s = SC.summary;
    const c = st().publish.counts;
    const pubs = CFG.publish.map((p) => `${p.label} ${c[p.id] || 0}/${p.target}`).join(' · ');
    return `${SC.funnel.posts}편 · 적중률 ${pct(s.hitRate)} · 평균 ${pct(s.avgDirReturn, null, true)}   |   이번 주 발행 ${pubs}`;
  }

  function getLine(agent) {
    const v = CFG.voice[agent.id] || { idle: ['…'] };
    if (!agent.dept) return v.idle[Math.floor(Math.random() * v.idle.length)];
    const s = deptStatus(agent.dept);
    if (s === '막힘') return '대표님, 막혔어요…';
    const doing = tasks().find((t) => t.col === 'doing' && t.dept === agent.dept && (!t.agent || t.agent === agent.id));
    if (doing && Math.random() < 0.6) return (doing.text.length > 12 ? doing.text.slice(0, 12) + '…' : doing.text);
    if (s === '대기') return ['커피 한 잔…', '지시 기다리는 중', '손이 비어요'][Math.floor(Math.random() * 3)];
    return v.idle[Math.floor(Math.random() * v.idle.length)];
  }

  function publishHtml(compact) {
    const pub = st().publish;
    const c = pub.counts;
    const done = CFG.publish.every((p) => (c[p.id] || 0) >= p.target);
    return `<section class="section" id="pubSec">
      <div class="section-head"><div><h2>이번 주 발행</h2><p>${esc(pub.week)} · 전략 v2 목표 롱폼 2 · 쇼츠 3~4 · 카드뉴스 2</p></div>
      ${done ? '<span class="badge ok">주간 목표 달성</span>' : ''}</div>
      <div class="pub">${CFG.publish.map((p) => {
        const n = c[p.id] || 0;
        const goal = p.stretch || p.target;
        return `<div class="pub-row">
          <div class="pub-k"><b>${esc(p.label)}</b><span class="num">${n} / ${p.target}${p.stretch ? ` (최대 ${p.stretch})` : ''}</span></div>
          <div class="track big"><span class="fill ${n >= p.target ? 'ok' : 'acc'}" style="left:0;width:${Math.min(100, (n / goal) * 100)}%"></span><i class="mark" style="left:${(p.target / goal) * 100}%"></i></div>
          <div class="pub-btns"><button type="button" class="btn sm ghost" data-pub="${p.id}" data-d="-1" aria-label="${esc(p.label)} 하나 빼기">−</button><button type="button" class="btn sm primary" data-pub="${p.id}" data-d="1" aria-label="${esc(p.label)} 발행 하나 추가">+1</button></div>
        </div>`;
      }).join('')}</div>
      ${!compact && pub.history.length ? `<p class="note">지난주: ${pub.history.slice(-4).reverse().map((h) => `${esc(h.week)} ${CFG.publish.map((p) => `${p.label} ${h.counts[p.id] || 0}`).join('·')}`).join(' / ')}</p>` : ''}
    </section>`;
  }

  function metricsHtml() {
    const m = st().metrics;
    const hist = m.history;
    const prev = hist.length > 1 ? hist[hist.length - 2].values : null;
    return `<section class="section">
      <div class="section-head"><div><h2>채널 성장</h2><p>기준일 ${esc(m.asOf)} · 다음 목표까지</p></div>
      <button type="button" class="btn" data-open-metrics>수치 갱신</button></div>
      <div class="metrics">${CFG.metrics.map((d) => {
        const v = m.values[d.id];
        const next = d.steps.find((x) => x > v) || d.steps[d.steps.length - 1];
        const prevStep = [0].concat(d.steps).filter((x) => x <= v).pop();
        const ratio = next > prevStep ? (v - prevStep) / (next - prevStep) : 1;
        const delta = prev && Number.isFinite(prev[d.id]) ? v - prev[d.id] : null;
        return `<div class="metric">
          <div class="m-top"><span class="muted small">${esc(d.ch)} ${esc(d.label)}</span>${delta ? `<span class="small ${tone(delta)}">${delta > 0 ? '+' : ''}${delta.toLocaleString('ko-KR')}</span>` : ''}</div>
          <b class="num">${v.toLocaleString('ko-KR')}</b>
          <div class="track"><span class="fill acc" style="left:0;width:${Math.max(2, Math.min(100, ratio * 100))}%"></span></div>
          <small class="muted">${v >= next ? '목표 달성' : `다음 ${next.toLocaleString('ko-KR')}까지 ${(next - v).toLocaleString('ko-KR')}`}</small>
        </div>`;
      }).join('')}</div>
    </section>`;
  }

  function openMetrics() {
    openSheet('채널 수치 갱신', () => {
      const v = st().metrics.values;
      return `<div class="form">
        <p class="muted small">각 앱에서 지금 숫자를 보고 바뀐 것만 고치세요. 저장하면 날짜별로 기록되어 증감이 계산됩니다.</p>
        ${CFG.metrics.map((d) => `<label class="frow"><span>${esc(d.ch)} ${esc(d.label)}</span><input type="number" inputmode="numeric" min="0" id="m-${d.id}" value="${v[d.id]}"></label>`).join('')}
        <div class="btn-row end"><button type="button" class="btn primary wide" data-save-metrics>저장</button></div>
      </div>`;
    });
  }

  function openPublish() {
    openSheet('방송국 · 주간 발행', () => publishHtml(false) + `<p class="muted small">발행할 때마다 +1을 누르세요. 주가 바뀌면 자동으로 새 주가 시작되고 지난주 기록은 남습니다.</p>
      <div class="btn-row"><button type="button" class="btn" data-open-metrics>채널 수치 갱신</button><button type="button" class="btn" data-talk="yt">유튜브와 대화</button><button type="button" class="btn" data-talk="ig">인스타와 대화</button></div>`);
  }

  function openCalls() {
    openSheet('서버랙 · 콜 기록', () => {
      const calls = st().calls;
      const fresh = calls.filter((c) => !c.exported).length;
      return `<div class="form">
        <p class="muted small">새 콜을 남기면 구글 시트 '콜장부' 열 순서(A~Q) 그대로 복사됩니다. 시트 첫 빈 행 A열에 붙여 넣으면 판정은 시트가 자동으로 계산합니다.</p>
        <div class="frow2">
          <label class="frow"><span>게시일</span><input type="date" id="c-date" value="${today()}"></label>
          <label class="frow"><span>채널</span><select id="c-channel">${['블로그', '카페', '유튜브', '인스타', '스레드', '텔레그램'].map((x) => `<option>${x}</option>`).join('')}</select></label>
          <label class="frow"><span>티커</span><input type="text" id="c-ticker" autocapitalize="characters" placeholder="NVDA 또는 NASDAQ:NVDA"></label>
          <label class="frow"><span>방향</span><select id="c-dir"><option>상승</option><option>하락</option></select></label>
          <label class="frow"><span>배수</span><select id="c-mult"><option value="1">1 (일반)</option><option value="2">2배</option><option value="3">3배</option></select></label>
          <label class="frow"><span>확신도</span><select id="c-conf"><option>보통</option><option>강</option><option>약</option></select></label>
          <label class="frow"><span>목표가</span><input type="number" inputmode="decimal" id="c-target" placeholder="선택"></label>
          <label class="frow"><span>손절가</span><input type="number" inputmode="decimal" id="c-stop" placeholder="선택"></label>
          <label class="frow"><span>기간(일)</span><input type="number" inputmode="numeric" id="c-period" placeholder="비우면 91"></label>
        </div>
        <label class="frow"><span>근거 한 줄</span><input type="text" id="c-note" maxlength="80" placeholder="예: 저점 반전 확인, 목표가 대비 30% 할인"></label>
        <div class="btn-row end"><button type="button" class="btn primary wide" data-save-call>콜 기록</button></div>
        <h4>기록 <small>${calls.length}건 · 시트에 안 옮긴 것 ${fresh}건</small></h4>
        <div class="btn-row"><button type="button" class="btn primary" data-copy-calls="new" ${fresh ? '' : 'disabled'}>새 기록 복사 (${fresh})</button><button type="button" class="btn" data-copy-calls="all" ${calls.length ? '' : 'disabled'}>전체 복사</button></div>
        <ul class="calls-log">${calls.slice(0, 20).map((c) => `<li><span class="badge ${c.dir === '상승' ? 'top' : 'worst'}">${c.dir}</span><b>${esc(c.sym)}</b>${c.mult > 1 ? `<span class="badge thin">${c.mult}x</span>` : ''}<small class="muted">${esc(c.callId)}${c.exported ? ' · 시트 반영' : ''}</small><button type="button" class="icon-btn" data-del-call="${c.id}" aria-label="삭제">✕</button></li>`).join('') || '<li class="empty">아직 기록이 없습니다</li>'}</ul>
      </div>`;
    });
  }

  function coffeeBreak() {
    const list = CFG.insights();
    let i = Math.floor(Math.random() * list.length);
    if (i === lastInsight) i = (i + 1) % list.length;
    lastInsight = i;
    U.toast('커피 한 잔. ' + list[i], 'ok', 6000);
  }

  function openBadges() {
    openSheet('회사 성장', () => {
      const g = st().game;
      const lvl = Store.levelOf(g.xp);
      return `<div>
        <p class="lead">Lv.${lvl} <b>${esc(CFG.levels[lvl - 1])}</b> · ${g.xp} XP · 출근 ${g.streak}일 연속</p>
        <p class="muted small">XP: 지시 +${CFG.xpRule.task}, 보고 +${CFG.xpRule.report}, 결재 승인 +${CFG.xpRule.approve}, 발행 +${CFG.xpRule.publish}, 주간 목표 +${CFG.xpRule.weekGoal}, 콜 기록 +${CFG.xpRule.call}, 채널 수치 갱신 +${CFG.xpRule.metrics}, 출근 +${CFG.xpRule.checkin}. 100XP마다 다음 단계.</p>
        <ol class="levels">${CFG.levels.map((n, i) => `<li class="${i + 1 <= lvl ? 'on' : ''}">Lv.${i + 1} ${esc(n)}</li>`).join('')}</ol>
        <h4>배지</h4>
        <ul class="badges">${Object.keys(CFG.badges).map((id) => `<li class="${g.badges.includes(id) ? 'on' : ''}"><span>${g.badges.includes(id) ? '★' : '☆'}</span>${esc(CFG.badges[id])}</li>`).join('')}</ul>
      </div>`;
    });
  }

  /* ---------- 직원과 대화 ---------- */
  function greet(id) {
    const a = agentOf(id);
    const v = CFG.voice[id] || {};
    const s = deptStatus(a.dept);
    const mine = tasks().filter((t) => t.dept === a.dept && (!t.agent || t.agent === id) && t.col !== 'done');
    const doing = mine.find((t) => t.col === 'doing');
    const rev = mine.filter((t) => t.col === 'review').length;
    let msg;
    if (s === '막힘') msg = `대표님, 저 지금 막혔어요. ${(mine.find((t) => t.memo) || doing || mine[0] || { text: '' }).text} 쪽을 같이 봐 주세요.`;
    else if (doing) msg = `${doing.code} ${doing.text} 진행 중입니다. ${v.busy || ''}`;
    else if (mine.length) msg = `할 일 ${mine.length}건 있어요. ${v.hi || ''}`;
    else msg = `지금 손이 비어요. 지시 주세요! ${v.hi || ''}`;
    if (rev) msg += ` 결재 올린 것 ${rev}건 있습니다.`;
    return { who: 'them', text: msg.trim() };
  }

  function clip(x, n) { return x.length > n ? x.slice(0, n) + '…' : x; }

  function respond(id, q) {
    const a = agentOf(id);
    const mine = tasks().filter((t) => t.dept === a.dept && (!t.agent || t.agent === id));
    const open = mine.filter((t) => t.col !== 'done');
    const doing = open.filter((t) => t.col === 'doing');
    const todo = open.filter((t) => t.col === 'todo');
    const late = open.filter(isOverdue);
    const btn = (attrs, label) => `<button type="button" class="chip-btn" ${attrs}>${esc(label)}</button>`;
    const taskBtns = (list) => list.slice(0, 4).map((t) => btn(`data-task="${t.id}"`, `${t.code} ${clip(t.text, 16)}`));
    const s = SC.summary;

    if (/회의\s*실|모여|와\s*줘|오세요|와라/.test(q)) {
      setTimeout(() => callMeeting(a.dept), 300);
      return { text: '네, 회의실로 갈게요!' };
    }
    const stWord = q.match(/(가동|대기|막힘)\s*(으로|로)?\s*(바꿔|해|변경|전환)/);
    if (stWord) { Store.setStatus(a.dept, stWord[1]); return { text: `${deptName(a.dept)} 상태를 ${stWord[1]}으로 바꿨습니다.` }; }
    const imperative = /(해\s*줘|해\s*주세요|하세요|해라|부탁|만들어|올려|정리해|작성|검증해|찍어|준비해|분석해|써\s*줘|확인해\s*줘|조사|업데이트해|뽑아|짜\s*줘|기획해)/.test(q);
    if (imperative && q.length >= 8) return makeTaskReply(id, q);
    if (/뭐\s*해|진행|상황|어디까지|하고\s*있|요즘/.test(q)) {
      if (doing.length) return { text: `지금 ${doing.map((t) => `${t.code} ${clip(t.text, 20)}`).join(', ')} 진행 중입니다.${todo.length ? ` 대기 중인 할 일 ${todo.length}건.` : ''}`, actions: taskBtns(doing.concat(todo)) };
      if (todo.length) return { text: `진행 중인 건 없고 할 일 ${todo.length}건이 대기 중입니다. 시작할까요?`, actions: taskBtns(todo) };
      return { text: '손이 비어 있어요. 지시 주세요!' };
    }
    if (/막힌|막혔|문제|이슈|어려|안\s*돼|도움|힘들/.test(q)) {
      const rej = open.find((t) => t.memo);
      const parts = [];
      if (deptStatus(a.dept) === '막힘') parts.push('네, 막혀 있어요.');
      if (rej) parts.push(`반려된 ${rej.code}: "${clip(rej.memo, 40)}" 수정 중입니다.`);
      if (late.length) parts.push(`마감 지난 일 ${late.length}건 있습니다.`);
      if (!parts.length) parts.push('지금은 막힌 게 없습니다.');
      return { text: parts.join(' '), actions: taskBtns(late.concat(rej ? [rej] : [])) };
    }
    if (/보고|결과|끝났|완료|다\s*했/.test(q)) {
      const rep = mine.filter((t) => t.report).sort((x, y) => (x.updatedAt < y.updatedAt ? 1 : -1))[0];
      if (rep) return { text: `가장 최근 보고는 ${rep.code} ${clip(rep.text, 24)}입니다 (${colName(rep.col)}).`, actions: [btn(`data-task="${rep.id}"`, '보고 보기'), btn('data-route-go="inbox"', '결재함')] };
      return { text: '아직 올린 보고가 없습니다. 제 답을 받으시면 업무 상세에 붙여 넣어 주세요.' };
    }
    if (/성적|적중|수익|콜\s*장부|승률/.test(q)) {
      return { text: `메인 콜 ${SC.funnel.mainCalls}건 적중률 ${pct(s.hitRate)}, 평균 방향수익 ${pct(s.avgDirReturn, null, true)}, 시장 대비 ${pp(s.avgExcess)}입니다. 반기 흐름은 ${SC.halves.map((h) => pct(h.hitRate)).join(' → ')}.`, actions: [btn('data-route-go="score"', '성적표 열기')] };
    }
    if (/구독|팔로워|이웃|조회|채널|발행/.test(q)) {
      const v = st().metrics.values;
      const c = st().publish.counts;
      return { text: `유튜브 구독 ${v.yt_subs}, 인스타 팔로워 ${v.ig_followers}, 블로그 이웃 ${v.blog_neighbors.toLocaleString('ko-KR')}, 신호봇 구독 ${v.tg_subs}. 이번 주 발행 ${CFG.publish.map((p) => `${p.label} ${c[p.id] || 0}/${p.target}`).join(', ')}.`, actions: [btn('data-open-publish', '주간 발행'), btn('data-open-metrics', '수치 갱신')] };
    }
    if (imperative) return makeTaskReply(id, q);
    return { text: `${(CFG.voice[id] || {}).hi || ''} 이 말씀을 지시로 받을까요?`, actions: [btn(`data-talk-task="${id}"`, '지시로 등록'), btn(`data-open-cmd="${a.dept}" data-agent="${id}"`, '세부 설정해서 지시')], pending: q };
  }

  function makeTaskReply(id, q) {
    const a = agentOf(id);
    const p = Cmd.parse(q);
    const t = Store.addTask({ text: p.intent === 'task' ? p.text : q, dept: a.dept, agent: id, priority: p.priority || '보통', autonomy: p.autonomy || '확인 후', due: p.due || null, col: 'todo', silent: true });
    if (t && office) office.dispatch([id]);
    if (!t) return { text: '지시 내용을 다시 말씀해 주세요.' };
    return {
      text: `알겠습니다! ${t.code}로 접수했어요. 우선순위 ${t.priority}${t.due ? `, 마감 ${t.due}` : ''}, ${t.autonomy}. 지시서를 복사해서 저에게 붙여 주세요.`,
      actions: [`<button type="button" class="chip-btn" data-copy="${t.id}">지시서 복사</button>`, `<button type="button" class="chip-btn" data-task="${t.id}">상세</button>`]
    };
  }

  function talkHtml(id) {
    const a = agentOf(id);
    const s = deptStatus(a.dept);
    const msgs = chats[id] || [];
    const quick = ['지금 뭐 해?', '막힌 거 있어?', '보고 줘', '성적 알려 줘', '채널 현황', '회의실로 와'];
    return `<div class="talk">
      <div class="talk-head">
        <span class="avatar" style="--c:${CFG.deptColors[a.dept]}">${av(a.id, 'lg')}</span>
        <div><b>${esc(a.name)}${a.lead ? ' <span class="badge lead">팀장</span>' : ''}</b><small>${esc(a.title)} · ${esc(deptName(a.dept))}</small></div>
        <div class="seg status-seg">${Store.STATUSES.map((x) => `<button type="button" class="${ST_CLS[x]} ${s === x ? 'on' : ''}" data-status="${x}" data-sdept="${a.dept}" aria-pressed="${s === x}">${x}</button>`).join('')}</div>
      </div>
      <ol class="chat" id="chatLog">${msgs.map((m) => `<li class="msg ${m.who}"><p>${esc(m.text)}</p>${m.actions && m.actions.length ? `<div class="acts">${m.actions.join('')}</div>` : ''}</li>`).join('')}</ol>
      <div class="quick">${quick.map((x) => `<button type="button" class="chip-btn" data-talk-q="${id}" data-q="${esc(x)}">${esc(x)}</button>`).join('')}</div>
      <div class="talk-input">
        <button type="button" class="icon-btn mic-mini ${listening ? 'on' : ''}" data-mic="talkText" aria-label="음성으로 말하기">${MIC_SVG}</button>
        <label class="sr-only" for="talkText">${esc(a.name)}에게 말하기</label>
        <textarea id="talkText" rows="2" placeholder="${esc(a.name)}에게 지시하거나 물어보세요"></textarea>
        <button type="button" class="btn primary" data-talk-send="${id}">보내기</button>
      </div>
    </div>`;
  }

  function scrollChat() {
    const body = $('sheetBody');
    if (body) body.scrollTop = body.scrollHeight;
  }

  function openTalk(id) {
    const a = agentOf(id);
    if (!a || !a.dept) return;
    if (!chats[id]) chats[id] = [greet(id)];
    if (office) office.select(id);
    openSheet(`${a.name}와 대화`, () => talkHtml(id));
    setTimeout(scrollChat, 30);
  }

  function talkSend(id, text) {
    const q = String(text || '').trim();
    if (!q) { U.toast('할 말을 입력하거나 마이크를 누르세요', 'warn'); return; }
    chats[id].push({ who: 'me', text: q });
    const r = respond(id, q);
    chats[id].push({ who: 'them', text: r.text, actions: r.actions || [] });
    if (r.pending) chats[id].pendingText = r.pending;
    if (chats[id].length > 60) chats[id].splice(1, chats[id].length - 60);
    refreshSheet(['talkText']);
    setTimeout(scrollChat, 30);
  }

  /* ---------- 보드 ---------- */
  function cardHtml(t) {
    let acts = '';
    if (t.col === 'todo') acts = `<button type="button" class="btn sm" data-move="${t.id}" data-col="doing">진행 시작</button>`;
    else if (t.col === 'doing') acts = `<button type="button" class="btn sm ghost" data-move="${t.id}" data-col="todo">할 일로</button><button type="button" class="btn sm" data-task="${t.id}" data-focus="report">보고 받기</button>`;
    else if (t.col === 'review') acts = `<button type="button" class="btn sm ghost" data-task="${t.id}" data-focus="memo">반려</button><button type="button" class="btn sm primary" data-approve="${t.id}">승인</button>`;
    else acts = `<button type="button" class="btn sm ghost" data-move="${t.id}" data-col="doing">다시 열기</button>`;
    return `<article class="tcard ${isOverdue(t) ? 'late' : ''}">
      <div class="tc-top">${dchip(t.dept)}${pri(t.priority)}${dueLabel(t)}<span class="code">${esc(t.code)}</span></div>
      <button type="button" class="tc-title" data-task="${t.id}">${esc(t.text)}</button>
      <div class="tc-meta">${esc(agentLabel(t))} · ${esc(t.autonomy)}${t.memo ? ' · <span class="down">반려 메모 있음</span>' : ''}</div>
      <div class="tc-acts">${acts}</div>
    </article>`;
  }

  function renderBoard() {
    const r = roots.board;
    if (!r) return;
    const list = tasks().filter((t) => board.filter === 'all' || t.dept === board.filter);
    const rank = { 높음: 0, 보통: 1, 낮음: 2 };
    const sorted = (col) => list.filter((t) => t.col === col).sort((a, b) => (rank[a.priority] - rank[b.priority]) || ((a.due || '9') < (b.due || '9') ? -1 : 1));
    const fb = (id, label) => {
      const n = tasks().filter((t) => t.col !== 'done' && (id === 'all' || t.dept === id)).length;
      return `<button type="button" data-filter="${id}" class="${board.filter === id ? 'on' : ''}" aria-pressed="${board.filter === id}">${label} <small>${n}</small></button>`;
    };
    r.innerHTML = `<section class="section">
      <div class="section-head"><div><h2>업무 보드</h2><p>업무를 선택해 단계를 변경하세요</p></div>
        <button type="button" class="btn primary" data-open-cmd>새 명령</button></div>
      <div class="seg wrap" role="group" aria-label="부서 필터">${fb('all', '전체')}${CFG.teams.map((d) => fb(d.id, SHORT[d.id])).join('')}</div>
      <div class="seg col-tabs" role="group" aria-label="단계 선택">${Store.COLS.map((c) => `<button type="button" data-colview="${c.id}" class="${board.col === c.id ? 'on' : ''}">${c.name} <small>${sorted(c.id).length}</small></button>`).join('')}</div>
      <div class="board" data-active="${board.col}">
        ${Store.COLS.map((c) => {
          const items = sorted(c.id);
          return `<div class="bcol" data-col="${c.id}"><h3>${c.name} <span class="num">${items.length}</span></h3>${items.length ? items.map(cardHtml).join('') : '<p class="empty">비어 있음</p>'}</div>`;
        }).join('')}
      </div>
    </section>`;
  }

  /* ---------- 결재함 ---------- */
  function renderInbox() {
    const r = roots.inbox;
    if (!r) return;
    const vals = keepValues(r);
    const p = pending().slice().sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1));
    const hist = [];
    tasks().forEach((t) => t.history.forEach((h) => { if (h.kind === 'approve' || h.kind === 'reject') hist.push({ t, h }); }));
    hist.sort((a, b) => (a.h.at < b.h.at ? 1 : -1));
    r.innerHTML = `<section class="section">
        <div class="section-head"><div><h2>대표 결재함</h2><p>${p.length ? `${p.length}건이 대표 결재를 기다립니다` : '대기 중인 결재가 없습니다'}</p></div></div>
        <div class="appr-list">${p.length ? p.map((t) => `<article class="appr">
          <div class="tc-top">${dchip(t.dept)}${pri(t.priority)}<span class="code">${esc(t.code)}</span><span class="muted small">보고 ${esc(reportAt(t))}</span></div>
          <h3>${esc(t.text)}</h3>
          <p class="muted small">${esc(agentLabel(t))} · ${esc(t.autonomy)}</p>
          <div class="report">${t.report ? esc(t.report) : '<span class="muted">보고 내용이 없습니다. 상세에서 보고를 붙여 넣을 수 있습니다.</span>'}</div>
          <div class="btn-row end">
            <button type="button" class="btn ghost" data-task="${t.id}">상세</button>
            <button type="button" class="btn" data-reject-open="${t.id}">반려</button>
            <button type="button" class="btn primary" data-approve="${t.id}">승인</button>
          </div>
          <div class="reject-box" ${openRejects.has(t.id) ? '' : 'hidden'}>
            <label class="small muted" for="rej-${t.id}">수정 요청 내용</label>
            <textarea id="rej-${t.id}" placeholder="무엇을 고쳐서 다시 올릴지 적어 주세요"></textarea>
            <div class="btn-row end"><button type="button" class="btn ghost" data-reject-cancel="${t.id}">취소</button><button type="button" class="btn danger" data-reject="${t.id}">반려 확정</button></div>
          </div>
        </article>`).join('') : '<p class="empty">새 보고가 올라오면 여기에 쌓입니다.</p>'}</div>
      </section>
      <section class="section">
        <div class="section-head"><div><h2>결재 이력</h2><p>최근 30건</p></div></div>
        <ol class="hist">${hist.length ? hist.slice(0, 30).map(({ t, h }) => `<li><span class="badge ${h.kind === 'approve' ? 'ok' : 'no'}">${h.kind === 'approve' ? '승인' : '반려'}</span><button type="button" class="link" data-task="${t.id}">${esc(t.code)} ${esc(t.text)}</button><small>${esc(U.fmtTime(h.at))}${h.kind === 'reject' ? ' · ' + esc(h.text.replace(/^반려: /, '')) : ''}</small></li>`).join('') : '<li class="empty">아직 결재 이력이 없습니다.</li>'}</ol>
      </section>`;
    restoreValues(r, vals);
  }

  /* ---------- 명령 패널 ---------- */
  function cmdParsedHtml() {
    const c = cmdDraft;
    if (!c || !c.text.trim()) return '<p class="muted small">명령을 말하거나 적으면 담당·우선순위·마감을 자동으로 채웁니다.</p>';
    if (c.intent !== 'task') {
      const label = c.intent === 'meeting' ? `회의 소집${c.dept ? ` (${deptName(c.dept)})` : ' (전사)'}` : c.label || '';
      return `<div class="parsed"><p>이렇게 이해했어요: <b>${esc(label)}</b></p></div>`;
    }
    const agents = CFG.agents.filter((a) => a.dept === c.dept);
    const seg = (f, opts) => `<div class="seg wrap">${opts.map((o) => `<button type="button" data-f="${f}" data-v="${esc(o[0])}" class="${c[f] === o[0] ? 'on' : ''}" aria-pressed="${c[f] === o[0]}">${esc(o[1])}</button>`).join('')}</div>`;
    return `<div class="parsed">
      ${c.deptGuessed && !c.touched.has('dept') ? '<p class="small warn-text">담당 부서를 찾지 못해 기획팀으로 넣었습니다. 바로 아래에서 바꿀 수 있습니다.</p>' : ''}
      <div class="field"><span>부서</span>${seg('dept', CFG.teams.map((d) => [d.id, SHORT[d.id]]))}</div>
      <div class="field"><span>담당</span><select id="cmdAgent"><option value="">${esc(deptName(c.dept))} 전체</option>${agents.map((a) => `<option value="${a.id}" ${c.agent === a.id ? 'selected' : ''}>${esc(a.name)} · ${esc(a.title)}</option>`).join('')}</select></div>
      <div class="field"><span>우선순위</span>${seg('priority', Store.PRIORITIES.map((p) => [p, p]))}</div>
      <div class="field"><span>자율성</span>${seg('autonomy', Store.AUTONOMY.map((p) => [p, p]))}</div>
      <div class="field"><span>마감</span><input type="date" id="cmdDue" value="${esc(c.due || '')}"></div>
    </div>`;
  }

  function reparse(text) {
    const p = Cmd.parse(text);
    const c = cmdDraft;
    c.text = text;
    c.intent = p.intent === 'empty' ? 'task' : p.intent;
    c.label = p.label;
    if (p.intent === 'meeting') c.mdept = p.dept;
    if (p.intent === 'task') {
      ['dept', 'priority', 'autonomy', 'due'].forEach((f) => { if (!c.touched.has(f)) c[f] = p[f]; });
      if (!c.touched.has('agent') && !c.touched.has('dept')) c.agent = p.agent;
      if (c.agent && agentOf(c.agent).dept !== c.dept) c.agent = null;
      c.deptGuessed = p.deptGuessed;
    }
    const box = $('cmdParsed');
    if (box) box.innerHTML = cmdParsedHtml();
    const run = document.querySelector('[data-cmd-run]');
    if (run) run.textContent = c.intent === 'task' ? '명령 내리기' : c.intent === 'meeting' ? '회의 소집' : c.intent === 'briefing' ? '브리핑 듣기' : '열기';
  }

  function openCommand(prefill, presetDept) {
    cmdDraft = { text: '', intent: 'task', dept: presetDept || 'plan', agent: null, priority: '보통', autonomy: '확인 후', due: null, deptGuessed: !presetDept, touched: new Set(presetDept ? ['dept'] : []) };
    const examples = ['뮤즈, SOXL 적립 검증 기획안 금요일까지 급하게', '클로드 엔비디아 판정편 숫자 검증 내일까지 결재 받아', '피클맨 이번 주 쇼츠 3편 알아서', '전사 회의 소집', '브리핑 읽어 줘'];
    openSheet(presetDept ? `${deptName(presetDept)}에 명령` : '새 명령', () => `<div class="cmd">
      <button type="button" class="mic-btn ${listening ? 'on' : ''}" data-mic aria-label="${listening ? '받아쓰기 멈추기' : '음성으로 명령하기'}">${MIC_SVG}<span id="micLabel">${listening ? '듣는 중… 누르면 멈춤' : '눌러서 말하기'}</span></button>
      <p class="hint">${Voice.supported() ? '말이 끝나면 자동으로 입력됩니다. 내용을 확인하고 명령 내리기를 누르세요.' : '이 브라우저에서는 바로 받아쓰기가 안 됩니다. 입력창을 누르고 키보드의 마이크 버튼으로 말해도 됩니다.'}</p>
      <label class="sr-only" for="cmdText">명령 내용</label>
      <textarea id="cmdText" rows="3" placeholder="예: 뮤즈, SOXL 적립 검증 기획안 금요일까지 급하게"></textarea>
      <div id="cmdParsed">${cmdParsedHtml()}</div>
      <div class="btn-row end"><button type="button" class="btn primary wide" data-cmd-run>명령 내리기</button></div>
      <p class="small muted">예시를 누르면 입력됩니다</p>
      <div class="examples">${examples.map((x) => `<button type="button" class="chip-btn" data-example="${esc(x)}">${esc(x)}</button>`).join('')}</div>
    </div>`, () => { cmdDraft = null; });
    const ta = $('cmdText');
    if (prefill) { ta.value = prefill; reparse(prefill); }
    if (window.matchMedia('(pointer:fine)').matches) ta.focus();
  }

  function runCommand() {
    const ta = $('cmdText');
    const c = cmdDraft;
    if (!ta || !c) return;
    const text = ta.value.trim();
    if (!text) { U.toast('명령을 말하거나 적어 주세요', 'warn'); ta.focus(); return; }
    reparse(text);
    if (c.intent === 'nav') { closeSheet(); location.hash = '#' + Cmd.parse(text).route; return; }
    if (c.intent === 'meeting') { closeSheet(); callMeeting(c.mdept || null); return; }
    if (c.intent === 'briefing') { closeSheet(); speakBriefing(); return; }
    const t = Store.addTask({ text: c.text, dept: c.dept, agent: c.agent, priority: c.priority, autonomy: c.autonomy, due: c.due, col: 'todo' });
    if (t) openTask(t.id, 'handoff');
  }

  function toggleMic(target) {
    const tid = target || 'cmdText';
    if (listening) { Voice.stop(); return; }
    const ta = $(tid);
    const sync = (txt) => { const el = $(tid); if (el) { el.value = txt; if (tid === 'cmdText') reparse(txt); } };
    const ok = Voice.listen({
      onText: sync,
      onEnd: (fin) => {
        listening = false;
        updateMic();
        if (fin) { sync(fin); U.toast(tid === 'cmdText' ? '받아쓰기 완료. 확인 후 명령 내리기를 누르세요' : '받아쓰기 완료. 보내기를 누르세요'); }
      },
      onError: (err) => {
        listening = false;
        updateMic();
        const msg = err === 'no-speech' ? '말소리가 들리지 않았습니다. 다시 눌러 말해 주세요'
          : err === 'not-allowed' || err === 'service-not-allowed' ? '마이크 권한이 막혀 있습니다. 입력창의 키보드 마이크로 말해 주세요'
            : err === 'unsupported' ? '이 브라우저는 바로 받아쓰기를 지원하지 않습니다. 키보드 마이크를 쓰세요'
              : '받아쓰기를 시작하지 못했습니다. 키보드 마이크를 쓰세요';
        U.toast(msg, 'warn', 3600);
        const el = $(tid);
        if (el && err !== 'no-speech') el.focus();
      }
    });
    if (ok) { listening = true; updateMic(); if (ta && !ta.value) ta.placeholder = '듣는 중…'; }
  }
  function updateMic() {
    document.querySelectorAll('[data-mic]').forEach((b) => {
      b.classList.toggle('on', listening);
      b.setAttribute('aria-label', listening ? '받아쓰기 멈추기' : '음성으로 말하기');
    });
    const l = $('micLabel');
    if (l) l.textContent = listening ? '듣는 중… 누르면 멈춤' : '눌러서 말하기';
  }

  /* ---------- 업무 상세 ---------- */
  function taskHtml(id) {
    const t = tasks().find((x) => x.id === id);
    if (!t) return '<p class="empty">삭제된 업무입니다.</p>';
    const agents = CFG.agents.filter((a) => a.dept === t.dept);
    const seg = (f, opts) => `<div class="seg wrap">${opts.map((o) => `<button type="button" data-tf="${f}" data-v="${esc(o)}" data-id="${t.id}" class="${t[f] === o ? 'on' : ''}" aria-pressed="${t[f] === o}">${esc(o)}</button>`).join('')}</div>`;
    return `<div class="task-sheet">
      <div class="tc-top">${dchip(t.dept)}${pri(t.priority)}${dueLabel(t)}<span class="code">${esc(t.code)}</span><span class="badge thin">${esc(colName(t.col))}</span></div>
      <label class="sr-only" for="tText">업무 내용</label>
      <textarea id="tText" class="title-edit" rows="2" data-id="${t.id}">${esc(t.text)}</textarea>
      <div class="fields">
        <div class="field"><span>단계</span><div class="seg wrap">${Store.COLS.map((c) => `<button type="button" data-move="${t.id}" data-col="${c.id}" class="${t.col === c.id ? 'on' : ''}">${c.name}</button>`).join('')}</div></div>
        <div class="field"><span>부서</span><select id="tDept" data-id="${t.id}">${CFG.teams.map((d) => `<option value="${d.id}" ${t.dept === d.id ? 'selected' : ''}>${esc(d.name)}</option>`).join('')}</select></div>
        <div class="field"><span>담당</span><select id="tAgent" data-id="${t.id}"><option value="">${esc(deptName(t.dept))} 전체</option>${agents.map((a) => `<option value="${a.id}" ${t.agent === a.id ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}</select></div>
        <div class="field"><span>우선순위</span>${seg('priority', Store.PRIORITIES)}</div>
        <div class="field"><span>자율성</span>${seg('autonomy', Store.AUTONOMY)}</div>
        <div class="field"><span>마감</span><input type="date" id="tDue" data-id="${t.id}" value="${esc(t.due || '')}"></div>
      </div>
      ${t.memo ? `<div class="memo"><b>반려 메모</b><p>${esc(t.memo)}</p></div>` : ''}
      <h4 id="sec-handoff">지시서 <small>복사해서 담당 AI에 붙여 넣으세요</small></h4>
      <pre class="handoff">${esc(handoffText(t))}</pre>
      <div class="btn-row"><button type="button" class="btn primary" data-copy="${t.id}">지시서 복사</button>${navigator.share ? `<button type="button" class="btn" data-share="${t.id}">공유</button>` : ''}</div>
      <h4 id="sec-report">보고</h4>
      ${t.report ? `<div class="report">${esc(t.report)}</div>` : '<p class="muted small">아직 보고가 없습니다.</p>'}
      ${t.col !== 'done' ? `<label class="sr-only" for="tReport">보고 붙여 넣기</label><textarea id="tReport" rows="4" placeholder="담당 AI의 답을 붙여 넣으세요. 제출하면 결재함으로 갑니다"></textarea>
        <div class="btn-row end"><button type="button" class="btn" data-report="${t.id}">${t.report ? '보고 다시 제출' : '보고 제출'} → 결재 대기</button></div>` : ''}
      ${t.col === 'review' ? `<h4 id="sec-memo">결재</h4>
        <label class="sr-only" for="tMemo">반려 사유</label><textarea id="tMemo" rows="2" placeholder="반려할 때 수정 요청 내용 (승인은 비워도 됩니다)"></textarea>
        <div class="btn-row end"><button type="button" class="btn danger" data-reject="${t.id}" data-src="tMemo">반려</button><button type="button" class="btn primary" data-approve="${t.id}">승인</button></div>` : ''}
      <h4>기록</h4>
      <ol class="hist">${t.history.map((h) => `<li><small>${esc(U.fmtTime(h.at))}</small> ${esc(h.text)}</li>`).join('')}</ol>
      <div class="btn-row"><button type="button" class="btn ghost danger-text" data-del-task="${t.id}">업무 삭제</button></div>
    </div>`;
  }

  function openTask(id, focus) {
    const t = tasks().find((x) => x.id === id);
    if (!t) return;
    openSheet(`업무 ${t.code}`, () => taskHtml(id));
    const target = focus === 'report' ? 'sec-report' : focus === 'memo' ? 'sec-memo' : focus === 'handoff' ? 'sec-handoff' : null;
    if (target) {
      const el = $(target);
      if (el) setTimeout(() => el.scrollIntoView({ block: 'start', behavior: 'smooth' }), 60);
      const input = focus === 'report' ? $('tReport') : focus === 'memo' ? $('tMemo') : null;
      if (input && window.matchMedia('(pointer:fine)').matches) setTimeout(() => input.focus(), 120);
    }
  }

  /* ---------- 부서 패널 ---------- */
  function deptHtml(id, agentId) {
    const d = deptOf(id);
    const s = deptStatus(id);
    const mine = tasks().filter((t) => t.dept === id);
    const group = (col) => mine.filter((t) => t.col === col);
    const mini = (t) => `<li><button type="button" class="ti" data-task="${t.id}">${pri(t.priority)}<span>${esc(t.text)} ${dueLabel(t)}</span></button></li>`;
    const sel = agentId ? agentOf(agentId) : null;
    return `<div class="dept-sheet">
      ${sel ? `<p class="who"><b>${esc(sel.name)}</b> · ${esc(sel.title)}</p>` : ''}
      <p class="muted">${esc(d.role)}</p>
      <div class="field"><span>상태</span><div class="seg status-seg">${Store.STATUSES.map((x) => `<button type="button" class="${ST_CLS[x]} ${s === x ? 'on' : ''}" data-status="${x}" data-sdept="${id}" aria-pressed="${s === x}">${x}</button>`).join('')}</div></div>
      <ul class="members">${teamAgents(id).map((m) => `<li>${av(m.id, 'sm')}<button type="button" class="link" data-talk="${m.id}"><b>${esc(m.name)}</b>${m.lead ? ' <span class="badge lead">팀장</span>' : ''}</button><span>${esc(m.title)}${m.url ? ` · <a href="${esc(m.url)}" target="_blank" rel="noopener noreferrer">열기</a>` : ''}</span></li>`).join('')}</ul>
      <div class="btn-row">
        <button type="button" class="btn primary" data-open-cmd="${id}"${sel ? ` data-agent="${sel.id}"` : ''}>${sel ? esc(sel.name) + '에게' : '이 부서에'} 명령</button>
        <button type="button" class="btn" data-meeting="${id}">회의실로 부르기</button>
      </div>
      ${[['review', '결재 대기'], ['doing', '진행 중'], ['todo', '할 일']].map(([c, l]) => `<h4>${l} <small>${group(c).length}</small></h4>${group(c).length ? `<ul class="today">${group(c).map(mini).join('')}</ul>` : '<p class="muted small">없음</p>'}`).join('')}
      ${group('done').length ? `<h4>최근 완료</h4><ul class="today">${group('done').slice(0, 3).map(mini).join('')}</ul>` : ''}
    </div>`;
  }

  function openDept(id, agentId) {
    if (office) office.select(agentId || null);
    openSheet(deptName(id), () => deptHtml(id, agentId));
  }

  function openToday() {
    openSheet('대표실', () => {
      const items = todayItems();
      return `<div><p class="muted">오늘 확인할 것과 결재 대기를 모았습니다.</p>
        <ul class="today">${items.length ? items.join('') : '<li class="empty">급한 일이 없습니다.</li>'}</ul>
        <div class="btn-row"><button type="button" class="btn primary" data-route-go="inbox">결재함 열기</button><button type="button" class="btn" data-open-cmd>새 명령</button><button type="button" class="btn" data-brief>브리핑 듣기</button></div></div>`;
    });
  }

  /* ---------- 회의·브리핑 ---------- */
  function briefingRows(dept) {
    const ids = dept ? [dept] : CFG.teams.map((d) => d.id);
    return ids.map((id) => {
      const mine = tasks().filter((t) => t.dept === id && t.col !== 'done');
      const rank = { 높음: 0, 보통: 1, 낮음: 2 };
      const top = mine.filter((t) => t.col !== 'review').sort((a, b) => rank[a.priority] - rank[b.priority])[0];
      const rej = mine.find((t) => t.memo);
      return {
        id, name: deptName(id), status: deptStatus(id),
        doing: mine.filter((t) => t.col === 'doing').length,
        todo: mine.filter((t) => t.col === 'todo').length,
        review: mine.filter((t) => t.col === 'review').length,
        late: mine.filter(isOverdue).length,
        top, rej
      };
    });
  }

  function briefingText(dept) {
    const s = SC.summary;
    const parts = [];
    if (!dept) parts.push(`레버가치 브리핑입니다. 결재 대기 ${pending().length}건.`);
    briefingRows(dept).forEach((r) => {
      let line = `${r.name}, ${r.status}. 진행 ${r.doing}건, 할 일 ${r.todo}건, 결재 대기 ${r.review}건.`;
      if (r.late) line += ` 마감 지난 일 ${r.late}건.`;
      if (r.top) line += ` 가장 급한 일은 ${r.top.text}.`;
      parts.push(line);
    });
    if (!dept) parts.push(`콜 성적은 적중률 ${pct(s.hitRate)}, 평균 방향수익 ${pct(s.avgDirReturn, null, true)}, 시장 대비 ${pp(s.avgExcess)}입니다.`);
    return parts.join(' ');
  }

  function speakBriefing(dept) {
    if (!Voice.canSpeak()) { U.toast('이 브라우저는 음성 읽기를 지원하지 않습니다', 'warn'); return; }
    Voice.speak(briefingText(dept));
    U.toast('브리핑을 읽습니다');
  }

  function briefingHtml(dept) {
    return `<div class="brief">
      <p class="muted">${dept ? `${esc(deptName(dept))} 회의` : '전사 회의'} · ${esc(U.fmtTime(new Date().toISOString()))}</p>
      ${briefingRows(dept).map((r) => `<article class="brief-row" style="--c:${CFG.deptColors[r.id]}">
        <header><b>${esc(r.name)}</b><span class="stchip ${ST_CLS[r.status]}">${r.status}</span></header>
        <p class="num">진행 ${r.doing} · 할 일 ${r.todo} · 결재 대기 ${r.review}${r.late ? ` · <span class="down">지연 ${r.late}</span>` : ''}</p>
        ${r.top ? `<button type="button" class="ti" data-task="${r.top.id}">${pri(r.top.priority)}<span>${esc(r.top.text)}</span></button>` : '<p class="muted small">진행할 일이 없습니다</p>'}
        ${r.rej ? `<p class="small warn-text">반려 후 수정 중: ${esc(r.rej.text)}</p>` : ''}
      </article>`).join('')}
      <div class="btn-row"><button type="button" class="btn" data-brief="${dept || ''}">브리핑 듣기</button><button type="button" class="btn primary" data-end-meeting>회의 종료</button></div>
    </div>`;
  }

  let meetingSeq = 0;
  function callMeeting(dept) {
    const my = ++meetingSeq;
    if (route !== 'home') location.hash = '#home';
    closeSheet();
    setTimeout(() => {
      if (!office) { openSheet('회의', () => briefingHtml(dept)); return; }
      U.toast(dept ? `${deptName(dept)} 회의실 집합` : '전사 회의 소집, 모이는 중');
      office.callMeeting(dept).then(() => {
        if (my !== meetingSeq || !office.inMeeting()) return;
        openSheet(dept ? `${deptName(dept)} 회의` : '전사 회의 브리핑', () => briefingHtml(dept), () => { if (office) office.endMeeting(); });
      });
    }, route === 'home' ? 0 : 80);
  }

  /* ---------- 설정 ---------- */
  function openSettings() {
    openSheet('설정', () => `<div class="settings">
      <div class="field"><span>조명</span><div class="seg">${daySegHtml()}</div></div>
      <div class="field"><span>캐릭터</span><div class="seg">${charSegHtml()}</div></div>
      <h4>저장</h4>
      <p class="muted small">저장 위치: ${esc(window.LHQStorage.label())}. ${sheetsCfg() ? '백업이 필요하면 내보내기로 파일을 받아 두세요.' : '폰과 PC는 자동으로 공유되지 않습니다. 아래 구글 시트 동기화를 켜거나, 내보내기 후 다른 기기에서 가져오기를 쓰세요.'}</p>
      <div class="btn-row"><button type="button" class="btn" data-act="export">내보내기</button><button type="button" class="btn" data-act="import">가져오기</button><button type="button" class="btn ghost danger-text" data-act="reset">초기화</button></div>
      <input type="file" id="importFile" accept="application/json,.json" hidden>
      ${sheetsHtml()}
      <h4>음성</h4>
      <p class="muted small">바로 받아쓰기: ${Voice.supported() ? '지원' : '미지원 (키보드 마이크 사용)'} · 음성 읽기: ${Voice.canSpeak() ? '지원' : '미지원'}</p>
      <h4>앱으로 설치</h4>
      <p class="muted small">아이폰 사파리: 공유 버튼 → 홈 화면에 추가. 안드로이드 크롬: 메뉴 → 앱 설치. 설치하면 주소창 없이 앱처럼 열리고, 한 번 연 뒤에는 오프라인에서도 열립니다.</p>
      <p class="muted small">성적표 데이터: 정의서 ${esc(D.meta.definitionVersion)} · 채점 기준일 ${esc(D.meta.scoredAt)}</p>
    </div>`);
  }

  function ymd() { return today().replace(/-/g, ''); }

  /* ---------- 오늘의 루틴 ---------- */
  function routineHtml() {
    const done = Store.routineToday();
    const n = done.length;
    const all = CFG.routine.length;
    return `<section class="section" id="routineSec">
      <div class="section-head"><div><h2>오늘의 루틴</h2><p>매일 하는 기본기 · ${n}/${all}</p></div>${n === all ? '<span class="badge ok">오늘 완료</span>' : ''}</div>
      <div class="track big"><span class="fill ${n === all ? 'ok' : 'acc'}" style="left:0;width:${(n / all) * 100}%"></span></div>
      <div class="routine">${CFG.routine.map((r) => {
        const on = done.includes(r.id);
        return `<button type="button" class="rt ${on ? 'on' : ''}" data-routine="${r.id}" aria-pressed="${on}"><span class="box" aria-hidden="true">${on ? '✓' : ''}</span>${esc(r.label)}</button>`;
      }).join('')}</div>
    </section>`;
  }

  /* ---------- 구글 시트 연동 ---------- */
  const SHEETS_KEY = 'lhq.sheets';
  function sheetsCfg() { try { return JSON.parse(localStorage.getItem(SHEETS_KEY) || 'null'); } catch (e) { return null; } }
  function sheetsHtml() {
    const cfg = sheetsCfg();
    const sy = window.LHQSync || {};
    const stText = { ok: '정상', saving: '저장 중', error: '저장 실패(이 기기에는 저장됨)', offline: '시트에 닿지 않음(이 기기 기록 사용)' }[sy.state] || '확인 전';
    if (cfg) {
      return `<h4>구글 시트 동기화 <span class="badge ok">연결됨</span></h4>
        <p class="muted small">상태: ${esc(stText)}${sy.at ? ' · ' + esc(U.fmtTime(sy.at)) : ''}${sy.msg ? ' · ' + esc(sy.msg) : ''}</p>
        <p class="muted small">폰과 PC가 같은 시트를 씁니다. 처음 연결한 기기는 시트에 있는 기록을 받아오고, 시트가 비어 있으면 이 기기 기록을 올립니다. 저장은 이 기기에 먼저 되고, 1초 남짓 뒤 시트에 올라갑니다. 앱을 다시 열면 더 최근 기록을 받아옵니다.</p>
        <div class="btn-row"><button type="button" class="btn" data-sheets-sync>지금 동기화</button><button type="button" class="btn ghost danger-text" data-sheets-off>연결 해제</button></div>`;
    }
    return `<h4>구글 시트 동기화 <span class="badge thin">꺼짐</span></h4>
      <p class="muted small">연결하면 폰과 PC 기록이 하나로 합쳐집니다. 구글 시트에 Apps Script를 한 번 배포해야 합니다(README의 "시트 동기화" 순서).</p>
      <label class="frow"><span>웹 앱 주소 (…/exec)</span><input type="url" id="sheetsUrl" inputmode="url" autocomplete="off" placeholder="https://script.google.com/macros/s/…/exec"></label>
      <label class="frow"><span>토큰 (HQ_TOKEN에 넣은 값)</span><input type="password" id="sheetsToken" autocomplete="off"></label>
      <div class="btn-row"><button type="button" class="btn" data-sheets-test>연결 테스트</button><button type="button" class="btn primary" data-sheets-save>연결하기</button></div>
      <p class="muted small">주소와 토큰은 이 기기 브라우저에만 저장되고 코드나 깃허브에는 들어가지 않습니다.</p>`;
  }
  function sheetsInput() {
    const endpoint = (($('sheetsUrl') || {}).value || '').trim();
    const token = (($('sheetsToken') || {}).value || '').trim();
    const okUrl = /^https:\/\/script\.google(usercontent)?\.com\//.test(endpoint) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//.test(endpoint);
    if (!okUrl) { U.toast('Apps Script 웹 앱 주소(https://script.google.com/…/exec)를 넣어 주세요', 'warn', 3500); return null; }
    if (token.length < 8) { U.toast('토큰은 8자 이상이어야 합니다', 'warn'); return null; }
    return { endpoint, token };
  }

  /* ---------- 조직도 ---------- */
  const shortTitle = (a) => a.title.replace(/^[^·]*팀장\s*·\s*/, '');
  function orgHtml() {
    return `<section class="section span-all">
      <div class="section-head"><div><h2>조직도</h2><p>이름을 눌러 바로 대화하세요</p></div>
      <button type="button" class="btn primary" data-secretary>비서에게 명령</button></div>
      <div class="org2">
        <div class="org-top">
          <button type="button" class="onode" data-open-today>${av('ceo')}<span><b>레가</b><small>대표</small></span></button>
          <i class="oline" aria-hidden="true"></i>
          <button type="button" class="onode sec" data-secretary>${av('sec')}<span><b>레비</b><small>비서실장 · 지시 배분</small></span></button>
        </div>
        <div class="org-teams2">${CFG.teams.map((t) => `<div class="oteam" style="--c:${t.color}">
          <button type="button" class="oteam-head" data-open-dept="${t.id}"><i class="dot ${ST_CLS[deptStatus(t.id)]}"></i><b>${esc(t.name)}</b><small>${deptStatus(t.id)}</small></button>
          ${teamAgents(t.id).map((a) => `<button type="button" class="omem ${a.lead ? 'lead' : ''}" data-talk="${a.id}">${av(a.id, 'sm')}<span><b>${esc(a.name)}</b><small>${a.lead ? '팀장' : '팀원'} · ${esc(shortTitle(a))}</small></span></button>`).join('')}
        </div>`).join('')}</div>
      </div>
    </section>`;
  }

  /* ---------- 비서실장 레비 ---------- */
  const secChat = [];
  let secPending = null;

  function secSummary() {
    const open = tasks().filter((t) => t.col !== 'done');
    const late = open.filter(isOverdue).length;
    const due = open.filter((t) => t.due === today()).length;
    const blocked = CFG.teams.filter((t) => deptStatus(t.id) === '막힘');
    const rd = Store.routineToday().length;
    return `오늘 루틴 ${rd}/${CFG.routine.length}. 결재 대기 ${pending().length}건, 진행 중 ${open.filter((t) => t.col === 'doing').length}건, 할 일 ${open.filter((t) => t.col === 'todo').length}건${late ? `, 마감 지남 ${late}건` : ''}${due ? `, 오늘 마감 ${due}건` : ''}.${blocked.length ? ` 막힌 팀: ${blocked.map((t) => t.name).join(', ')}.` : ''}`;
  }

  function secGreet() {
    const h = new Date().getHours();
    const hi = h < 11 ? '좋은 아침입니다' : h < 18 ? '수고 많으십니다' : '늦게까지 고생하십니다';
    return { who: 'them', text: `대표님, ${hi}. ${secSummary()} 무엇을 시킬까요? 여러 일을 한 번에 말씀하셔도 팀별로 나눠서 배정합니다.` };
  }

  const chipBtn = (attrs, label) => `<button type="button" class="chip-btn" ${attrs}>${esc(label)}</button>`;

  function secAnswer(q) {
    const s = SC.summary;
    if (/결재/.test(q)) {
      const p = pending();
      return { text: p.length ? `결재 대기 ${p.length}건입니다: ${p.map((t) => `${t.code} ${clip(t.text, 18)}`).join(', ')}.` : '결재 대기 건이 없습니다.', actions: p.slice(0, 4).map((t) => chipBtn(`data-task="${t.id}"`, `${t.code} 보기`)).concat(chipBtn('data-route-go="inbox"', '결재함 열기')) };
    }
    if (/성적|적중|수익|콜/.test(q)) {
      return { text: `메인 콜 ${SC.funnel.mainCalls}건, 적중률 ${pct(s.hitRate)}, 평균 방향수익 ${pct(s.avgDirReturn, null, true)}, 시장 대비 ${pp(s.avgExcess)}, 시장 승률 ${pct(s.marketWinRate)}. 반기 흐름 ${SC.halves.map((h) => pct(h.hitRate)).join(' → ')}.`, actions: [chipBtn('data-route-go="score"', '성적표 열기')] };
    }
    if (/구독|팔로워|이웃|채널|발행|SNS/i.test(q)) {
      const v = st().metrics.values;
      const c = st().publish.counts;
      return { text: `유튜브 구독 ${v.yt_subs}, 인스타 ${v.ig_followers}, 블로그 이웃 ${v.blog_neighbors.toLocaleString('ko-KR')}, 신호봇 ${v.tg_subs}. 이번 주 발행 ${CFG.publish.map((p) => `${p.label} ${c[p.id] || 0}/${p.target}`).join(', ')}.`, actions: [chipBtn('data-open-publish', '주간 발행'), chipBtn('data-open-metrics', '수치 갱신')] };
    }
    const team = CFG.teams.find((t) => q.includes(t.name) || q.includes(t.short + '팀'));
    if (team) {
      const r = briefingRows(team.id)[0];
      return { text: `${team.name}: ${r.status}. 진행 ${r.doing}, 할 일 ${r.todo}, 결재 대기 ${r.review}${r.late ? `, 지연 ${r.late}` : ''}.${r.top ? ` 가장 급한 일은 ${r.top.code} ${clip(r.top.text, 24)}.` : ''}`, actions: [chipBtn(`data-open-dept="${team.id}"`, `${team.name} 패널`)] };
    }
    if (/누가|담당|조직|팀장/.test(q)) {
      return { text: CFG.teams.map((t) => `${t.name} 팀장 ${agentOf(t.lead).name}(${teamAgents(t.id).length}명)`).join(', ') + '.' };
    }
    if (/오늘|할\s*일|현황|상황|뭐\s*있|급한/.test(q)) {
      const open = tasks().filter((t) => t.col !== 'done');
      const urgent = open.filter((t) => isOverdue(t) || t.due === today() || t.priority === '높음').slice(0, 4);
      return { text: secSummary(), actions: urgent.map((t) => chipBtn(`data-task="${t.id}"`, `${t.code} ${clip(t.text, 14)}`)) };
    }
    secPending = q;
    return { text: '제가 맡아서 처리할까요? 업무로 등록하면 맞는 팀에 바로 나눠 드립니다.', actions: [chipBtn('data-sec-run', '업무로 등록')] };
  }

  function secDispatch(q) {
    const plan = window.LHQSecretary.plan(q);
    if (plan.intent !== 'task') return null;
    const created = [];
    plan.items.forEach((it) => {
      const t = Store.addTask({ text: it.text, dept: it.dept, agent: it.agent, priority: it.priority, autonomy: it.autonomy, due: it.due, col: 'todo', silent: true });
      if (t) created.push({ t, reason: it.reason });
    });
    if (!created.length) return { text: '지시 내용을 다시 말씀해 주세요.' };
    if (office) office.dispatch(created.map((c) => c.t.agent).filter(Boolean));
    const cards = created.map(({ t, reason }) => {
      const a = t.agent ? agentOf(t.agent) : null;
      return `<div class="route-card" style="--c:${CFG.deptColors[t.dept]}">
        <div class="tc-top">${dchip(t.dept)}${pri(t.priority)}${dueLabel(t)}<span class="code">${esc(t.code)}</span></div>
        <p>${a ? av(a.id, 'sm') : ''}<b>${esc(a ? a.name : deptName(t.dept))}</b> · ${esc(t.text)}</p>
        <small class="muted">판단: ${esc(reason)} · ${esc(t.autonomy)}</small>
        <div class="acts">${chipBtn(`data-copy="${t.id}"`, '지시서 복사')}${chipBtn(`data-task="${t.id}"`, '상세')}${chipBtn(`data-undo-task="${t.id}"`, '취소')}</div>
      </div>`;
    }).join('');
    return {
      text: created.length > 1 ? `알겠습니다. ${created.length}건으로 나눠서 배정했습니다. 지시서를 복사해 각 AI에 전달하시고, 답이 오면 업무 상세에 붙여 주세요. 결재함으로 올리겠습니다.` : '알겠습니다. 바로 배정했습니다. 지시서를 복사해 전달하시고, 답이 오면 업무 상세에 붙여 주세요.',
      html: cards,
      actions: [chipBtn('data-close-sheet', '오피스에서 전달 모습 보기')]
    };
  }

  function secRespond(q) {
    const plan = window.LHQSecretary.plan(q);
    if (plan.intent === 'nav') { setTimeout(() => { closeSheet(); location.hash = '#' + plan.route; }, 600); return { text: `${plan.label}, 지금 열어 드릴게요.` }; }
    if (plan.intent === 'meeting') { setTimeout(() => callMeeting(plan.dept || null), 500); return { text: plan.dept ? `${deptName(plan.dept)}을 회의실로 소집합니다.` : '전 직원 회의실로 소집합니다.' }; }
    if (plan.intent === 'briefing') { speakBriefing(); return { text: briefingText() }; }
    if (window.LHQSecretary.isQuestion(q)) return secAnswer(q);
    return secDispatch(q) || secAnswer(q);
  }

  function secHtml() {
    const quick = ['오늘 현황', '결재 뭐 있어?', '브리핑 읽어 줘', '전사 회의 소집', '성적 어때?', '채널 현황 알려 줘'];
    return `<div class="talk">
      <div class="talk-head">
        <span class="avatar" style="--c:#2dd4bf">${av('sec', 'lg')}</span>
        <div><b>레비 <span class="badge lead">비서실장</span></b><small>사장 직속 · 명령을 팀과 담당자에게 나눠 전달</small></div>
      </div>
      <ol class="chat">${secChat.map((m) => `<li class="msg ${m.who}"><p>${esc(m.text)}</p>${m.html || ''}${m.actions && m.actions.length ? `<div class="acts">${m.actions.join('')}</div>` : ''}</li>`).join('')}</ol>
      <div class="quick">${quick.map((x) => `<button type="button" class="chip-btn" data-sec-q="${esc(x)}">${esc(x)}</button>`).join('')}<button type="button" class="chip-btn" data-open-cmd>세부 설정해서 직접 지시</button></div>
      <div class="talk-input">
        <button type="button" class="icon-btn mic-mini ${listening ? 'on' : ''}" data-mic="secText" aria-label="음성으로 명령">${MIC_SVG}</button>
        <label class="sr-only" for="secText">비서에게 명령</label>
        <textarea id="secText" rows="2" placeholder="예: 엔비디아 판정편 숫자 검증해 줘"></textarea>
        <button type="button" class="btn primary" data-sec-send>보내기</button>
      </div>
    </div>`;
  }

  function openSecretary() {
    if (!secChat.length) secChat.push(secGreet());
    if (office) office.select('sec');
    openSheet('비서실장 레비', secHtml);
    setTimeout(scrollChat, 30);
    if (window.matchMedia('(pointer:fine)').matches) setTimeout(() => { const el = $('secText'); if (el) el.focus(); }, 60);
  }

  function secSend(text) {
    const q = String(text || '').trim();
    if (!q) { U.toast('명령을 말하거나 적어 주세요', 'warn'); return; }
    secChat.push({ who: 'me', text: q });
    const r = secRespond(q);
    secChat.push({ who: 'them', text: r.text, html: r.html || '', actions: r.actions || [] });
    if (secChat.length > 80) secChat.splice(1, secChat.length - 80);
    refreshSheet(['secText']);
    setTimeout(scrollChat, 30);
  }

  /* ---------- 이벤트 ---------- */
  async function onClick(ev) {
    const b = ev.target.closest('button, [data-route-go]');
    if (!b) return;
    const d = b.dataset;
    if (d.closeSheet !== undefined) return closeSheet();
    if (d.openCmd !== undefined) {
      openCommand('', d.openCmd || null);
      if (d.agent && cmdDraft) { cmdDraft.agent = d.agent; cmdDraft.touched.add('agent'); $('cmdParsed').innerHTML = cmdParsedHtml(); }
      return;
    }
    if (d.openSettings !== undefined) return openSettings();
    if (d.openToday !== undefined) return openToday();
    if (d.openDept) return openDept(d.openDept);
    if (d.routeGo) { closeSheet(); location.hash = '#' + d.routeGo; return; }
    if (d.task) return openTask(d.task, d.focus);
    if (d.move) {
      Store.moveTask(d.move, d.col);
      return;
    }
    if (d.approve) { Store.approve(d.approve, ''); openRejects.delete(d.approve); return; }
    if (d.rejectOpen) { openRejects.add(d.rejectOpen); renderInbox(); const el = $('rej-' + d.rejectOpen); if (el) el.focus(); return; }
    if (d.rejectCancel) { openRejects.delete(d.rejectCancel); renderInbox(); return; }
    if (d.reject) {
      const src = $(d.src || 'rej-' + d.reject);
      if (Store.reject(d.reject, src ? src.value : '')) {
        openRejects.delete(d.reject);
        if (src) src.value = '';
        refreshSheet(['tMemo']);
      }
      return;
    }
    if (d.meeting) return callMeeting(d.meeting === 'all' ? null : d.meeting);
    if (d.endMeeting !== undefined) { closeSheet(); return; }
    if (d.brief !== undefined) return speakBriefing(d.brief || null);
    if (d.routine) { Store.toggleRoutine(d.routine); return; }
    if (d.sheetsTest !== undefined || d.sheetsSave !== undefined) {
      const cfg = sheetsInput();
      if (!cfg) return;
      try {
        const r = await window.LHQStorage.ping(cfg);
        if (d.sheetsTest !== undefined) { U.toast(`연결 성공: ${r.sheet || '시트'}`); return; }
        localStorage.setItem(SHEETS_KEY, JSON.stringify(cfg));
        localStorage.setItem('lhq.sheets.first', '1');
        U.toast('연결했습니다. 동기화를 시작합니다');
        setTimeout(() => location.reload(), 700);
      } catch (e) { U.toast('연결 실패: ' + e.message, 'err', 4500); }
      return;
    }
    if (d.sheetsSync !== undefined) {
      const ad = window.LHQStorage.current();
      if (!ad.pull) return;
      try {
        const rem = await ad.pull(Store.KEY);
        if (rem && String(rem.updatedAt || '') > String(st().updatedAt || '')) { Store.applyRemote(rem); U.toast('다른 기기의 최신 기록을 불러왔습니다'); }
        else { await ad.save(Store.KEY, st()); await ad.flush(); U.toast('시트에 최신 기록을 올렸습니다'); }
        refreshSheet();
      } catch (e) { U.toast('동기화 실패: ' + e.message, 'err', 4000); }
      return;
    }
    if (d.sheetsOff !== undefined) {
      const ok = await U.confirmModal({ title: '시트 연결 해제', body: '이 기기는 다시 이 브라우저에만 저장합니다.\n시트에 있는 기록은 지워지지 않습니다.', okText: '해제' });
      if (!ok) return;
      try { localStorage.removeItem(SHEETS_KEY); } catch (e) { /* 무시 */ }
      location.reload();
      return;
    }
    if (d.charscale) { try { localStorage.setItem(CHAR_KEY, d.charscale); } catch (e) { /* 저장 불가 */ } if (office) office.refresh(); refreshSheet(); U.toast(Number(d.charscale) < 1 ? '캐릭터를 작게 보여 줍니다' : '캐릭터를 원래 크기로 보여 줍니다'); return; }
    if (d.daymode) { Store.setDayMode(d.daymode); if (office) office.refresh(); return; }
    if (d.status) { Store.setStatus(d.sdept, d.status); return; }
    if (d.filter) { board.filter = d.filter; renderBoard(); return; }
    if (d.colview) { board.col = d.colview; renderBoard(); return; }
    if (d.mic !== undefined) return toggleMic(d.mic || 'cmdText');
    if (d.talk) return d.talk === 'sec' ? openSecretary() : openTalk(d.talk);
    if (d.secretary !== undefined) return openSecretary();
    if (d.secQ) return secSend(d.secQ);
    if (d.secSend !== undefined) { const el = $('secText'); return secSend(el ? el.value : ''); }
    if (d.secRun !== undefined) {
      if (!secPending) return;
      const q = secPending;
      secPending = null;
      const r = secDispatch(q) || { text: '지시 내용을 다시 말씀해 주세요.' };
      secChat.push({ who: 'them', text: r.text, html: r.html || '', actions: r.actions || [] });
      refreshSheet();
      setTimeout(scrollChat, 30);
      return;
    }
    if (d.undoTask) { Store.deleteTask(d.undoTask); return; }
    if (d.talkQ) return talkSend(d.talkQ, d.q);
    if (d.talkSend) { const el = $('talkText'); return talkSend(d.talkSend, el ? el.value : ''); }
    if (d.talkTask) {
      const c = chats[d.talkTask];
      const q = c && c.pendingText;
      if (!q) return;
      c.pendingText = null;
      const r = makeTaskReply(d.talkTask, q);
      c.push({ who: 'them', text: r.text, actions: r.actions || [] });
      refreshSheet();
      setTimeout(scrollChat, 30);
      return;
    }
    if (d.pub) { Store.publishAdd(d.pub, Number(d.d)); return; }
    if (d.openMetrics !== undefined) return openMetrics();
    if (d.openPublish !== undefined) return openPublish();
    if (d.openBadges !== undefined) return openBadges();
    if (d.saveMetrics !== undefined) {
      const vals = {};
      CFG.metrics.forEach((m) => { const el = $('m-' + m.id); if (el) vals[m.id] = el.value; });
      Store.updateMetrics(vals);
      return;
    }
    if (d.saveCall !== undefined) {
      const g = (x) => { const el = $('c-' + x); return el ? el.value : ''; };
      const c = Store.addCall({ date: g('date'), channel: g('channel'), ticker: g('ticker'), dir: g('dir'), mult: g('mult'), conf: g('conf'), target: g('target'), stop: g('stop'), period: g('period'), note: g('note') });
      if (c) refreshSheet(['c-ticker', 'c-target', 'c-stop', 'c-period', 'c-note']);
      return;
    }
    if (d.copyCalls) {
      const tsv = Store.callsTsv(d.copyCalls === 'new');
      if (!tsv) return;
      if (await copyText(tsv)) {
        Store.markCallsExported();
        U.toast('복사했습니다. 구글 시트 콜장부 첫 빈 행 A열에 붙여 넣으세요', 'ok', 4000);
      } else U.toast('복사가 막혀 있습니다', 'err');
      return;
    }
    if (d.delCall) { Store.removeCall(d.delCall); return; }
    if (d.cmdRun !== undefined) return runCommand();
    if (d.example) { const ta = $('cmdText'); if (ta) { ta.value = d.example; reparse(d.example); } return; }
    if (d.f) {
      if (!cmdDraft) return;
      cmdDraft[d.f] = d.v;
      cmdDraft.touched.add(d.f);
      if (d.f === 'dept') { cmdDraft.agent = null; cmdDraft.deptGuessed = false; }
      $('cmdParsed').innerHTML = cmdParsedHtml();
      return;
    }
    if (d.tf) { Store.updateTask(d.id, { [d.tf]: d.v }); return; }
    if (d.copy) {
      const t = tasks().find((x) => x.id === d.copy);
      if (t) U.toast(await copyText(handoffText(t)) ? '지시서를 복사했습니다. 담당 AI에 붙여 넣으세요' : '복사가 막혀 있습니다. 지시서를 길게 눌러 복사하세요', 'ok', 3000);
      return;
    }
    if (d.share) {
      const t = tasks().find((x) => x.id === d.share);
      if (t && navigator.share) { try { await navigator.share({ title: `레버가치 지시서 ${t.code}`, text: handoffText(t) }); } catch (e) { /* 사용자가 취소 */ } }
      return;
    }
    if (d.report) {
      const el = $('tReport');
      Store.submitReport(d.report, el ? el.value : '');
      refreshSheet(['tReport']);
      return;
    }
    if (d.delTask) {
      const t = tasks().find((x) => x.id === d.delTask);
      if (!t) return;
      const ok = await U.confirmModal({ title: `${t.code} 삭제`, body: `“${t.text.slice(0, 60)}”\n삭제하면 되돌릴 수 없습니다.`, okText: '삭제', danger: true });
      if (ok) { closeSheet(); Store.deleteTask(t.id); }
      return;
    }
    if (d.act === 'export') {
      const blob = new Blob([JSON.stringify(Store.exportData(), null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = `leverage-hq-backup-${ymd()}.json`;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
      U.toast('백업 파일을 내려받았습니다');
      return;
    }
    if (d.act === 'import') { const f = $('importFile'); if (f) f.click(); return; }
    if (d.act === 'reset') {
      const ok = await U.confirmModal({ title: '운영판 초기화', body: '모든 업무·결재 기록과 부서 상태를 지우고 기본 예시로 되돌립니다.\n필요하면 먼저 내보내기로 백업하세요.', okText: '초기화', danger: true });
      if (ok) Store.reset();
    }
  }

  async function onChange(ev) {
    const el = ev.target;
    if (el.id === 'cmdAgent' && cmdDraft) { cmdDraft.agent = el.value || null; cmdDraft.touched.add('agent'); return; }
    if (el.id === 'cmdDue' && cmdDraft) { cmdDraft.due = el.value || null; cmdDraft.touched.add('due'); return; }
    if (el.id === 'tDept') return Store.updateTask(el.dataset.id, { dept: el.value });
    if (el.id === 'tAgent') return Store.updateTask(el.dataset.id, { agent: el.value || null });
    if (el.id === 'tDue') return Store.updateTask(el.dataset.id, { due: el.value || null });
    if (el.id === 'tText') return Store.updateTask(el.dataset.id, { text: el.value });
    if (el.id === 'importFile' && el.files && el.files[0]) {
      const file = el.files[0];
      el.value = '';
      let obj;
      try { obj = JSON.parse(await file.text()); } catch (e) { U.toast('JSON 파일을 읽지 못했습니다', 'err'); return; }
      const ok = await U.confirmModal({ title: '백업 가져오기', body: '지금 이 브라우저의 운영판 기록을 백업 내용으로 덮어씁니다.', okText: '가져오기' });
      if (!ok) return;
      const r = Store.importData(obj);
      if (!r.ok) U.toast(r.error, 'err');
    }
  }

  function onInput(ev) {
    if (ev.target.id === 'cmdText' && cmdDraft) reparse(ev.target.value);
  }

  function onKey(ev) {
    if (ev.key === 'Escape' && !$('sheet').hidden && $('modal').hidden) closeSheet();
    if (ev.target.id === 'cmdText' && ev.key === 'Enter' && (ev.ctrlKey || ev.metaKey)) { ev.preventDefault(); runCommand(); }
    if (ev.target.id === 'secText' && ev.key === 'Enter' && !ev.shiftKey && !ev.isComposing) { ev.preventDefault(); secSend(ev.target.value); }
    if (ev.target.id === 'talkText' && ev.key === 'Enter' && !ev.shiftKey && !ev.isComposing) {
      ev.preventDefault();
      const b = document.querySelector('[data-talk-send]');
      if (b) talkSend(b.dataset.talkSend, ev.target.value);
    }
    const tag = (ev.target.tagName || '').toLowerCase();
    if ((ev.key === 'Enter' || ev.key === ' ') && route === 'home' && nearAgent && $('sheet').hidden && !['input', 'textarea', 'select', 'button', 'a'].includes(tag)) { ev.preventDefault(); openTalk(nearAgent.id); }
  }

  function onStore() {
    if (!mounted) return;
    renderHome();
    renderBoard();
    renderInbox();
    refreshSheet();
    const n = pending().length;
    document.querySelectorAll('[data-badge="inbox"]').forEach((el) => { el.textContent = n ? String(n) : ''; el.hidden = !n; });
    if (office) office.refresh();
  }

  function init() {
    roots.home = $('view-home');
    roots.board = $('view-board');
    roots.inbox = $('view-inbox');
    document.addEventListener('click', onClick);
    document.addEventListener('change', onChange);
    document.addEventListener('input', onInput);
    document.addEventListener('keydown', onKey);
    $('sheetBackdrop').addEventListener('click', closeSheet);
    Store.subscribe(onStore);
    Store.onEvent((e) => {
      if (e.type === 'level') { U.toast(`회사 성장! Lv.${e.level} ${e.name}`, 'ok', 4000); if (office) office.celebrate(); }
      if (e.type === 'badge') { U.toast(`배지 획득: ${e.name}`, 'ok', 3500); if (office) office.celebrate(); }
      if (e.type === 'goal') { U.toast('이번 주 발행 목표 달성!', 'ok', 4000); if (office) office.celebrate(); }
      if (e.type === 'approve' && office) office.celebrate();
      if (e.type === 'routine') { U.toast('오늘의 루틴 완료!', 'ok', 3500); if (office) office.celebrate(); }
      if (e.type === 'report') {
        const a = e.task.agent ? agentOf(e.task.agent) : null;
        secChat.push({ who: 'them', text: `보고 접수: ${e.task.code} ${e.task.text} (${a ? a.name : deptName(e.task.dept)}). 결재함에 올렸습니다.`, actions: [chipBtn(`data-task="${e.task.id}"`, '보고 보기'), chipBtn('data-route-go="inbox"', '결재함')] });
        setTimeout(() => U.toast(`레비: ${e.task.code} 보고 접수, 결재함에 올렸습니다`), 300);
      }
    });
    mounted = true;
    onStore();
    const streak = Store.checkIn();
    if (streak) setTimeout(() => U.toast(`출근 완료. ${streak}일 연속 출근`, 'ok', 3000), 700);
  }

  function show(r) {
    route = r;
    if (r === 'home') { renderHome(); if (office) office.wake(); } else if (office) office.sleep();
    if (r !== 'home' && office && office.inMeeting()) { office.endMeeting(); }
  }

  window.LHQHq = { init, show, openCommand, openSecretary };
})();
