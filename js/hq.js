/* 화면 2: 회사 운영판. 부서 상태와 지시·보고 기록을 저장소 어댑터(storage.js)로 저장한다. */
(function () {
  'use strict';
  const H = window.LHQ_DATA.hq;
  const U = window.LHQUI;
  const S = window.LHQStorage;
  const { esc } = U;

  const KEY = 'lhq.hq.v1';
  const STATUSES = [
    { id: '가동', cls: 'run' },
    { id: '대기', cls: 'idle' },
    { id: '막힘', cls: 'block' }
  ];
  const STATUS_IDS = STATUSES.map((s) => s.id);
  const LOG_PREVIEW = 5;
  const MAX_TEXT = 2000;

  let state = null;
  let root = null;
  const expanded = new Set();

  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const dept = (id) => H.departments.find((d) => d.id === id);
  const statusOf = (id) => STATUSES.find((s) => s.id === state.depts[id].status) || STATUSES[1];

  function seed() {
    const depts = {};
    H.departments.forEach((d) => { depts[d.id] = { status: STATUS_IDS.includes(d.status) ? d.status : '대기', log: [] }; });
    return { version: 1, updatedAt: null, depts };
  }

  // 저장된 값이나 가져온 파일을 검사해 안전한 형태로 맞춘다.
  function normalize(raw) {
    const base = seed();
    if (!raw || typeof raw !== 'object' || !raw.depts || typeof raw.depts !== 'object') return base;
    Object.keys(base.depts).forEach((id) => {
      const r = raw.depts[id];
      if (!r) return;
      if (STATUS_IDS.includes(r.status)) base.depts[id].status = r.status;
      if (Array.isArray(r.log)) {
        base.depts[id].log = r.log
          .filter((e) => e && typeof e.text === 'string' && e.text.trim())
          .map((e) => ({
            id: String(e.id || uid()),
            type: e.type === '보고' ? '보고' : '지시',
            text: e.text.slice(0, MAX_TEXT),
            at: isNaN(new Date(e.at).getTime()) ? new Date().toISOString() : e.at,
            done: Boolean(e.done)
          }));
      }
    });
    base.updatedAt = typeof raw.updatedAt === 'string' ? raw.updatedAt : null;
    return base;
  }

  async function persist(message, type) {
    state.updatedAt = new Date().toISOString();
    try {
      await S.save(KEY, state);
      if (message) U.toast(message, type || 'ok');
    } catch (e) {
      U.toast(e.message || '저장하지 못했습니다', 'err', 4000);
    }
    replace('hq-toolbar', toolbarHtml());
  }

  /* ---------- 화면 조각 ---------- */
  function toolbarHtml() {
    const c = { 가동: 0, 대기: 0, 막힘: 0 };
    H.departments.forEach((d) => { c[state.depts[d.id].status] += 1; });
    const openOrders = H.departments.reduce((n, d) => n + state.depts[d.id].log.filter((e) => e.type === '지시' && !e.done).length, 0);
    const saved = state.updatedAt ? U.fmtTime(state.updatedAt) : '아직 없음';
    return `<section class="section" id="hq-toolbar">
      <div class="section-head">
        <div><h2>회사 운영판</h2><p>저장 위치: ${esc(S.label())} · 마지막 저장 ${esc(saved)}</p></div>
        <div class="btn-row">
          <button type="button" class="btn" data-act="export">내보내기</button>
          <button type="button" class="btn" data-act="import">가져오기</button>
          <button type="button" class="btn ghost" data-act="reset">초기화</button>
          <input type="file" accept="application/json,.json" id="hq-import" hidden>
        </div>
      </div>
      <div class="status-sum">
        ${STATUSES.map((s) => `<span class="chip"><i class="dot ${s.cls}"></i>${s.id} <b class="num">${c[s.id]}</b></span>`).join('')}
        <span class="chip">열린 지시 <b class="num">${openOrders}</b></span>
      </div>
      <p class="note">기록은 지금 쓰는 기기의 이 브라우저에만 저장됩니다. 폰과 PC는 자동으로 공유되지 않으니, 옮길 때는 한쪽에서 내보내기 후 다른 쪽에서 가져오기를 쓰세요. 채널 수치는 ${esc(H.metricsAsOf)} 입력값입니다.</p>
    </section>`;
  }

  function orgHtml() {
    return `<section class="section" id="hq-org">
      <div class="section-head"><div><h2>조직도</h2><p>부서를 누르면 해당 카드로 이동합니다</p></div></div>
      <div class="org">
        <div class="org-ceo"><strong>${esc(H.ceo.name)}</strong><span>${esc(H.ceo.title)}</span></div>
        <div class="org-trunk"></div>
        <div class="org-teams">${H.departments.map((d) => {
          const st = statusOf(d.id);
          return `<button type="button" class="org-node" data-jump="${d.id}" aria-label="${esc(d.name)} 카드로 이동, 상태 ${st.id}">
            <span class="org-name"><i class="dot ${st.cls}"></i>${esc(d.name)}</span>
            <span class="org-mem">${esc(d.members.map((m) => m.short || m.name).join(' · '))}</span>
          </button>`;
        }).join('')}</div>
      </div>
    </section>`;
  }

  function logItemHtml(deptId, e) {
    const isOrder = e.type === '지시';
    return `<li class="${e.done ? 'done' : ''}">
      <div class="top">
        <span class="badge ${isOrder ? 'order' : 'report'}">${e.type}</span>
        <time datetime="${esc(e.at)}">${esc(U.fmtTime(e.at))}</time>
        ${e.done ? '<span>완료</span>' : ''}
        <span class="acts">
          ${isOrder ? `<button type="button" class="icon-btn" data-done="${esc(e.id)}" data-dept="${deptId}" aria-label="${e.done ? '완료 취소' : '완료 처리'}" title="${e.done ? '완료 취소' : '완료 처리'}">${e.done ? '↺' : '✓'}</button>` : ''}
          <button type="button" class="icon-btn" data-del="${esc(e.id)}" data-dept="${deptId}" aria-label="삭제" title="삭제">✕</button>
        </span>
      </div>
      <div class="text">${esc(e.text)}</div>
    </li>`;
  }

  function deptHtml(d) {
    const ds = state.depts[d.id];
    const st = statusOf(d.id);
    const showAll = expanded.has(d.id);
    const items = showAll ? ds.log : ds.log.slice(0, LOG_PREVIEW);
    const open = ds.log.filter((e) => e.type === '지시' && !e.done).length;
    return `<article class="section dept" id="dept-${d.id}">
      <header class="dept-head">
        <div>
          <h3><i class="dot ${st.cls}"></i>${esc(d.name)}</h3>
          <p class="role">${esc(d.role)}</p>
        </div>
        <div class="seg status-seg" role="group" aria-label="${esc(d.name)} 상태">
          ${STATUSES.map((s) => `<button type="button" class="${s.cls} ${ds.status === s.id ? 'on' : ''}" data-status="${s.id}" data-dept="${d.id}" aria-pressed="${ds.status === s.id}">${s.id}</button>`).join('')}
        </div>
      </header>
      <ul class="members">${d.members.map((m) => `<li>${m.url
        ? `<a href="${esc(m.url)}" target="_blank" rel="noopener noreferrer">${esc(m.name)}</a>`
        : `<strong>${esc(m.name)}</strong>`}<span>${esc(m.note || '')}</span></li>`).join('')}</ul>
      <div class="composer" data-dept="${d.id}">
        <div class="composer-row">
          <div class="seg type-seg" role="group" aria-label="기록 종류">
            <button type="button" class="on" data-type="지시" aria-pressed="true">지시</button>
            <button type="button" data-type="보고" aria-pressed="false">보고</button>
          </div>
          <span class="muted small">열린 지시 ${open}</span>
        </div>
        <label class="sr-only" for="ta-${d.id}">${esc(d.name)} 기록 입력</label>
        <textarea id="ta-${d.id}" maxlength="${MAX_TEXT}" placeholder="${esc(d.name)}에 내릴 지시나 받은 보고를 적으세요 (PC: Ctrl+Enter 저장)"></textarea>
        <div class="composer-row end"><button type="button" class="btn primary" data-save="${d.id}">저장</button></div>
      </div>
      <ul class="log">${items.length ? items.map((e) => logItemHtml(d.id, e)).join('') : '<li class="empty">아직 기록이 없습니다</li>'}</ul>
      ${ds.log.length > LOG_PREVIEW ? `<button type="button" class="btn ghost more" data-more="${d.id}">${showAll ? '접기' : `전체 보기 (${ds.log.length})`}</button>` : ''}
    </article>`;
  }

  function renderAll() {
    root.innerHTML = `${toolbarHtml()}${orgHtml()}<div class="dept-grid">${H.departments.map(deptHtml).join('')}</div>`;
  }

  function replace(id, markup) {
    const el = root && root.querySelector('#' + id);
    if (el) el.outerHTML = markup;
  }

  // 카드를 다시 그릴 때 입력 중이던 글과 지시/보고 선택을 보존한다.
  function rerenderDept(id, keepDraft) {
    const card = root.querySelector('#dept-' + id);
    if (!card) return;
    const ta = card.querySelector('textarea');
    const draft = keepDraft === false ? '' : (ta ? ta.value : '');
    const typeBtn = card.querySelector('.type-seg button.on');
    const type = typeBtn ? typeBtn.dataset.type : '지시';
    card.outerHTML = deptHtml(dept(id));
    const next = root.querySelector('#dept-' + id);
    next.querySelector('textarea').value = draft;
    setType(next.querySelector('.type-seg'), type);
  }

  function setType(seg, type) {
    seg.querySelectorAll('button').forEach((x) => {
      const on = x.dataset.type === type;
      x.classList.toggle('on', on);
      x.setAttribute('aria-pressed', String(on));
    });
  }

  /* ---------- 동작 ---------- */
  function setStatus(id, status) {
    if (!STATUS_IDS.includes(status) || state.depts[id].status === status) return;
    state.depts[id].status = status;
    rerenderDept(id);
    replace('hq-org', orgHtml());
    persist(`${dept(id).name} 상태: ${status}`);
  }

  function save(id) {
    const card = root.querySelector('#dept-' + id);
    const ta = card.querySelector('textarea');
    const text = ta.value.trim();
    if (!text) {
      U.toast('내용을 입력하세요', 'warn');
      ta.focus();
      return;
    }
    const typeBtn = card.querySelector('.type-seg button.on');
    const type = typeBtn && typeBtn.dataset.type === '보고' ? '보고' : '지시';
    state.depts[id].log.unshift({ id: uid(), type, text: text.slice(0, MAX_TEXT), at: new Date().toISOString(), done: false });
    rerenderDept(id, false);
    setType(root.querySelector('#dept-' + id + ' .type-seg'), type);
    persist(`${dept(id).name}에 ${type} 저장`);
  }

  function toggleDone(id, entryId) {
    const e = state.depts[id].log.find((x) => x.id === entryId);
    if (!e) return;
    e.done = !e.done;
    rerenderDept(id);
    persist(e.done ? '지시 완료 처리' : '완료 취소');
  }

  async function removeEntry(id, entryId) {
    const e = state.depts[id].log.find((x) => x.id === entryId);
    if (!e) return;
    const preview = e.text.length > 60 ? e.text.slice(0, 60) + '…' : e.text;
    const ok = await U.confirmModal({ title: `${e.type} 삭제`, body: `“${preview}”\n삭제하면 되돌릴 수 없습니다.`, okText: '삭제', danger: true });
    if (!ok) return;
    state.depts[id].log = state.depts[id].log.filter((x) => x.id !== entryId);
    rerenderDept(id);
    persist('삭제했습니다');
  }

  function ymd() {
    const d = new Date();
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}`;
  }

  function exportJson() {
    const payload = { app: 'leverage-hq', version: 1, exportedAt: new Date().toISOString(), data: state };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `leverage-hq-backup-${ymd()}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    U.toast('백업 파일을 내려받았습니다');
  }

  async function importFile(file) {
    let parsed;
    try {
      parsed = JSON.parse(await file.text());
    } catch (e) {
      U.toast('JSON 파일을 읽지 못했습니다', 'err');
      return;
    }
    const data = parsed && parsed.data ? parsed.data : parsed;
    if (!data || !data.depts) {
      U.toast('레버가치 HQ 백업 파일이 아닙니다', 'err');
      return;
    }
    const next = normalize(data);
    const count = Object.values(next.depts).reduce((n, d) => n + d.log.length, 0);
    const ok = await U.confirmModal({ title: '백업 가져오기', body: `기록 ${count}건을 불러옵니다.\n지금 이 브라우저의 운영판 기록은 덮어씁니다.`, okText: '가져오기' });
    if (!ok) return;
    state = next;
    expanded.clear();
    renderAll();
    persist(`기록 ${count}건을 가져왔습니다`);
  }

  async function reset() {
    const ok = await U.confirmModal({ title: '운영판 초기화', body: '모든 부서 상태와 지시·보고 기록을 지웁니다.\n필요하면 먼저 내보내기로 백업하세요.', okText: '초기화', danger: true });
    if (!ok) return;
    state = seed();
    expanded.clear();
    renderAll();
    persist('초기화했습니다', 'warn');
  }

  function onClick(ev) {
    const b = ev.target.closest('button');
    if (!b || !root.contains(b)) return;
    const d = b.dataset;
    if (d.status) setStatus(d.dept, d.status);
    else if (d.type) setType(b.parentElement, d.type);
    else if (d.save) save(d.save);
    else if (d.done) toggleDone(d.dept, d.done);
    else if (d.del) removeEntry(d.dept, d.del);
    else if (d.more) {
      if (expanded.has(d.more)) expanded.delete(d.more); else expanded.add(d.more);
      rerenderDept(d.more);
    } else if (d.jump) {
      const el = root.querySelector('#dept-' + d.jump);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        el.classList.add('flash');
        setTimeout(() => el.classList.remove('flash'), 1200);
      }
    } else if (d.act === 'export') exportJson();
    else if (d.act === 'import') root.querySelector('#hq-import').click();
    else if (d.act === 'reset') reset();
  }

  function onKey(ev) {
    if (ev.target.tagName === 'TEXTAREA' && ev.key === 'Enter' && (ev.ctrlKey || ev.metaKey)) {
      ev.preventDefault();
      const c = ev.target.closest('.composer');
      if (c) save(c.dataset.dept);
    }
  }

  function onChange(ev) {
    if (ev.target.id === 'hq-import' && ev.target.files && ev.target.files[0]) {
      const f = ev.target.files[0];
      ev.target.value = '';
      importFile(f);
    }
  }

  async function init(el) {
    root = el;
    let raw = null;
    try {
      raw = await S.load(KEY, null);
    } catch (e) {
      U.toast('저장된 기록을 불러오지 못했습니다: ' + e.message, 'err', 4000);
    }
    state = normalize(raw);
    renderAll();
    root.addEventListener('click', onClick);
    root.addEventListener('keydown', onKey);
    root.addEventListener('change', onChange);
  }

  window.LHQHq = { init };
})();
