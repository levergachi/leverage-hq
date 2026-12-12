/* 공통 도구: 숫자 표시, 토스트, 확인 모달 */
(function () {
  'use strict';

  const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ESC[c]);
  const isNum = (v) => typeof v === 'number' && isFinite(v);

  // data.js에 적은 소수 자릿수를 그대로 살린다(최소 1자리).
  function decimals(v) {
    const s = String(v);
    const i = s.indexOf('.');
    return i < 0 ? 0 : s.length - i - 1;
  }
  function fixed(v, d) {
    const digits = d == null ? Math.max(1, decimals(v)) : d;
    return v.toFixed(digits);
  }
  function pct(v, d, sign) {
    if (!isNum(v)) return '—';
    const s = fixed(v, d) + '%';
    return sign && v > 0 ? '+' + s : s;
  }
  function pp(v, d) {
    if (!isNum(v)) return '—';
    return (v > 0 ? '+' : '') + fixed(v, d) + '%p';
  }
  function diff(a, b) {
    const d = Math.max(1, decimals(a), decimals(b));
    return Number((a - b).toFixed(d));
  }
  const tone = (v) => (!isNum(v) || v === 0 ? '' : v > 0 ? 'up' : 'down');
  const int = (v) => (isNum(v) ? v.toLocaleString('ko-KR') : '—');

  function fmtTime(iso) {
    const d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    const p = (n) => String(n).padStart(2, '0');
    const md = `${p(d.getMonth() + 1)}.${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
    return d.getFullYear() === new Date().getFullYear() ? md : `${d.getFullYear()}.${md}`;
  }

  function toast(msg, type, ms) {
    const wrap = document.getElementById('toast');
    if (!wrap) return;
    const el = document.createElement('div');
    el.className = 'toast ' + (type || 'ok');
    el.setAttribute('role', type === 'err' ? 'alert' : 'status');
    el.textContent = msg;
    wrap.appendChild(el);
    while (wrap.children.length > 3) wrap.firstElementChild.remove();
    setTimeout(() => {
      el.classList.add('out');
      setTimeout(() => el.remove(), 260);
    }, ms || 2400);
  }

  // 브라우저 기본 confirm 대신 쓰는 확인 모달. Promise<boolean>을 돌려준다.
  function confirmModal(opt) {
    const m = document.getElementById('modal');
    const title = document.getElementById('modalTitle');
    const body = document.getElementById('modalBody');
    const ok = document.getElementById('modalOk');
    const cancel = document.getElementById('modalCancel');
    return new Promise((resolve) => {
      title.textContent = opt.title || '';
      body.textContent = opt.body || '';
      ok.textContent = opt.okText || '확인';
      cancel.textContent = opt.cancelText || '취소';
      ok.className = 'btn ' + (opt.danger ? 'danger' : 'primary');
      const prev = document.activeElement;
      m.hidden = false;
      ok.focus();

      function done(v) {
        m.hidden = true;
        ok.removeEventListener('click', onOk);
        cancel.removeEventListener('click', onCancel);
        m.removeEventListener('click', onBg);
        document.removeEventListener('keydown', onKey);
        if (prev && document.contains(prev) && prev.focus) prev.focus();
        resolve(v);
      }
      const onOk = () => done(true);
      const onCancel = () => done(false);
      const onBg = (e) => { if (e.target === m) done(false); };
      const onKey = (e) => { if (e.key === 'Escape') done(false); };
      ok.addEventListener('click', onOk);
      cancel.addEventListener('click', onCancel);
      m.addEventListener('click', onBg);
      document.addEventListener('keydown', onKey);
    });
  }

  // "3분 전" 같은 상대 시각
  function ago(iso) {
    const t = new Date(iso).getTime();
    if (isNaN(t)) return '';
    const s = Math.max(0, Math.round((Date.now() - t) / 1000));
    if (s < 60) return '방금';
    if (s < 3600) return `${Math.floor(s / 60)}분 전`;
    if (s < 86400) return `${Math.floor(s / 3600)}시간 전`;
    if (s < 86400 * 7) return `${Math.floor(s / 86400)}일 전`;
    return fmtTime(iso);
  }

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

  // 직원 얼굴 (오피스 도트 캐릭터)
  function av(id, cls) {
    const src = window.LHQOffice ? window.LHQOffice.avatar(id) : '';
    return src ? `<img class="av ${cls || ''}" src="${src}" alt="" width="28" height="36">` : '';
  }

  /* ---------- 패널(시트): 폰은 아래에서, PC는 오른쪽에서 ---------- */
  const $ = (id) => document.getElementById(id);
  const sheetState = { render: null, onClose: null, key: null };
  function keepValues(container) {
    const m = {};
    container.querySelectorAll('textarea[id], input[id], select[id]').forEach((el) => {
      if (el.type === 'file') return;
      m[el.id] = el.type === 'checkbox' ? el.checked : el.value;
    });
    return m;
  }
  function restoreValues(container, m) {
    Object.keys(m).forEach((id) => {
      const el = container.querySelector('#' + CSS.escape(id));
      if (!el) return;
      if (el.type === 'checkbox') el.checked = m[id];
      else if (el.value !== m[id]) el.value = m[id];
    });
  }
  const sheet = {
    open(title, render, onClose, key) {
      if (sheetState.onClose) { const f = sheetState.onClose; sheetState.onClose = null; f(); }
      sheetState.render = render;
      sheetState.onClose = onClose || null;
      sheetState.key = key || null;
      $('sheetTitle').textContent = title;
      $('sheetBody').innerHTML = render();
      $('sheet').hidden = false;
      $('sheetBackdrop').hidden = false;
      document.body.classList.add('sheet-open');
      $('sheetBody').scrollTop = 0;
    },
    refresh(clearIds) {
      if ($('sheet').hidden || !sheetState.render) return;
      const body = $('sheetBody');
      const vals = keepValues(body);
      (clearIds || []).forEach((id) => { delete vals[id]; });
      const top = body.scrollTop;
      body.innerHTML = sheetState.render();
      restoreValues(body, vals);
      body.scrollTop = top;
    },
    close() {
      if ($('sheet').hidden) return;
      $('sheet').hidden = true;
      $('sheetBackdrop').hidden = true;
      document.body.classList.remove('sheet-open');
      sheetState.render = null;
      sheetState.key = null;
      $('sheetBody').innerHTML = '';
      if (sheetState.onClose) { const f = sheetState.onClose; sheetState.onClose = null; f(); }
      document.dispatchEvent(new CustomEvent('lhq:sheetclose'));
    },
    isOpen: () => !$('sheet').hidden,
    key: () => sheetState.key,
    keepValues, restoreValues
  };

  window.LHQUI = { esc, isNum, pct, pp, diff, tone, int, fmtTime, ago, toast, confirmModal, copyText, av, sheet };
})();
