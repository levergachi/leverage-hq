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

  window.LHQUI = { esc, isNum, pct, pp, diff, tone, int, fmtTime, toast, confirmModal };
})();
