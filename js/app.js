/* 화면 전환(#home #board #inbox #score), 시작 처리, 오프라인 캐시(서비스 워커), 설치 안내 */
(function () {
  'use strict';
  const m = window.LHQ_DATA.meta;
  const U = window.LHQUI;
  document.getElementById('metaLine').textContent = `정의서 ${m.definitionVersion} · 채점 기준일 ${m.scoredAt}`;

  /*
   * Google Sheets 저장으로 바꿀 때 (2차, 지금은 쓰지 않음)
   *   const cfg = JSON.parse(localStorage.getItem('lhq.sheets') || 'null');
   *   if (cfg) LHQStorage.use(LHQStorage.createSheetsAdapter(cfg));
   * 엔드포인트 주소와 토큰은 코드에 적지 말 것. (storage.js, apps-script/Code.gs 참고)
   */

  const TITLES = { home: '오피스', board: '보드', inbox: '결재', score: '성적표' };
  const ALIAS = { hq: 'home' }; // 이전 버전 주소(#hq) 호환
  let scoreReady = false;

  function current() {
    const h = (location.hash || '').replace('#', '');
    const r = ALIAS[h] || h;
    return TITLES[r] ? r : 'home';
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
    if (name === 'score' && !scoreReady) {
      scoreReady = true;
      try { window.LHQScorecard.render(document.getElementById('view-score')); } catch (e) { U.toast('성적표를 그리지 못했습니다: ' + e.message, 'err', 5000); }
    }
    window.LHQHq.show(name);
  }

  window.addEventListener('hashchange', () => { go(); window.scrollTo(0, 0); });

  /* ---------- 구글 시트 동기화 (설정에서 연결한 경우만) ---------- */
  let sheetsCfg = null;
  try { sheetsCfg = JSON.parse(localStorage.getItem('lhq.sheets') || 'null'); } catch (e) { sheetsCfg = null; }
  window.LHQSync = { state: sheetsCfg ? 'idle' : 'off' };
  if (sheetsCfg && sheetsCfg.endpoint && sheetsCfg.token) {
    const S = window.LHQStorage;
    let lastErr = 0;
    S.use(S.createHybridAdapter(S.LocalStorageAdapter, S.createSheetsAdapter(sheetsCfg), (state, msg) => {
      window.LHQSync = { state, msg, at: new Date().toISOString() };
      if (state === 'error' && Date.now() - lastErr > 30000) { lastErr = Date.now(); U.toast('시트 저장 실패, 이 기기에는 저장됨: ' + msg, 'warn', 4000); }
    }));
    // 앱으로 돌아올 때 다른 기기에서 바뀐 기록을 받아온다
    document.addEventListener('visibilitychange', async () => {
      if (document.hidden) return;
      const ad = S.current();
      if (!ad.pull || !window.LHQStore.get()) return;
      try {
        const rem = await ad.pull(window.LHQStore.KEY);
        if (rem && String(rem.updatedAt || '') > String(window.LHQStore.get().updatedAt || '')) {
          window.LHQStore.applyRemote(rem);
          U.toast('다른 기기의 최신 기록을 불러왔습니다');
        }
      } catch (e) { /* 오프라인: 이 기기 기록으로 계속 */ }
    });
  }

  window.LHQStore.load()
    .then(() => { window.LHQHq.init(); go(); })
    .catch((e) => U.toast('시작하지 못했습니다: ' + e.message, 'err', 6000));

  /* ---------- 오프라인 캐시 ---------- */
  if ('serviceWorker' in navigator && window.isSecureContext) {
    window.addEventListener('load', () => {
      try {
        navigator.serviceWorker.register('./sw.js').catch(() => { /* 미리보기 등 허용되지 않는 환경 */ });
      } catch (e) { /* 무시 */ }
    });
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
  document.getElementById('installClose').addEventListener('click', () => {
    banner.hidden = true;
    try { localStorage.setItem(DISMISS, '1'); } catch (e) { /* 무시 */ }
  });
  btn.addEventListener('click', async () => {
    if (!deferred) return;
    deferred.prompt();
    try { await deferred.userChoice; } catch (e) { /* 무시 */ }
    deferred = null;
    banner.hidden = true;
  });
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferred = e;
    showBanner('레버가치 HQ를 앱으로 설치하면 홈 화면에서 바로 열립니다.', true);
  });
  if (ios && !standalone) setTimeout(() => showBanner('앱처럼 쓰려면 사파리 아래 공유 버튼 → "홈 화면에 추가"를 누르세요.', false), 1200);
})();
