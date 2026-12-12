/*
 * 성장: 성장 엔진(주제·포맷 순위, 후속편 자동 제안, 다음 사이클 배분) + SNS 지표 + 생산·발행 실적
 */
(function () {
  'use strict';
  const CFG = window.LHQ_CONFIG;
  const Store = window.LHQStore;
  const Auto = window.LHQAuto;
  const P = window.LHQParts;
  const U = window.LHQUI;
  const { esc } = U;
  const fmt = P.fmt;

  function kpis() {
    const rows = Store.channelRows();
    const w = Store.prodStats('week');
    const m = Store.prodStats('month');
    const t = Store.get().prod.targets;
    const weekTarget = CFG.formats.reduce((a, f) => a + (t[f.id] || 0), 0);
    const reach = rows.filter((r) => r.kind === 'reach').reduce((a, r) => a + r.value, 0);
    const avgRate = rows.reduce((a, r) => a + r.rate, 0) / rows.length;
    return [
      { k: '이번 주 발행', v: `${fmt(w.publishTotal)}건`, s: weekTarget ? `주간 목표 ${weekTarget}건` : '목표 미설정' },
      { k: '이번 달 영상 제작', v: `${fmt(m.video)}편`, s: `이번 주 ${fmt(w.video)}편` },
      { k: '총 구독자 합계', v: `${fmt(reach)}명`, s: '유튜브·인스타·블로그·신호봇' },
      { k: '목표 달성률 평균', v: `${avgRate.toFixed(1)}%`, s: '채널 6개 · 다음 목표 기준' }
    ];
  }

  function chanCard(r) {
    const delta = r.delta == null ? '<span class="muted small">기준값</span>' : r.delta === 0 ? '<span class="muted small">변화 없음</span>' : `<span class="small ${r.delta > 0 ? 'up' : 'down'}">${r.delta > 0 ? '▲' : '▼'} ${fmt(Math.abs(r.delta))}</span>`;
    return `<div class="chan" data-ch="${r.id}">
      <div class="m-top"><span class="muted small">${esc(r.ch)} ${esc(r.label)}</span>${delta}</div>
      <b class="num big">${fmt(r.value)}<small>${esc(r.unit)}</small></b>
      ${P.spark(r.series)}
      <div class="track"><span class="fill ${r.rate >= 100 ? 'ok' : 'acc'}" style="left:0;width:${Math.max(2, r.rate)}%"></span></div>
      <small class="muted">${r.next ? `다음 목표 ${fmt(r.next)} · 달성률 <b class="num">${r.rate.toFixed(1)}%</b>` : '설정한 목표 모두 달성'}</small>
      ${r.prevDate && r.delta != null ? `<small class="muted">${r.prevBase ? '시작 기준값' : `이전 기록(${esc(r.prevDate)})`} 대비</small>` : ''}
    </div>`;
  }

  function prodTable() {
    const d = Store.prodStats('day');
    const w = Store.prodStats('week');
    const m = Store.prodStats('month');
    const t = Store.get().prod.targets;
    const row = (label, a, b, c, goal, cls) => `<tr class="${cls || ''}"><th scope="row">${esc(label)}</th><td class="num">${fmt(a)}</td><td class="num">${fmt(b)}</td><td class="num">${fmt(c)}</td><td class="num goal">${goal}</td></tr>`;
    const goalCell = (k) => (t[k] ? `<span class="${w.publish[k] >= t[k] ? 'okc' : ''}">${w.publish[k]}/${t[k]}</span>` : '<span class="muted">—</span>');
    return `<div class="table-wrap"><table class="ptable">
      <thead><tr><th scope="col">항목</th><th scope="col">오늘</th><th scope="col">이번 주</th><th scope="col">이번 달</th><th scope="col">주간 목표</th></tr></thead>
      <tbody>
        ${CFG.formats.map((f) => row(f.label + ' 발행', d.publish[f.id], w.publish[f.id], m.publish[f.id], goalCell(f.id))).join('')}
        ${row('발행 합계', d.publishTotal, w.publishTotal, m.publishTotal, '', 'sum')}
        ${row('영상 제작', d.video, w.video, m.video, '', 'sep')}
        ${row('기획(아이디어)', d.idea, w.idea, m.idea, '')}
        ${row('성과 측정 완료', d.done, w.done, m.done, '')}
      </tbody></table></div>`;
  }

  function render(root) {
    if (!root) return;
    const m = Store.get().metrics;
    const tops = Auto.topics();
    const sug = Auto.suggestions();
    const alloc = Auto.allocation(7);
    const fs = Auto.formats();
    const ex = Store.prodStats('month').examples;
    const colors = { long: '#2563eb', short: '#e5303f', reels: '#ec4899', blog: '#059669', card: '#d97706' };
    root.innerHTML = `<section class="section">
      <div class="section-head"><div><h2>성장 엔진</h2><p>반응 점수 = 같은 포맷 평균 대비 조회 60% + 참여(좋아요·댓글×2·저장×3) 40% · 50점이 평균 · 65점↑ 밀기 · 35점↓ 축소</p></div></div>
      ${tops.length ? `<ul class="trows">${tops.map(P.topicRow).join('')}</ul>` : '<p class="empty">성과가 측정된 건이 생기면 순위가 나옵니다</p>'}
      <h3 class="subhead">자동 후속편 제안 <small class="muted">밀기 주제에서 아직 안 만든 것</small></h3>
      ${sug.length ? `<div class="sugs">${sug.map((x) => `<div class="sug"><span>${esc(x.title)} ${P.fmtChip(x.format)} <small class="muted">${x.score}점 주제</small></span><button type="button" class="btn sm primary" data-boost="${esc(x.topic)}" data-format="${esc(x.format)}" data-title="${esc(x.title)}">대기열에 넣기</button></div>`).join('')}</div>` : '<p class="muted small">지금은 밀어붙일 주제가 없습니다.</p>'}
      <h3 class="subhead">다음 사이클 포맷 배분 <small class="muted">7칸 · 포맷별 평균 반응 점수 비례</small></h3>
      <div class="alloc">${alloc.filter((a) => a.slots).map((a) => `<span style="flex:${a.slots};--c:${colors[a.id]}">${esc(a.label)} ${a.slots}</span>`).join('')}</div>
      <p class="small muted">${fs.map((f) => `${esc(f.label)} ${f.avg == null ? '측정 없음' : f.avg + '점'}`).join(' · ')}</p>
    </section>
    <section class="section">
      <div class="section-head"><div><h2>SNS 성장</h2><p>기준일 ${esc(m.asOf)} · 시트 metrics 탭이나 수치 갱신으로 바뀜</p></div><button type="button" class="btn primary" data-sns-edit>수치 갱신</button></div>
      <div class="kpi4">${kpis().map((x) => `<div class="kpi1"><span>${esc(x.k)}</span><b class="num">${esc(x.v)}</b><small>${esc(x.s)}</small></div>`).join('')}</div>
      <div class="chans">${Store.channelRows().map(chanCard).join('')}</div>
    </section>
    <section class="section" id="prodSec">
      <div class="section-head"><div><h2>콘텐츠 생산 · 발행 실적</h2><p>자율 루프에서 발행·측정한 건이 자동으로 쌓입니다${ex ? ' · <b>예시·체험 포함</b>' : ''}</p></div><button type="button" class="btn" data-prod-open>직접 기록</button></div>
      ${prodTable()}
    </section>`;
  }

  /* ---------- 수치 갱신 · 직접 기록 ---------- */
  function openEdit() {
    U.sheet.open('채널 수치 갱신', () => {
      const m = Store.get().metrics;
      const t = Store.get().prod.targets;
      return `<div class="form">
        <p class="muted small">각 앱 통계 화면 숫자 중 바뀐 것만 고치세요. 날짜별로 기록되어 증감(▲▼)과 그래프가 생기고, 30% 넘게 떨어지면 결정 카드로 올라옵니다.</p>
        ${Store.channelRows().map((r) => `<div class="frow2"><label class="frow"><span>${esc(r.ch)} ${esc(r.label)}</span><input type="number" inputmode="numeric" min="0" id="m-${r.id}" value="${r.value}"></label>
          <label class="frow"><span>다음 목표 <small class="muted">(비우면 기본)</small></span><input type="number" inputmode="numeric" min="1" id="g-${r.id}" value="${m.goals[r.id] || ''}" placeholder="기본"></label></div>`).join('')}
        <h4>주간 발행 목표 <small>비우면 목표 없이 건수만</small></h4>
        <div class="frow2">${CFG.formats.map((f) => `<label class="frow"><span>${esc(f.label)}</span><input type="number" inputmode="numeric" min="0" id="t-${f.id}" value="${t[f.id] || ''}" placeholder="없음"></label>`).join('')}</div>
        <div class="btn-row end"><button type="button" class="btn primary wide" data-sns-save>저장</button></div>
      </div>`;
    }, null, 'sns');
  }
  function openProd() {
    U.sheet.open('직접 기록 (루프 밖에서 올린 것)', () => {
      const d = Store.prodStats('day');
      const line = (label, today, attrs) => `<div class="prow"><b>${esc(label)}</b><div class="pbtn"><button type="button" class="btn sm ghost" ${attrs} data-d="-1" aria-label="${esc(label)} 빼기">−</button><b class="num">${today}</b><button type="button" class="btn sm primary" ${attrs} data-d="1" aria-label="${esc(label)} 더하기">+1</button></div></div>`;
      return `<div class="form"><p class="muted small">가운데 숫자는 오늘 합계입니다.</p>
        ${CFG.formats.map((f) => line(f.label + ' 발행', d.publish[f.id], `data-prod="publish" data-kind="${f.id}"`)).join('')}
        ${line('영상 제작', d.video, 'data-prod="video"')}${line('아이디어', d.idea, 'data-prod="idea"')}</div>`;
    }, null, 'prod');
  }

  function onClick(ev) {
    const b = ev.target.closest('button');
    if (!b) return;
    const d = b.dataset;
    if (d.snsEdit !== undefined) return openEdit();
    if (d.prodOpen !== undefined) return openProd();
    if (d.prod) { Store.prodAdd(d.prod, d.kind, Number(d.d)); return; }
    if (d.boost) { Store.queueBoost(d.boost, d.parent || null, false, { format: d.format || undefined, title: d.title || undefined }); return; }
    if (d.snsSave !== undefined) {
      const get = (id) => { const el = document.getElementById(id); return el ? el.value : ''; };
      const v = {}; const g = {}; const t = {};
      CFG.channels.forEach((c) => { v[c.id] = get('m-' + c.id); g[c.id] = get('g-' + c.id); });
      CFG.formats.forEach((f) => { t[f.id] = get('t-' + f.id); });
      const s = Store.get();
      const tChanged = CFG.formats.some((f) => String(s.prod.targets[f.id] || '') !== String(t[f.id] || ''));
      const vChanged = CFG.channels.some((c) => (v[c.id] !== '' && Number(v[c.id]) !== s.metrics.values[c.id]) || String(g[c.id] || '') !== String(s.metrics.goals[c.id] || ''));
      if (tChanged) Store.setTargets(t);
      const n = vChanged || !tChanged ? Store.updateMetrics(v, g) : 0;
      if (n) Auto.detect();
      if (n || tChanged) U.sheet.close();
    }
  }
  document.addEventListener('click', onClick);

  window.LHQGrowth = { render, openEdit, openProd };
})();
