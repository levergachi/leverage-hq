/*
 * 레버가치 HQ 상태 저장소 v4 (오토파일럿 사옥)
 * 키 lhq.hq.v4. 이전 lhq.hq.v3(진행 건)이 있으면 처음 한 번 콘텐츠 건으로 옮긴다.
 *
 *  items        콘텐츠 건: 기획 → 제작 → 검증 → 발행 → 학습(성과 측정)
 *  runs         자율 실행 기록: 시각 · 트리거 · 단계 · 담당 · 결과 · 산출물 · 성과
 *  signals      스캔 신호 (트렌드·댓글·검색어·신호봇)
 *  escalations  대표 결정 대기: 사유 · 선택지 · 추천 · 기한
 *  improvements 자체 개선 (문제 → 조치)
 *  metrics      채널 지표 + 날짜별 스냅샷
 *  control      자동 가동 스위치와 운영 규칙 (시트 control 탭 → 피클맨 스케줄러)
 */
(function () {
  'use strict';
  const CFG = window.LHQ_CONFIG;
  const S = window.LHQStorage;
  const U = window.LHQUI;

  const KEY = 'lhq.hq.v4';
  const OLD_KEY = 'lhq.hq.v3';
  const STATUSES = ['가동', '대기', '막힘'];
  const ITEM_ST = ['work', 'wait', 'stuck', 'failed', 'done', 'dropped'];
  const ESC_ST = ['open', 'ok', 'hold', 'closed'];
  const FMT = CFG.formats.map((f) => f.id);
  const STAGES = CFG.itemStages;
  const LOOP_IDS = CFG.loop.map((l) => l.id);

  let state = null;
  const subs = new Set();
  const evSubs = new Set();

  /* ---------- 공통 ---------- */
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const now = () => new Date().toISOString();
  const ago = (m) => new Date(Date.now() - m * 60000).toISOString();
  const isoOk = (v) => typeof v === 'string' && v.length > 9 && !isNaN(new Date(v.length === 16 ? v.replace(' ', 'T') : v).getTime());
  const iso = (v) => new Date(String(v).length === 16 ? String(v).replace(' ', 'T') : v).toISOString();
  const str = (v, n) => String(v == null ? '' : v).trim().slice(0, n || 1000);
  const num = (v) => { if (v === '' || v == null) return null; const n = Number(String(v).replace(/,/g, '')); return Number.isFinite(n) && n >= 0 ? n : null; };
  function localDate(d) {
    const x = d || new Date();
    const p = (n) => String(n).padStart(2, '0');
    return `${x.getFullYear()}-${p(x.getMonth() + 1)}-${p(x.getDate())}`;
  }
  function weekKey(d) {
    const x = new Date((d || new Date()).getTime());
    x.setHours(0, 0, 0, 0);
    x.setDate(x.getDate() + 3 - ((x.getDay() + 6) % 7));
    const w1 = new Date(x.getFullYear(), 0, 4);
    const n = 1 + Math.round(((x - w1) / 86400000 - 3 + ((w1.getDay() + 6) % 7)) / 7);
    return `${x.getFullYear()}-W${String(n).padStart(2, '0')}`;
  }
  function inPeriod(at, period) {
    if (!at) return false;
    const d = new Date(at);
    if (period === 'day') return localDate(d) === localDate();
    if (period === 'week') return weekKey(d) === weekKey();
    return localDate(d).slice(0, 7) === localDate().slice(0, 7);
  }
  const agentOf = (id) => CFG.agents.find((a) => a.id === id);
  const agentOk = (id) => Boolean(agentOf(id));
  const nameOf = (id) => (agentOf(id) || {}).name || id || '';
  const fmtLabel = (f) => (CFG.formats.find((x) => x.id === f) || {}).label || f;
  function idByName(name) {
    const n = String(name || '').trim();
    if (!n) return null;
    const a = CFG.agents.find((x) => x.id === n.toLowerCase() || x.name === n || x.name.toLowerCase() === n.toLowerCase());
    if (a) return a.id;
    const hit = CFG.aliases.find((x) => x.agent && x.re.test(n));
    return hit ? hit.agent : null;
  }
  const STAGE_IN = { 스캔: 'scan', 기획: 'plan', 제작: 'make', 검증: 'check', 교차검증: 'check', 발행: 'publish', 학습: 'learn', '학습·확대': 'learn', 측정: 'learn', 성과: 'learn', 확대: 'learn' };
  const stageIn = (v) => { const s = String(v == null ? '' : v).trim(); return LOOP_IDS.includes(s) ? s : STAGE_IN[s] || (/^\d$/.test(s) ? STAGES[Math.min(4, Math.max(0, Number(s) - 1))] : null); };
  const fmtIn = (v) => { const s = String(v || '').trim(); return FMT.includes(s) ? s : (CFG.formats.find((f) => f.label === s) || {}).id || null; };
  const ST_IN = { 진행: 'work', 작업중: 'work', 진행중: 'work', 대기: 'wait', 대표대기: 'wait', 멈춤: 'stuck', 막힘: 'stuck', 실패: 'failed', 완료: 'done', 중단: 'dropped' };
  const ST_OUT = { work: '진행', wait: '대기', stuck: '멈춤', failed: '실패', done: '완료', dropped: '중단' };
  const ESC_IN = { 대기: 'open', open: 'open', OK: 'ok', ok: 'ok', 승인: 'ok', 보류: 'hold', hold: 'hold', 완료: 'closed', closed: 'closed', 처리완료: 'closed' };
  const ESC_OUT = { open: '대기', ok: 'OK', hold: '보류', closed: '완료' };

  /* ---------- 기본 상태 ---------- */
  function baseMetrics() {
    const values = {};
    CFG.channels.forEach((c) => { values[c.id] = c.value; });
    return { asOf: CFG.asOf, updatedAt: new Date(CFG.asOf + 'T09:00:00').toISOString(), values, goals: {}, history: [{ date: CFG.asOf, values: Object.assign({}, values), base: true }], sheetAt: {} };
  }
  function blank() {
    const depts = {};
    CFG.teams.forEach((d) => { depts[d.id] = { status: d.status }; });
    const targets = {};
    CFG.formats.forEach((f) => { targets[f.id] = f.week; });
    return {
      v: 4, cycle: 0, seq: { C: 0, E: 0, S: 0, I: 0 }, updatedAt: null, depts,
      settings: { dayMode: 'auto', demo: true },
      control: { autopilot: true, policy: JSON.parse(JSON.stringify(CFG.policyDefault)), updatedAt: now(), sheetAt: null },
      items: [], runs: [], signals: [], escalations: [], improvements: [], removed: [],
      heartbeat: { at: null, by: null },
      metrics: baseMetrics(),
      prod: { log: [], targets, goalWeeks: [] },
      routine: { date: '', done: [], all: false },
      game: { xp: 0, streak: 0, lastCheckin: null, badges: [] }
    };
  }

  /* ---------- 정리(normalize) ---------- */
  const flag = (o) => ({ sample: Boolean(o.sample), demo: Boolean(o.demo) });
  function normItem(j, i) {
    const stage = STAGES.includes(j.stage) ? j.stage : 'plan';
    const it = Object.assign({
      id: String(j.id || uid() + i),
      code: str(j.code, 20) || 'C-' + String(i + 1).padStart(3, '0'),
      title: str(j.title, 120) || '제목 없음',
      topic: str(j.topic, 60) || str(j.title, 30) || '기타',
      format: FMT.includes(j.format) ? j.format : 'short',
      origin: CFG.origins[j.origin] ? j.origin : 'auto',
      parent: j.parent ? str(j.parent, 20) : null,
      signal: j.signal ? str(j.signal, 20) : null,
      command: str(j.command, 500),
      stage,
      status: ITEM_ST.includes(j.status) ? j.status : 'work',
      note: str(j.note, 300),
      stuck: j.stuck && j.stuck.reason ? { reason: str(j.stuck.reason, 300), at: isoOk(j.stuck.at) ? j.stuck.at : now() } : null,
      owners: (Array.isArray(j.owners) ? j.owners.filter(agentOk) : []).slice(0, 6),
      checks: (Array.isArray(j.checks) ? j.checks : []).filter((c) => c && c.text).map((c) => ({ by: agentOk(c.by) ? c.by : 'gpt', kind: CFG.checkKinds.includes(c.kind) ? c.kind : '확인', text: str(c.text, 600), at: isoOk(c.at) ? c.at : now() })).slice(-30),
      leads: (Array.isArray(j.leads) ? j.leads : []).filter((r) => r && CFG.leadIds.includes(r.by)).map((r) => ({ by: r.by, text: str(r.text, 300), at: isoOk(r.at) ? r.at : now() })).slice(-10),
      link: /^https?:\/\//.test(j.link || '') ? str(j.link, 500) : '',
      perf: j.perf && (num(j.perf.views) != null || num(j.perf.score) != null) ? { views: num(j.perf.views) || 0, likes: num(j.perf.likes) || 0, comments: num(j.perf.comments) || 0, saves: num(j.perf.saves) || 0, score: num(j.perf.score), at: isoOk(j.perf.at) ? j.perf.at : now() } : null,
      due: /^\d{4}-\d{2}-\d{2}$/.test(j.due || '') ? j.due : null,
      approved: Boolean(j.approved),
      createdAt: isoOk(j.createdAt) ? j.createdAt : now(),
      updatedAt: isoOk(j.updatedAt) ? j.updatedAt : now(),
      stageAt: isoOk(j.stageAt) ? j.stageAt : (isoOk(j.updatedAt) ? j.updatedAt : now()),
      madeAt: isoOk(j.madeAt) ? j.madeAt : null,
      publishedAt: isoOk(j.publishedAt) ? j.publishedAt : null,
      doneAt: isoOk(j.doneAt) ? j.doneAt : null,
      log: (Array.isArray(j.log) ? j.log : []).filter((l) => l && l.text).map((l) => ({ at: isoOk(l.at) ? l.at : now(), who: agentOk(l.who) ? l.who : 'sec', stage: LOOP_IDS.includes(l.stage) ? l.stage : stage, text: str(l.text, 300) })).slice(0, 80),
      src: j.src === 'sheet' ? 'sheet' : 'app',
      sheetAt: isoOk(j.sheetAt) ? j.sheetAt : null
    }, flag(j));
    if (it.status !== 'stuck' && it.status !== 'failed') it.stuck = null;
    if (!it.owners.length) it.owners = CFG.ownersFor(stage, it);
    if (it.perf && it.status !== 'dropped') { it.status = 'done'; it.stage = 'learn'; if (!it.doneAt) it.doneAt = it.perf.at; }
    return it;
  }
  function normRun(r) {
    return Object.assign({
      id: str(r.id, 40) || 'R-' + uid(),
      at: isoOk(r.at) ? iso(r.at) : now(),
      trigger: str(r.trigger, 30) || '정기 실행',
      stage: LOOP_IDS.includes(r.stage) ? r.stage : (stageIn(r.stage) || 'plan'),
      actor: agentOk(r.actor) ? r.actor : (idByName(r.actor) || 'sec'),
      result: CFG.results.includes(r.result) ? r.result : '성공',
      summary: str(r.summary, 300),
      item: r.item ? str(r.item, 20) : null,
      link: /^https?:\/\//.test(r.link || '') ? str(r.link, 500) : '',
      metric: str(r.metric, 80),
      src: r.src === 'sheet' ? 'sheet' : 'app'
    }, flag(r));
  }
  function normEsc(e) {
    const opts = (Array.isArray(e.options) ? e.options : []).map((o) => (typeof o === 'string' ? { label: str(o, 80), action: 'none' } : { label: str(o.label, 80), action: str(o.action, 20) || 'none' })).filter((o) => o.label).slice(0, 4);
    const options = opts.length ? opts : [{ label: '진행', action: 'none' }, { label: '중단', action: 'skip' }];
    return Object.assign({
      id: str(e.id, 40) || 'E-' + uid(),
      code: str(e.code, 20) || str(e.id, 20),
      key: str(e.key, 80) || '',
      at: isoOk(e.at) ? iso(e.at) : now(),
      kind: CFG.escKinds[e.kind] ? e.kind : 'decide',
      title: str(e.title, 120) || '대표 결정 필요',
      why: str(e.why, 400),
      options,
      recommend: Math.min(Math.max(0, Number(e.recommend) || 0), options.length - 1),
      due: isoOk(e.due) ? iso(e.due) : null,
      item: e.item ? str(e.item, 20) : null,
      status: ESC_ST.includes(e.status) ? e.status : 'open',
      choice: Number.isInteger(e.choice) ? e.choice : null,
      memo: str(e.memo, 300),
      decidedAt: isoOk(e.decidedAt) ? e.decidedAt : null,
      holdUntil: isoOk(e.holdUntil) ? e.holdUntil : null,
      updatedAt: isoOk(e.updatedAt) ? e.updatedAt : now(),
      sheetAt: isoOk(e.sheetAt) ? e.sheetAt : null,
      src: e.src === 'sheet' ? 'sheet' : 'app'
    }, flag(e));
  }
  function normalize(raw) {
    const b = blank();
    if (!raw || typeof raw !== 'object') return b;
    b.cycle = Number(raw.cycle) || 0;
    if (raw.seq) Object.keys(b.seq).forEach((k) => { b.seq[k] = Number(raw.seq[k]) || 0; });
    b.updatedAt = isoOk(raw.updatedAt) ? raw.updatedAt : null;
    if (raw.depts) CFG.teams.forEach((d) => { if (raw.depts[d.id] && STATUSES.includes(raw.depts[d.id].status)) b.depts[d.id].status = raw.depts[d.id].status; });
    if (raw.settings) {
      if (['auto', 'day', 'night'].includes(raw.settings.dayMode)) b.settings.dayMode = raw.settings.dayMode;
      b.settings.demo = raw.settings.demo !== false;
    }
    if (raw.control) {
      b.control.autopilot = raw.control.autopilot !== false;
      if (raw.control.policy) Object.assign(b.control.policy, raw.control.policy);
      if (isoOk(raw.control.updatedAt)) b.control.updatedAt = raw.control.updatedAt;
      b.control.sheetAt = isoOk(raw.control.sheetAt) ? raw.control.sheetAt : null;
    }
    b.items = (raw.items || []).filter((x) => x && x.title).map(normItem).slice(0, 400);
    b.runs = (raw.runs || []).filter(Boolean).map(normRun).sort((x, y) => (x.at < y.at ? 1 : -1)).slice(0, 500);
    b.signals = (raw.signals || []).filter((x) => x && x.text).map((x) => Object.assign({ id: str(x.id, 40) || uid(), code: str(x.code, 20), at: isoOk(x.at) ? x.at : now(), source: str(x.source, 30) || '스캔', text: str(x.text, 200), score: Math.min(100, num(x.score) || 0), used: x.used ? str(x.used, 20) : null }, flag(x))).slice(0, 200);
    b.escalations = (raw.escalations || []).filter(Boolean).map(normEsc).slice(-200);
    b.improvements = (raw.improvements || []).filter((x) => x && x.problem).map((x) => Object.assign({ id: str(x.id, 40) || uid(), code: str(x.code, 20), at: isoOk(x.at) ? x.at : now(), by: agentOk(x.by) ? x.by : 'claude', problem: str(x.problem, 200), action: str(x.action, 200), status: x.status === '완료' ? '완료' : '적용 중', item: x.item || null }, flag(x))).slice(-100);
    b.removed = Array.isArray(raw.removed) ? raw.removed.map(String).slice(-200) : [];
    if (raw.heartbeat && isoOk(raw.heartbeat.at)) b.heartbeat = { at: raw.heartbeat.at, by: raw.heartbeat.by || null };
    const m = raw.metrics || {};
    CFG.channels.forEach((c) => {
      const v = num(m.values && m.values[c.id]);
      if (v != null) b.metrics.values[c.id] = v;
      const g = num(m.goals && m.goals[c.id]);
      if (g) b.metrics.goals[c.id] = g;
    });
    if (typeof m.asOf === 'string') b.metrics.asOf = m.asOf;
    if (isoOk(m.updatedAt)) b.metrics.updatedAt = m.updatedAt;
    if (m.sheetAt && typeof m.sheetAt === 'object') b.metrics.sheetAt = Object.assign({}, m.sheetAt);
    if (Array.isArray(m.history) && m.history.length) b.metrics.history = m.history.filter((h) => h && h.date && h.values).map((h) => ({ date: h.date, values: h.values, base: Boolean(h.base) })).sort((x, y) => (x.date < y.date ? -1 : x.date > y.date ? 1 : (x.base ? -1 : 1))).slice(-90);
    const p = raw.prod || {};
    b.prod.log = (p.log || []).filter((e) => e && isoOk(e.at) && ['publish', 'video', 'idea'].includes(e.type)).map((e) => ({ id: String(e.id || uid()), at: e.at, type: e.type, kind: FMT.includes(e.kind) ? e.kind : null, n: Number(e.n) || 1 })).slice(-2000);
    if (p.targets) FMT.forEach((k) => { if (k in p.targets) b.prod.targets[k] = p.targets[k] === null ? null : (num(p.targets[k]) || b.prod.targets[k]); });
    b.prod.goalWeeks = Array.isArray(p.goalWeeks) ? p.goalWeeks.slice(-30) : [];
    const r = raw.routine;
    if (r && typeof r.date === 'string' && Array.isArray(r.done)) b.routine = { date: r.date, done: r.done.filter((id) => CFG.routine.some((x) => x.id === id)), all: Boolean(r.all) };
    const g = raw.game || {};
    b.game = { xp: Number(g.xp) || 0, streak: Number(g.streak) || 0, lastCheckin: typeof g.lastCheckin === 'string' ? g.lastCheckin : null, badges: (g.badges || []).filter((x) => CFG.badges[x]) };
    return b;
  }

  /* ---------- 예시 세계 ---------- */
  function seed() {
    state = blank();
    const W = CFG.sample;
    state.cycle = W.cycle;
    W.items.forEach((x, i) => {
      state.items.push(normItem({
        code: x.code, title: x.title, topic: x.topic, format: x.format, origin: x.origin, parent: x.parent, signal: x.signal,
        stage: x.stage, status: x.status, createdAt: ago(x.m), updatedAt: ago(Math.min(x.m, x.done || x.made || x.m)), stageAt: ago(x.made && x.stage !== 'make' ? Math.min(x.made, 60) : x.m),
        madeAt: x.made ? ago(x.made) : null, publishedAt: x.pub ? ago(x.pub) : null, doneAt: x.done ? ago(x.done) : null,
        perf: x.perf ? Object.assign({ at: ago(x.done) }, x.perf) : null,
        checks: (x.checks || []).map((c) => ({ by: c.by, kind: c.kind, text: c.text, at: ago(c.m) })),
        leads: (x.leads || []).map((l) => ({ by: l.by, at: ago(l.m), text: '' })),
        sample: true
      }, i));
    });
    W.signals.forEach((x) => state.signals.push({ id: uid(), code: x.code, at: ago(x.m), source: x.source, text: x.text, score: x.score, used: x.used, sample: true, demo: false }));
    W.runs.forEach((x, i) => state.runs.push(normRun({ id: 'R-S' + String(i + 1).padStart(2, '0'), at: ago(x.m), trigger: x.trigger, stage: x.stage, actor: x.actor, result: x.result, summary: x.summary, item: x.item, sample: true })));
    W.improvements.forEach((x) => state.improvements.push({ id: uid(), code: x.code, at: ago(x.m), by: x.by, problem: x.problem, action: x.action, status: x.status, item: null, sample: true, demo: false }));
    state.items.forEach((it) => {
      it.log = state.runs.filter((r) => r.item === it.code).map((r) => ({ at: r.at, who: r.actor, stage: r.stage, text: `${r.trigger} · ${r.summary}` }));
      it.log.push({ at: it.createdAt, who: it.origin === 'boost' ? 'claude' : 'muse', stage: 'plan', text: it.origin === 'boost' ? `성장 엔진 후속 기획 (${it.parent})` : `신호로 자율 기획${it.signal ? ` (${it.signal})` : ''}` });
      it.log.sort((a, b) => (a.at < b.at ? 1 : -1));
    });
    state.seq = { C: W.items.length, E: 0, S: W.signals.length, I: W.improvements.length };
    state.heartbeat = { at: state.runs[0].at, by: 'sample' };
    return state;
  }

  /* ---------- v3 → v4 이전 ---------- */
  function migrateV3(old) {
    const jobs = Array.isArray(old.jobs) ? old.jobs.filter((j) => j && !j.sample) : [];
    if (old.depts) CFG.teams.forEach((d) => { if (old.depts[d.id] && STATUSES.includes(old.depts[d.id].status)) state.depts[d.id].status = old.depts[d.id].status; });
    if (old.settings && ['auto', 'day', 'night'].includes(old.settings.dayMode)) state.settings.dayMode = old.settings.dayMode;
    if (old.metrics) state.metrics = normalize({ metrics: old.metrics }).metrics;
    if (old.prod) state.prod = normalize({ prod: old.prod }).prod;
    if (old.game) state.game = normalize({ game: old.game }).game;
    const map = { 1: 'plan', 2: 'check', 3: 'check', 4: 'check', 5: 'make' };
    jobs.forEach((j, i) => {
      let stage = map[j.stage] || 'plan';
      const status = j.status === 'stuck' ? 'stuck' : j.status === 'wait' ? 'wait' : 'work';
      if (j.stage === 5 && j.phase === 'final') stage = 'publish';
      if (j.status === 'done') stage = 'learn';
      const it = normItem({
        code: 'C-' + String(i + 1).padStart(3, '0'), title: j.title, topic: j.title, command: j.command, format: CFG.formatOf(j.command || j.title), origin: 'ceo',
        stage, status: j.status === 'done' ? 'work' : status, stuck: j.stuck, note: j.note, createdAt: j.createdAt, updatedAt: j.updatedAt, publishedAt: j.status === 'done' ? j.doneAt : null,
        checks: j.checks, leads: (j.leadReviews || []).filter((r) => r.ok)
      }, i);
      it.log = [{ at: now(), who: 'sec', stage, text: `이전 진행 건 ${j.code}에서 옮김` }];
      state.items.push(it);
    });
    state.seq.C = Math.max(state.seq.C, jobs.length);
    return jobs.length;
  }

  /* ---------- 저장·알림 ---------- */
  async function persist() {
    state.updatedAt = now();
    try { await S.save(KEY, state); } catch (e) { U.toast(e.message || '저장하지 못했습니다', 'err', 4000); }
  }
  function emit() { subs.forEach((fn) => { try { fn(state); } catch (e) { console.warn(e); } }); }
  function commit(msg, type) { persist(); emit(); if (msg) U.toast(msg, type || 'ok'); }
  function emitEvent(e) { evSubs.forEach((fn) => { try { fn(e); } catch (er) { console.warn(er); } }); }
  const levelOf = (xp) => Math.min(CFG.levels.length, Math.floor(xp / 100) + 1);
  function addXp(n) {
    const before = levelOf(state.game.xp);
    state.game.xp = Math.max(0, state.game.xp + n);
    const after = levelOf(state.game.xp);
    if (after > before) emitEvent({ type: 'level', level: after, name: CFG.levels[after - 1] });
  }
  function badge(id) {
    if (!CFG.badges[id] || state.game.badges.includes(id)) return;
    state.game.badges.push(id);
    emitEvent({ type: 'badge', id, name: CFG.badges[id] });
  }

  /* ---------- 건 ---------- */
  const findItem = (id) => state.items.find((x) => x.id === id || x.code === id);
  function nextCode(k, prefix) {
    let n = state.seq[k] || 0;
    let code;
    const pool = k === 'C' ? state.items : k === 'E' ? state.escalations : k === 'S' ? state.signals : state.improvements;
    do { n += 1; code = `${prefix}-${String(n).padStart(3, '0')}`; } while (pool.some((x) => x.code === code) || (k === 'C' && state.removed.includes(code)));
    state.seq[k] = n;
    return code;
  }
  function ilog(it, who, text, stage) {
    it.updatedAt = now();
    it.log.unshift({ at: it.updatedAt, who: agentOk(who) ? who : 'sec', stage: stage || it.stage, text: str(text, 300) });
    if (it.log.length > 80) it.log.length = 80;
  }
  function setStage(it, stage, who, why) {
    if (!STAGES.includes(stage) || it.stage === stage) return;
    it.stage = stage;
    it.stageAt = now();
    it.owners = CFG.ownersFor(stage, it);
    if (it.status !== 'stuck' && it.status !== 'failed') it.status = 'work';
    if (stage === 'check' && !it.madeAt) it.madeAt = now();
    ilog(it, who, `${CFG.loop.find((l) => l.id === stage).name} 단계로${why ? ' · ' + why : ''}`, stage);
    addXp(CFG.xpRule.step);
  }

  function addRunRaw(r) {
    const run = normRun(r);
    state.runs.unshift(run);
    if (state.runs.length > 500) state.runs.length = 500;
    if (run.actor !== 'ceo' && run.trigger !== '대표 지시' && (!state.heartbeat.at || run.at > state.heartbeat.at)) state.heartbeat = { at: run.at, by: run.src === 'sheet' ? 'pickle' : (run.demo ? 'demo' : 'app') };
    if (run.stage === 'scan' && run.result === '성공' && run.actor !== 'ceo') state.cycle += 1;
    const it = run.item ? findItem(run.item) : null;
    if (it && !it.log.some((l) => l.at === run.at && l.text.endsWith(run.summary))) {
      it.log.unshift({ at: run.at, who: run.actor, stage: run.stage, text: `${run.trigger} · ${run.summary}` });
      it.log.sort((a, b) => (a.at < b.at ? 1 : -1));
      if (run.at > it.updatedAt) it.updatedAt = run.at;
    }
    emitEvent({ type: 'run', run });
    return run;
  }

  /* ---------- 생산 실적 ---------- */
  function prodStats(period) {
    const out = { publish: {}, publishTotal: 0, video: 0, idea: 0, done: 0, examples: false };
    FMT.forEach((k) => { out.publish[k] = 0; });
    state.items.forEach((it) => {
      if (it.status === 'dropped') return;
      const pub = inPeriod(it.publishedAt, period);
      const made = inPeriod(it.madeAt, period);
      const born = inPeriod(it.createdAt, period);
      const done = inPeriod(it.doneAt, period);
      if ((pub || made || born || done) && (it.sample || it.demo)) out.examples = true;
      if (pub) { out.publish[it.format] += 1; out.publishTotal += 1; }
      if (made && CFG.formats.find((f) => f.id === it.format).video) out.video += 1;
      if (born) out.idea += 1;
      if (done) out.done += 1;
    });
    state.prod.log.forEach((e) => {
      if (!inPeriod(e.at, period)) return;
      if (e.type === 'publish' && e.kind) { out.publish[e.kind] += e.n; out.publishTotal += e.n; }
      if (e.type === 'video') out.video += e.n;
      if (e.type === 'idea') out.idea += e.n;
    });
    return out;
  }
  function checkWeekGoal() {
    const wk = weekKey();
    if (state.prod.goalWeeks.includes(wk)) return;
    const w = prodStats('week');
    const t = FMT.filter((k) => state.prod.targets[k]);
    if (!t.length || !t.every((k) => w.publish[k] >= state.prod.targets[k])) return;
    state.prod.goalWeeks.push(wk);
    addXp(CFG.xpRule.weekGoal);
    badge('week_goal');
    emitEvent({ type: 'goal' });
  }

  /* ---------- 채널 지표 ---------- */
  function channelRows() {
    const m = state.metrics;
    const hist = m.history;
    const prevEntry = hist.length > 1 ? hist[hist.length - 2] : null;
    return CFG.channels.map((c) => {
      const value = m.values[c.id];
      const goal = m.goals[c.id] && m.goals[c.id] > value ? m.goals[c.id] : (c.goals.find((g) => g > value) || null);
      const prev = prevEntry && Number.isFinite(prevEntry.values[c.id]) ? prevEntry.values[c.id] : null;
      return Object.assign({}, c, {
        value, next: goal, rate: goal ? Math.min(100, (value / goal) * 100) : 100,
        prev, prevDate: prevEntry ? prevEntry.date : null, prevBase: Boolean(prevEntry && prevEntry.base), delta: prev == null ? null : value - prev,
        series: hist.map((h) => h.values[c.id]).filter((v) => Number.isFinite(v))
      });
    });
  }
  function setMetricValues(values, date) {
    const v = state.metrics.values;
    let changed = 0;
    CFG.channels.forEach((c) => {
      const n = num(values[c.id]);
      if (n != null && Math.round(n) !== v[c.id]) { v[c.id] = Math.round(n); changed += 1; }
    });
    if (!changed) return 0;
    const d = date || localDate();
    state.metrics.asOf = d;
    const hist = state.metrics.history;
    const last = hist[hist.length - 1];
    if (last && last.date === d && !last.base) last.values = Object.assign({}, v);
    else hist.push({ date: d, values: Object.assign({}, v) });
    state.metrics.history = hist.slice(-90);
    if (v.yt_subs >= 100) badge('yt100');
    if (v.tg_subs >= 1000) badge('tg1000');
    return changed;
  }

  /* ---------- 에스컬레이션 ---------- */
  function openEsc(e) {
    if (e.key) {
      const same = state.escalations.find((x) => x.key === e.key);
      if (same) {
        if (same.status === 'hold' && same.holdUntil && same.holdUntil < now()) { same.status = 'open'; same.updatedAt = now(); emitEvent({ type: 'escalation', esc: same }); return same; }
        return null;
      }
    }
    const esc = normEsc(Object.assign({ at: now(), updatedAt: now() }, e));
    esc.code = nextCode('E', 'E');
    esc.id = esc.code;
    state.escalations.push(esc);
    const it = esc.item ? findItem(esc.item) : null;
    if (it) ilog(it, 'sec', `대표에게 올림: ${CFG.escKinds[esc.kind].label} (${esc.code})`);
    emitEvent({ type: 'escalation', esc });
    return esc;
  }
  function applyAction(esc, action) {
    const it = esc.item ? findItem(esc.item) : null;
    const label = (esc.options[esc.choice] || {}).label || '';
    if (action === 'pause') { state.control.autopilot = false; state.control.updatedAt = now(); return; }
    if (action === 'resume') { state.control.autopilot = true; state.control.updatedAt = now(); return; }
    if (action === 'analyze') {
      state.improvements.push({ id: uid(), code: nextCode('I', 'I'), at: now(), by: 'claude', problem: esc.title, action: '원인 분석 후 다음 사이클에 반영', status: '적용 중', item: esc.item, sample: false, demo: false });
      return;
    }
    if (!it) return;
    if (action === 'retry') { it.status = 'work'; it.stuck = null; it.stage = 'publish'; ilog(it, 'ceo', '대표: 다시 발행 시도'); }
    else if (action === 'skip') { it.status = 'dropped'; it.stuck = null; ilog(it, 'ceo', '대표: 이 건 중단'); }
    else if (action === 'extend') { const d = new Date(); d.setDate(d.getDate() + 2); it.due = localDate(d); it.stageAt = now(); if (it.status === 'stuck') it.status = 'work'; ilog(it, 'ceo', `대표: 마감 ${it.due}로 연장`); }
    else if (action === 'rewrite') { it.status = 'work'; it.stuck = null; it.approved = true; it.note = '대표 지시: ' + label; if (it.stage !== 'plan') setStage(it, 'make', 'ceo', '대표: 수정 후 진행'); else ilog(it, 'ceo', '대표: ' + label); }
    else if (action === 'publish') { it.status = 'work'; it.approved = true; it.stuck = null; ilog(it, 'ceo', '대표: 발행 승인'); }
    else if (action === 'boost') api.queueBoost(it.topic, it.code, true);
    else ilog(it, 'ceo', `대표 결정: ${label || '그대로'}`);
  }

  /* ---------- 시트 → 앱 ---------- */
  function parseChecks(cell) {
    return String(cell || '').split(/\s*\|\s*|\n/).map((s) => s.trim()).filter(Boolean).map((s) => {
      const m = s.match(/^([^:：]+?)\s*(지적|보완|확인)?\s*[:：]\s*(.+)$/);
      const by = m && idByName(m[1]);
      return by ? { by, kind: m[2] || '확인', text: m[3].trim() } : null;
    }).filter(Boolean);
  }
  function parseLeads(cell) {
    return String(cell || '').split(/\s*[|,]\s*|\n/).map((s) => s.trim()).filter(Boolean).map((s) => {
      const m = s.match(/^(\S+)\s*(OK|ok|승인)/);
      const by = m && idByName(m[1]);
      return by && CFG.leadIds.includes(by) ? { by } : null;
    }).filter(Boolean);
  }
  function applyPipeline(rows) {
    let n = 0;
    (rows || []).forEach((row) => {
      const code = str(row.item_id || row.job_id, 20);
      if (!code || !isoOk(String(row.last_update || ''))) return;
      const at = iso(row.last_update);
      let it = findItem(code);
      if (it && (at <= it.updatedAt || at === it.sheetAt)) return;
      if (!it) {
        if (!str(row.title) || state.removed.includes(code)) return;
        const origin = /성장|boost/.test(row.origin || '') ? 'boost' : /대표|ceo/.test(row.origin || '') ? 'ceo' : 'auto';
        it = normItem({ code, title: row.title, topic: row.topic, format: fmtIn(row.format) || CFG.formatOf(row.title), origin, parent: row.parent || null, src: 'sheet', createdAt: at }, state.items.length);
        it.log = [{ at, who: 'pickle', stage: it.stage, text: '시트에서 새 건 등록' }];
        state.items.unshift(it);
        n += 1;
      }
      const sig = (x) => JSON.stringify([x.title, x.topic, x.format, x.stage, x.status, x.stuck && x.stuck.reason, x.checks.length, x.leads.length, x.owners, x.link, x.perf && [x.perf.views, x.perf.likes, x.perf.comments, x.perf.saves, x.perf.score], x.note, x.due]);
      const before = sig(it);
      if (str(row.title, 120) && str(row.title, 120) !== it.title) it.title = str(row.title, 120);
      if (str(row.topic)) it.topic = str(row.topic, 60);
      const f = fmtIn(row.format);
      if (f) it.format = f;
      const st = stageIn(row.stage);
      if (st && STAGES.includes(st) && st !== it.stage) {
        if (st === 'learn' && !it.publishedAt) it.publishedAt = at;
        setStage(it, st, 'pickle', '시트');
      }
      parseChecks(row.crosscheck).forEach((c) => { if (!it.checks.some((x) => x.by === c.by && x.text === c.text)) { it.checks.push(Object.assign({ at }, c)); ilog(it, c.by, `교차검증 ${c.kind} (시트): ${c.text}`, 'check'); } });
      parseLeads(row.teamlead_ok).forEach((r) => { if (!it.leads.some((x) => x.by === r.by)) { it.leads.push({ by: r.by, at, text: '' }); ilog(it, r.by, '팀장 승인 (시트)', 'check'); } });
      const owners = String(row.owner || '').split(/[,·/]/).map(idByName).filter((x) => x && x !== 'ceo');
      if (owners.length) it.owners = owners;
      if (/^https?:\/\//.test(row.link || '') && row.link !== it.link) it.link = str(row.link, 500);
      const views = num(row.views);
      if (views) {
        const p = { views, likes: num(row.likes) || 0, comments: num(row.comments) || 0, saves: num(row.saves) || 0, score: num(row.score), at };
        if (!it.perf || JSON.stringify([it.perf.views, it.perf.likes, it.perf.comments, it.perf.saves, it.perf.score]) !== JSON.stringify([p.views, p.likes, p.comments, p.saves, p.score])) { it.perf = p; ilog(it, 'claude', `성과 갱신 (시트): 조회 ${views.toLocaleString('ko-KR')}`, 'learn'); }
      }
      const s = ST_IN[String(row.status || '').replace(/\s/g, '')];
      const note = str(row.note, 300);
      if (s === 'stuck' || s === 'failed') {
        if (it.status !== s || !it.stuck || it.stuck.reason !== note) { it.status = s; it.stuck = { reason: note || '사유 미기록', at }; ilog(it, 'pickle', `${ST_OUT[s]}: ${note || '사유 미기록'}`); }
      } else if (s) {
        if (s !== it.status) { it.status = s; it.stuck = null; ilog(it, 'pickle', `상태: ${ST_OUT[s]} (시트)`); }
        if (note && note !== it.note) { it.note = note; ilog(it, 'pickle', '메모: ' + note); }
      }
      if (it.perf && it.status !== 'dropped') { it.status = 'done'; it.stage = 'learn'; if (!it.publishedAt) it.publishedAt = at; if (!it.doneAt) it.doneAt = at; }
      if (/^\d{4}-\d{2}-\d{2}/.test(String(row.due || ''))) it.due = String(row.due).slice(0, 10);
      it.sheetAt = at;
      it.src = 'sheet';
      if (sig(it) !== before) { it.updatedAt = now(); n += 1; }
    });
    return n;
  }
  function applyRuns(rows) {
    let n = 0;
    const have = new Set(state.runs.map((r) => r.id));
    (rows || []).slice().sort((a, b) => (String(a.at) < String(b.at) ? -1 : 1)).forEach((row) => {
      const id = str(row.run_id, 40);
      if (!id || have.has(id) || !isoOk(String(row.at || ''))) return;
      addRunRaw({ id, at: row.at, trigger: row.trigger, stage: row.stage, actor: row.actor, result: row.result, summary: row.summary, item: row.item_id, link: row.link, metric: row.metric, src: 'sheet' });
      have.add(id);
      n += 1;
    });
    state.runs.sort((a, b) => (a.at < b.at ? 1 : -1));
    return n;
  }
  const actionOf = (label) => (/중단|건너/.test(label) ? 'skip' : /재시도|다시 발행/.test(label) ? 'retry' : /연장/.test(label) ? 'extend' : /수정|고쳐/.test(label) ? 'rewrite' : /발행/.test(label) ? 'publish' : /멈|정지/.test(label) ? 'pause' : /분석/.test(label) ? 'analyze' : /확대|후속/.test(label) ? 'boost' : 'none');
  function applyEscalations(rows) {
    let n = 0;
    (rows || []).forEach((row) => {
      const id = str(row.esc_id, 40);
      const stamp = String(row.last_update || row.at || '');
      if (!id || !isoOk(stamp)) return;
      const at = iso(stamp);
      const e = state.escalations.find((x) => x.id === id || x.code === id);
      const status = ESC_IN[String(row.status || '').trim()] || 'open';
      if (!e) {
        const opts = String(row.options || '').split(/\s*\|\s*/).filter(Boolean).map((label) => ({ label, action: actionOf(label) }));
        const kind = Object.keys(CFG.escKinds).find((k) => CFG.escKinds[k].label === row.kind || k === row.kind) || 'decide';
        const esc = normEsc({ id, code: id, at: isoOk(String(row.at || '')) ? row.at : at, kind, title: row.title, why: row.why, options: opts, recommend: (Number(row.recommend) || 1) - 1, due: isoOk(String(row.due || '')) ? row.due : null, item: row.item_id, status, src: 'sheet', updatedAt: at, sheetAt: at });
        state.escalations.push(esc);
        if (esc.status === 'open') emitEvent({ type: 'escalation', esc });
        n += 1;
        return;
      }
      if (at <= e.updatedAt || at === e.sheetAt) return;
      e.sheetAt = at;
      if (status !== e.status && !(status === 'open' && (e.status === 'ok' || e.status === 'hold'))) { e.status = status; e.updatedAt = now(); n += 1; }
    });
    return n;
  }
  function applyMetricsRows(rows) {
    let n = 0;
    const seen = state.metrics.sheetAt || (state.metrics.sheetAt = {});
    (rows || []).filter((r) => r && /^\d{4}-\d{2}-\d{2}/.test(String(r.date || '')) && isoOk(String(r.updated || ''))).sort((a, b) => (String(a.date) < String(b.date) ? -1 : 1)).forEach((r) => {
      const at = iso(r.updated);
      const date = String(r.date).slice(0, 10);
      if (at <= state.metrics.updatedAt || seen[date] === at) return;
      seen[date] = at;
      const vals = {};
      CFG.channels.forEach((c) => { if (num(r[c.id]) != null) vals[c.id] = r[c.id]; });
      if (date >= (state.metrics.asOf || '')) { const k = setMetricValues(vals, date); if (k) { state.metrics.updatedAt = now(); n += k; } }
      else if (!state.metrics.history.some((h) => h.date === date && !h.base)) { state.metrics.history.push({ date, values: Object.assign({}, state.metrics.values, vals) }); state.metrics.history.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : (a.base ? -1 : 1))); n += 1; }
    });
    return n;
  }
  function applyControl(rows) {
    let n = 0;
    let last = null;
    (rows || []).forEach((r) => {
      if (!r || !isoOk(String(r.updated || ''))) return;
      const at = iso(r.updated);
      if (at <= state.control.updatedAt || at === state.control.sheetAt) return;
      const k = String(r.key || '').trim();
      const v = String(r.value == null ? '' : r.value).trim();
      if (k === 'autopilot') { const on = /^(on|켜짐|true|1|가동)$/i.test(v); if (on !== state.control.autopilot) { state.control.autopilot = on; n += 1; emitEvent({ type: 'autopilot', on }); } }
      if (k === 'interval_min' && num(v) && num(v) !== state.control.policy.intervalMin) { state.control.policy.intervalMin = num(v); n += 1; }
      last = !last || at > last ? at : last;
    });
    if (last) state.control.sheetAt = last;
    return n;
  }

  /* ---------- 공개 API ---------- */
  const api = {
    KEY, STATUSES, localDate, weekKey, levelOf, inPeriod, nameOf, fmtLabel, idByName, ST_OUT, ESC_OUT,

    async load() {
      let raw = null;
      try { raw = await S.load(KEY, null); } catch (e) { U.toast('저장된 기록을 불러오지 못했습니다', 'err', 4000); }
      if (raw && raw.v === 4) state = normalize(raw);
      else {
        let old = null;
        try { old = await S.load(OLD_KEY, null); } catch (e) { old = null; }
        seed();
        if (old && old.v === 3) {
          const n = migrateV3(old);
          if (n) setTimeout(() => U.toast(`이전 진행 건 ${n}건을 콘텐츠 건으로 옮겼습니다`), 400);
        }
        await persist();
      }
      emit();
      return state;
    },
    get: () => state,
    subscribe(fn) { subs.add(fn); return () => subs.delete(fn); },
    onEvent(fn) { evSubs.add(fn); return () => evSubs.delete(fn); },
    commit,

    /* 건 */
    findItem,
    addItem(p) {
      const title = str(p.title || p.command, 80);
      if (!title) { U.toast('내용을 입력하세요', 'warn'); return null; }
      const it = normItem({
        code: nextCode('C', 'C'), title, topic: p.topic || title.replace(/\s*[—:].*$/, '').trim().slice(0, 30), format: FMT.includes(p.format) ? p.format : CFG.formatOf(title),
        origin: p.origin || 'auto', parent: p.parent || null, signal: p.signal || null, command: p.command || '', due: p.due || null,
        stage: STAGES.includes(p.stage) ? p.stage : 'plan', status: 'work', demo: p.demo, owners: p.owners
      }, state.items.length);
      it.log = [{ at: it.createdAt, who: p.from || 'sec', stage: it.stage, text: p.reason || `${CFG.origins[it.origin]}로 등록` }];
      state.items.unshift(it);
      addXp(CFG.xpRule.item);
      return it;
    },
    order(text, opt) {
      const o = opt || {};
      const it = api.addItem({ title: o.title || text, command: text, origin: 'ceo', format: o.format, due: o.due, owners: o.owners, from: 'ceo', reason: o.reason || '대표 지시 접수' });
      if (!it) return null;
      addRunRaw({ trigger: '대표 지시', stage: 'plan', actor: o.actor || 'sec', result: '성공', item: it.code, summary: `대표 지시 접수 → ${it.code} 기획 대기열` });
      commit(o.silent ? '' : `${it.code} 접수 · 자동 루프에 넣었습니다`);
      return it;
    },
    advance(id, who) {
      const it = findItem(id);
      if (!it || it.status === 'done' || it.status === 'dropped') return false;
      if (it.stage === 'publish') return api.publish(id, '', who || 'ceo');
      const i = STAGES.indexOf(it.stage);
      if (i >= STAGES.length - 1) return false;
      setStage(it, STAGES[i + 1], who || 'ceo', !who || who === 'ceo' ? '대표 수동 진행' : '');
      commit(`${it.code} → ${CFG.loop.find((l) => l.id === it.stage).name}`);
      return true;
    },
    stepItem(it, stage, who, why) { setStage(it, stage, who, why); },
    addCheck(id, by, kind, text) {
      const it = findItem(id);
      const t = str(text, 600);
      if (!it) return false;
      if (!t) { U.toast('검증 내용을 적어 주세요', 'warn'); return false; }
      const k = CFG.checkKinds.includes(kind) ? kind : '확인';
      it.checks.push({ by: agentOk(by) ? by : 'claude', kind: k, text: t, at: now() });
      ilog(it, by, `교차검증 ${k}: ${t}`, 'check');
      commit(`교차검증 ${k} 기록`);
      return true;
    },
    leadOk(id, by, silent) {
      const it = findItem(id);
      if (!it || !CFG.leadIds.includes(by)) return false;
      if (it.leads.some((x) => x.by === by)) { if (!silent) U.toast(`${nameOf(by)} 팀장은 이미 승인했습니다`, 'warn'); return false; }
      it.leads.push({ by, at: now(), text: '' });
      ilog(it, by, `팀장 승인 (${it.leads.length}/2)`, 'check');
      if (!silent) commit(`${nameOf(by)} 팀장 승인 ${it.leads.length}/2`);
      return true;
    },
    publish(id, link, who, silent) {
      const it = findItem(id);
      if (!it) return false;
      it.publishedAt = now();
      if (/^https?:\/\//.test(link || '')) it.link = link;
      setStage(it, 'learn', who || 'yt', '발행 완료');
      addXp(CFG.xpRule.publish);
      if (state.items.filter((x) => x.publishedAt && !x.sample && !x.demo).length >= 10) badge('pub10');
      checkWeekGoal();
      if (!silent) commit(`${it.code} 발행`);
      return true;
    },
    setPerf(id, p, who, silent) {
      const it = findItem(id);
      if (!it) return false;
      const views = num(p.views);
      if (!views) { U.toast('조회수를 넣어 주세요', 'warn'); return false; }
      it.perf = { views, likes: num(p.likes) || 0, comments: num(p.comments) || 0, saves: num(p.saves) || 0, score: num(p.score), at: now() };
      if (!it.publishedAt) it.publishedAt = now();
      it.stage = 'learn';
      it.status = 'done';
      it.doneAt = now();
      ilog(it, who || 'claude', `성과 기록: 조회 ${views.toLocaleString('ko-KR')}`, 'learn');
      if (!silent) commit(`${it.code} 성과 기록`);
      return true;
    },
    setItemStatus(id, status, reason, who) {
      const it = findItem(id);
      if (!it || !ITEM_ST.includes(status)) return false;
      const r = str(reason, 300);
      if ((status === 'stuck' || status === 'failed') && !r) { U.toast('사유를 적어 주세요', 'warn'); return false; }
      it.status = status;
      it.stuck = status === 'stuck' || status === 'failed' ? { reason: r, at: now() } : null;
      ilog(it, who || 'ceo', `${ST_OUT[status]}${r ? ': ' + r : ''}`);
      commit(`${it.code} ${ST_OUT[status]}`, status === 'work' ? 'ok' : 'warn');
      return true;
    },
    deleteItem(id) {
      const it = findItem(id);
      if (!it) return;
      state.items = state.items.filter((x) => x !== it);
      state.removed = state.removed.concat(it.code).slice(-200);
      commit(`${it.code} 삭제`);
    },

    /* 실행 기록 · 신호 · 개선 · 성장 엔진 */
    addRun(r) { return addRunRaw(r); },
    addSignal(s) {
      const sig = { id: uid(), code: nextCode('S', 'S'), at: now(), source: str(s.source, 30) || '스캔', text: str(s.text, 200), score: Math.min(100, num(s.score) || 50), used: null, sample: false, demo: Boolean(s.demo) };
      state.signals.unshift(sig);
      if (state.signals.length > 200) state.signals.length = 200;
      return sig;
    },
    signalToItem(id, opt) {
      const sig = state.signals.find((x) => x.id === id || x.code === id);
      if (!sig || sig.used) return null;
      const o = opt || {};
      const it = api.addItem({ title: o.title || sig.text.replace(/^[^:]*:\s*/, '').slice(0, 50), topic: o.topic, format: o.format, origin: o.origin || 'auto', signal: sig.code, from: o.from || 'muse', reason: `신호 ${sig.code}(${sig.score}점)로 기획`, demo: o.demo });
      sig.used = it.code;
      return it;
    },
    addImprovement(p) {
      const imp = { id: uid(), code: nextCode('I', 'I'), at: now(), by: agentOk(p.by) ? p.by : 'claude', problem: str(p.problem, 200), action: str(p.action, 200), status: '적용 중', item: p.item || null, sample: false, demo: Boolean(p.demo) };
      state.improvements.push(imp);
      return imp;
    },
    setImprovement(id, status) {
      const imp = state.improvements.find((x) => x.id === id || x.code === id);
      if (!imp) return;
      imp.status = status === '완료' ? '완료' : '적용 중';
      commit(`${imp.code} ${imp.status}`);
    },
    queueBoost(topic, parentCode, silent, opt) {
      const o = opt || {};
      const parent = (parentCode && findItem(parentCode)) || state.items.filter((x) => x.topic === topic && x.perf).sort((a, b) => b.perf.views - a.perf.views)[0];
      const existing = state.items.filter((x) => x.topic === topic).map((x) => x.title);
      const tpl = CFG.boostTemplates.find((f) => !existing.includes(f(topic)));
      if (!tpl) { if (!silent) U.toast('이 주제의 후속편 틀을 모두 썼습니다', 'warn'); return null; }
      const it = api.addItem({ title: o.title || tpl(topic), topic, format: o.format || (parent ? parent.format : 'short'), origin: 'boost', parent: parent ? parent.code : null, from: 'claude', reason: `성장 엔진: '${topic}' 반응 상위 → 후속편 기획`, demo: o.demo });
      addRunRaw({ trigger: '성장 엔진', stage: 'learn', actor: 'claude', result: '성공', item: it.code, summary: `'${topic}' 반응 상위 → ${it.code} 후속편 기획`, demo: o.demo });
      addXp(CFG.xpRule.boost);
      badge('first_boost');
      if (!silent) commit(`${it.code} 후속편을 대기열에 넣었습니다`);
      return it;
    },

    /* 에스컬레이션 */
    openEsc,
    decide(id, choice, memo) {
      const e = state.escalations.find((x) => x.id === id || x.code === id);
      if (!e || (e.status !== 'open' && e.status !== 'hold')) return false;
      if (choice === 'hold') {
        e.status = 'hold';
        e.holdUntil = new Date(Date.now() + 24 * 3600000).toISOString();
        e.memo = str(memo, 300);
        e.decidedAt = now();
        e.updatedAt = now();
        const it = e.item ? findItem(e.item) : null;
        if (it) ilog(it, 'ceo', `대표 보류 (${e.code}) · 24시간 뒤 다시 확인`);
        emitEvent({ type: 'decided', esc: e });
        commit(`${e.code} 보류 · 내일 다시 올립니다`, 'warn');
        return true;
      }
      const c = Number.isInteger(choice) ? choice : e.recommend;
      e.choice = Math.min(Math.max(0, c), e.options.length - 1);
      e.status = 'ok';
      e.memo = str(memo, 300);
      e.decidedAt = now();
      e.updatedAt = now();
      applyAction(e, e.options[e.choice].action);
      addXp(CFG.xpRule.decide);
      badge('first_decide');
      emitEvent({ type: 'decided', esc: e });
      commit(`${e.code} OK · ${e.options[e.choice].label}`);
      return true;
    },
    openEscalations() {
      const t = now();
      return state.escalations.filter((e) => e.status === 'open' || (e.status === 'hold' && e.holdUntil && e.holdUntil < t)).sort((a, b) => ((a.due || 'z') < (b.due || 'z') ? -1 : 1));
    },

    /* 자동 가동 */
    setAutopilot(on) {
      state.control.autopilot = Boolean(on);
      state.control.updatedAt = now();
      addRunRaw({ trigger: '대표 지시', stage: 'scan', actor: 'ceo', result: on ? '성공' : '보류', summary: on ? '대표가 자동 가동을 다시 켬' : '대표가 자동 가동을 일시정지' });
      emitEvent({ type: 'autopilot', on: Boolean(on) });
      commit(on ? '자동 가동을 켰습니다' : '자동 가동을 일시정지했습니다', on ? 'ok' : 'warn');
    },
    setPolicy(patch) {
      Object.assign(state.control.policy, patch);
      state.control.updatedAt = now();
      commit('운영 규칙을 저장했습니다');
    },
    setDemo(on) { state.settings.demo = Boolean(on); commit(on ? '체험 모드를 켰습니다' : '체험 모드를 껐습니다'); },

    /* 지표 · 실적 */
    channelRows,
    prodStats,
    updateMetrics(values, goals) {
      let changed = setMetricValues(values);
      if (goals) CFG.channels.forEach((c) => {
        const g = goals[c.id] === '' || goals[c.id] == null ? null : num(goals[c.id]);
        const cur = state.metrics.goals[c.id] || null;
        if (g === null && cur) { delete state.metrics.goals[c.id]; changed += 1; }
        else if (g && g !== cur) { state.metrics.goals[c.id] = Math.round(g); changed += 1; }
      });
      if (!changed) { U.toast('바뀐 수치가 없습니다', 'warn'); return 0; }
      state.metrics.updatedAt = now();
      addXp(CFG.xpRule.metrics);
      commit(`채널 수치 ${changed}개 갱신`);
      return changed;
    },
    setTargets(t) {
      FMT.forEach((k) => { if (k in t) { const v = t[k] === '' || t[k] == null ? null : num(t[k]); state.prod.targets[k] = v ? Math.round(v) : null; } });
      commit('주간 목표를 저장했습니다');
    },
    prodAdd(type, kind, delta) {
      if (!['publish', 'video', 'idea'].includes(type) || (type === 'publish' && !FMT.includes(kind))) return;
      const label = type === 'publish' ? fmtLabel(kind) + ' 발행' : type === 'video' ? '영상 제작' : '아이디어 제안';
      if (delta < 0) {
        const today = localDate();
        let idx = -1;
        for (let i = state.prod.log.length - 1; i >= 0; i--) { const e = state.prod.log[i]; if (e.type === type && (type !== 'publish' || e.kind === kind) && localDate(new Date(e.at)) === today) { idx = i; break; } }
        if (idx < 0) { U.toast(`오늘 직접 기록한 ${label}이 없습니다`, 'warn'); return; }
        state.prod.log.splice(idx, 1);
        commit(`${label} -1`);
        return;
      }
      state.prod.log.push({ id: uid(), at: now(), type, kind: type === 'publish' ? kind : null, n: 1 });
      if (type === 'publish') { addXp(CFG.xpRule.publish); checkWeekGoal(); }
      commit(`${label} +1`);
    },

    /* 부서 · 화면 · 루틴 · 출근 */
    setStatus(dept, status) {
      if (!state.depts[dept] || !STATUSES.includes(status) || state.depts[dept].status === status) return;
      state.depts[dept].status = status;
      commit(`${(CFG.teams.find((d) => d.id === dept) || {}).name} 상태: ${status}`);
    },
    setDayMode(mode) { if (['auto', 'day', 'night'].includes(mode)) { state.settings.dayMode = mode; commit(); } },
    routineToday() { return state.routine.date === localDate() ? state.routine.done : []; },
    toggleRoutine(id) {
      if (!CFG.routine.some((x) => x.id === id)) return;
      const d = localDate();
      if (state.routine.date !== d) state.routine = { date: d, done: [], all: false };
      const done = state.routine.done;
      const i = done.indexOf(id);
      if (i >= 0) { done.splice(i, 1); addXp(-CFG.xpRule.routine); } else { done.push(id); addXp(CFG.xpRule.routine); }
      if (done.length === CFG.routine.length && !state.routine.all) { state.routine.all = true; addXp(CFG.xpRule.routineAll); emitEvent({ type: 'routine' }); }
      commit();
    },
    checkIn() {
      const d = localDate();
      const g = state.game;
      if (g.lastCheckin === d) return null;
      const y = localDate(new Date(Date.now() - 86400000));
      g.streak = g.lastCheckin === y ? g.streak + 1 : 1;
      g.lastCheckin = d;
      addXp(CFG.xpRule.checkin);
      if (g.streak >= 7) badge('streak7');
      commit();
      return g.streak;
    },

    /* 시트 */
    applyFeed(f) {
      if (!f) return 0;
      const n = applyControl(f.control) + applyPipeline(f.pipeline || f.rows) + applyRuns(f.runs) + applyEscalations(f.escalations) + applyMetricsRows(f.metrics);
      if (n) commit();
      return n;
    },
    applyRemote(raw) { if (!raw || raw.v !== 4) return false; state = normalize(raw); emit(); return true; },

    /* 정리 · 백업 */
    clearExamples() {
      const gone = state.items.filter((x) => x.sample || x.demo).map((x) => x.code);
      state.removed = state.removed.concat(gone).slice(-200);
      const keep = (x) => !x.sample && !x.demo;
      state.items = state.items.filter(keep);
      state.runs = state.runs.filter(keep);
      state.signals = state.signals.filter(keep);
      state.improvements = state.improvements.filter(keep);
      state.escalations = state.escalations.filter((e) => !e.item || !gone.includes(e.item));
      state.settings.demo = false;
      state.cycle = 0;
      const realRun = state.runs.find((r) => r.actor !== 'ceo' && r.trigger !== '대표 지시');
      state.heartbeat = realRun ? { at: realRun.at, by: realRun.src === 'sheet' ? 'pickle' : 'app' } : { at: null, by: null };
      commit('예시·체험 기록을 모두 지웠습니다');
    },
    exportData() { return { app: 'leverage-hq', version: 4, exportedAt: now(), data: state }; },
    importData(obj) {
      const data = obj && obj.data ? obj.data : obj;
      if (!data || typeof data !== 'object') return { ok: false, error: 'JSON이 아닙니다' };
      if (data.v === 4) state = normalize(data);
      else if (data.v === 3) { state = blank(); migrateV3(data); } else return { ok: false, error: '레버가치 HQ 백업 파일이 아닙니다' };
      commit(`콘텐츠 건 ${state.items.length}건을 가져왔습니다`);
      return { ok: true };
    },
    reset() { seed(); commit('초기화했습니다', 'warn'); }
  };

  window.LHQStore = api;
})();
