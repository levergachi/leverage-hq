/*
 * 운영판 상태 저장소. storage.js 어댑터(지금은 localStorage)를 통해 저장한다.
 * 키 lhq.hq.v2. 이전 버전(lhq.hq.v1, 부서별 지시·보고 메모)이 있으면 처음 한 번 업무로 옮긴다.
 */
(function () {
  'use strict';
  const CFG = window.LHQ_CONFIG;
  const S = window.LHQStorage;
  const U = window.LHQUI;

  const KEY = 'lhq.hq.v2';
  const OLD_KEY = 'lhq.hq.v1';
  const COLS = [
    { id: 'todo', name: '할 일' },
    { id: 'doing', name: '진행 중' },
    { id: 'review', name: '결재 대기' },
    { id: 'done', name: '완료' }
  ];
  const COL_IDS = COLS.map((c) => c.id);
  const PRIORITIES = ['높음', '보통', '낮음'];
  const AUTONOMY = ['자율', '확인 후', '대표 결재'];
  const STATUSES = ['가동', '대기', '막힘'];
  const MAX = 4000;

  let state = null;
  const subs = new Set();
  const evSubs = new Set();

  function weekKey(d) {
    const x = new Date((d || new Date()).getTime());
    x.setHours(0, 0, 0, 0);
    x.setDate(x.getDate() + 3 - ((x.getDay() + 6) % 7));
    const w1 = new Date(x.getFullYear(), 0, 4);
    const n = 1 + Math.round(((x - w1) / 86400000 - 3 + ((w1.getDay() + 6) % 7)) / 7);
    return `${x.getFullYear()}-W${String(n).padStart(2, '0')}`;
  }
  function extras(raw) {
    const r = raw || {};
    const vals = {};
    CFG.metrics.forEach((m) => {
      const v = r.metrics && r.metrics.values ? Number(r.metrics.values[m.id]) : NaN;
      vals[m.id] = Number.isFinite(v) && v >= 0 ? v : m.value;
    });
    const hist = r.metrics && Array.isArray(r.metrics.history) ? r.metrics.history.filter((h) => h && h.date && h.values).slice(-60) : [{ date: CFG.metricsAsOf, values: Object.assign({}, vals) }];
    const wk = weekKey();
    const pub = r.publish && r.publish.week ? r.publish : { week: wk, counts: {}, history: [], goalHit: false };
    const counts = {};
    CFG.publish.forEach((p) => { const v = Number(pub.counts && pub.counts[p.id]); counts[p.id] = Number.isFinite(v) && v >= 0 ? v : 0; });
    const game = r.game || {};
    return {
      metrics: { asOf: (r.metrics && r.metrics.asOf) || CFG.metricsAsOf, values: vals, history: hist },
      publish: { week: pub.week, counts, history: Array.isArray(pub.history) ? pub.history.slice(-26) : [], goalHit: Boolean(pub.goalHit) },
      calls: Array.isArray(r.calls) ? r.calls.filter((c) => c && c.ticker).slice(0, 500) : [],
      routine: r.routine && typeof r.routine.date === 'string' && Array.isArray(r.routine.done)
        ? { date: r.routine.date, done: r.routine.done.filter((id) => CFG.routine.some((x) => x.id === id)), all: Boolean(r.routine.all) }
        : { date: '', done: [], all: false },
      game: {
        xp: Number.isFinite(game.xp) ? game.xp : 0,
        streak: Number.isFinite(game.streak) ? game.streak : 0,
        lastCheckin: typeof game.lastCheckin === 'string' ? game.lastCheckin : null,
        badges: Array.isArray(game.badges) ? game.badges.filter((b) => CFG.badges[b]) : []
      }
    };
  }
  function emitEvent(e) { evSubs.forEach((fn) => { try { fn(e); } catch (er) { console.warn(er); } }); }
  const levelOf = (xp) => Math.min(CFG.levels.length, Math.floor(xp / 100) + 1);
  function addXp(n) {
    const before = levelOf(state.game.xp);
    state.game.xp += n;
    const after = levelOf(state.game.xp);
    if (after > before) emitEvent({ type: 'level', level: after, name: CFG.levels[after - 1] });
  }
  function badge(id) {
    if (state.game.badges.includes(id)) return;
    state.game.badges.push(id);
    emitEvent({ type: 'badge', id, name: CFG.badges[id] });
  }
  function rollWeek() {
    const wk = weekKey();
    if (state.publish.week === wk) return;
    state.publish.history.push({ week: state.publish.week, counts: Object.assign({}, state.publish.counts) });
    state.publish.history = state.publish.history.slice(-26);
    state.publish.week = wk;
    CFG.publish.forEach((p) => { state.publish.counts[p.id] = 0; });
    state.publish.goalHit = false;
  }

  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const now = () => new Date().toISOString();
  function localDate(d) {
    const x = d || new Date();
    const p = (n) => String(n).padStart(2, '0');
    return `${x.getFullYear()}-${p(x.getMonth() + 1)}-${p(x.getDate())}`;
  }
  const deptIds = () => CFG.teams.map((d) => d.id);
  const OLD_DEPT = { channel: 'sns' };
  const agentOk = (id) => CFG.agents.some((a) => a.id === id && a.dept);

  function nextCode() {
    state.seq = (state.seq || 0) + 1;
    return 'T-' + String(state.seq).padStart(3, '0');
  }

  function makeTask(p, note) {
    const t = {
      id: uid(),
      code: nextCode(),
      text: String(p.text || '').trim().slice(0, MAX),
      dept: deptIds().includes(p.dept) ? p.dept : 'plan',
      agent: agentOk(p.agent) ? p.agent : null,
      priority: PRIORITIES.includes(p.priority) ? p.priority : '보통',
      autonomy: AUTONOMY.includes(p.autonomy) ? p.autonomy : '확인 후',
      due: /^\d{4}-\d{2}-\d{2}$/.test(p.due || '') ? p.due : null,
      col: COL_IDS.includes(p.col) ? p.col : 'todo',
      report: String(p.report || '').slice(0, MAX),
      memo: '',
      createdAt: p.createdAt || now(),
      updatedAt: now(),
      history: []
    };
    t.history.push({ at: t.createdAt, kind: 'create', text: note || '지시 생성' });
    if (t.report) t.history.push({ at: now(), kind: 'report', text: '보고 제출' });
    return t;
  }

  function seed() {
    const depts = {};
    CFG.teams.forEach((d) => { depts[d.id] = { status: STATUSES.includes(d.status) ? d.status : '대기' }; });
    state = Object.assign({ v: 2, seq: 0, updatedAt: null, depts, tasks: [], settings: { dayMode: 'auto' } }, extras(null));
    CFG.seedTasks().forEach((p) => state.tasks.push(makeTask(p, '기본 예시로 생성')));
    return state;
  }

  // 이전 운영판(v1)의 부서별 기록을 업무로 옮긴다
  function migrateV1(old) {
    if (!old || !old.depts) return 0;
    let n = 0;
    Object.keys(old.depts).forEach((oid) => {
      const o = old.depts[oid];
      const id = OLD_DEPT[oid] || oid;
      if (!state.depts[id] || !o) return;
      if (STATUSES.includes(o.status)) state.depts[id].status = o.status;
      (Array.isArray(o.log) ? o.log : []).slice().reverse().forEach((e) => {
        if (!e || typeof e.text !== 'string' || !e.text.trim()) return;
        const isReport = e.type === '보고';
        const t = makeTask({
          text: e.text, dept: id, createdAt: e.at,
          col: isReport ? 'review' : (e.done ? 'done' : 'todo'),
          report: isReport ? e.text : ''
        }, '이전 운영판 기록에서 옮김');
        state.tasks.push(t);
        n += 1;
      });
    });
    return n;
  }

  function normalize(raw) {
    const base = { v: 2, seq: 0, updatedAt: null, depts: {}, tasks: [], settings: { dayMode: 'auto' } };
    CFG.teams.forEach((d) => {
      const r = raw && raw.depts && raw.depts[d.id];
      base.depts[d.id] = { status: r && STATUSES.includes(r.status) ? r.status : (STATUSES.includes(d.status) ? d.status : '대기') };
    });
    base.seq = raw && Number.isFinite(raw.seq) ? raw.seq : 0;
    base.updatedAt = raw && typeof raw.updatedAt === 'string' ? raw.updatedAt : null;
    if (raw && raw.settings && ['auto', 'day', 'night'].includes(raw.settings.dayMode)) base.settings.dayMode = raw.settings.dayMode;
    const tasks = raw && Array.isArray(raw.tasks) ? raw.tasks : [];
    base.tasks = tasks.filter((t) => t && typeof t.text === 'string' && t.text.trim()).map((t) => ({
      id: String(t.id || uid()),
      code: typeof t.code === 'string' ? t.code : 'T-' + String(++base.seq).padStart(3, '0'),
      text: t.text.slice(0, MAX),
      dept: deptIds().includes(OLD_DEPT[t.dept] || t.dept) ? (OLD_DEPT[t.dept] || t.dept) : 'plan',
      agent: agentOk(t.agent) ? t.agent : null,
      priority: PRIORITIES.includes(t.priority) ? t.priority : '보통',
      autonomy: AUTONOMY.includes(t.autonomy) ? t.autonomy : '확인 후',
      due: /^\d{4}-\d{2}-\d{2}$/.test(t.due || '') ? t.due : null,
      col: COL_IDS.includes(t.col) ? t.col : 'todo',
      report: typeof t.report === 'string' ? t.report.slice(0, MAX) : '',
      memo: typeof t.memo === 'string' ? t.memo.slice(0, MAX) : '',
      createdAt: typeof t.createdAt === 'string' ? t.createdAt : now(),
      updatedAt: typeof t.updatedAt === 'string' ? t.updatedAt : now(),
      history: Array.isArray(t.history)
        ? t.history.filter((h) => h && typeof h.text === 'string').map((h) => ({ at: String(h.at || now()), kind: String(h.kind || 'edit'), text: h.text.slice(0, 500) }))
        : []
    }));
    return Object.assign(base, extras(raw));
  }

  async function persist() {
    state.updatedAt = now();
    try {
      await S.save(KEY, state);
    } catch (e) {
      U.toast(e.message || '저장하지 못했습니다', 'err', 4000);
    }
  }

  function emit() { subs.forEach((fn) => { try { fn(state); } catch (e) { console.warn(e); } }); }
  function commit(msg, type) {
    persist();
    emit();
    if (msg) U.toast(msg, type || 'ok');
  }

  const find = (id) => state.tasks.find((t) => t.id === id);
  function log(t, kind, text) {
    t.updatedAt = now();
    t.history.unshift({ at: t.updatedAt, kind, text });
    if (t.history.length > 40) t.history.length = 40;
  }

  const api = {
    COLS, PRIORITIES, AUTONOMY, STATUSES, localDate,

    async load() {
      let raw = null;
      try { raw = await S.load(KEY, null); } catch (e) { U.toast('저장된 기록을 불러오지 못했습니다', 'err', 4000); }
      if (raw && raw.v === 2) {
        state = normalize(raw);
      } else {
        seed();
        let old = null;
        try { old = await S.load(OLD_KEY, null); } catch (e) { old = null; }
        const n = migrateV1(old);
        await persist();
        if (n) setTimeout(() => U.toast(`이전 운영판 기록 ${n}건을 업무로 옮겼습니다`), 400);
      }
      emit();
      return state;
    },
    get: () => state,
    subscribe(fn) { subs.add(fn); return () => subs.delete(fn); },

    setStatus(dept, status) {
      if (!state.depts[dept] || !STATUSES.includes(status) || state.depts[dept].status === status) return;
      state.depts[dept].status = status;
      const name = (CFG.teams.find((d) => d.id === dept) || {}).name || dept;
      commit(`${name} 상태: ${status}`);
    },

    addTask(p) {
      const t = makeTask(p);
      if (!t.text) { U.toast('지시 내용을 입력하세요', 'warn'); return null; }
      state.tasks.unshift(t);
      addXp(CFG.xpRule.task);
      commit(p.silent ? '' : `${t.code} 지시 등록`);
      return t;
    },

    updateTask(id, patch) {
      const t = find(id);
      if (!t) return;
      const changes = [];
      if (patch.text != null && patch.text.trim() && patch.text !== t.text) { t.text = patch.text.trim().slice(0, MAX); changes.push('내용'); }
      if (patch.dept && deptIds().includes(patch.dept) && patch.dept !== t.dept) { t.dept = patch.dept; changes.push('부서'); if (t.agent && CFG.agents.find((a) => a.id === t.agent).dept !== t.dept) t.agent = null; }
      if (patch.agent !== undefined && (patch.agent === null || agentOk(patch.agent)) && patch.agent !== t.agent) { t.agent = patch.agent; changes.push('담당'); }
      if (patch.priority && PRIORITIES.includes(patch.priority) && patch.priority !== t.priority) { t.priority = patch.priority; changes.push('우선순위 ' + patch.priority); }
      if (patch.autonomy && AUTONOMY.includes(patch.autonomy) && patch.autonomy !== t.autonomy) { t.autonomy = patch.autonomy; changes.push('자율성 ' + patch.autonomy); }
      if (patch.due !== undefined) {
        const due = /^\d{4}-\d{2}-\d{2}$/.test(patch.due || '') ? patch.due : null;
        if (due !== t.due) { t.due = due; changes.push('마감 ' + (due || '없음')); }
      }
      if (!changes.length) return;
      log(t, 'edit', changes.join(', ') + ' 변경');
      commit('저장했습니다');
    },

    moveTask(id, col) {
      const t = find(id);
      if (!t || !COL_IDS.includes(col) || t.col === col) return;
      const from = COLS.find((c) => c.id === t.col).name;
      t.col = col;
      log(t, 'move', `${from} → ${COLS.find((c) => c.id === col).name}`);
      commit(`${t.code} → ${COLS.find((c) => c.id === col).name}`);
    },

    submitReport(id, text) {
      const t = find(id);
      const body = String(text || '').trim();
      if (!t) return;
      if (!body) { U.toast('보고 내용을 붙여 넣으세요', 'warn'); return; }
      t.report = body.slice(0, MAX);
      t.col = 'review';
      t.memo = '';
      log(t, 'report', '보고 제출, 결재 대기');
      addXp(CFG.xpRule.report);
      emitEvent({ type: 'report', task: t });
      commit(`${t.code} 보고 접수, 결재함으로`);
    },

    approve(id, memo) {
      const t = find(id);
      if (!t) return;
      t.col = 'done';
      t.memo = '';
      log(t, 'approve', '승인' + (memo ? ': ' + memo : ''));
      addXp(CFG.xpRule.approve);
      badge('first_approve');
      emitEvent({ type: 'approve', task: t });
      commit(`${t.code} 승인`);
    },

    reject(id, memo) {
      const t = find(id);
      const m = String(memo || '').trim();
      if (!t) return;
      if (!m) { U.toast('반려 사유(수정 요청)를 적어 주세요', 'warn'); return false; }
      t.col = 'doing';
      t.memo = m.slice(0, 1000);
      log(t, 'reject', '반려: ' + t.memo);
      commit(`${t.code} 반려, 진행 중으로`, 'warn');
      return true;
    },

    deleteTask(id) {
      const t = find(id);
      if (!t) return;
      state.tasks = state.tasks.filter((x) => x.id !== id);
      commit(`${t.code} 삭제`);
    },

    setDayMode(mode) {
      if (!['auto', 'day', 'night'].includes(mode)) return;
      state.settings.dayMode = mode;
      commit();
    },

    weekKey,
    levelOf,
    KEY,

    // 다른 기기에서 저장한 기록으로 바꾼다 (저장 시각은 그대로 둔다)
    applyRemote(raw) {
      if (!raw || raw.v !== 2) return false;
      state = normalize(raw);
      emit();
      return true;
    },

    routineToday() {
      const d = localDate();
      return state.routine.date === d ? state.routine.done : [];
    },
    toggleRoutine(id) {
      const item = CFG.routine.find((x) => x.id === id);
      if (!item) return;
      const d = localDate();
      if (state.routine.date !== d) state.routine = { date: d, done: [], all: false };
      const done = state.routine.done;
      const i = done.indexOf(id);
      if (i >= 0) { done.splice(i, 1); state.game.xp = Math.max(0, state.game.xp - CFG.xpRule.routine); }
      else { done.push(id); addXp(CFG.xpRule.routine); }
      if (done.length === CFG.routine.length && !state.routine.all) {
        state.routine.all = true;
        addXp(CFG.xpRule.routineAll);
        emitEvent({ type: 'routine' });
      }
      commit();
    },
    onEvent(fn) { evSubs.add(fn); return () => evSubs.delete(fn); },

    // 하루 첫 접속 = 출근 도장
    checkIn() {
      const d = localDate();
      const g = state.game;
      if (g.lastCheckin === d) return null;
      const y = localDate(new Date(Date.now() - 86400000));
      g.streak = g.lastCheckin === y ? g.streak + 1 : 1;
      g.lastCheckin = d;
      addXp(CFG.xpRule.checkin);
      if (g.streak >= 7) badge('streak7');
      rollWeek();
      commit();
      return g.streak;
    },

    publishAdd(kind, delta) {
      rollWeek();
      const p = CFG.publish.find((x) => x.id === kind);
      if (!p) return;
      const c = state.publish.counts;
      const next = Math.max(0, (c[kind] || 0) + delta);
      if (next === c[kind]) return;
      c[kind] = next;
      if (delta > 0) addXp(CFG.xpRule.publish);
      const done = CFG.publish.every((x) => (c[x.id] || 0) >= x.target);
      if (done && !state.publish.goalHit) {
        state.publish.goalHit = true;
        addXp(CFG.xpRule.weekGoal);
        badge('week_goal');
        emitEvent({ type: 'goal' });
      }
      commit(delta > 0 ? `${p.label} 발행 +1 (이번 주 ${next}/${p.target})` : `${p.label} 발행 -1`);
    },

    updateMetrics(values) {
      const v = state.metrics.values;
      let changed = 0;
      CFG.metrics.forEach((m) => {
        const n = Number(values[m.id]);
        if (Number.isFinite(n) && n >= 0 && n !== v[m.id]) { v[m.id] = Math.round(n); changed += 1; }
      });
      if (!changed) { U.toast('바뀐 수치가 없습니다', 'warn'); return; }
      const d = localDate();
      state.metrics.asOf = d;
      const hist = state.metrics.history;
      if (hist.length && hist[hist.length - 1].date === d) hist[hist.length - 1].values = Object.assign({}, v);
      else hist.push({ date: d, values: Object.assign({}, v) });
      state.metrics.history = hist.slice(-60);
      addXp(CFG.xpRule.metrics);
      if (v.yt_subs >= 100) badge('yt100');
      if (v.tg_subs >= 1000) badge('tg1000');
      commit(`채널 지표 ${changed}개 갱신`);
    },

    addCall(c) {
      const ticker = String(c.ticker || '').trim().toUpperCase().replace(/[^A-Z0-9:.\-]/g, '');
      if (!ticker) { U.toast('티커를 입력하세요', 'warn'); return null; }
      const date = /^\d{4}-\d{2}-\d{2}$/.test(c.date || '') ? c.date : localDate();
      const sym = ticker.split(':').pop();
      const same = state.calls.filter((x) => x.date === date && x.sym === sym).length;
      const num = (v) => (v === '' || v == null || !Number.isFinite(Number(v)) ? '' : Number(v));
      const call = {
        id: uid(),
        callId: `${c.channel === '카페' ? 'C' : 'B'}-${date.slice(2).replace(/-/g, '')}-${sym}-${same + 1}`,
        date, ticker, sym,
        channel: ['블로그', '카페', '유튜브', '인스타', '스레드', '텔레그램'].includes(c.channel) ? c.channel : '블로그',
        dir: c.dir === '하락' ? '하락' : '상승',
        mult: [1, 2, 3].includes(Number(c.mult)) ? Number(c.mult) : 1,
        target: num(c.target), stop: num(c.stop), period: num(c.period),
        conf: ['강', '보통', '약'].includes(c.conf) ? c.conf : '보통',
        note: String(c.note || '').slice(0, 80),
        exported: false,
        createdAt: now()
      };
      state.calls.unshift(call);
      addXp(CFG.xpRule.call);
      if (state.calls.length >= 5) badge('calls5');
      commit(`콜 기록: ${call.callId}`);
      return call;
    },

    removeCall(id) {
      state.calls = state.calls.filter((c) => c.id !== id);
      commit('콜 기록 삭제');
    },

    // 구글 시트 '콜장부' A~Q 열 순서 그대로(탭 구분)
    callsTsv(onlyNew) {
      const rows = state.calls.filter((c) => !onlyNew || !c.exported).slice().reverse();
      return rows.map((c) => [c.callId, c.date, c.channel, '', '', c.ticker, c.mult, c.dir, c.note, '', c.target, c.stop, c.period, c.conf, '', '', 'HQ 앱 기록'].join('\t')).join('\n');
    },
    markCallsExported() {
      state.calls.forEach((c) => { c.exported = true; });
      commit();
    },

    exportData() {
      return { app: 'leverage-hq', version: 2, exportedAt: now(), data: state };
    },

    importData(obj) {
      const data = obj && obj.data ? obj.data : obj;
      if (!data || typeof data !== 'object') return { ok: false, error: 'JSON이 아닙니다' };
      if (data.v === 2 && Array.isArray(data.tasks)) {
        state = normalize(data);
      } else if (data.depts) {
        seed();
        state.tasks = [];
        migrateV1(data);
      } else {
        return { ok: false, error: '레버가치 HQ 백업 파일이 아닙니다' };
      }
      commit(`업무 ${state.tasks.length}건을 가져왔습니다`);
      return { ok: true };
    },

    reset() {
      seed();
      commit('초기화했습니다', 'warn');
    }
  };

  window.LHQStore = api;
})();
