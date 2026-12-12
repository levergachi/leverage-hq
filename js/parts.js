/*
 * 여러 화면이 같이 쓰는 조각: 루프 링, 실행 기록 줄, 결정 카드, 건 카드, 주제 줄, 작은 그래프
 */
(function () {
  'use strict';
  const CFG = window.LHQ_CONFIG;
  const Store = window.LHQStore;
  const Auto = window.LHQAuto;
  const U = window.LHQUI;
  const { esc, av } = U;
  const fmt = (n) => Number(n || 0).toLocaleString('ko-KR');
  const loopOf = (id) => CFG.loop.find((l) => l.id === id) || CFG.loop[0];
  const hm = (iso) => { const d = new Date(iso); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
  const ST = { work: ['진행', 'work'], wait: ['대기', 'wait'], stuck: ['멈춤', 'stuck'], failed: ['실패', 'stuck'], done: ['완료', 'done'], dropped: ['중단', 'done'] };
  const RES = { 성공: 'ok', 실패: 'no', 보류: 'gold', 건너뜀: 'thin' };
  const exBadge = (x) => (x.sample ? '<span class="badge thin">예시</span>' : x.demo ? '<span class="badge thin">체험</span>' : '');

  const stageChip = (id) => `<span class="stg s-${id}">${esc(loopOf(id).name)}</span>`;
  const statusPill = (it) => `<span class="spill ${ST[it.status][1]}">${ST[it.status][0]}</span>`;
  const fmtChip = (f) => `<span class="fchip">${esc(Store.fmtLabel(f))}</span>`;
  const originChip = (o) => (o === 'auto' ? '<span class="ochip">자율</span>' : o === 'boost' ? '<span class="ochip boost">성장 엔진</span>' : o === 'ceo' ? '<span class="ochip ceo">대표 지시</span>' : '');

  function dueText(iso) {
    if (!iso) return '';
    const ms = new Date(iso).getTime() - Date.now();
    if (ms < 0) return '<span class="edue late">기한 지남</span>';
    const h = Math.floor(ms / 3600000);
    const d = new Date(iso);
    const when = `${d.getMonth() + 1}/${d.getDate()} ${hm(iso)}`;
    return `<span class="edue ${h < 6 ? 'soon' : ''}">${when}까지 · ${h < 1 ? '1시간 안' : h < 48 ? h + '시간 남음' : Math.floor(h / 24) + '일 남음'}</span>`;
  }

  /* ---------- 루프 링 ---------- */
  function ring(opts) {
    const o = opts || {};
    const lc = Auto.loopCounts();
    const t = Auto.today();
    const s = Store.get();
    const n = CFG.loop.length;
    const pos = (i) => { const a = (-90 + i * (360 / n)) * Math.PI / 180; return [50 + 39 * Math.cos(a), 50 + 39 * Math.sin(a)]; };
    const arcs = CFG.loop.map((l, i) => {
      const [x1, y1] = pos(i);
      const [x2, y2] = pos((i + 1) % n);
      const mx = (x1 + x2) / 2;
      const my = (y1 + y2) / 2;
      const k = 1.12;
      return `<path d="M${x1} ${y1} Q${50 + (mx - 50) * k} ${50 + (my - 50) * k} ${x2} ${y2}" class="rarc ${lc.active === l.id ? 'hot' : ''}" marker-end="url(#rh)"/>`;
    }).join('');
    const off = Store.get().control.autopilot ? '' : 'off';
    return `<div class="ring ${off}" role="group" aria-label="자율 순환 루프">
      <svg viewBox="0 0 100 100" aria-hidden="true"><defs><marker id="rh" viewBox="0 0 6 6" refX="5" refY="3" markerWidth="4" markerHeight="4" orient="auto"><path d="M0 0L6 3L0 6z" fill="currentColor"/></marker></defs>
        <circle cx="50" cy="50" r="39" class="rtrack"/>${arcs}</svg>
      <div class="rcenter"><small>사이클</small><b class="num">#${s.cycle}</b><small>오늘 실행 ${t.runs}회</small></div>
      ${CFG.loop.map((l, i) => {
        const [x, y] = pos(i);
        return `<button type="button" class="rnode s-${l.id} ${lc.active === l.id ? 'now' : ''}" style="left:${x}%;top:${y}%" ${o.link === false ? 'data-loop-info' : 'data-loop-go'}="${l.id}" aria-label="${esc(l.long)} ${lc.counts[l.id]}건${lc.active === l.id ? ', 지금 진행 중' : ''}">
          <span class="rn-name">${esc(l.name)}</span><b class="num">${lc.counts[l.id]}</b></button>`;
      }).join('')}
    </div>`;
  }

  /* ---------- 실행 기록 ---------- */
  function runRow(r) {
    return `<li class="run r-${RES[r.result] || 'ok'}">
      <time>${hm(r.at)}</time>${av(r.actor, 'xs')}<b>${esc(Store.nameOf(r.actor))}</b>${stageChip(r.stage)}<span class="badge ${RES[r.result] || 'ok'}">${esc(r.result)}</span>
      <p>${esc(r.summary)}${r.metric ? ` <em>${esc(r.metric)}</em>` : ''}</p>
      <small>${esc(r.trigger)}${r.item ? ` · <button type="button" class="link" data-item="${esc(r.item)}">${esc(r.item)}</button>` : ''}${r.link ? ` · <a href="${esc(r.link)}" target="_blank" rel="noopener noreferrer">산출물</a>` : ''}${r.src === 'sheet' ? ' · 시트' : ''}${r.sample ? ' · 예시' : r.demo ? ' · 체험' : ''}</small>
    </li>`;
  }
  const runList = (runs) => `<ol class="runs">${runs.length ? runs.map(runRow).join('') : '<li class="empty">아직 실행 기록이 없습니다</li>'}</ol>`;

  /* ---------- 결정 카드 (에스컬레이션) ---------- */
  const pickState = {};
  function escCard(e) {
    const k = CFG.escKinds[e.kind];
    const sel = Number.isInteger(pickState[e.id]) ? pickState[e.id] : e.recommend;
    const it = e.item ? Store.findItem(e.item) : null;
    return `<article class="esc" id="esc-${esc(e.id)}" style="--k:${k.color}">
      <header><span class="ekind">${esc(k.label)}</span><b class="code">${esc(e.code)}</b>${e.status === 'hold' ? '<span class="badge gold">보류 후 다시</span>' : ''}${exBadge(e.sample || (it && it.sample) ? { sample: true } : (it && it.demo) || e.demo ? { demo: true } : {})}${dueText(e.due)}</header>
      <h3>${esc(e.title)}</h3>
      ${e.why ? `<p class="ewhy">${esc(e.why)}</p>` : ''}
      <ul class="eopts" role="radiogroup" aria-label="선택지">${e.options.map((op, i) => `<li><button type="button" role="radio" aria-checked="${i === sel}" class="eopt ${i === sel ? 'on' : ''}" data-esc-pick="${esc(e.id)}" data-i="${i}"><i aria-hidden="true"></i><span>${esc(op.label)}</span>${i === e.recommend ? '<em>추천</em>' : ''}</button></li>`).join('')}</ul>
      <div class="eacts"><button type="button" class="btn" data-esc-hold="${esc(e.id)}">보류</button><button type="button" class="btn primary" data-esc-ok="${esc(e.id)}">OK${sel === e.recommend ? ' (추천안)' : ''}</button></div>
      ${it ? `<button type="button" class="link small" data-item="${esc(it.code)}">${esc(it.code)} ${esc(it.title)} 보기</button>` : ''}
    </article>`;
  }

  /* ---------- 건 카드 ---------- */
  function itemCard(it) {
    const sc = Auto.scoreOf(it);
    const last = it.log[0];
    return `<button type="button" class="icard st-${it.status}" data-item="${esc(it.code)}">
      <span class="i-top"><b class="code">${esc(it.code)}</b>${fmtChip(it.format)}${originChip(it.origin)}${statusPill(it)}${exBadge(it)}</span>
      <span class="i-title">${esc(it.title)}</span>
      ${it.status === 'stuck' || it.status === 'failed' ? `<span class="i-bad">${it.status === 'failed' ? '실패' : '멈춤'}: ${esc(it.stuck ? it.stuck.reason : '')}</span>` : ''}
      <span class="i-who">${it.owners.slice(0, 3).map((id) => `<span class="own">${av(id, 'xs')}${esc(Store.nameOf(id))}</span>`).join('')}${sc != null ? `<span class="score s${sc >= 65 ? 'hi' : sc < 35 ? 'lo' : 'mid'}">${sc}점</span>` : ''}</span>
      ${last ? `<span class="i-last">${esc(U.ago(last.at))} · ${esc(Store.nameOf(last.who))}: ${esc(last.text)}</span>` : ''}
    </button>`;
  }

  /* ---------- 성장 엔진 줄 ---------- */
  const VERDICT = { push: ['밀기', 'push'], keep: ['유지', 'keep'], cut: ['축소', 'cut'] };
  function topicRow(t) {
    return `<li class="trow v-${t.verdict}">
      <div class="t-head"><b>${esc(t.topic)}</b><span class="vchip ${VERDICT[t.verdict][1]}">${VERDICT[t.verdict][0]}</span>${t.examples ? '<span class="badge thin">예시</span>' : ''}</div>
      <div class="t-bar"><span style="width:${t.avg}%"></span><i style="left:50%"></i></div>
      <small>반응 ${t.avg}점 · 측정 ${t.count}건 · 조회 ${fmt(t.views)}${t.inFlight ? ` · 후속 ${t.inFlight}건 진행 중` : ''} · 강한 포맷 ${esc(Store.fmtLabel(t.bestFmt))}</small>
    </li>`;
  }

  /* ---------- 작은 그래프 ---------- */
  function spark(series) {
    if (!series || series.length < 2) return '<span class="spark-none">기록이 쌓이면 그래프</span>';
    const min = Math.min(...series);
    const max = Math.max(...series);
    const pts = series.map((v, i) => `${(i / (series.length - 1)) * 100},${max === min ? 15 : 28 - ((v - min) / (max - min)) * 26}`).join(' ');
    return `<svg class="spark" viewBox="0 0 100 30" preserveAspectRatio="none" aria-hidden="true"><polyline points="${pts}"/></svg>`;
  }

  window.LHQParts = { ring, runRow, runList, escCard, pickState, itemCard, topicRow, spark, stageChip, statusPill, fmtChip, originChip, exBadge, dueText, hm, fmt, loopOf };
})();
