/* 외부 라이브러리 없이 HTML/CSS로 그리는 차트. 폰 세로 화면에서도 글자가 깨지지 않는다. */
(function () {
  'use strict';
  const { esc, isNum } = window.LHQUI;

  const CATEGORY_COLORS = ['#2dd4bf', '#4c8dff', '#a78bfa', '#f5b942', '#f472b6', '#34d399', '#fb923c', '#94a3b8'];

  // 0~max 막대 미터 (KPI 카드용). mark는 기준선 위치(예: 50%).
  function meter(v, mark) {
    const w = isNum(v) ? Math.max(0, Math.min(100, v)) : 0;
    return `<div class="meter" aria-hidden="true"><span style="width:${w}%"></span>${isNum(mark) ? `<i style="left:${mark}%"></i>` : ''}</div>`;
  }

  function labelRow(items) {
    return `<div class="c-labels">${items.map((i) =>
      `<div class="c-lab">${esc(i.label)}${i.sub ? `<small>${esc(i.sub)}</small>` : ''}</div>`).join('')}</div>`;
  }

  function emptySlot(i) {
    return `<div class="c-slot"><span class="c-empty">${esc(i.display || '—')}</span></div>`;
  }

  // 세로 막대: 0부터 max까지. ref는 점선 기준선.
  function columns(items, opt) {
    const o = opt || {};
    const vals = items.filter((i) => isNum(i.value)).map((i) => i.value);
    const max = o.max || (vals.length ? Math.max.apply(null, vals) * 1.2 : 1) || 1;
    const ref = isNum(o.ref)
      ? `<div class="c-ref" style="bottom:${(o.ref / max) * 100}%"><span>${esc(o.refLabel || '')}</span></div>`
      : '';
    const slots = items.map((i) => {
      if (!isNum(i.value)) return emptySlot(i);
      const h = Math.max(0.8, (i.value / max) * 100);
      return `<div class="c-slot"><div class="c-bar" style="bottom:0;height:${h}%"><span class="c-val top">${esc(i.display)}</span></div></div>`;
    }).join('');
    return `<figure class="cchart" role="img" aria-label="${esc(o.aria || '')}"><div class="c-plot"><div class="c-area">${ref}${slots}</div></div>${labelRow(items)}</figure>`;
  }

  // 0을 가운데 둔 위·아래 막대 (수익률처럼 플러스·마이너스가 섞인 값)
  function diverging(items, opt) {
    const o = opt || {};
    const vals = items.filter((i) => isNum(i.value)).map((i) => Math.abs(i.value));
    const m = (vals.length ? Math.max.apply(null, vals) : 1) * 1.25 || 1;
    const slots = items.map((i) => {
      if (!isNum(i.value)) return emptySlot(i);
      const pos = i.value >= 0;
      const h = Math.max(0.8, (Math.abs(i.value) / m) * 50);
      return `<div class="c-slot"><div class="c-bar ${pos ? 'pos' : 'neg'}" style="${pos ? 'bottom' : 'top'}:50%;height:${h}%"><span class="c-val ${pos ? 'top' : 'bottom'}">${esc(i.display)}</span></div></div>`;
    }).join('');
    return `<figure class="cchart" role="img" aria-label="${esc(o.aria || '')}"><div class="c-plot div"><div class="c-area"><div class="c-zero"></div>${slots}</div></div>${labelRow(items)}</figure>`;
  }

  // 가로 트랙: 0~max, mark 기준선
  function hTrack(v, max, mark, cls) {
    const w = isNum(v) ? Math.max(0, Math.min(100, (v / max) * 100)) : 0;
    const mk = isNum(mark) ? `<i class="mark" style="left:${(mark / max) * 100}%"></i>` : '';
    return `<div class="track"><span class="fill ${cls || 'acc'}" style="left:0;width:${w}%"></span>${mk}</div>`;
  }

  // 가로 트랙: 가운데 0, scale은 한쪽 끝 값
  function hDiv(v, scale) {
    if (!isNum(v)) return '<div class="track"><i class="zero"></i></div>';
    const pos = v >= 0;
    const w = Math.min(50, (Math.abs(v) / (scale || 1)) * 50);
    return `<div class="track"><i class="zero"></i><span class="fill ${pos ? 'pos' : 'neg'}" style="${pos ? 'left' : 'right'}:50%;width:${w}%"></span></div>`;
  }

  // 누적 가로 막대 + 범례
  function stack(items) {
    const bar = items.map((i, k) =>
      `<span style="flex:${i.count};background:${CATEGORY_COLORS[k % CATEGORY_COLORS.length]}" title="${esc(i.label)} ${i.count}"></span>`).join('');
    const legend = items.map((i, k) =>
      `<li><i style="background:${CATEGORY_COLORS[k % CATEGORY_COLORS.length]}"></i>${esc(i.label)} <b class="num">${i.count}</b></li>`).join('');
    return `<div class="stack" role="img" aria-label="${esc(items.map((i) => i.label + ' ' + i.count).join(', '))}">${bar}</div><ul class="legend">${legend}</ul>`;
  }

  window.LHQCharts = { meter, columns, diverging, hTrack, hDiv, stack };
})();
