/*
 * 루프: 단계별 레인(스캔 · 기획 · 제작 · 검증 · 발행 · 학습·확대), 건 상세(누가·언제·무엇을), 전체 실행 기록
 */
(function () {
  'use strict';
  const CFG = window.LHQ_CONFIG;
  const Store = window.LHQStore;
  const Auto = window.LHQAuto;
  const P = window.LHQParts;
  const U = window.LHQUI;
  const { esc, av } = U;

  let lane = 'check';
  let runFilter = 'all';
  const openForm = {};
  const st = () => Store.get();

  function laneItems(id) {
    const order = { failed: 0, stuck: 1, wait: 2, work: 3, done: 4, dropped: 5 };
    return st().items.filter((x) => x.stage === id && x.status !== 'dropped' && !(id === 'learn' && x.status === 'done'))
      .sort((a, b) => (order[a.status] - order[b.status]) || (a.updatedAt < b.updatedAt ? 1 : -1));
  }

  function laneBody(id) {
    const s = st();
    if (id === 'scan') {
      const sig = s.signals.slice().sort((a, b) => (a.used ? 1 : 0) - (b.used ? 1 : 0) || b.score - a.score).slice(0, 12);
      return sig.length ? sig.map((x) => `<div class="sigc ${x.used ? 'used' : ''}">
          <div class="i-top"><b class="code">${esc(x.code)}</b><span class="fchip">${esc(x.source)}</span>${P.exBadge(x)}<small class="ago">${esc(U.ago(x.at))}</small></div>
          <p>${esc(x.text)}</p>
          <div class="t-bar"><span style="width:${x.score}%"></span></div>
          <div class="sig-foot"><small>신호 점수 ${x.score}</small>${x.used ? `<button type="button" class="link small" data-item="${esc(x.used)}">→ ${esc(x.used)}</button>` : `<button type="button" class="btn sm" data-sig-plan="${esc(x.id)}">기획으로</button>`}</div>
        </div>`).join('') : '<p class="empty">신호가 아직 없습니다</p>';
    }
    if (id === 'learn') {
      const waiting = laneItems('learn');
      const recent = s.items.filter((x) => x.perf && x.status === 'done').sort((a, b) => (a.doneAt < b.doneAt ? 1 : -1)).slice(0, 6);
      const imps = s.improvements.slice().sort((a, b) => (a.status === '완료' ? 1 : 0) - (b.status === '완료' ? 1 : 0) || (a.at < b.at ? 1 : -1)).slice(0, 8);
      return `${waiting.length ? `<p class="lane-sub">성과 측정 대기</p>${waiting.map(P.itemCard).join('')}` : ''}
        ${recent.length ? `<p class="lane-sub">최근 측정 · 반응 점수</p>${recent.map(P.itemCard).join('')}` : ''}
        <p class="lane-sub">자체 개선</p>
        ${imps.length ? imps.map((x) => `<div class="imp ${x.status === '완료' ? 'done' : ''}"><div class="i-top"><b class="code">${esc(x.code)}</b>${av(x.by, 'xs')}<small>${esc(Store.nameOf(x.by))}</small><span class="badge ${x.status === '완료' ? 'ok' : 'gold'}">${esc(x.status)}</span>${P.exBadge(x)}</div><p><b>문제</b> ${esc(x.problem)}</p><p><b>조치</b> ${esc(x.action)}</p>${x.status !== '완료' ? `<button type="button" class="btn sm ghost" data-imp-done="${esc(x.id)}">효과 확인 · 완료</button>` : ''}</div>`).join('') : '<p class="empty">개선 기록 없음</p>'}`;
    }
    const list = laneItems(id);
    return list.length ? list.map(P.itemCard).join('') : '<p class="empty">비어 있음</p>';
  }

  function render(root) {
    if (!root) return;
    const s = st();
    const lc = Auto.loopCounts();
    const runs = s.runs.filter((r) => runFilter === 'all' || r.stage === runFilter).slice(0, 40);
    root.innerHTML = `<section class="section">
      <div class="section-head"><div><h2>자율 루프</h2><p>건마다 누가·언제·무엇을 했는지 기록됩니다. 대표가 손대지 않아도 왼쪽에서 오른쪽으로 흐릅니다.</p></div>
        <button type="button" class="btn primary" data-secretary>레비에게 지시</button></div>
      <div class="seg wrap lane-tabs" role="group" aria-label="단계 선택">${CFG.loop.map((l) => `<button type="button" data-lane="${l.id}" class="${lane === l.id ? 'on' : ''}" aria-pressed="${lane === l.id}">${esc(l.name)} <small>${lc.counts[l.id]}</small></button>`).join('')}</div>
      <div class="lanes" data-active="${lane}">${CFG.loop.map((l) => `<div class="lane" data-lane-col="${l.id}">
        <h3>${P.stageChip(l.id)} <span class="num">${lc.counts[l.id]}</span>${lc.active === l.id ? '<em class="live-dot">지금</em>' : ''}</h3>
        <p class="lane-desc">${esc(l.desc)} · ${l.who.map((w) => esc(Store.nameOf(w))).join('·')}</p>
        ${laneBody(l.id)}
      </div>`).join('')}</div>
    </section>
    <section class="section">
      <div class="section-head"><div><h2>자율 실행 기록 <small class="num">${s.runs.length}</small></h2><p>runs: 시각 · 트리거 · 단계 · 담당 · 결과 · 산출물 · 성과</p></div></div>
      <div class="seg wrap" role="group" aria-label="단계 필터"><button type="button" data-run-filter="all" class="${runFilter === 'all' ? 'on' : ''}">전체</button>${CFG.loop.map((l) => `<button type="button" data-run-filter="${l.id}" class="${runFilter === l.id ? 'on' : ''}">${esc(l.name)}</button>`).join('')}</div>
      ${P.runList(runs)}
    </section>`;
  }

  /* ---------- 건 상세 ---------- */
  const STEPS = CFG.itemStages;
  function stepper(it) {
    const i = STEPS.indexOf(it.stage);
    return `<ol class="stepper big">${STEPS.map((sid, k) => {
      let c = k < i || it.status === 'done' ? 'done' : k === i ? (it.status === 'stuck' || it.status === 'failed' ? 'now stuck' : it.status === 'wait' ? 'now wait' : 'now') : '';
      if (it.status === 'done' && k === i) c = 'done';
      return `<li class="${c}"><i>${c.startsWith('done') ? '✓' : k + 1}</i><span>${esc(P.loopOf(sid).name)}</span></li>`;
    }).join('')}</ol>`;
  }
  function detail(code) {
    const it = Store.findItem(code);
    if (!it) return '<p class="empty">삭제된 건입니다.</p>';
    const sc = Auto.scoreOf(it);
    const escs = st().escalations.filter((e) => e.item === it.code && (e.status === 'open' || e.status === 'hold'));
    const kinds = { 지적: 'no', 보완: 'gold', 확인: 'ok' };
    const parent = it.parent ? Store.findItem(it.parent) : null;
    const kids = st().items.filter((x) => x.parent === it.code);
    const closed = it.status === 'done' || it.status === 'dropped';
    const advLabel = it.stage === 'publish' ? '발행 처리' : it.stage === 'learn' ? '' : `${P.loopOf(STEPS[STEPS.indexOf(it.stage) + 1]).name}으로 넘기기`;
    return `<div class="jd">
      <div class="i-top"><b class="code">${esc(it.code)}</b>${P.fmtChip(it.format)}${P.originChip(it.origin)}${P.statusPill(it)}${P.exBadge(it)}${it.src === 'sheet' ? '<span class="badge thin">시트</span>' : ''}</div>
      <p class="jd-cmd">주제 <b>${esc(it.topic)}</b>${parent ? ` · <button type="button" class="link" data-item="${esc(parent.code)}">${esc(parent.code)} 후속편</button>` : ''}${it.signal ? ` · 신호 ${esc(it.signal)}` : ''}${it.command ? ` · 명령 “${esc(it.command)}”` : ''}</p>
      ${stepper(it)}
      <div class="jd-now">
        <div><span>지금</span><b>${esc(P.loopOf(it.stage).long)}${it.status === 'done' ? ' · 완료' : ''}</b></div>
        <div><span>담당</span><span class="owners">${it.owners.map((id) => `<span class="own">${av(id, 'xs')}${esc(Store.nameOf(id))}</span>`).join('')}</span></div>
        <div><span>마지막 활동</span><b>${esc(U.ago(it.updatedAt))}</b></div>
        ${it.stuck ? `<div class="bad"><span>${it.status === 'failed' ? '실패' : '멈춘 곳'}</span><b>${esc(P.loopOf(it.stage).name)} · ${esc(it.stuck.reason)}</b></div>` : ''}
        ${it.note ? `<div><span>메모</span><b>${esc(it.note)}</b></div>` : ''}
        ${escs.length ? `<div class="bad"><span>대표 결정</span><b>${escs.map((e) => `<button type="button" class="link" data-esc-open="${esc(e.id)}">${esc(e.code)} ${esc(CFG.escKinds[e.kind].label)}</button>`).join(' ')}</b></div>` : ''}
      </div>
      ${it.perf ? `<div class="perf"><div><span>조회</span><b class="num">${P.fmt(it.perf.views)}</b></div><div><span>좋아요</span><b class="num">${P.fmt(it.perf.likes)}</b></div><div><span>댓글</span><b class="num">${P.fmt(it.perf.comments)}</b></div><div><span>저장</span><b class="num">${P.fmt(it.perf.saves)}</b></div><div class="hl"><span>반응 점수</span><b class="num">${sc}</b></div></div>${it.link ? `<p><a href="${esc(it.link)}" target="_blank" rel="noopener noreferrer">올린 곳 열기</a></p>` : ''}` : ''}
      <div class="btn-row">
        ${!closed && advLabel && it.status !== 'stuck' && it.status !== 'failed' ? `<button type="button" class="btn primary" data-i-adv="${esc(it.code)}">${esc(advLabel)}</button>` : ''}
        ${it.stage === 'learn' && !it.perf ? `<button type="button" class="btn primary" data-i-form="perf" data-code="${esc(it.code)}">성과 입력</button>` : ''}
        ${it.status === 'stuck' || it.status === 'failed' ? `<button type="button" class="btn primary" data-i-resume="${esc(it.code)}">재개</button>` : !closed ? `<button type="button" class="btn ghost" data-i-form="stuck" data-code="${esc(it.code)}">멈춤 표시</button>` : ''}
        ${it.perf ? `<button type="button" class="btn" data-boost="${esc(it.topic)}" data-parent="${esc(it.code)}">후속편 만들기</button>` : ''}
        ${!closed ? `<button type="button" class="btn ghost" data-i-copy="${esc(it.code)}">지시서 복사</button>` : ''}
      </div>
      ${openForm[it.code] === 'stuck' ? `<div class="panel"><label class="frow"><span>멈춘 사유</span><input type="text" id="i-stuck" maxlength="120" placeholder="예: 자료 캡처 필요"></label><div class="btn-row end"><button type="button" class="btn danger" data-i-stuck="${esc(it.code)}">멈춤</button></div></div>` : ''}
      ${openForm[it.code] === 'perf' ? `<div class="panel"><h4>성과 입력 <small>각 앱 통계 화면 숫자</small></h4><div class="frow2">${['views:조회', 'likes:좋아요', 'comments:댓글', 'saves:저장'].map((x) => { const [k, l] = x.split(':'); return `<label class="frow"><span>${l}</span><input type="number" inputmode="numeric" min="0" id="p-${k}"></label>`; }).join('')}</div><div class="btn-row end"><button type="button" class="btn primary" data-i-perf="${esc(it.code)}">저장</button></div></div>` : ''}
      ${it.stage === 'check' && !closed ? `<div class="panel"><h4>교차검증 · 팀장 확인 <small>팀장 승인 ${it.leads.length}/2</small></h4>
        <div class="frow2"><label class="frow"><span>누가</span><select id="c-by">${['claude', 'gpt', 'gemini', 'muse', 'pickle'].map((x) => `<option value="${x}">${esc(Store.nameOf(x))}</option>`).join('')}</select></label>
        <label class="frow"><span>판정</span><select id="c-kind">${CFG.checkKinds.map((k) => `<option>${k}</option>`).join('')}</select></label></div>
        <input type="text" id="c-text" maxlength="200" placeholder="무엇이 틀렸는지 / 빠졌는지 / 맞는지">
        <div class="btn-row end"><button type="button" class="btn" data-i-check="${esc(it.code)}">검증 기록</button>${CFG.leadIds.filter((l) => !it.leads.some((x) => x.by === l)).slice(0, 4).map((l) => `<button type="button" class="btn sm ghost" data-i-lead="${esc(it.code)}" data-by="${l}">${esc(Store.nameOf(l))} 승인</button>`).join('')}</div></div>` : ''}
      ${it.checks.length ? `<h4>교차검증 <small>${it.checks.length}</small></h4><ul class="elist">${it.checks.map((c) => `<li>${av(c.by, 'xs')}<b>${esc(Store.nameOf(c.by))}</b><span class="badge ${kinds[c.kind]}">${c.kind}</span><p>${esc(c.text)}</p><small>${esc(U.ago(c.at))}</small></li>`).join('')}</ul>` : ''}
      ${it.leads.length ? `<p class="small">팀장 승인: ${it.leads.map((l) => `<b>${esc(Store.nameOf(l.by))}</b>`).join(' · ')} (${it.leads.length}/2)</p>` : ''}
      ${kids.length ? `<h4>후속편 <small>${kids.length}</small></h4><ul class="elist">${kids.map((k) => `<li><button type="button" class="link" data-item="${esc(k.code)}">${esc(k.code)} ${esc(k.title)}</button>${P.statusPill(k)}</li>`).join('')}</ul>` : ''}
      <h4>기록 <small>누가 · 언제 · 무엇을</small></h4>
      <ol class="tline">${it.log.map((l) => `<li>${P.stageChip(l.stage)}<b>${esc(Store.nameOf(l.who))}</b> ${esc(l.text)} <small>${esc(U.fmtTime(l.at))}</small></li>`).join('')}</ol>
      <div class="btn-row"><button type="button" class="btn ghost danger-text" data-i-del="${esc(it.code)}">이 건 삭제</button></div>
    </div>`;
  }
  let openCode = null;
  function openItem(code) {
    const it = Store.findItem(code);
    if (!it) return;
    openCode = it.code;
    U.sheet.open(`${it.code} ${it.title}`, () => detail(openCode), () => { openCode = null; }, 'item');
  }

  const val = (id) => { const el = document.getElementById(id); return el ? el.value : ''; };
  function baseline() {
    const w = Store.prodStats('week');
    return Store.channelRows().map((r) => `${r.ch} ${r.label} ${P.fmt(r.value)}`).join(' · ') + ` · 이번 주 발행 ${w.publishTotal}건`;
  }

  async function onClick(ev) {
    const b = ev.target.closest('button');
    if (!b) return;
    const d = b.dataset;
    if (d.item) return openItem(d.item);
    if (d.lane) { lane = d.lane; render(document.getElementById('view-loop')); return; }
    if (d.loopGo) { lane = d.loopGo; if (location.hash !== '#loop') location.hash = '#loop'; else render(document.getElementById('view-loop')); return; }
    if (d.runFilter) { runFilter = d.runFilter; render(document.getElementById('view-loop')); return; }
    if (d.sigPlan) {
      const it = Store.signalToItem(d.sigPlan, { from: 'ceo' });
      if (it) { Store.addRun({ trigger: '대표 지시', stage: 'plan', actor: 'muse', result: '성공', item: it.code, summary: `대표가 신호를 골라 ${it.code} 기획` }); Store.commit(`${it.code} 기획으로 넘겼습니다`); }
      return;
    }
    if (d.impDone) { Store.setImprovement(d.impDone, '완료'); return; }
    if (d.iAdv) { Store.advance(d.iAdv, 'ceo'); return; }
    if (d.iForm) { openForm[d.code] = openForm[d.code] === d.iForm ? null : d.iForm; U.sheet.refresh(); const el = document.getElementById(d.iForm === 'perf' ? 'p-views' : 'i-stuck'); if (el) el.focus(); return; }
    if (d.iStuck) { if (Store.setItemStatus(d.iStuck, 'stuck', val('i-stuck'))) { openForm[d.iStuck] = null; } return; }
    if (d.iResume) { Store.setItemStatus(d.iResume, 'work', ''); return; }
    if (d.iPerf) { if (Store.setPerf(d.iPerf, { views: val('p-views'), likes: val('p-likes'), comments: val('p-comments'), saves: val('p-saves') }, 'ceo')) { openForm[d.iPerf] = null; window.LHQAuto.detect(); } return; }
    if (d.iCheck) { if (Store.addCheck(d.iCheck, val('c-by'), val('c-kind'), val('c-text'))) U.sheet.refresh(['c-text']); return; }
    if (d.iLead) {
      if (Store.leadOk(d.iLead, d.by)) {
        const it = Store.findItem(d.iLead);
        if (it && it.leads.length >= 2 && it.stage === 'check') Store.advance(it.code, 'claude');
      }
      return;
    }
    if (d.iCopy) {
      const it = Store.findItem(d.iCopy);
      if (!it) return;
      const to = it.owners.map(Store.nameOf).join(', ');
      U.toast(await U.copyText(CFG.handoff(Object.assign({ formatLabel: Store.fmtLabel(it.format) }, it), to, P.loopOf(it.stage).long, baseline())) ? `지시서를 복사했습니다. ${to}에게 붙여 넣으세요` : '복사가 막혀 있습니다', 'ok', 3200);
      return;
    }
    if (d.iDel) {
      const it = Store.findItem(d.iDel);
      if (!it) return;
      const ok = await U.confirmModal({ title: `${it.code} 삭제`, body: `“${it.title}”\n삭제하면 되돌릴 수 없습니다.`, okText: '삭제', danger: true });
      if (ok) { U.sheet.close(); Store.deleteItem(it.code); }
    }
  }
  document.addEventListener('click', onClick);

  window.LHQLoop = { render, openItem, baseline, setLane: (l) => { lane = l; } };
})();
