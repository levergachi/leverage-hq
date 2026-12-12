/* 화면 전환(#score / #hq)과 시작 처리 */
(function () {
  'use strict';
  const m = window.LHQ_DATA.meta;
  document.getElementById('metaLine').textContent = `정의서 ${m.definitionVersion} · 채점 기준일 ${m.scoredAt}`;

  const routes = {
    score: { el: 'view-score', title: '성적표', init: (el) => window.LHQScorecard.render(el), ready: false },
    hq: { el: 'view-hq', title: '운영판', init: (el) => window.LHQHq.init(el), ready: false }
  };

  function go() {
    const key = (location.hash || '').replace('#', '');
    const name = routes[key] ? key : 'score';
    Object.keys(routes).forEach((k) => {
      const r = routes[k];
      const el = document.getElementById(r.el);
      const on = k === name;
      el.hidden = !on;
      if (on && !r.ready) {
        r.ready = true;
        Promise.resolve()
          .then(() => r.init(el))
          .catch((e) => window.LHQUI.toast('화면을 그리지 못했습니다: ' + e.message, 'err', 5000));
      }
    });
    document.querySelectorAll('[data-route]').forEach((a) => {
      const on = a.dataset.route === name;
      a.classList.toggle('active', on);
      a.setAttribute('aria-selected', String(on));
    });
    document.title = `레버가치 HQ · ${routes[name].title}`;
  }

  window.addEventListener('hashchange', () => { go(); window.scrollTo(0, 0); });
  go();

  /*
   * Google Sheets 저장으로 바꿀 때 (2차, 지금은 쓰지 않음)
   * 1) apps-script/Code.gs를 시트에 배포해 /exec 주소를 받는다.
   * 2) 주소와 토큰을 코드에 적지 말고, 브라우저 저장소에 넣어 두고 읽는다. 예:
   *
   *    const cfg = JSON.parse(localStorage.getItem('lhq.sheets') || 'null');
   *    if (cfg) LHQStorage.use(LHQStorage.createSheetsAdapter(cfg));
   *
   *    (이 두 줄은 위의 go(); 보다 앞에 두어야 운영판이 시트에서 읽는다)
   */
})();
