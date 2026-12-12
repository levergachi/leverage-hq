/*
 * 관제(첫 화면): 3초 안에 "지금 회사가 알아서 돌고 있나"가 읽히게.
 * 1) 상태 한 줄 + 오늘 자율 실적 숫자 4개  2) 대표 결정 카드(있을 때만)  3) 루프 링  4) 성장 엔진  5) 최근 자율 실행
 */
(function () {
  'use strict';
  const CFG = window.LHQ_CONFIG;
  const Store = window.LHQStore;
  const Auto = window.LHQAuto;
  const P = window.LHQParts;
  const U = window.LHQUI;
  const { esc } = U;

  function hero() {
    const h = Auto.health();
    const t = Auto.today();
    const open = Store.openEscalations();
    const s = Store.get();
    const demo = s.settings.demo && !(window.LHQStorage.current().feed);
    let tone = 'run';
    let head = '회사가 알아서 돌고 있습니다';
    if (h.state === 'off') { tone = 'off'; head = '자동 가동이 멈춰 있습니다'; }
    else if (h.state === 'stall' || h.state === 'idle') { tone = 'off'; head = h.label; }
    else if (open.length) { tone = 'ask'; head = `회사는 돌고 있어요 · 대표 결정 ${open.length}건`; }
    else if (h.state === 'warn') { tone = 'ask'; head = h.label; }
    const sub = h.last ? `마지막 자율 실행 ${U.ago(h.last)} · ${h.by} · 실행 간격 ${s.control.policy.intervalMin}분` : '아직 자율 실행 기록이 없습니다';
    const tile = (k, v, sm) => `<div class="hn"><span>${k}</span><b class="num">${v}</b>${sm ? `<small>${sm}</small>` : ''}</div>`;
    return `<section class="hero t-${tone}" aria-live="polite">
      <div class="hero-top"><span class="pulse" aria-hidden="true"></span><h2>${esc(head)}</h2>${demo ? '<span class="badge thin">체험 모드 · 가상 실행</span>' : ''}</div>
      <p class="hero-sub">${esc(sub)}</p>
      <div class="hero-nums">
        ${tile('자율 기획', t.planned, '오늘')}
        ${tile('제작', t.made, '오늘')}
        ${tile('발행', t.published, '오늘')}
        ${tile('반응 점수', t.score == null ? '—' : t.score, t.measured ? `측정 ${t.measured}건 · 조회 ${P.fmt(t.views)}` : '측정 전')}
      </div>
      <div class="hero-act">
        ${open.length ? `<button type="button" class="dec-pill" data-scroll-decide>대표 결정 ${open.length}건 보기</button>` : '<span class="calm">✓ 대표님이 결정할 일 없음</span>'}
        ${s.control.autopilot ? '<button type="button" class="btn ghost sm" data-autopilot="off">자동 가동 일시정지</button>' : '<button type="button" class="btn primary" data-autopilot="on">자동 가동 다시 켜기</button>'}
      </div>
    </section>`;
  }

  function render(root) {
    if (!root) return;
    const open = Store.openEscalations();
    const s = Store.get();
    const top = Auto.topics().slice(0, 3);
    const sug = Auto.suggestions();
    const done = s.escalations.filter((e) => e.status === 'ok' || e.status === 'closed').sort((a, b) => ((a.decidedAt || a.updatedAt) < (b.decidedAt || b.updatedAt) ? 1 : -1)).slice(0, 3);
    root.innerHTML = `${hero()}
      <section class="section" id="decide">
        <div class="section-head"><div><h2>대표 결정 대기 <small class="num">${open.length}</small></h2><p>진짜 문제(발행 실패·일정 지연·성과 급락·정책 위험)와 대표 결정이 꼭 필요한 것만 올라옵니다</p></div></div>
        ${open.length ? `<div class="escs">${open.map(P.escCard).join('')}</div>` : '<p class="empty calm-box">지금은 없습니다. 나머지는 회사가 알아서 처리합니다.</p>'}
        ${done.length ? `<details class="fold"><summary>최근 결정 ${done.length}건</summary><ul class="hist">${done.map((e) => `<li><span class="badge ok">${esc(Store.ESC_OUT[e.status])}</span><b>${esc(e.code)}</b> ${esc(e.title)} <small>${esc(e.options[e.choice] ? e.options[e.choice].label : '')} · ${esc(U.ago(e.decidedAt || e.updatedAt))}</small></li>`).join('')}</ul></details>` : ''}
      </section>
      <div class="grid2">
        <section class="section">
          <div class="section-head"><div><h2>자율 순환 루프</h2><p>지금 깜빡이는 칸이 마지막으로 일한 단계 · 숫자는 그 단계에 있는 건</p></div><a class="btn sm" href="#loop">루프 보기</a></div>
          ${P.ring()}
        </section>
        <section class="section">
          <div class="section-head"><div><h2>성장 엔진</h2><p>반응 좋은 주제는 스스로 후속편을 만들어 밀어붙입니다</p></div><a class="btn sm" href="#growth">전체</a></div>
          ${top.length ? `<ul class="trows">${top.map(P.topicRow).join('')}</ul>` : '<p class="empty">성과가 측정된 건이 생기면 순위가 나옵니다</p>'}
          ${sug.length ? `<div class="sugs"><p class="small muted">다음 자동 확대 후보</p>${sug.slice(0, 2).map((x) => `<div class="sug"><span>${esc(x.title)} ${P.fmtChip(x.format)}</span><button type="button" class="btn sm" data-boost="${esc(x.topic)}" data-format="${esc(x.format)}" data-title="${esc(x.title)}">지금 넣기</button></div>`).join('')}</div>` : ''}
        </section>
      </div>
      <section class="section">
        <div class="section-head"><div><h2>최근 자율 실행</h2><p>누가 · 언제 · 무엇을 했는지 (대표 지시 없이 돈 것 포함)</p></div><a class="btn sm" href="#loop">전체 기록</a></div>
        ${P.runList(s.runs.slice(0, 8))}
      </section>`;
  }

  window.LHQLive = { render, hero };
})();
