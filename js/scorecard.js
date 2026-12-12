/* 화면 1: 콜장부 성적표. 숫자는 전부 data.js에서 읽는다. */
(function () {
  'use strict';
  const D = window.LHQ_DATA;
  const SC = D.scorecard;
  const U = window.LHQUI;
  const C = window.LHQCharts;
  const { esc, isNum, pct, pp, tone, int } = U;

  const view = { period: 'half', sortKey: 'hitRate', sortDir: 'desc', filter: 'all' };
  let root = null;

  const chip = (label, value) => `<span class="chip">${esc(label)} <b class="num">${esc(value)}</b></span>`;

  function metaHtml() {
    const m = D.meta;
    const mk = SC.market.items.map((i) => chip(i.name + ' 같은 기간', pct(i.ret, null, true))).join('');
    return `<section class="section" id="sc-meta">
      <div class="section-head"><div>
        <h2>${esc(m.title)}</h2>
        <p>${esc(m.source)} ${esc(m.postFrom)} ~ ${esc(m.postTo)} · 시세 ${esc(m.priceSource)}</p>
      </div></div>
      <div class="meta-strip">
        ${chip('정의서', m.definitionVersion)}${chip('채점 기준일', m.scoredAt)}${chip('벤치마크', m.benchmark)}${mk}
        <span class="chip">시장 수익률 시작일 <b class="num">${esc(SC.market.since)}</b></span>
      </div>
    </section>`;
  }

  function kpiHtml() {
    const s = SC.summary;
    const f = SC.funnel;
    return `<div class="kpi-grid" id="sc-kpi">
      <article class="kpi">
        <span class="label">적중률 <small>(보합 제외)</small></span>
        <strong class="value num">${pct(s.hitRate)}</strong>
        ${C.meter(s.hitRate, 50)}
        <span class="sub">${s.wins}승 · ${s.losses}패 · ${s.flats}보합<br>보합 포함 ${pct(s.hitRateWithFlat)}</span>
      </article>
      <article class="kpi">
        <span class="label">평균 방향수익</span>
        <strong class="value num ${tone(s.avgDirReturn)}">${pct(s.avgDirReturn, null, true)}</strong>
        <span class="sub">채점 완료 ${int(f.scored)}콜 평균</span>
      </article>
      <article class="kpi">
        <span class="label">시장 대비 초과수익</span>
        <strong class="value num ${tone(s.avgExcess)}">${pp(s.avgExcess)}</strong>
        <span class="sub">QQQ · KOSPI 대비 평균</span>
      </article>
      <article class="kpi">
        <span class="label">시장 대비 승률</span>
        <strong class="value num">${pct(s.marketWinRate)}</strong>
        ${C.meter(s.marketWinRate, 50)}
        <span class="sub">초과수익이 플러스인 콜 비율</span>
      </article>
      <article class="kpi span2">
        <span class="label">콜 현황</span>
        <div class="triple num">
          <div><strong>${int(f.mainCalls)}</strong><span>메인 콜</span></div>
          <div><strong>${int(f.scored)}</strong><span>채점</span></div>
          <div><strong>${int(f.open)}</strong><span>진행중</span></div>
        </div>
        <span class="sub">재언급 등 ${int(f.callRecords - f.mainCalls)}건은 집계 제외</span>
      </article>
    </div>`;
  }

  function funnelHtml() {
    const f = SC.funnel;
    const exTotal = f.excluded.reduce((a, b) => a + b.count, 0);
    const steps = [
      { n: f.posts, label: '블로그 글', sub: `콜 있는 글 ${f.posts - f.nocallPosts} · 없는 글 ${f.nocallPosts}` },
      { n: f.callRecords, label: '콜 레코드', sub: '글 1편에 여러 콜 가능' },
      { n: exTotal, label: '제외', sub: f.excluded.map((e) => `${e.label} ${e.count}`).join(' · '), cls: 'ex' },
      { n: f.mainCalls, label: '메인 콜', sub: '첫 콜만 집계', cls: 'main' },
      { n: f.scored, label: '채점 완료', sub: `진행중 ${f.open}` }
    ];
    return `<section class="section" id="sc-funnel">
      <div class="section-head"><div><h2>추출에서 채점까지</h2><p>블로그 ${int(f.posts)}편 전수 추출 결과</p></div></div>
      <div class="funnel">${steps.map((s) => `<div class="step ${s.cls || ''}"><strong class="num">${int(s.n)}</strong><span>${esc(s.label)}</span><small>${esc(s.sub)}</small></div>`).join('')}</div>
      <p class="subhead">콜이 없는 글 ${int(f.nocallPosts)}편 분류</p>
      ${C.stack(SC.nocall)}
    </section>`;
  }

  function repeatHtml() {
    const m = SC.summary;
    const r = SC.repeat;
    const rows = [
      { k: '채점 건수', a: int(SC.funnel.scored), b: int(r.scored), d: null },
      { k: '적중률', a: pct(m.hitRate), b: pct(r.hitRate), d: U.diff(m.hitRate, r.hitRate) },
      { k: '평균 방향수익', a: pct(m.avgDirReturn, null, true), b: pct(r.avgDirReturn, null, true), d: U.diff(m.avgDirReturn, r.avgDirReturn), ta: tone(m.avgDirReturn), tb: tone(r.avgDirReturn) },
      { k: '평균 초과수익', a: pp(m.avgExcess), b: pp(r.avgExcess), d: U.diff(m.avgExcess, r.avgExcess), ta: tone(m.avgExcess), tb: tone(r.avgExcess) },
      { k: '시장 대비 승률', a: pct(m.marketWinRate), b: pct(r.marketWinRate), d: U.diff(m.marketWinRate, r.marketWinRate) }
    ];
    return `<section class="section" id="sc-repeat">
      <div class="section-head"><div><h2>첫 콜 vs 재언급 콜</h2><p>재언급 ${int(r.records)}건 중 ${int(r.scored)}건을 따로 채점한 참고값</p></div></div>
      <div class="table-wrap"><table class="cmp">
        <thead><tr><th>지표</th><th class="r">메인(첫 콜)</th><th class="r">재언급</th><th class="r">차이</th></tr></thead>
        <tbody>${rows.map((x) => `<tr><td>${esc(x.k)}</td><td class="r num ${x.ta || ''}"><strong>${x.a}</strong></td><td class="r num ${x.tb || ''}">${x.b}</td><td class="r num ${tone(x.d)}">${x.d == null ? '' : pp(x.d)}</td></tr>`).join('')}</tbody>
      </table></div>
      <p class="foot">네 지표 모두 첫 콜이 재언급 콜보다 높다. 같은 종목을 다시 언급할 때의 성적이 더 낮다는 뜻이다.</p>
    </section>`;
  }

  function periodHtml() {
    const isHalf = view.period === 'half';
    const items = isHalf ? SC.halves : SC.quarters;
    const hit = items.map((p) => ({ label: p.label, sub: p.sub, value: p.hitRate, display: isNum(p.hitRate) ? pct(p.hitRate) : (p.note || '—') }));
    const ret = items.map((p) => ({ label: p.label, sub: p.sub, value: p.avgReturn, display: isNum(p.avgReturn) ? pct(p.avgReturn, null, true) : (p.note || '—') }));
    const table = isHalf ? `<div class="table-wrap" style="margin-top:16px"><table>
        <thead><tr><th>구간</th><th class="r">콜</th><th class="r">채점</th><th class="r">적중률</th><th class="r">평균수익</th><th class="r">초과</th><th class="r">시장 승률</th></tr></thead>
        <tbody>${SC.halves.map((h) => `<tr><td><strong>${esc(h.label)}</strong></td><td class="r num">${int(h.calls)}</td><td class="r num">${int(h.scored)}</td><td class="r num">${pct(h.hitRate)}</td><td class="r num ${tone(h.avgReturn)}">${pct(h.avgReturn, null, true)}</td><td class="r num ${tone(h.excess)}">${pp(h.excess)}</td><td class="r num">${pct(h.winRate)}</td></tr>`).join('')}</tbody>
      </table></div>` : '<p class="foot">분기별 초과수익·시장 승률은 이번 집계에 없어 반기 표에서만 보여 줍니다.</p>';
    return `<section class="section" id="sc-period">
      <div class="section-head">
        <div><h2>시기별 추이</h2><p>메인 콜 기준, 게시일로 구간 구분</p></div>
        <div class="seg" role="group" aria-label="구간 단위">
          <button type="button" data-period="half" class="${isHalf ? 'on' : ''}" aria-pressed="${isHalf}">반기</button>
          <button type="button" data-period="quarter" class="${!isHalf ? 'on' : ''}" aria-pressed="${!isHalf}">분기</button>
        </div>
      </div>
      <div class="chart-pair">
        <div><p class="chart-title">적중률 <span>· 점선 50%</span></p>${C.columns(hit, { max: 100, ref: 50, refLabel: '50%', aria: '구간별 적중률' })}</div>
        <div><p class="chart-title">평균 방향수익 <span>· 0 기준 위아래</span></p>${C.diverging(ret, { aria: '구간별 평균 방향수익' })}</div>
      </div>
      ${table}
    </section>`;
  }

  function segmentHtml(seg) {
    const scale = Math.max.apply(null, seg.rows.flatMap((r) => [r.avgReturn, r.excess]).filter(isNum).map(Math.abs).concat([1]));
    const rows = seg.rows.map((r) => {
      const n = `${int(r.calls)}콜${isNum(r.scored) ? ` · 채점 ${int(r.scored)}` : ''}`;
      const thin = r.calls < 20 ? ' <span class="badge thin">표본 적음</span>' : '';
      const lines = [
        `<div class="hbar"><span class="k">적중률</span>${C.hTrack(r.hitRate, 100, 50)}<span class="v num">${pct(r.hitRate)}</span></div>`,
        `<div class="hbar"><span class="k">평균수익</span>${C.hDiv(r.avgReturn, scale)}<span class="v num ${tone(r.avgReturn)}">${pct(r.avgReturn, null, true)}</span></div>`
      ];
      if (isNum(r.excess)) lines.push(`<div class="hbar"><span class="k">초과</span>${C.hDiv(r.excess, scale)}<span class="v num ${tone(r.excess)}">${pp(r.excess)}</span></div>`);
      if (isNum(r.winRate)) lines.push(`<div class="hbar"><span class="k">시장 승률</span>${C.hTrack(r.winRate, 100, 50)}<span class="v num">${pct(r.winRate)}</span></div>`);
      return `<div class="hrow"><div class="hrow-head"><strong>${esc(r.label)}${r.sub ? ` <span>${esc(r.sub)}</span>` : ''}${thin}</strong><span class="num">${n}</span></div>${lines.join('')}</div>`;
    }).join('');
    return `<section class="section" id="sc-seg-${esc(seg.id)}">
      <div class="section-head"><div><h2>${esc(seg.title)}</h2></div></div>
      <div class="hrows">${rows}</div>
    </section>`;
  }

  function stocksHtml() {
    const hasCalls = SC.stocks.some((s) => isNum(s.calls));
    let list = SC.stocks.filter((s) => view.filter === 'all' || s.group === view.filter);
    const k = view.sortKey;
    const dir = view.sortDir === 'asc' ? 1 : -1;
    list = list.slice().sort((a, b) => {
      if (k === 'ticker') return a.ticker.localeCompare(b.ticker) * dir;
      const d = ((a[k] == null ? -Infinity : a[k]) - (b[k] == null ? -Infinity : b[k])) * dir;
      return d !== 0 ? d : (b.avgReturn - a.avgReturn);
    });
    const arrow = (key) => (view.sortKey === key ? (view.sortDir === 'asc' ? '▲' : '▼') : '↕');
    const th = (key, label, r) => `<th class="${r ? 'r' : ''}"><button type="button" class="sort ${view.sortKey === key ? 'on' : ''}" data-sort="${key}">${label} <span aria-hidden="true">${arrow(key)}</span></button></th>`;
    const fb = (id, label) => `<button type="button" data-filter="${id}" class="${view.filter === id ? 'on' : ''}" aria-pressed="${view.filter === id}">${label}</button>`;
    return `<section class="section" id="sc-stocks">
      <div class="section-head">
        <div><h2>종목별 TOP · WORST</h2><p>머리글을 누르면 정렬됩니다</p></div>
        <div class="seg" role="group" aria-label="구분 필터">${fb('all', '전체')}${fb('TOP', 'TOP')}${fb('WORST', 'WORST')}</div>
      </div>
      <div class="table-wrap"><table>
        <thead><tr><th>구분</th>${th('ticker', '종목')}${hasCalls ? th('calls', '콜', true) : ''}${th('hitRate', '적중률', true)}${th('avgReturn', '평균수익', true)}<th class="r">대표 단건</th></tr></thead>
        <tbody>${list.map((s) => `<tr>
          <td><span class="badge ${s.group === 'TOP' ? 'top' : 'worst'}">${s.group}</span></td>
          <td><strong>${esc(s.ticker)}</strong></td>
          ${hasCalls ? `<td class="r num">${int(s.calls)}</td>` : ''}
          <td class="r num">${pct(s.hitRate)}</td>
          <td class="r num ${tone(s.avgReturn)}"><strong>${pct(s.avgReturn, null, true)}</strong></td>
          <td class="r num ${tone(s.single)}">${pct(s.single, null, true)}</td>
        </tr>`).join('')}</tbody>
      </table></div>
      ${hasCalls ? '' : '<p class="foot">종목별 콜 수는 이번 집계 자료에 없습니다. data.js의 calls 값을 채우면 열이 자동으로 생깁니다.</p>'}
    </section>`;
  }

  function callListHtml(id, title, items) {
    const scale = Math.max.apply(null, items.map((i) => Math.abs(i.ret)).concat([1]));
    return `<section class="section" id="${id}">
      <div class="section-head"><div><h2>${esc(title)}</h2><p>메인 콜 단건 방향수익 기준 · 날짜는 게시일</p></div></div>
      <ol class="calls">${items.map((c, k) => `<li>
        <span class="rank">${k + 1}</span>
        <span class="tk"><strong>${esc(c.ticker)}</strong><small class="num">${esc(c.date)}</small></span>
        <span class="ret num ${tone(c.ret)}">${pct(c.ret, null, true)}${C.hTrack(Math.abs(c.ret), scale, null, c.ret >= 0 ? 'pos' : 'neg')}</span>
      </li>`).join('')}</ol>
    </section>`;
  }

  function html() {
    return `${metaHtml()}
      ${kpiHtml()}
      <div class="grid2">${funnelHtml()}${repeatHtml()}</div>
      ${periodHtml()}
      <div class="grid3">${SC.segments.map(segmentHtml).join('')}</div>
      ${stocksHtml()}
      <div class="grid2">${callListHtml('sc-best', '단건 최고 5', SC.bestCalls)}${callListHtml('sc-worst', '단건 최악 5', SC.worstCalls)}</div>`;
  }

  function replace(id, markup) {
    const el = root.querySelector('#' + id);
    if (el) el.outerHTML = markup;
  }

  function onClick(ev) {
    const b = ev.target.closest('button');
    if (!b || !root.contains(b)) return;
    if (b.dataset.period) {
      if (view.period === b.dataset.period) return;
      view.period = b.dataset.period;
      replace('sc-period', periodHtml());
    } else if (b.dataset.sort) {
      const key = b.dataset.sort;
      if (view.sortKey === key) view.sortDir = view.sortDir === 'desc' ? 'asc' : 'desc';
      else { view.sortKey = key; view.sortDir = key === 'ticker' ? 'asc' : 'desc'; }
      replace('sc-stocks', stocksHtml());
    } else if (b.dataset.filter) {
      view.filter = b.dataset.filter;
      replace('sc-stocks', stocksHtml());
    }
  }

  function render(el) {
    root = el;
    root.innerHTML = html();
    root.addEventListener('click', onClick);
  }

  window.LHQScorecard = { render };
})();
