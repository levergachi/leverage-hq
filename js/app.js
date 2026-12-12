/*
 * 화면 전환(#live #loop #growth #office, #esc/E-001 결정 바로가기), 시작 처리,
 * 시트 실시간 반영(30초), 체험 시뮬레이터, 결정 알림(앱 알림 · 아이콘 배지), 오프라인 캐시, 설치 안내
 */
(function () {
  'use strict';
  const U = window.LHQUI;
  const Store = window.LHQStore;
  const Auto = window.LHQAuto;
  document.getElementById('metaLine').textContent = '오토파일럿 사옥 · SNS 성장';

  const TITLES = { live: '관제', loop: '루프', growth: '성장', office: '오피스' };
  const ALIAS = { flow: 'loop', board: 'loop', home: 'office', hq: 'office', inbox: 'live', score: 'growth' }; // 이전 주소 호환
  let pendingEsc = null;

  function current() {
    const h = (location.hash || '').replace('#', '');
    const m = h.match(/^esc\/([\w-]+)/);
    if (m) { pendingEsc = m[1]; return 'live'; }
    const r = ALIAS[h] || h;
    return TITLES[r] ? r : 'live';
  }
  function go() {
    const name = current();
    Object.keys(TITLES).forEach((k) => { document.getElementById('view-' + k).hidden = k !== name; });
    document.querySelectorAll('[data-route]').forEach((a) => {
      const on = a.dataset.route === name;
      a.classList.toggle('active', on);
      if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    document.title = `레버가치 HQ · ${TITLES[name]}`;
    window.LHQHq.show(name);
    if (pendingEsc) {
      const id = pendingEsc;
      pendingEsc = null;
      history.replaceState(null, '', '#live');
      setTimeout(() => window.LHQHq.focusEsc(id), 250);
      return true;
    }
    return false;
  }
  window.addEventListener('hashchange', () => { if (!go()) window.scrollTo(0, 0); });

  /* ---------- 구글 시트 (설정에서 연결한 경우만) ---------- */
  let sheetsCfg = null;
  try { sheetsCfg = JSON.parse(localStorage.getItem('lhq.sheets') || 'null'); } catch (e) { sheetsCfg = null; }
  window.LHQSync = { state: sheetsCfg ? 'idle' : 'off' };
  if (sheetsCfg && sheetsCfg.endpoint && sheetsCfg.token) {
    const S = window.LHQStorage;
    let lastErr = 0;
    S.use(S.createHybridAdapter(S.LocalStorageAdapter, S.createSheetsAdapter(sheetsCfg), (state, msg) => {
      window.LHQSync = Object.assign({}, window.LHQSync, { state, msg, at: new Date().toISOString() });
      if (state === 'error' && Date.now() - lastErr > 30000) { lastErr = Date.now(); U.toast('시트 저장 실패, 이 기기에는 저장됨: ' + msg, 'warn', 4000); }
    }));
    document.addEventListener('visibilitychange', async () => {
      if (document.hidden) return;
      const ad = S.current();
      if (!ad.pull || !Store.get()) return;
      try {
        const rem = await ad.pull(Store.KEY);
        if (rem && String(rem.updatedAt || '') > String(Store.get().updatedAt || '')) { Store.applyRemote(rem); U.toast('다른 기기의 최신 기록을 불러왔습니다'); }
      } catch (e) { /* 오프라인 */ }
      pullFeed(false);
    });
  }

  let feeding = false;
  async function pullFeed(loud) {
    const ad = window.LHQStorage.current();
    if (!ad.feed || feeding || !Store.get()) return 0;
    feeding = true;
    try {
      const f = await ad.feed();
      const n = Store.applyFeed(f);
      window.LHQSync = Object.assign({}, window.LHQSync, { feedAt: new Date().toISOString() });
      Auto.detect();
      if (loud) U.toast(n ? `시트에서 ${n}건 갱신` : '시트: 새로 바뀐 것 없음', 'ok', 2600);
      return n;
    } catch (e) {
      if (loud) U.toast('시트 읽기 실패: ' + e.message, 'warn', 3500);
      return 0;
    } finally { feeding = false; }
  }

  /* ---------- 결정 알림: 앱 알림 + 아이콘 배지 ---------- */
  const SEEN = 'lhq.escSeen';
  let swReg = null;
  const seen = () => { try { return JSON.parse(localStorage.getItem(SEEN) || '[]'); } catch (e) { return []; } };
  function setBadge() {
    const n = Store.openEscalations().length;
    try { if (navigator.setAppBadge) { if (n) navigator.setAppBadge(n).catch(() => {}); else navigator.clearAppBadge().catch(() => {}); } } catch (e) { /* 미지원 */ }
  }
  function notifyNew() {
    const open = Store.openEscalations();
    const key = (e) => e.id + ':' + String(e.updatedAt).slice(0, 16);
    const old = seen();
    const fresh = open.filter((e) => !old.includes(key(e)));
    try { localStorage.setItem(SEEN, JSON.stringify(open.map(key).concat(old).slice(0, 200))); } catch (e) { /* 무시 */ }
    setBadge();
    window.LHQNotified = (window.LHQNotified || 0) + fresh.length;
    if (!fresh.length || !('Notification' in window) || Notification.permission !== 'granted') return fresh.length;
    fresh.slice(0, 3).forEach((e) => {
      const title = `대표 결정 필요 · ${window.LHQ_CONFIG.escKinds[e.kind].label}`;
      const opt = { body: `${e.title}\n추천: ${e.options[e.recommend].label}`, tag: e.id, data: { url: './#esc/' + e.id }, icon: './icon-192.png' };
      try {
        if (swReg && swReg.showNotification) swReg.showNotification(title, opt).catch(() => {});
        else { const n = new Notification(title, opt); n.onclick = () => { window.focus(); location.hash = '#esc/' + e.id; }; }
      } catch (er) { /* 무시 */ }
    });
    return fresh.length;
  }
  async function askNotify() {
    if (!('Notification' in window)) { U.toast('이 브라우저는 앱 알림을 지원하지 않습니다', 'warn'); return 'unsupported'; }
    const r = await Notification.requestPermission();
    U.toast(r === 'granted' ? '알림을 켰습니다. 새 결정 카드가 오면 알려 드립니다' : '알림이 허용되지 않았습니다', r === 'granted' ? 'ok' : 'warn');
    return r;
  }
  window.LHQApp = { pullFeed, askNotify, notifyNew };

  /* ---------- 시작 ---------- */
  Store.load()
    .then(() => {
      window.LHQHq.init();
      go();
      notifyNew();
      Store.subscribe(setBadge);
      Store.onEvent((e) => { if (e.type === 'escalation') setTimeout(notifyNew, 50); });
      if (window.LHQStorage.current().feed) {
        pullFeed(false);
        setInterval(() => { if (!document.hidden) pullFeed(false); }, 30000);
      } else if (Store.get().settings.demo) Auto.startDemo(20000);
    })
    .catch((e) => U.toast('시작하지 못했습니다: ' + e.message, 'err', 6000));

  /* ---------- 오프라인 캐시 ---------- */
  if ('serviceWorker' in navigator && window.isSecureContext) {
    window.addEventListener('load', () => {
      try { navigator.serviceWorker.register('./sw.js').then((r) => { swReg = r; }).catch(() => { /* 미리보기 등 */ }); } catch (e) { /* 무시 */ }
    });
    navigator.serviceWorker.addEventListener('message', (ev) => { if (ev.data && ev.data.goto) location.hash = ev.data.goto; });
  }

  /* ---------- 설치 안내 배너 ---------- */
  const DISMISS = 'lhq.installDismissed';
  const banner = document.getElementById('installBanner');
  const text = document.getElementById('installText');
  const btn = document.getElementById('installBtn');
  let deferred = null;
  const standalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
  const dismissed = () => { try { return localStorage.getItem(DISMISS) === '1'; } catch (e) { return true; } };
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  let inFrame = false;
  try { inFrame = window.self !== window.top; } catch (e) { inFrame = true; }
  function showBanner(msg, canInstall) {
    if (standalone || dismissed() || inFrame) return;
    text.textContent = msg;
    btn.hidden = !canInstall;
    banner.hidden = false;
  }
  document.getElementById('installClose').addEventListener('click', () => { banner.hidden = true; try { localStorage.setItem(DISMISS, '1'); } catch (e) { /* 무시 */ } });
  btn.addEventListener('click', async () => { if (!deferred) return; deferred.prompt(); try { await deferred.userChoice; } catch (e) { /* 무시 */ } deferred = null; banner.hidden = true; });
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e; showBanner('레버가치 HQ를 앱으로 설치하면 결정 알림과 아이콘 배지를 받을 수 있습니다.', true); });
  if (ios && !standalone) setTimeout(() => showBanner('앱처럼 쓰려면 사파리 공유 버튼 → "홈 화면에 추가"를 누르세요.', false), 1200);
})();
