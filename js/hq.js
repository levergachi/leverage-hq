/*
 * 지휘 화면 묶음: 오피스, 레비(비서실장), 직원 대화, 부서 패널, 결정 카드 처리, 설정, 화면 갱신
 * 원칙: 대표는 명령하지 않아도 된다. 레비에게 지시하면 자율 루프 대기열에 들어가고, 나머지는 회사가 알아서 돈다.
 */
(function () {
  'use strict';
  const CFG = window.LHQ_CONFIG;
  const Store = window.LHQStore;
  const Auto = window.LHQAuto;
  const Voice = window.LHQVoice;
  const P = window.LHQParts;
  const U = window.LHQUI;
  const { esc, av } = U;
  const sheet = U.sheet;

  const ST_CLS = { 가동: 'run', 대기: 'idle', 막힘: 'block' };
  const MIC_SVG = '<svg viewBox="0 0 24 24" width="28" height="28" aria-hidden="true"><path fill="currentColor" d="M12 14a3 3 0 0 0 3-3V5a3 3 0 1 0-6 0v6a3 3 0 0 0 3 3Zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.92V21h2v-3.08A7 7 0 0 0 19 11h-2Z"/></svg>';
  const fmt = P.fmt;

  const roots = {};
  let office = null;
  let route = 'live';
  let listening = false;
  let mounted = false;
  const chats = {};
  let nearAgent = null;
  let lastInsight = -1;

  const st = () => Store.get();
  const $ = (id) => document.getElementById(id);
  const teamOf = (id) => CFG.teams.find((d) => d.id === id);
  const deptName = (id) => (teamOf(id) || {}).name || id;
  const agentOf = (id) => CFG.agents.find((a) => a.id === id);
  const deptStatus = (id) => (id ? (st().depts[id] || {}).status || '대기' : '가동');
  const teamAgents = (id) => CFG.agents.filter((a) => a.dept === id).sort((a, b) => (b.lead ? 1 : 0) - (a.lead ? 1 : 0));
  const chipBtn = (attrs, label) => `<button type="button" class="chip-btn" ${attrs}>${esc(label)}</button>`;
  const clip = (x, n) => (x.length > n ? x.slice(0, n) + '…' : x);
  const myItems = (id) => st().items.filter((x) => x.owners.includes(id) && x.status !== 'done' && x.status !== 'dropped');
  const myRuns = (id) => st().runs.filter((r) => r.actor === id);

  /* ---------- 오피스 ---------- */
  function homeShell() {
    return `<section class="section office-sec">
      <div class="office-top"><h2>오피스</h2><div id="hud" class="hud"></div></div>
      <div id="officeStatus"></div>
      <div class="office-wrap" id="officeWrap"></div>
      <div class="near-bar" id="nearBar"></div>
      <div class="office-ctl3">
        <button type="button" class="btn primary" data-secretary>레비에게 지시</button>
        <button type="button" class="btn" data-brief>브리핑</button>
        <button type="button" class="btn" data-meeting="all">전사 회의</button>
      </div>
      <div class="dept-chips" aria-label="팀 바로 지시" id="deptChips"></div>
    </section>
    <div class="grid2" id="homeDyn"></div>`;
  }
  function officeStatus() {
    const h = Auto.health();
    const open = Store.openEscalations().length;
    const last = st().runs.find((r) => r.actor !== 'ceo');
    const tone = h.state === 'off' || h.state === 'stall' ? 'off' : open || h.state === 'warn' ? 'ask' : 'run';
    return `<a class="ostat t-${tone}" href="#live"><span class="pulse" aria-hidden="true"></span><b>${esc(h.state === 'off' ? '자동 가동 정지' : open ? `대표 결정 ${open}건` : '자동 가동 중')}</b><span>${last ? `${esc(U.ago(last.at))} ${esc(Store.nameOf(last.actor))}: ${esc(clip(last.summary, 34))}` : ''}</span></a>`;
  }
  function chipsHtml() {
    return CFG.teams.map((d) => {
      const s = deptStatus(d.id);
      const ids = teamAgents(d.id).map((a) => a.id);
      const n = st().runs.filter((r) => ids.includes(r.actor) && Store.inPeriod(r.at, 'day')).length;
      return `<button type="button" class="dept-chip" data-open-dept="${d.id}" style="--c:${CFG.deptColors[d.id]}"><i class="dot ${ST_CLS[s]}"></i><span><b>${esc(d.name)}</b><small>${s} · 오늘 실행 ${n}회 · 눌러서 지시</small></span></button>`;
    }).join('');
  }
  function routineHtml() {
    const done = Store.routineToday();
    const n = done.length;
    const all = CFG.routine.length;
    return `<section class="section" id="routineSec">
      <div class="section-head"><div><h2>대표 루틴</h2><p>회사가 알아서 도니까, 대표는 이것만 · ${n}/${all}</p></div>${n === all ? '<span class="badge ok">오늘 완료</span>' : ''}</div>
      <div class="track big"><span class="fill ${n === all ? 'ok' : 'acc'}" style="left:0;width:${(n / all) * 100}%"></span></div>
      <div class="routine">${CFG.routine.map((r) => { const on = done.includes(r.id); return `<button type="button" class="rt ${on ? 'on' : ''}" data-routine="${r.id}" aria-pressed="${on}"><span class="box" aria-hidden="true">${on ? '✓' : ''}</span>${esc(r.label)}</button>`; }).join('')}</div>
    </section>`;
  }
  const shortTitle = (a) => a.title.replace(/^[^·]*팀장\s*·\s*/, '');
  function orgHtml() {
    return `<div class="org2">
        <div class="org-top"><a class="onode" href="#live">${av('ceo')}<span><b>레가</b><small>대표</small></span></a><i class="oline" aria-hidden="true"></i>
          <button type="button" class="onode sec" data-secretary>${av('sec')}<span><b>레비</b><small>비서실장 · 지시 접수</small></span></button></div>
        <div class="org-teams2">${CFG.teams.map((t) => `<div class="oteam" style="--c:${t.color}">
          <button type="button" class="oteam-head" data-open-dept="${t.id}"><i class="dot ${ST_CLS[deptStatus(t.id)]}"></i><b>${esc(t.name)}</b><small>${deptStatus(t.id)}</small></button>
          ${teamAgents(t.id).map((a) => `<button type="button" class="omem ${a.lead ? 'lead' : ''}" data-talk="${a.id}">${av(a.id, 'sm')}<span><b>${esc(a.name)}</b><small>${a.lead ? '팀장' : '팀원'} · ${esc(shortTitle(a))}</small></span></button>`).join('')}
        </div>`).join('')}</div></div>`;
  }
  function renderHome() {
    const r = roots.office;
    if (!r) return;
    if (!r.dataset.ready) { r.innerHTML = homeShell(); r.dataset.ready = '1'; }
    const keepOpen = $('orgMore') && $('orgMore').open;
    $('hud').innerHTML = hudHtml();
    $('officeStatus').innerHTML = officeStatus();
    $('deptChips').innerHTML = chipsHtml();
    $('homeDyn').innerHTML = `${routineHtml()}<details class="section more-sec" id="orgMore"><summary>조직도 · 직원 바로 대화</summary>${orgHtml()}</details>`;
    if (keepOpen) $('orgMore').open = true;
    renderNear();
    if (!office && route === 'office') {
      office = window.LHQOffice.mount($('officeWrap'), {
        getStatus: deptStatus,
        getDayMode: () => st().settings.dayMode,
        getCharScale: () => charScaleValue(),
        getPending: () => Store.openEscalations().length,
        isActive: () => route === 'office',
        keysAllowed: () => $('modal').hidden,
        getLine,
        getBoardText,
        onNear: (a) => { nearAgent = a; renderNear(); },
        onPick
      });
    }
  }
  const CHAR_KEY = 'lhq.charScale';
  function charScaleValue() { try { const v = Number(localStorage.getItem(CHAR_KEY)); return v > 0 ? v : 0.7; } catch (e) { return 0.7; } }
  const seg = (items, cur, attr) => items.map(([v, l]) => `<button type="button" data-${attr}="${v}" class="${String(cur) === String(v) ? 'on' : ''}" aria-pressed="${String(cur) === String(v)}">${l}</button>`).join('');
  function renderNear() {
    const el = $('nearBar');
    if (!el) return;
    const a = nearAgent;
    if (a && a.id === 'sec') { el.innerHTML = `<span>${av('sec', 'sm')}<b>레비 실장</b> 옆입니다</span><div class="btn-row"><button type="button" class="btn primary" data-secretary>지시하기</button></div>`; return; }
    el.innerHTML = a
      ? `<span>${av(a.id, 'sm')}<b>${esc(a.name)}</b> 옆에 있습니다</span><div class="btn-row"><button type="button" class="btn primary" data-talk="${a.id}">대화·지시</button></div>`
      : '<span class="muted">직원을 누르면 오늘 한 일을 보고 바로 지시할 수 있어요. 전광판·서버랙·ON AIR·커피머신도 눌러 보세요.<em>방향키 · WASD</em></span>';
  }
  function onPick(p) {
    if (p.type === 'agent') return p.agent.id === 'sec' ? openSecretary() : openTalk(p.agent.id);
    if (p.type === 'ceo') { location.hash = '#live'; return; }
    if (p.type !== 'hotspot') return;
    const go = (h) => setTimeout(() => { location.hash = h; }, 450);
    switch (p.id) {
      case 'coffee': coffeeBreak(); break;
      case 'board': go('#growth'); break;
      case 'desk': go('#live'); break;
      case 'whiteboard': case 'rack': go('#loop'); break;
      case 'onair': window.LHQGrowth.openProd(); break;
      case 'table': callMeeting(null); break;
      case 'arcade': { const m = agentOf('ant'); if (m && m.url) { const a = document.createElement('a'); a.href = m.url; a.target = '_blank'; a.rel = 'noopener'; document.body.appendChild(a); a.click(); a.remove(); } break; }
      default: break;
    }
  }
  function hudHtml() {
    const g = st().game;
    const lvl = Store.levelOf(g.xp);
    const prog = lvl >= CFG.levels.length ? 100 : g.xp % 100;
    return `<button type="button" class="hud-btn" data-open-badges aria-label="회사 성장 단계와 배지 보기"><span class="lvl">Lv.${lvl} ${esc(CFG.levels[lvl - 1])}</span><span class="xp" aria-hidden="true"><i style="width:${prog}%"></i></span><small class="num">${g.xp} XP</small><span class="chip"><b class="num">${g.streak}</b>일 출근</span><span class="chip">배지 <b class="num">${g.badges.length}</b></span></button>`;
  }
  function getBoardText() {
    const h = Auto.health();
    const t = Auto.today();
    const open = Store.openEscalations().length;
    return `${h.state === 'off' ? '자동 가동 정지' : '자동 가동 중'} · 오늘 기획 ${t.planned} · 제작 ${t.made} · 발행 ${t.published}${t.score != null ? ` · 반응 ${t.score}점` : ''}   |   대표 결정 ${open}건`;
  }
  function getLine(agent) {
    const v = CFG.voice[agent.id] || { idle: ['…'] };
    const r = myRuns(agent.id)[0];
    if (r && Date.now() - new Date(r.at).getTime() < 3 * 3600000 && Math.random() < 0.6) return clip(r.summary.replace(/^C-\d+\s*/, ''), 14);
    if (agent.dept && deptStatus(agent.dept) === '막힘') return '대표님, 막혔어요…';
    return v.idle[Math.floor(Math.random() * v.idle.length)];
  }
  function coffeeBreak() {
    const top = Auto.topics();
    const list = [];
    if (top[0]) list.push(`지금 제일 잘 되는 주제: ${top[0].topic} (${top[0].avg}점).`);
    const low = top.filter((t) => t.verdict === 'cut')[0];
    if (low) list.push(`${low.topic}는 반응이 낮아 축소 중.`);
    Store.channelRows().filter((r) => r.next).forEach((r) => list.push(`${r.ch} ${r.label} 다음 목표까지 ${fmt(r.next - r.value)}${r.unit}.`));
    list.push('쇼츠·릴스는 첫 1초 훅이 조회수를 가른다.', '잘 된 주제는 롱폼 1 + 쇼츠 3으로 쪼개서 민다.');
    let i = Math.floor(Math.random() * list.length);
    if (i === lastInsight) i = (i + 1) % list.length;
    lastInsight = i;
    U.toast('커피 한 잔. ' + list[i], 'ok', 6000);
  }
  function openBadges() {
    sheet.open('회사 성장', () => {
      const g = st().game;
      const lvl = Store.levelOf(g.xp);
      return `<div><p class="lead">Lv.${lvl} <b>${esc(CFG.levels[lvl - 1])}</b> · ${g.xp} XP · 출근 ${g.streak}일 연속</p>
        <p class="muted small">자율 기획·단계 진행·발행·성장 엔진 확대·대표 결정마다 XP가 쌓입니다. 100XP마다 다음 단계.</p>
        <ol class="levels">${CFG.levels.map((n, i) => `<li class="${i + 1 <= lvl ? 'on' : ''}">Lv.${i + 1} ${esc(n)}</li>`).join('')}</ol>
        <h4>배지</h4><ul class="badges">${Object.keys(CFG.badges).map((id) => `<li class="${g.badges.includes(id) ? 'on' : ''}"><span>${g.badges.includes(id) ? '★' : '☆'}</span>${esc(CFG.badges[id])}</li>`).join('')}</ul></div>`;
    }, null, 'badges');
  }

  /* ---------- 지시 → 자율 루프 ---------- */
  function order(text, opt) {
    const plan = window.LHQSecretary.plan(text);
    if (plan.intent !== 'task') return [];
    const o = opt || {};
    const made = [];
    plan.items.forEach((it) => {
      const owners = o.owners || null;
      const j = Store.order(it.text, { owners, due: it.due, actor: o.actor || 'sec', silent: true, reason: o.reason || `대표 지시 · ${it.reason}` });
      if (j) made.push(j);
    });
    if (made.length) {
      if (office) office.dispatch(made.map((j) => j.owners[0]).filter(Boolean));
      U.toast(`${made.map((j) => j.code).join(', ')} 접수 · 자동 루프에 넣었습니다`);
    }
    return made;
  }
  function orderCards(made) {
    return made.map((j) => `<div class="route-card" style="--c:${CFG.deptColors[(agentOf(j.owners[0]) || {}).dept] || '#2dd4bf'}">
      <div class="i-top"><b class="code">${esc(j.code)}</b>${P.fmtChip(j.format)}<span class="ochip ceo">대표 지시</span>${j.due ? `<span class="due">${esc(j.due.slice(5).replace('-', '.'))} 마감</span>` : ''}</div>
      <p><b>${esc(j.title)}</b></p>
      <p class="owners">${j.owners.map((id) => `<span class="own">${av(id, 'xs')}${esc(Store.nameOf(id))}</span>`).join('')}<em>기획 대기열</em></p>
      <small class="muted">이후 제작·검증·발행은 자동. 문제가 생기면 결정 카드로 올립니다.</small>
      <div class="acts">${chipBtn(`data-item="${esc(j.code)}"`, '진행 보기')}${chipBtn(`data-i-copy="${esc(j.code)}"`, '지시서 복사')}${chipBtn(`data-undo-item="${esc(j.code)}"`, '취소')}</div>
    </div>`).join('');
  }
  function infoCard(title, sum, table, extra) {
    return `<article class="rcard mini"><header class="rc-head"><h3>${esc(title)}</h3></header>
      ${sum && sum.length ? `<ol class="rc-sum">${sum.map((x) => `<li>${esc(x)}</li>`).join('')}</ol>` : ''}
      ${table && table.length ? `<dl class="rc-table">${table.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd class="num">${esc(v)}</dd></div>`).join('')}</dl>` : ''}${extra || ''}</article>`;
  }
  function todayCard() {
    const t = Auto.today();
    const h = Auto.health();
    return infoCard('오늘 자동 가동 현황', [`${h.label} · 마지막 실행 ${h.last ? U.ago(h.last) : '없음'}`],
      [['자율 기획', `${t.planned}건`], ['제작', `${t.made}건`], ['발행', `${t.published}건`], ['반응 점수', t.score == null ? '측정 전' : `${t.score}점`], ['실행', `${t.runs}회 (실패 ${t.fail})`], ['대표 결정 대기', `${Store.openEscalations().length}건`]],
      P.runList(st().runs.slice(0, 4)));
  }
  function snsCard() {
    const w = Store.prodStats('week');
    return infoCard('채널 현황', [`이번 주 발행 ${w.publishTotal}건 · 영상 제작 ${w.video}편`], Store.channelRows().map((r) => [`${r.ch} ${r.label}`, `${fmt(r.value)}${r.next ? ` → ${fmt(r.next)} (${r.rate.toFixed(0)}%)` : ''}`]));
  }

  /* ---------- 레비 ---------- */
  const secChat = [];
  let secPending = null;
  function secGreet() {
    const h = new Date().getHours();
    const hi = h < 11 ? '좋은 아침입니다' : h < 18 ? '수고 많으십니다' : '늦게까지 고생하십니다';
    return { who: 'them', text: `대표님, ${hi}. 회사는 알아서 돌고 있습니다. 지시하시면 자율 루프 대기열에 넣고, 결정이 필요한 것만 올리겠습니다.`, html: todayCard() };
  }
  function secAnswer(q) {
    if (/(자동|오토|회사).*(멈춰|정지|중지|꺼)|일시\s*정지/.test(q)) { setTimeout(() => confirmAutopilot(false), 200); return { text: '자동 가동을 멈출지 확인하겠습니다.' }; }
    if (/(자동|오토).*(켜|재개|다시)|다시\s*돌려/.test(q)) { Store.setAutopilot(true); return { text: '자동 가동을 다시 켰습니다.' }; }
    if (/결정|결재|OK|오케이|급한|문제|위험/i.test(q)) {
      const open = Store.openEscalations();
      return { text: open.length ? `대표님 결정이 필요한 ${open.length}건입니다. 여기서 바로 OK·보류 하셔도 됩니다.` : '지금 결정할 일은 없습니다.', html: open.slice(0, 3).map(P.escCard).join('') };
    }
    if (/잘\s*(되|돼)|반응|성장|트렌드|뭐가\s*좋|인기|밀/.test(q)) {
      const top = Auto.topics().slice(0, 3);
      return { text: top.length ? '반응 좋은 주제 순위입니다.' : '아직 측정된 성과가 없습니다.', html: top.length ? `<ul class="trows">${top.map(P.topicRow).join('')}</ul>` : '', actions: [chipBtn('data-route-go="growth"', '성장 엔진 열기')] };
    }
    if (/채널|구독|팔로워|이웃|조회|성적/.test(q)) return { text: '채널 숫자입니다.', html: snsCard(), actions: [chipBtn('data-route-go="growth"', '성장 열기')] };
    const team = CFG.teams.find((t) => q.includes(t.name) || q.includes(t.short + '팀'));
    if (team) {
      const ids = teamAgents(team.id).map((a) => a.id);
      return { text: `${team.name} 최근 실행입니다.`, html: P.runList(st().runs.filter((r) => ids.includes(r.actor)).slice(0, 5)), actions: [chipBtn(`data-open-dept="${team.id}"`, `${team.name}에 지시`)] };
    }
    if (/누가|담당|조직|팀장/.test(q)) return { text: CFG.teams.map((t) => `${t.name} 팀장 ${Store.nameOf(t.lead)}`).join(', ') + '.' };
    if (/오늘|뭐\s*했|실적|현황|어디까지|상황|진행/.test(q)) return { text: '오늘 자동 가동 현황입니다.', html: todayCard(), actions: [chipBtn('data-route-go="loop"', '루프 열기')] };
    secPending = q;
    return { text: '자율 루프에 지시로 넣을까요?', actions: [chipBtn('data-sec-run', '지시로 넣기')] };
  }
  function secDispatch(q) {
    const made = order(q, { actor: 'sec' });
    return made.length ? { text: `알겠습니다. ${made.length}건을 자동 루프 기획 대기열에 넣었습니다.`, html: orderCards(made), actions: [chipBtn('data-route-go="loop"', '루프에서 보기')] } : null;
  }
  function secRespond(q) {
    const plan = window.LHQSecretary.plan(q);
    if (plan.intent === 'nav') { setTimeout(() => { sheet.close(); location.hash = '#' + plan.route; }, 600); return { text: `${plan.label}, 지금 열어 드릴게요.` }; }
    if (plan.intent === 'meeting') { setTimeout(() => callMeeting(plan.dept || null), 500); return { text: plan.dept ? `${deptName(plan.dept)}을 회의실로 소집합니다.` : '전 직원 회의실로 소집합니다.' }; }
    if (plan.intent === 'briefing') { setTimeout(() => window.LHQBrief.open(null), 400); return { text: '브리핑을 엽니다. 멈추거나 속도를 바꿀 수 있어요.' }; }
    if (window.LHQSecretary.isQuestion(q) || /(자동|오토).*(멈|정지|중지|꺼|켜|재개)/.test(q)) return secAnswer(q);
    return secDispatch(q) || secAnswer(q);
  }
  function msgHtml(m) { return `<li class="msg ${m.who}"><p>${esc(m.text)}</p>${m.html || ''}${m.actions && m.actions.length ? `<div class="acts">${m.actions.join('')}</div>` : ''}</li>`; }
  function secHtml() {
    const quick = ['오늘 뭐 했어?', '결정할 거 있어?', '뭐가 잘 돼?', '채널 현황', '브리핑 읽어 줘', '자동 멈춰'];
    return `<div class="talk">
      <div class="talk-head"><span class="avatar" style="--c:#2dd4bf">${av('sec', 'lg')}</span><div><b>레비 <span class="badge lead">비서실장</span></b><small>지시는 자율 루프로 · 결정이 필요한 것만 대표에게</small></div></div>
      <ol class="chat">${secChat.map(msgHtml).join('')}</ol>
      <div class="quick">${quick.map((x) => `<button type="button" class="chip-btn" data-sec-q="${esc(x)}">${esc(x)}</button>`).join('')}</div>
      <div class="talk-input"><button type="button" class="icon-btn mic-mini ${listening ? 'on' : ''}" data-mic="secText" aria-label="음성으로 지시">${MIC_SVG}</button><label class="sr-only" for="secText">레비에게 지시</label>
        <textarea id="secText" rows="2" placeholder="예: 원복 계산 쇼츠 3편 더 만들어"></textarea><button type="button" class="btn primary" data-sec-send>보내기</button></div>
    </div>`;
  }
  function scrollChat() { const body = $('sheetBody'); if (body) body.scrollTop = body.scrollHeight; }
  function openSecretary() {
    if (!secChat.length) secChat.push(secGreet());
    if (office) office.select('sec');
    sheet.open('비서실장 레비', secHtml, () => { if (office) office.select(null); }, 'sec');
    setTimeout(scrollChat, 30);
    if (window.matchMedia('(pointer:fine)').matches) setTimeout(() => { const el = $('secText'); if (el) el.focus(); }, 60);
  }
  function secSend(text) {
    const q = String(text || '').trim();
    if (!q) { U.toast('지시를 말하거나 적어 주세요', 'warn'); return; }
    secChat.push({ who: 'me', text: q });
    const r = secRespond(q);
    secChat.push({ who: 'them', text: r.text, html: r.html || '', actions: r.actions || [] });
    if (secChat.length > 80) secChat.splice(1, secChat.length - 80);
    sheet.refresh(['secText']);
    setTimeout(scrollChat, 30);
  }

  /* ---------- 직원 대화 ---------- */
  function greet(id) {
    const v = CFG.voice[id] || {};
    const runs = myRuns(id).filter((r) => Store.inPeriod(r.at, 'day'));
    return runs.length
      ? { who: 'them', text: `오늘 ${runs.length}번 일했어요. ${v.busy || ''}`, html: P.runList(runs.slice(0, 3)) }
      : { who: 'them', text: `오늘은 아직 실행 기록이 없어요. ${v.hi || ''}` };
  }
  function respond(id, q) {
    const a = agentOf(id);
    if (/회의\s*실|모여|와\s*줘|오세요|와라/.test(q)) { setTimeout(() => callMeeting(a.dept), 300); return { text: '네, 회의실로 갈게요!' }; }
    const stWord = q.match(/(가동|대기|막힘)\s*(으로|로)?\s*(바꿔|해|변경|전환)/);
    if (stWord) { Store.setStatus(a.dept, stWord[1]); return { text: `${deptName(a.dept)} 상태를 ${stWord[1]}으로 바꿨습니다.` }; }
    if (window.LHQSecretary.isCommand(q) && q.length >= 6) {
      const made = order(q, { owners: [id], actor: id, reason: `${a.name}에게 직접 지시` });
      return made.length ? { text: `알겠습니다! ${made.map((j) => j.code).join(', ')}로 접수해서 제가 맡았어요.`, html: orderCards(made) } : { text: '지시 내용을 다시 말씀해 주세요.' };
    }
    if (/뭐\s*해|했어|진행|상황|어디까지|하고\s*있|요즘|오늘/.test(q)) {
      const items = myItems(id);
      return { text: items.length ? `제가 맡은 ${items.length}건과 최근 실행입니다.` : '맡은 건은 없고 최근 실행입니다.', html: (items.length ? `<div class="mini-items">${items.slice(0, 3).map(P.itemCard).join('')}</div>` : '') + P.runList(myRuns(id).slice(0, 3)) };
    }
    if (/막힌|막혔|멈|문제|실패|어려|안\s*돼|도움/.test(q)) {
      const bad = myItems(id).filter((x) => x.status === 'stuck' || x.status === 'failed');
      return bad.length ? { text: '여기서 걸렸어요.', html: bad.map(P.itemCard).join('') } : { text: '지금은 막힌 게 없습니다.' };
    }
    if (/구독|팔로워|이웃|조회|채널|발행|성적/.test(q)) return { text: '채널 숫자입니다.', html: snsCard() };
    return { text: `${(CFG.voice[id] || {}).hi || ''} 이 말씀을 지시로 받을까요?`, actions: [chipBtn(`data-talk-task="${id}"`, '지시로 받기')], pending: q };
  }
  function talkHtml(id) {
    const a = agentOf(id);
    const s = deptStatus(a.dept);
    const quick = ['오늘 뭐 했어?', '막힌 거 있어?', '채널 현황', '회의실로 와'];
    return `<div class="talk">
      <div class="talk-head"><span class="avatar" style="--c:${CFG.deptColors[a.dept]}">${av(a.id, 'lg')}</span><div><b>${esc(a.name)}${a.lead ? ' <span class="badge lead">팀장</span>' : ''}</b><small>${esc(a.title)} · ${esc(deptName(a.dept))}</small></div>
        <div class="seg status-seg">${Store.STATUSES.map((x) => `<button type="button" class="${ST_CLS[x]} ${s === x ? 'on' : ''}" data-status="${x}" data-sdept="${a.dept}" aria-pressed="${s === x}">${x}</button>`).join('')}</div></div>
      <ol class="chat">${(chats[id] || []).map(msgHtml).join('')}</ol>
      <div class="quick">${quick.map((x) => `<button type="button" class="chip-btn" data-talk-q="${id}" data-q="${esc(x)}">${esc(x)}</button>`).join('')}</div>
      <div class="talk-input"><button type="button" class="icon-btn mic-mini ${listening ? 'on' : ''}" data-mic="talkText" aria-label="음성으로 말하기">${MIC_SVG}</button><label class="sr-only" for="talkText">${esc(a.name)}에게 말하기</label>
        <textarea id="talkText" rows="2" placeholder="${esc(a.name)}에게 바로 지시하거나 물어보세요"></textarea><button type="button" class="btn primary" data-talk-send="${id}">보내기</button></div>
    </div>`;
  }
  function openTalk(id) {
    const a = agentOf(id);
    if (!a || !a.dept) return;
    if (!chats[id]) chats[id] = [greet(id)];
    if (office) office.select(id);
    sheet.open(`${a.name}와 대화`, () => talkHtml(id), () => { if (office) office.select(null); }, 'talk');
    setTimeout(scrollChat, 30);
  }
  function talkSend(id, text) {
    const q = String(text || '').trim();
    if (!q) { U.toast('할 말을 입력하거나 마이크를 누르세요', 'warn'); return; }
    chats[id].push({ who: 'me', text: q });
    const r = respond(id, q);
    chats[id].push({ who: 'them', text: r.text, html: r.html || '', actions: r.actions || [] });
    if (r.pending) chats[id].pendingText = r.pending;
    if (chats[id].length > 60) chats[id].splice(1, chats[id].length - 60);
    sheet.refresh(['talkText']);
    setTimeout(scrollChat, 30);
  }

  /* ---------- 부서 ---------- */
  function deptHtml(id) {
    const d = teamOf(id);
    const s = deptStatus(id);
    const ids = teamAgents(id).map((a) => a.id);
    return `<div class="dept-sheet"><p class="muted">${esc(d.role)}</p>
      <div class="quickcmd"><label class="small muted" for="deptText">${esc(d.name)}에 바로 지시 (팀장 ${esc(Store.nameOf(d.lead))}이 받아 자율 루프에 넣습니다)</label>
        <div class="talk-input"><button type="button" class="icon-btn mic-mini ${listening ? 'on' : ''}" data-mic="deptText" aria-label="음성으로 지시">${MIC_SVG}</button><textarea id="deptText" rows="2" placeholder="예: 다음 주 쇼츠 3편 만들어 줘"></textarea><button type="button" class="btn primary" data-dept-send="${id}">지시</button></div></div>
      <div class="field"><span>팀 상태</span><div class="seg status-seg">${Store.STATUSES.map((x) => `<button type="button" class="${ST_CLS[x]} ${s === x ? 'on' : ''}" data-status="${x}" data-sdept="${id}" aria-pressed="${s === x}">${x}</button>`).join('')}</div></div>
      <ul class="members">${teamAgents(id).map((m) => `<li>${av(m.id, 'sm')}<button type="button" class="link" data-talk="${m.id}"><b>${esc(m.name)}</b>${m.lead ? ' <span class="badge lead">팀장</span>' : ''}</button><span>${esc(m.title)}${m.url ? ` · <a href="${esc(m.url)}" target="_blank" rel="noopener noreferrer">열기</a>` : ''}</span></li>`).join('')}</ul>
      <h4>이 팀 최근 실행</h4>${P.runList(st().runs.filter((r) => ids.includes(r.actor)).slice(0, 6))}
      <div class="btn-row"><button type="button" class="btn" data-meeting="${id}">회의실로 부르기</button></div></div>`;
  }
  function openDept(id) { sheet.open(deptName(id), () => deptHtml(id), null, 'dept'); }

  /* ---------- 회의 ---------- */
  let meetingSeq = 0;
  function callMeeting(dept) {
    const my = ++meetingSeq;
    if (route !== 'office') location.hash = '#office';
    sheet.close();
    setTimeout(() => {
      if (!office) { window.LHQBrief.open(dept, { meeting: true }); return; }
      U.toast(dept ? `${deptName(dept)} 회의실 집합` : '전사 회의 소집, 모이는 중');
      office.callMeeting(dept).then(() => {
        if (my !== meetingSeq || !office.inMeeting()) return;
        window.LHQBrief.open(dept, { meeting: true, onClose: () => { if (office) office.endMeeting(); } });
      });
    }, route === 'office' ? 0 : 80);
  }

  /* ---------- 음성 받아쓰기 ---------- */
  function toggleMic(tid) {
    if (listening) { Voice.stop(); return; }
    const ta = $(tid);
    const sync = (txt) => { const el = $(tid); if (el) el.value = txt; };
    const ok = Voice.listen({
      onText: sync,
      onEnd: (fin) => { listening = false; updateMic(); if (fin) { sync(fin); U.toast('받아쓰기 완료. 보내기를 누르세요'); } },
      onError: (err) => {
        listening = false; updateMic();
        U.toast(err === 'no-speech' ? '말소리가 들리지 않았습니다. 다시 눌러 말해 주세요' : err === 'not-allowed' || err === 'service-not-allowed' ? '마이크 권한이 막혀 있습니다. 키보드 마이크로 말해 주세요' : '바로 받아쓰기를 쓸 수 없습니다. 키보드 마이크를 쓰세요', 'warn', 3600);
        const el = $(tid); if (el && err !== 'no-speech') el.focus();
      }
    });
    if (ok) { listening = true; updateMic(); if (ta && !ta.value) ta.placeholder = '듣는 중…'; }
  }
  function updateMic() { document.querySelectorAll('[data-mic]').forEach((b) => { b.classList.toggle('on', listening); b.setAttribute('aria-label', listening ? '받아쓰기 멈추기' : '음성으로 말하기'); }); }

  /* ---------- 자동 가동 스위치 ---------- */
  async function confirmAutopilot(on) {
    if (on) { Store.setAutopilot(true); return; }
    const ok = await U.confirmModal({ title: '자동 가동 일시정지', body: '피클맨 스케줄러가 다음 실행부터 새 기획·제작·발행을 멈춥니다(시트 control 탭).\n진행 중인 기록은 그대로 남습니다.', okText: '일시정지' });
    if (ok) Store.setAutopilot(false);
  }

  /* ---------- 설정 ---------- */
  const SHEETS_KEY = 'lhq.sheets';
  function sheetsCfg() { try { return JSON.parse(localStorage.getItem(SHEETS_KEY) || 'null'); } catch (e) { return null; } }
  function sheetsHtml() {
    const cfg = sheetsCfg();
    const sy = window.LHQSync || {};
    const stText = { ok: '정상', saving: '저장 중', error: '저장 실패(이 기기에는 저장됨)', offline: '시트에 닿지 않음(이 기기 기록 사용)' }[sy.state] || '확인 전';
    if (cfg) return `<h4>구글 시트 연동 <span class="badge ok">연결됨</span></h4>
      <p class="muted small">상태: ${esc(stText)}${sy.feedAt ? ` · 시트 확인 ${esc(U.ago(sy.feedAt))}` : ''}${sy.msg ? ' · ' + esc(sy.msg) : ''}</p>
      <p class="muted small">피클맨 스케줄러가 pipeline · runs · escalations · metrics 탭에 쓰면 30초 안에 앱에 보이고, 대표 결정과 자동 가동 스위치는 escalations · control 탭으로 돌아갑니다.</p>
      <div class="btn-row"><button type="button" class="btn" data-sheets-sync>지금 동기화</button><button type="button" class="btn ghost danger-text" data-sheets-off>연결 해제</button></div>`;
    return `<h4>구글 시트 연동 <span class="badge thin">꺼짐</span></h4>
      <p class="muted small">연결하면 피클맨 스케줄러의 실제 자율 실행이 실시간으로 보이고, 체험 모드는 자동으로 꺼집니다. Apps Script를 한 번 배포해야 합니다(README).</p>
      <label class="frow"><span>웹 앱 주소 (…/exec)</span><input type="url" id="sheetsUrl" inputmode="url" autocomplete="off" placeholder="https://script.google.com/macros/s/…/exec"></label>
      <label class="frow"><span>토큰 (HQ_TOKEN)</span><input type="password" id="sheetsToken" autocomplete="off"></label>
      <div class="btn-row"><button type="button" class="btn" data-sheets-test>연결 테스트</button><button type="button" class="btn primary" data-sheets-save>연결하기</button></div>
      <p class="muted small">주소와 토큰은 이 기기 브라우저에만 저장됩니다.</p>`;
  }
  function sheetsInput() {
    const endpoint = (($('sheetsUrl') || {}).value || '').trim();
    const token = (($('sheetsToken') || {}).value || '').trim();
    const okUrl = /^https:\/\/script\.google(usercontent)?\.com\//.test(endpoint) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//.test(endpoint);
    if (!okUrl) { U.toast('Apps Script 웹 앱 주소(https://script.google.com/…/exec)를 넣어 주세요', 'warn', 3500); return null; }
    if (token.length < 8) { U.toast('토큰은 8자 이상이어야 합니다', 'warn'); return null; }
    return { endpoint, token };
  }
  function openSettings() {
    sheet.open('설정', () => {
      const s = st();
      const pol = s.control.policy;
      const ex = s.items.some((x) => x.sample || x.demo) || s.runs.some((x) => x.sample || x.demo);
      const nperm = 'Notification' in window ? Notification.permission : 'unsupported';
      const sheetOn = Boolean(window.LHQStorage.current().feed);
      return `<div class="settings">
        <h4>자동 가동</h4>
        <div class="field"><span>스위치</span><div class="seg">${seg([['on', '가동'], ['off', '일시정지']], s.control.autopilot ? 'on' : 'off', 'autopilot')}</div></div>
        ${sheetOn ? '' : `<div class="field"><span>체험</span><div class="seg">${seg([['1', '켜기'], ['0', '끄기']], s.settings.demo ? '1' : '0', 'demo')}</div></div>
        <p class="muted small">체험 모드는 시트 연결 전에 앱이 가상으로 루프를 돌리는 기능입니다(20초마다 한 단계, '체험' 표시). 시트를 연결하면 자동으로 꺼집니다.</p>
        <div class="btn-row"><button type="button" class="btn" data-demo-step>한 단계 돌려 보기</button></div>`}
        <h4>운영 규칙 <small>피클맨 스케줄러와 결정 카드 기준</small></h4>
        <div class="field"><span>자동 발행</span><div class="seg wrap">${CFG.formats.map((f) => `<button type="button" data-autopub="${f.id}" class="${pol.autoPublish.includes(f.id) ? 'on' : ''}" aria-pressed="${pol.autoPublish.includes(f.id)}">${esc(f.label)}</button>`).join('')}</div></div>
        <p class="muted small">꺼진 포맷은 대표 발행 승인 카드로 올라옵니다.</p>
        <div class="frow2">
          <label class="frow"><span>성과 급락 기준 (%)</span><input type="number" id="pol-drop" min="5" max="90" value="${pol.dropPct}"></label>
          <label class="frow"><span>반응 점수 하한</span><input type="number" id="pol-low" min="1" max="60" value="${pol.lowScore}"></label>
          <label class="frow"><span>정체 기준 (시간)</span><input type="number" id="pol-delay" min="1" max="240" value="${pol.delayHours}"></label>
          <label class="frow"><span>실행 간격 (분)</span><input type="number" id="pol-int" min="5" max="1440" value="${pol.intervalMin}"></label>
        </div>
        <label class="frow"><span>정책 위험 문구 (쉼표로)</span><input type="text" id="pol-words" value="${esc(pol.riskWords.join(', '))}"></label>
        <div class="btn-row end"><button type="button" class="btn primary" data-policy-save>규칙 저장</button></div>
        <h4>알림</h4>
        <p class="muted small">새 결정 카드가 오면 앱 알림과 앱 아이콘 배지로 알립니다. 상태: ${nperm === 'granted' ? '켜짐' : nperm === 'denied' ? '브라우저에서 막힘' : nperm === 'unsupported' ? '이 브라우저 미지원' : '꺼짐'}. 앱이 완전히 꺼져 있을 때는 피클맨이 텔레그램으로 결정 링크(…/#esc/E-001)를 보내는 방식을 씁니다(README).</p>
        ${nperm === 'default' ? '<div class="btn-row"><button type="button" class="btn" data-notify-on>알림 켜기</button></div>' : ''}
        ${sheetsHtml()}
        <h4>화면</h4>
        <div class="field"><span>조명</span><div class="seg">${seg([['auto', '자동'], ['day', '낮'], ['night', '밤']], s.settings.dayMode, 'daymode')}</div></div>
        <div class="field"><span>캐릭터</span><div class="seg">${seg([[0.7, '작게'], [1, '보통']], charScaleValue(), 'charscale')}</div></div>
        <h4>예시 · 백업</h4>
        <p class="muted small">${ex ? '처음 화면의 예시와 체험 기록이 들어 있습니다(예시·체험 표시).' : '예시·체험 기록 없음.'}</p>
        <div class="btn-row">${ex ? '<button type="button" class="btn" data-clear-examples>예시·체험 지우기</button>' : ''}<button type="button" class="btn" data-act="export">내보내기</button><button type="button" class="btn" data-act="import">가져오기</button><button type="button" class="btn ghost danger-text" data-act="reset">초기화</button></div>
        <input type="file" id="importFile" accept="application/json,.json" hidden>
        <p class="muted small">받아쓰기: ${Voice.supported() ? '지원' : '미지원 (키보드 마이크)'} · 브리핑 소리: ${Voice.canSpeak() ? '지원' : '미지원 (자막만)'}</p>
      </div>`;
    }, null, 'settings');
  }

  /* ---------- 결정 카드로 이동 ---------- */
  function focusEsc(id) {
    sheet.close();
    if (location.hash !== '#live') location.hash = '#live';
    setTimeout(() => {
      const el = document.getElementById('esc-' + id);
      if (el) { el.scrollIntoView({ block: 'center', behavior: 'smooth' }); el.classList.add('flash'); setTimeout(() => el.classList.remove('flash'), 1800); }
      else U.toast(`${id}는 이미 처리됐거나 없는 결정입니다`);
    }, 150);
  }

  /* ---------- 클릭 ---------- */
  async function onClick(ev) {
    const b = ev.target.closest('button, [data-route-go]');
    if (!b) return;
    const d = b.dataset;
    if (d.closeSheet !== undefined) return sheet.close();
    if (d.openSettings !== undefined) return openSettings();
    if (d.openDept) return openDept(d.openDept);
    if (d.routeGo) { sheet.close(); location.hash = '#' + d.routeGo; return; }
    if (d.escPick) { P.pickState[d.escPick] = Number(d.i); rerender(); return; }
    if (d.escOk) {
      const e = st().escalations.find((x) => x.id === d.escOk);
      if (!e) return;
      const c = Number.isInteger(P.pickState[e.id]) ? P.pickState[e.id] : e.recommend;
      if (e.options[c] && e.options[c].action === 'pause') { const ok = await U.confirmModal({ title: '자동 가동 일시정지', body: '이 결정은 회사 자동 가동을 멈춥니다.', okText: '멈추기' }); if (!ok) return; }
      Store.decide(e.id, c, '');
      delete P.pickState[e.id];
      return;
    }
    if (d.escHold) { Store.decide(d.escHold, 'hold', ''); return; }
    if (d.escOpen) return focusEsc(d.escOpen);
    if (d.scrollDecide !== undefined) { const el = $('decide'); if (el) el.scrollIntoView({ block: 'start', behavior: 'smooth' }); return; }
    if (d.autopilot) { if (d.autopilot === 'on') Store.setAutopilot(true); else await confirmAutopilot(false); return; }
    if (d.demo) { Store.setDemo(d.demo === '1'); if (d.demo === '1') Auto.startDemo(); else Auto.stopDemo(); return; }
    if (d.demoStep !== undefined) { const r = Auto.step(true); U.toast(r ? '체험: 한 단계 진행했습니다' : '진행할 단계가 없습니다'); return; }
    if (d.autopub) { const pol = st().control.policy; const list = pol.autoPublish.includes(d.autopub) ? pol.autoPublish.filter((x) => x !== d.autopub) : pol.autoPublish.concat(d.autopub); Store.setPolicy({ autoPublish: list }); Auto.detect(); return; }
    if (d.policySave !== undefined) {
      const n = (id, lo, hi, cur) => { const v = Number(($(id) || {}).value); return Number.isFinite(v) && v >= lo && v <= hi ? v : cur; };
      const pol = st().control.policy;
      Store.setPolicy({ dropPct: n('pol-drop', 5, 90, pol.dropPct), lowScore: n('pol-low', 1, 60, pol.lowScore), delayHours: n('pol-delay', 1, 240, pol.delayHours), intervalMin: n('pol-int', 5, 1440, pol.intervalMin), riskWords: String(($('pol-words') || {}).value || '').split(/[,，]/).map((x) => x.trim()).filter(Boolean).slice(0, 40) });
      Auto.detect();
      return;
    }
    if (d.notifyOn !== undefined) { if (window.LHQApp) await window.LHQApp.askNotify(); sheet.refresh(); return; }
    if (d.brief !== undefined) return window.LHQBrief.open(d.brief || null);
    if (d.meeting) return callMeeting(d.meeting === 'all' ? null : d.meeting);
    if (d.endMeeting !== undefined) { sheet.close(); return; }
    if (d.routine) { Store.toggleRoutine(d.routine); return; }
    if (d.openBadges !== undefined) return openBadges();
    if (d.clearExamples !== undefined) {
      const ok = await U.confirmModal({ title: '예시·체험 지우기', body: '예시 세계와 체험 모드가 만든 건·실행 기록·신호·개선을 모두 지웁니다.\n직접 만든 기록과 시트 기록은 그대로 둡니다.', okText: '지우기' });
      if (ok) { Auto.stopDemo(); Store.clearExamples(); }
      return;
    }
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
        else { await ad.save(Store.KEY, st()); await ad.flush(); }
        if (window.LHQApp) await window.LHQApp.pullFeed(true);
        sheet.refresh();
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
    if (d.charscale) { try { localStorage.setItem(CHAR_KEY, d.charscale); } catch (e) { /* 무시 */ } if (office) office.refresh(); sheet.refresh(); return; }
    if (d.daymode) { Store.setDayMode(d.daymode); if (office) office.refresh(); return; }
    if (d.status) { Store.setStatus(d.sdept, d.status); return; }
    if (d.mic !== undefined) return toggleMic(d.mic || 'secText');
    if (d.talk) return d.talk === 'sec' ? openSecretary() : openTalk(d.talk);
    if (d.secretary !== undefined) return openSecretary();
    if (d.secQ) return secSend(d.secQ);
    if (d.secSend !== undefined) { const el = $('secText'); return secSend(el ? el.value : ''); }
    if (d.secRun !== undefined) {
      if (!secPending) return;
      const q = secPending; secPending = null;
      const r = secDispatch(q) || { text: '지시 내용을 다시 말씀해 주세요.' };
      secChat.push({ who: 'them', text: r.text, html: r.html || '', actions: r.actions || [] });
      sheet.refresh(); setTimeout(scrollChat, 30);
      return;
    }
    if (d.undoItem) { Store.deleteItem(d.undoItem); return; }
    if (d.deptSend) {
      const el = $('deptText');
      const q = el ? el.value.trim() : '';
      if (!q) { U.toast('지시를 말하거나 적어 주세요', 'warn'); return; }
      const t = teamOf(d.deptSend);
      if (order(q, { owners: [t.lead], actor: t.lead, reason: `${t.name}에 직접 지시` }).length) sheet.refresh(['deptText']);
      return;
    }
    if (d.talkQ) return talkSend(d.talkQ, d.q);
    if (d.talkSend) { const el = $('talkText'); return talkSend(d.talkSend, el ? el.value : ''); }
    if (d.talkTask) {
      const c = chats[d.talkTask];
      const q = c && c.pendingText;
      if (!q) return;
      c.pendingText = null;
      const made = order(q, { owners: [d.talkTask], actor: d.talkTask });
      c.push({ who: 'them', text: made.length ? `${made.map((j) => j.code).join(', ')}로 접수했어요.` : '다시 말씀해 주세요.', html: orderCards(made) });
      sheet.refresh(); setTimeout(scrollChat, 30);
      return;
    }
    if (d.act === 'export') {
      const blob = new Blob([JSON.stringify(Store.exportData(), null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = `leverage-hq-backup-${Store.localDate().replace(/-/g, '')}.json`;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
      U.toast('백업 파일을 내려받았습니다');
      return;
    }
    if (d.act === 'import') { const f = $('importFile'); if (f) f.click(); return; }
    if (d.act === 'reset') {
      const ok = await U.confirmModal({ title: '초기화', body: '모든 기록을 지우고 예시 세계로 되돌립니다.\n필요하면 먼저 내보내기로 백업하세요.', okText: '초기화', danger: true });
      if (ok) Store.reset();
    }
  }
  async function onChange(ev) {
    const el = ev.target;
    if (el.id === 'importFile' && el.files && el.files[0]) {
      const file = el.files[0];
      el.value = '';
      let obj;
      try { obj = JSON.parse(await file.text()); } catch (e) { U.toast('JSON 파일을 읽지 못했습니다', 'err'); return; }
      const ok = await U.confirmModal({ title: '백업 가져오기', body: '지금 이 브라우저의 기록을 백업 내용으로 덮어씁니다.', okText: '가져오기' });
      if (!ok) return;
      const r = Store.importData(obj);
      if (!r.ok) U.toast(r.error, 'err');
    }
  }
  function onKey(ev) {
    if (ev.key === 'Escape' && sheet.isOpen() && $('modal').hidden) sheet.close();
    const enter = ev.key === 'Enter' && !ev.shiftKey && !ev.isComposing;
    if (ev.target.id === 'secText' && enter) { ev.preventDefault(); secSend(ev.target.value); }
    if (ev.target.id === 'talkText' && enter) { ev.preventDefault(); const b = document.querySelector('[data-talk-send]'); if (b) talkSend(b.dataset.talkSend, ev.target.value); }
    if (ev.target.id === 'deptText' && enter) { ev.preventDefault(); const b = document.querySelector('[data-dept-send]'); if (b) b.click(); }
    const tag = (ev.target.tagName || '').toLowerCase();
    if ((ev.key === 'Enter' || ev.key === ' ') && route === 'office' && nearAgent && !sheet.isOpen() && !['input', 'textarea', 'select', 'button', 'a', 'summary'].includes(tag)) { ev.preventDefault(); if (nearAgent.id === 'sec') openSecretary(); else openTalk(nearAgent.id); }
  }

  /* ---------- 갱신 ---------- */
  function rerender() {
    window.LHQLive.render(roots.live);
    sheet.refresh();
  }
  function renderAll() {
    window.LHQLive.render(roots.live);
    window.LHQLoop.render(roots.loop);
    window.LHQGrowth.render(roots.growth);
    renderHome();
    const n = Store.openEscalations().length;
    document.querySelectorAll('[data-badge="esc"]').forEach((el) => { el.textContent = n ? String(n) : ''; el.hidden = !n; });
  }
  function onStore() {
    if (!mounted) return;
    renderAll();
    if (sheet.key() !== 'brief') sheet.refresh();
    if (office) office.refresh();
  }

  function init() {
    roots.live = $('view-live');
    roots.loop = $('view-loop');
    roots.growth = $('view-growth');
    roots.office = $('view-office');
    document.addEventListener('click', onClick);
    document.addEventListener('change', onChange);
    document.addEventListener('keydown', onKey);
    document.addEventListener('lhq:sheetclose', () => { if (listening) Voice.stop(); });
    $('sheetBackdrop').addEventListener('click', () => sheet.close());
    Store.subscribe(onStore);
    Store.onEvent((e) => {
      if (e.type === 'run' && office && e.run.actor !== 'ceo') office.dispatch([e.run.actor]);
      if (e.type === 'level') { U.toast(`회사 성장! Lv.${e.level} ${e.name}`, 'ok', 4000); if (office) office.celebrate(); }
      if (e.type === 'badge') { U.toast(`배지 획득: ${e.name}`, 'ok', 3500); if (office) office.celebrate(); }
      if (e.type === 'goal') { U.toast('이번 주 발행 목표 달성!', 'ok', 4000); if (office) office.celebrate(); }
      if (e.type === 'routine') { U.toast('오늘 대표 루틴 완료!', 'ok', 3500); if (office) office.celebrate(); }
      if (e.type === 'decided' && office) office.celebrate();
    });
    setInterval(() => { if (!document.hidden && mounted && (route === 'live' || route === 'loop')) renderAll(); }, 30000);
    mounted = true;
    Auto.detect();
    renderAll();
    const streak = Store.checkIn();
    if (streak) setTimeout(() => U.toast(`출근 완료. ${streak}일 연속 출근`, 'ok', 3000), 700);
  }
  function show(r) {
    route = r;
    if (r === 'office') { renderHome(); if (office) office.wake(); } else if (office) office.sleep();
    if (r !== 'office' && office && office.inMeeting()) office.endMeeting();
  }

  window.LHQHq = { init, show, openSecretary, callMeeting, focusEsc, order };
})();
