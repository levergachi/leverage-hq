/*
 * 오토파일럿 두뇌: 반응 점수 · 자동 가동 상태 · 오늘 실적 · 루프 위치 · 성장 엔진 · 에스컬레이션 감지 · 체험 시뮬레이터
 *
 * 반응 점수(0~100, 50 = 평균)
 *   조회 지수(같은 포맷 평균 대비, 같은 포맷 측정이 3건 미만이면 전체 평균 대비) 60%
 *   + 참여 지수((좋아요 + 댓글×2 + 저장×3) ÷ 조회, 평균 대비) 40%
 *   시트에서 score를 직접 넣으면 그 값을 쓴다.
 */
(function () {
  'use strict';
  const CFG = window.LHQ_CONFIG;
  const Store = window.LHQStore;
  const st = () => Store.get();
  const now = () => new Date().toISOString();
  const H = 3600000;

  /* ---------- 반응 점수 ---------- */
  function measured() { return st().items.filter((x) => x.perf && x.perf.views > 0); }
  const eng = (p) => (p.likes + p.comments * 2 + p.saves * 3) / Math.max(1, p.views);
  function averages(list) {
    const v = list.reduce((a, x) => a + x.perf.views, 0) / Math.max(1, list.length);
    const e = list.reduce((a, x) => a + eng(x.perf), 0) / Math.max(1, list.length);
    return { v: v || 1, e: e || 0.0001 };
  }
  function scoreOf(it) {
    if (!it.perf) return null;
    if (Number.isFinite(it.perf.score) && it.perf.score !== null) return Math.round(it.perf.score);
    const all = measured();
    const same = all.filter((x) => x.format === it.format);
    const base = averages(same.length >= 3 ? same : all);
    const s = 50 * (0.6 * (it.perf.views / base.v) + 0.4 * (eng(it.perf) / base.e));
    return Math.max(0, Math.min(100, Math.round(s)));
  }

  /* ---------- 자동 가동 상태 ---------- */
  function health() {
    const s = st();
    const sheet = Boolean(window.LHQStorage && window.LHQStorage.current().feed);
    const interval = (s.control.policy.intervalMin || 60) * 60000;
    const last = s.heartbeat.at;
    const age = last ? Date.now() - new Date(last).getTime() : Infinity;
    const by = { pickle: '피클맨 스케줄러', demo: '체험 시뮬레이터', sample: '예시 기록', app: '앱' }[s.heartbeat.by] || '피클맨 스케줄러';
    if (!s.control.autopilot) return { state: 'off', last, by, age, label: '자동 가동 일시정지 중' };
    if (age > interval * 3) return { state: sheet ? 'stall' : 'idle', last, by, age, label: sheet ? '자동 실행 기록이 끊겼습니다' : '자동 실행 기록 없음' };
    if (age > interval * 1.5) return { state: 'warn', last, by, age, label: '자동 실행이 늦어지고 있습니다' };
    return { state: 'run', last, by, age, label: '자동 가동 중' };
  }

  /* ---------- 오늘 ---------- */
  function today() {
    const s = st();
    const d = (at) => Store.inPeriod(at, 'day');
    const its = s.items.filter((x) => x.status !== 'dropped');
    const done = its.filter((x) => d(x.doneAt) && x.perf);
    const scores = done.map(scoreOf).filter((x) => x != null);
    const runs = s.runs.filter((r) => d(r.at) && r.actor !== 'ceo');
    return {
      planned: its.filter((x) => d(x.createdAt)).length,
      made: its.filter((x) => d(x.madeAt)).length,
      published: its.filter((x) => d(x.publishedAt)).length,
      measured: done.length,
      score: scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : null,
      views: done.reduce((a, x) => a + x.perf.views, 0),
      runs: runs.length,
      ok: runs.filter((r) => r.result === '성공').length,
      fail: runs.filter((r) => r.result === '실패').length
    };
  }

  /* ---------- 루프 위치 ---------- */
  function loopCounts() {
    const s = st();
    const c = {};
    CFG.loop.forEach((l) => { c[l.id] = 0; });
    c.scan = s.signals.filter((x) => !x.used).length;
    s.items.forEach((x) => {
      if (x.status === 'dropped' || x.status === 'done') return;
      if (x.stage === 'learn') c.learn += 1; else c[x.stage] += 1;
    });
    c.learn += s.improvements.filter((x) => x.status !== '완료').length;
    const lastRun = s.runs.find((r) => r.actor !== 'ceo' && r.trigger !== '대표 지시');
    return { counts: c, active: lastRun ? lastRun.stage : 'scan', lastRun };
  }

  /* ---------- 성장 엔진 ---------- */
  function topics() {
    const map = {};
    st().items.forEach((x) => {
      if (x.status === 'dropped') return;
      const t = map[x.topic] || (map[x.topic] = { topic: x.topic, items: [], scores: [], views: 0, formats: {}, examples: true });
      t.items.push(x);
      if (!x.sample && !x.demo) t.examples = false;
      const sc = scoreOf(x);
      if (sc != null) { t.scores.push(sc); t.views += x.perf.views; t.formats[x.format] = (t.formats[x.format] || []).concat(sc); }
    });
    return Object.values(map).filter((t) => t.scores.length).map((t) => {
      const avg = Math.round(t.scores.reduce((a, b) => a + b, 0) / t.scores.length);
      const bestFmt = Object.keys(t.formats).sort((a, b) => Math.max(...t.formats[b]) - Math.max(...t.formats[a]))[0];
      const inFlight = t.items.filter((x) => !x.perf && x.status !== 'done' && x.status !== 'dropped').length;
      return { topic: t.topic, avg, count: t.scores.length, views: t.views, bestFmt, inFlight, examples: t.examples, verdict: avg >= 65 ? 'push' : avg < 35 ? 'cut' : 'keep' };
    }).sort((a, b) => b.avg - a.avg);
  }
  function formats() {
    const all = measured();
    return CFG.formats.map((f) => {
      const sc = all.filter((x) => x.format === f.id).map(scoreOf);
      return { id: f.id, label: f.label, avg: sc.length ? Math.round(sc.reduce((a, b) => a + b, 0) / sc.length) : null, count: sc.length };
    });
  }
  // 다음 사이클 포맷 배분 (반응 점수 비례, 측정 없는 포맷은 40점으로 봄)
  function allocation(slots) {
    const n = slots || 7;
    const fs = formats();
    const w = fs.map((f) => Math.max(10, f.avg == null ? 40 : f.avg));
    const sum = w.reduce((a, b) => a + b, 0);
    const raw = w.map((x) => (x / sum) * n);
    const out = raw.map(Math.floor);
    let left = n - out.reduce((a, b) => a + b, 0);
    raw.map((x, i) => [x - Math.floor(x), i]).sort((a, b) => b[0] - a[0]).forEach(([, i]) => { if (left > 0) { out[i] += 1; left -= 1; } });
    return fs.map((f, i) => Object.assign({}, f, { slots: out[i] }));
  }
  function suggestions() {
    const out = [];
    topics().filter((t) => t.verdict === 'push').forEach((t) => {
      const titles = st().items.filter((x) => x.topic === t.topic).map((x) => x.title);
      CFG.boostTemplates.map((f) => f(t.topic)).filter((x) => !titles.includes(x)).slice(0, 2).forEach((title) => out.push({ topic: t.topic, title, format: t.bestFmt, score: t.avg, examples: t.examples }));
    });
    return out;
  }

  /* ---------- 에스컬레이션 감지 ---------- */
  const dueIn = (h) => new Date(Date.now() + h * H).toISOString();
  let detecting = false;
  function detect() {
    if (detecting || !st()) return 0;
    detecting = true;
    let n = 0;
    try {
      const s = st();
      const pol = s.control.policy;
      const words = (pol.riskWords || []).filter(Boolean);
      s.items.forEach((it) => {
        if (it.status === 'dropped') return;
        const txt = `${it.title} ${it.topic} ${it.note}`;
        const hit = words.find((w) => txt.includes(w));
        if (hit && !it.approved && !it.publishedAt) {
          if (Store.openEsc({ key: `risk:${it.code}`, kind: 'risk', item: it.code, title: `${it.code} 제목에 "${hit}" — 투자 권유로 보일 수 있음`, why: `"${hit}" 같은 단정 표현은 유사투자자문·과장 광고로 오해받을 수 있어 자동 발행을 멈췄습니다.`, options: [{ label: '문구 고쳐서 진행 (예: "오를까?")', action: 'rewrite' }, { label: '이 건 중단', action: 'skip' }, { label: '그대로 진행', action: 'publish' }], recommend: 0, due: dueIn(6), sample: it.sample, demo: it.demo })) n += 1;
          if (it.status === 'work') it.status = 'wait';
        }
        if (it.status === 'failed') {
          if (Store.openEsc({ key: `fail:${it.code}`, kind: 'fail', item: it.code, title: `${it.code} ${Store.fmtLabel(it.format)} 발행 실패`, why: `자동 재시도 후에도 실패했습니다. 사유: ${(it.stuck && it.stuck.reason) || '미기록'}`, options: [{ label: '다시 발행 시도', action: 'retry' }, { label: '이번 건 건너뛰기', action: 'skip' }], recommend: 0, due: dueIn(6), sample: it.sample, demo: it.demo })) n += 1;
        }
        const late = it.due && it.due < Store.localDate() && !it.publishedAt;
        const slow = !it.publishedAt && it.status === 'work' && Date.now() - new Date(it.stageAt).getTime() > pol.delayHours * H;
        if (late || slow) {
          if (Store.openEsc({ key: `delay:${it.code}`, kind: 'delay', item: it.code, title: `${it.code} ${late ? '마감 지남' : `${CFG.loop.find((l) => l.id === it.stage).name} 단계 ${pol.delayHours}시간 넘게 정체`}`, why: late ? `마감 ${it.due}가 지났는데 아직 발행 전입니다.` : '자동 루프가 이 건을 다음 단계로 넘기지 못하고 있습니다.', options: [{ label: '마감 2일 연장', action: 'extend' }, { label: '다음 사이클로 미루고 중단', action: 'skip' }], recommend: 0, due: dueIn(24), sample: it.sample, demo: it.demo })) n += 1;
        }
        const sc = scoreOf(it);
        if (sc != null && sc < pol.lowScore) {
          if (Store.openEsc({ key: `drop:${it.code}`, kind: 'drop', item: it.code, title: `${it.code} 반응 점수 ${sc}점 (평균의 절반 미만)`, why: `'${it.topic}' ${Store.fmtLabel(it.format)}가 기대보다 크게 낮습니다. 같은 주제를 계속 밀면 시간이 낭비됩니다.`, options: [{ label: '이 주제 축소, 원인 분석', action: 'analyze' }, { label: '한 번 더 시도 (포맷 바꿔서)', action: 'boost' }, { label: '그대로 두기', action: 'none' }], recommend: 0, due: dueIn(24), sample: it.sample, demo: it.demo })) n += 1;
        }
        if (it.stage === 'publish' && !it.approved && !(pol.autoPublish || []).includes(it.format) && it.status !== 'failed') {
          if (Store.openEsc({ key: `pub:${it.code}`, kind: 'decide', item: it.code, title: `${it.code} ${Store.fmtLabel(it.format)} 발행 승인`, why: `${Store.fmtLabel(it.format)}는 운영 규칙상 대표 승인 후 발행합니다. 검증·팀장 승인 ${it.leads.length}/2 완료.`, options: [{ label: '발행 OK', action: 'publish' }, { label: '수정 후 다시', action: 'rewrite' }], recommend: 0, due: dueIn(12), sample: it.sample, demo: it.demo })) n += 1;
          if (it.status === 'work') it.status = 'wait';
        }
      });
      // 채널 지표 급락
      const hist = s.metrics.history;
      if (hist.length > 1) {
        const a = hist[hist.length - 2].values;
        const b = hist[hist.length - 1].values;
        CFG.channels.forEach((c) => {
          if (!a[c.id] || b[c.id] == null) return;
          const drop = (a[c.id] - b[c.id]) / a[c.id] * 100;
          if (drop > pol.dropPct) {
            if (Store.openEsc({ key: `drop:${c.id}:${hist[hist.length - 1].date}`, kind: 'drop', title: `${c.ch} ${c.label} ${Math.round(drop)}% 급락`, why: `${a[c.id].toLocaleString('ko-KR')} → ${b[c.id].toLocaleString('ko-KR')}. 기준(${pol.dropPct}%)을 넘었습니다.`, options: [{ label: '원인 분석 건 만들기', action: 'analyze' }, { label: '하루 지켜보기', action: 'none' }], recommend: 0, due: dueIn(24) })) n += 1;
          }
        });
      }
      // 자동 실행 멈춤 (시트 연결 상태에서만)
      const h = health();
      if (h.state === 'stall') {
        if (Store.openEsc({ key: `stall:${String(h.last || 'none').slice(0, 13)}`, kind: 'stall', title: '피클맨 스케줄러 실행 기록이 끊겼습니다', why: `마지막 실행 ${h.last ? new Date(h.last).toLocaleString('ko-KR') : '없음'}. 실행 간격(${s.control.policy.intervalMin}분)의 3배가 지났습니다.`, options: [{ label: '피클맨에게 점검 요청 (지시서)', action: 'none' }, { label: '자동 가동 일시정지', action: 'pause' }], recommend: 0, due: dueIn(3) })) n += 1;
      }
      if (n) Store.commit();
    } finally { detecting = false; }
    return n;
  }

  /* ---------- 체험 시뮬레이터 (시트 연결 전, 앱 안에서 가상으로 루프를 돌림) ---------- */
  let timer = null;
  let turn = 0;
  const rnd = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const SIG = [
    ['유튜브 트렌드', '쇼츠 인기: "1분 요약" 실적 정리 조회 상승'], ['댓글', '댓글 질문 반복: "레버리지 ETF 장기 보유해도 되나요?"'],
    ['검색어', '검색어 상승: "반도체 저점"'], ['신호봇', '신호봇: 저점 반전 신호 새 종목 2개'], ['경쟁 채널', '경쟁 채널: "배당 ETF 비교" 영상 반응 증가'],
    ['댓글', '댓글 요청: "원복 계산기 사용법 영상 주세요"']
  ];
  function step(force) {
    const s = st();
    if (!s || (!force && (!s.settings.demo || !s.control.autopilot || (window.LHQStorage && window.LHQStorage.current().feed)))) return null;
    const order = ['scan', 'plan', 'make', 'check', 'publish', 'learn'];
    for (let k = 0; k < order.length; k++) {
      const stage = order[(turn + k) % order.length];
      const r = act(stage);
      if (r) { turn = (order.indexOf(stage) + 1) % order.length; detect(); Store.commit(); return r; }
    }
    return null;
  }
  const oldest = (stage) => st().items.filter((x) => x.stage === stage && x.status === 'work' && !x.perf).sort((a, b) => (a.stageAt < b.stageAt ? -1 : 1))[0];
  function run(p) { return Store.addRun(Object.assign({ trigger: '정기 실행', result: '성공', demo: true }, p)); }
  function act(stage) {
    const s = st();
    if (stage === 'scan') {
      const [source, text] = pick(SIG);
      const sig = Store.addSignal({ source, text, score: rnd(45, 95), demo: true });
      return run({ trigger: '정기 스캔', stage: 'scan', actor: pick(['gemini', 'gpt', 'bot']), summary: `${source} 스캔: 새 신호 ${sig.code} (${sig.score}점)` });
    }
    if (stage === 'plan') {
      const pending = s.items.filter((x) => x.stage === 'plan' && x.status === 'work').length;
      const sig = s.signals.filter((x) => !x.used && x.score >= 60).sort((a, b) => b.score - a.score)[0];
      if (pending < 2 && sig) {
        const it = Store.signalToItem(sig.id, { demo: true, format: pick(['short', 'short', 'reels', 'card', 'blog']) });
        return run({ stage: 'plan', actor: 'muse', item: it.code, summary: `신호 ${sig.code}(${sig.score}점)로 ${it.code} 기획 · ${Store.fmtLabel(it.format)}` });
      }
      const it = oldest('plan');
      if (!it) return null;
      Store.stepItem(it, 'make', 'muse', '기획 확정');
      return run({ stage: 'plan', actor: 'muse', item: it.code, summary: `${it.code} 기획 확정 → 제작으로 (훅 3안)` });
    }
    if (stage === 'make') {
      const it = oldest('make');
      if (!it) return null;
      Store.stepItem(it, 'check', 'pickle', '초안 완성');
      return run({ stage: 'make', actor: it.format === 'blog' ? 'blog' : 'pickle', item: it.code, summary: `${it.code} ${Store.fmtLabel(it.format)} 초안 완성` });
    }
    if (stage === 'check') {
      const it = oldest('check');
      if (!it) return null;
      it.checks.push({ by: 'gpt', kind: pick(['지적', '보완', '확인']), text: pick(['숫자 출처 표기 보강', '첫 1초 훅 문구 더 짧게', '계산 결과 재확인 완료', '자막 오타 2곳 수정']), at: now() });
      it.checks.push({ by: 'claude', kind: '확인', text: '숫자·출처·정책 문구 확인', at: now() });
      Store.leadOk(it.code, it.format === 'blog' ? 'blog' : 'pickle', true);
      Store.leadOk(it.code, 'muse', true);
      Store.stepItem(it, 'publish', 'claude', '교차검증 2건 · 팀장 2명 승인');
      return run({ stage: 'check', actor: 'claude', item: it.code, summary: `${it.code} 교차검증 2건 · 팀장 2명 승인 → 발행 대기` });
    }
    if (stage === 'publish') {
      const pol = s.control.policy;
      const it = s.items.filter((x) => x.stage === 'publish' && (x.status === 'work' || (x.status === 'wait' && x.approved)) && (x.approved || pol.autoPublish.includes(x.format))).sort((a, b) => (a.stageAt < b.stageAt ? -1 : 1))[0];
      if (!it) return null;
      if (Math.random() < 0.12) {
        it.status = 'failed';
        it.stuck = { reason: '업로드 시간 초과 (자동 재시도 1회 실패)', at: now() };
        return run({ stage: 'publish', actor: CFG.ownersFor('publish', it)[0], item: it.code, result: '실패', summary: `${it.code} 발행 실패 → 재시도 1회 실패, 대표 확인 필요` });
      }
      Store.publish(it.code, '', CFG.ownersFor('publish', it)[0], true);
      return run({ stage: 'publish', actor: CFG.ownersFor('publish', it)[0], item: it.code, summary: `${it.code} ${Store.fmtLabel(it.format)} 자동 발행` });
    }
    if (stage === 'learn') {
      const it = s.items.filter((x) => x.stage === 'learn' && !x.perf && x.publishedAt && x.status !== 'dropped').sort((a, b) => (a.publishedAt < b.publishedAt ? -1 : 1))[0];
      if (it) {
        const hot = (topics().find((t) => t.topic === it.topic) || {}).avg || 50;
        const views = Math.round(rnd(800, 3000) * (0.6 + hot / 60));
        Store.setPerf(it.code, { views, likes: Math.round(views * rnd(4, 9) / 100), comments: Math.round(views * rnd(3, 12) / 1000), saves: Math.round(views * rnd(5, 40) / 1000) }, 'claude', true);
        const sc = scoreOf(it);
        run({ stage: 'learn', actor: 'claude', item: it.code, summary: `${it.code} 성과 측정: 조회 ${views.toLocaleString('ko-KR')} · 반응 ${sc}점`, metric: `반응 ${sc}점` });
        if (sc >= 65) Store.queueBoost(it.topic, it.code, true, { demo: true });
        else if (sc < 35) Store.addImprovement({ by: 'muse', problem: `${it.code} 반응 ${sc}점`, action: `'${it.topic}' 비중 축소, 훅 문구 교체`, item: it.code, demo: true });
        return true;
      }
      const sg = suggestions()[0];
      if (sg && s.items.filter((x) => x.origin === 'boost' && x.status === 'work').length < 3) {
        const b = Store.queueBoost(sg.topic, null, true, { demo: true, format: sg.format });
        if (b) return b;
      }
      return null;
    }
    return null;
  }
  function startDemo(ms) {
    stopDemo();
    timer = setInterval(() => { if (!document.hidden) step(false); }, ms || 20000);
  }
  function stopDemo() { if (timer) clearInterval(timer); timer = null; }

  window.LHQAuto = { scoreOf, health, today, loopCounts, topics, formats, allocation, suggestions, detect, step, startDemo, stopDemo };
})();
