/**
 * 레버가치 HQ v3.0.0 — 오토파일럿 사옥 ↔ Google Sheets 연동 엔드포인트
 *
 * 설치
 *  1) 기록용 구글 시트 → 확장 프로그램 → Apps Script → 이 파일을 Code.gs에 통째로 붙여넣고 저장
 *  2) 프로젝트 설정 → 스크립트 속성 → HQ_TOKEN (8자 이상 긴 문자열)
 *  3) 배포 → 새 배포 → 웹 앱 · 실행 사용자 "나" · 액세스 "모든 사용자" → URL(/exec) 복사
 *  4) 앱 설정 → 구글 시트 연동 → URL·토큰 입력 → 연결하기
 *  코드를 고친 뒤에는 "배포 관리 → 편집 → 새 버전"으로 다시 배포해야 반영됩니다.
 *
 * 탭 (처음 저장할 때 자동 생성, 시각 칸은 글자 칸)
 *  운영판      key | json | updatedAt                                   앱 전체 기록. 손대지 마세요.
 *  pipeline    item_id | title | topic | format | origin | parent | stage | status | owner | last_update | note | crosscheck | teamlead_ok | link | views | likes | comments | saves | score | due
 *  runs        run_id | at | trigger | stage | actor | result | summary | item_id | link | metric
 *  escalations esc_id | at | kind | title | why | options | recommend | due | item_id | status | choice | decided_at | last_update
 *  metrics     date | yt_subs | yt_views28 | ig_followers | blog_neighbors | cafe_avg | tg_subs | updated
 *  control     key | value | updated        (autopilot, interval_min, auto_publish, drop_pct, low_score, delay_hours, risk_words)
 *
 * 피클맨 스케줄러가 쓰는 법 (실행할 때마다)
 *  - control 탭 autopilot 값이 off면 새 기획·제작·발행을 하지 않는다.
 *  - 실행할 때마다 runs 탭에 한 줄 추가: run_id(겹치지 않게, 예: R-20261212-2130-01), at(2026-12-12 21:30),
 *      trigger(정기 스캔·정기 실행·반응 급등·성장 엔진·실패 재시도·자체 개선·정책 점검), stage(스캔·기획·제작·검증·발행·학습),
 *      actor(직원 이름), result(성공·실패·보류·건너뜀), summary, item_id, link(산출물), metric(예: 조회 4,200)
 *  - 콘텐츠 건은 pipeline 탭: 고친 행의 last_update를 지금 시각으로. stage는 기획·제작·검증·발행·학습,
 *      status는 진행·대기·멈춤·실패·완료·중단, crosscheck "GPT 지적: 내용 | 클로드 확인: 내용", teamlead_ok "뮤즈 OK | 피클맨 OK",
 *      성과는 views·likes·comments·saves (score를 넣으면 그 값을 반응 점수로 씀)
 *  - 대표 결정이 필요하면 escalations 탭에 한 줄 추가: esc_id(예: E-P001), kind(발행 실패·일정 지연·성과 급락·정책 위험·대표 결정),
 *      title, why, options("다시 발행 | 건너뛰기"), recommend(1부터), due, item_id, status "대기", last_update
 *  - 대표가 앱에서 OK·보류를 누르면 같은 행의 status(OK·보류), choice(고른 선택지), decided_at이 채워진다.
 *      스케줄러는 그걸 읽고 실행한 뒤 status를 "완료"로 바꾼다(last_update도 지금 시각으로).
 *  - 텔레그램 알림: 새 결정 행을 만들 때 신호봇으로 https://levergachi.github.io/leverage-hq/#esc/{esc_id} 링크를 보내면
 *      대표가 누르는 순간 그 결정 카드가 열린다.
 *
 * 호출
 *  GET  ?action=ping&token=…                 → { ok, sheet }
 *  GET  ?action=load&key=lhq.hq.v4&token=…   → { ok, value }
 *  GET  ?action=feed&token=…                 → { ok, pipeline, runs, escalations, metrics, control }
 *  POST (text/plain) {"action":"save","key":"lhq.hq.v4","value":{...},"token":"…"} → { ok }
 */

const T = {
  store: ['운영판', ['key', 'json', 'updatedAt']],
  pipeline: ['pipeline', ['item_id', 'title', 'topic', 'format', 'origin', 'parent', 'stage', 'status', 'owner', 'last_update', 'note', 'crosscheck', 'teamlead_ok', 'link', 'views', 'likes', 'comments', 'saves', 'score', 'due']],
  runs: ['runs', ['run_id', 'at', 'trigger', 'stage', 'actor', 'result', 'summary', 'item_id', 'link', 'metric']],
  escalations: ['escalations', ['esc_id', 'at', 'kind', 'title', 'why', 'options', 'recommend', 'due', 'item_id', 'status', 'choice', 'decided_at', 'last_update']],
  metrics: ['metrics', ['date', 'yt_subs', 'yt_views28', 'ig_followers', 'blog_neighbors', 'cafe_avg', 'tg_subs', 'updated']],
  control: ['control', ['key', 'value', 'updated']]
};
const TIME_COLS = ['last_update', 'at', 'updated', 'due', 'decided_at', 'updatedAt', 'date'];
const NAMES = { ceo: '레가', sec: '레비', muse: '뮤즈', gpt: 'GPT', pickle: '피클맨', typecast: '타입캐스트', eleven: '일레븐랩스', claude: '클로드', bot: '신호봇', gemini: '제미나이', ant: '개미시티', blog: '블로그', yt: '유튜브', ig: '인스타' };
const STAGE = { scan: '스캔', plan: '기획', make: '제작', check: '검증', publish: '발행', learn: '학습' };
const FORMAT = { long: '롱폼', short: '쇼츠', reels: '릴스', blog: '블로그', card: '카드뉴스' };
const ORIGIN = { auto: '자율', boost: '성장 엔진', ceo: '대표 지시', sheet: '시트' };
const STATUS = { work: '진행', wait: '대기', stuck: '멈춤', failed: '실패', done: '완료', dropped: '중단' };
const ESC_KIND = { fail: '발행 실패', delay: '일정 지연', drop: '성과 급락', risk: '정책 위험', decide: '대표 결정', stall: '자동 가동 멈춤' };
const ESC_STATUS = { open: '대기', ok: 'OK', hold: '보류', closed: '완료' };
const CH = ['yt_subs', 'yt_views28', 'ig_followers', 'blog_neighbors', 'cafe_avg', 'tg_subs'];

function doGet(e) {
  const p = (e && e.parameter) || {};
  if (!checkToken_(p.token)) return json_({ ok: false, error: 'unauthorized' });
  if (p.action === 'ping') return json_({ ok: true, sheet: SpreadsheetApp.getActive().getName() });
  if (p.action === 'load') return json_({ ok: true, value: readKey_(p.key) });
  if (p.action === 'feed') {
    return json_({ ok: true, pipeline: readTable_('pipeline'), runs: readTable_('runs').slice(-300), escalations: readTable_('escalations'), metrics: readTable_('metrics').slice(-90), control: readTable_('control') });
  }
  return json_({ ok: false, error: 'unknown action' });
}

function doPost(e) {
  let body;
  try { body = JSON.parse(e.postData.contents); } catch (err) { return json_({ ok: false, error: 'bad json' }); }
  if (!checkToken_(body.token)) return json_({ ok: false, error: 'unauthorized' });
  if (body.action !== 'save' || !body.key) return json_({ ok: false, error: 'unknown action' });
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    writeKey_(body.key, body.value);
    const v = body.value;
    if (v && v.v === 4) { mirrorPipeline_(v); mirrorRuns_(v); mirrorEscalations_(v); mirrorMetrics_(v); mirrorControl_(v); }
  } finally { lock.releaseLock(); }
  return json_({ ok: true });
}

function checkToken_(token) {
  const want = PropertiesService.getScriptProperties().getProperty('HQ_TOKEN');
  return Boolean(want) && token === want;
}

/* ---------- 탭 도우미 ---------- */
function sheet_(id) {
  const name = T[id][0];
  const head = T[id][1];
  const ss = SpreadsheetApp.getActive();
  let sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    sh.appendRow(head);
    sh.setFrozenRows(1);
    head.forEach(function (h, i) { if (TIME_COLS.indexOf(h) >= 0) sh.getRange(1, i + 1, sh.getMaxRows(), 1).setNumberFormat('@'); });
  }
  return sh;
}
function iso_(v) {
  if (v instanceof Date) return v.toISOString();
  const s = String(v || '').trim();
  if (!s) return '';
  const d = new Date(s.length === 16 ? s.replace(' ', 'T') : s);
  return isNaN(d.getTime()) ? '' : d.toISOString();
}
function readTable_(id) {
  const head = T[id][1];
  const values = sheet_(id).getDataRange().getValues();
  const top = values[0].map(String);
  return values.slice(1).filter(function (r) { return r.join('') !== ''; }).map(function (r) {
    const o = {};
    head.forEach(function (h) {
      const i = top.indexOf(h);
      let v = i < 0 ? '' : r[i];
      if (v instanceof Date) v = (h === 'date' || h === 'due') ? Utilities.formatDate(v, Session.getScriptTimeZone(), 'yyyy-MM-dd') : v.toISOString();
      else if (h !== 'date' && h !== 'due' && TIME_COLS.indexOf(h) >= 0) v = iso_(v);
      o[h] = v;
    });
    return o;
  });
}
function indexBy_(id, keyCol, timeCol) {
  const values = sheet_(id).getDataRange().getValues();
  const top = values[0].map(String);
  const k = top.indexOf(keyCol);
  const t = top.indexOf(timeCol);
  const map = {};
  for (let i = 1; i < values.length; i++) if (values[i][k] !== '') map[String(values[i][k])] = { row: i + 1, at: t >= 0 ? iso_(values[i][t]) : '' };
  return map;
}
function put_(id, map, key, row) {
  const sh = sheet_(id);
  const r = map[key];
  if (r) sh.getRange(r.row, 1, 1, row.length).setValues([row]);
  else { sh.appendRow(row); map[key] = { row: sh.getLastRow(), at: '' }; }
}
function names_(ids) { return (ids || []).map(function (x) { return NAMES[x] || x; }).join(', '); }

/* ---------- 운영판 ---------- */
function readKey_(key) {
  const rows = sheet_('store').getDataRange().getValues();
  for (let i = 1; i < rows.length; i++) if (rows[i][0] === key) return JSON.parse(rows[i][1]);
  return null;
}
function writeKey_(key, value) {
  const sh = sheet_('store');
  const rows = sh.getDataRange().getValues();
  const json = JSON.stringify(value);
  if (json.length > 49000) throw new Error('셀 용량(5만 자) 초과: 오래된 기록을 정리하세요');
  for (let i = 1; i < rows.length; i++) if (rows[i][0] === key) { sh.getRange(i + 1, 2, 1, 2).setValues([[json, new Date().toISOString()]]); return; }
  sh.appendRow([key, json, new Date().toISOString()]);
}

/* ---------- 앱 → 시트 (시트에서 고친 뒤 앱이 아직 못 받은 행은 건드리지 않는다) ---------- */
function mirrorPipeline_(s) {
  const map = indexBy_('pipeline', 'item_id', 'last_update');
  (s.items || []).forEach(function (it) {
    const now = map[it.code];
    if (now && now.at && now.at > it.updatedAt && now.at !== it.sheetAt) return;
    const p = it.perf || {};
    put_('pipeline', map, it.code, [
      it.code, it.title, it.topic, FORMAT[it.format] || it.format, ORIGIN[it.origin] || it.origin, it.parent || '', STAGE[it.stage] || it.stage, STATUS[it.status] || it.status,
      names_(it.owners), it.updatedAt, it.stuck ? it.stuck.reason : (it.note || ''),
      (it.checks || []).map(function (c) { return (NAMES[c.by] || c.by) + ' ' + c.kind + ': ' + c.text; }).join(' | '),
      (it.leads || []).map(function (l) { return (NAMES[l.by] || l.by) + ' OK'; }).join(' | '),
      it.link || '', p.views || '', p.likes || '', p.comments || '', p.saves || '', p.score == null ? '' : p.score, it.due || ''
    ]);
  });
  const removed = {};
  (s.removed || []).forEach(function (c) { removed[c] = true; });
  (s.items || []).forEach(function (x) { delete removed[x.code]; });
  const sh = sheet_('pipeline');
  const rows = sh.getDataRange().getValues();
  for (let i = rows.length - 1; i >= 1; i--) if (removed[rows[i][0]]) sh.deleteRow(i + 1);
}
function mirrorRuns_(s) {
  const map = indexBy_('runs', 'run_id', 'at');
  (s.runs || []).slice().reverse().forEach(function (r) {
    if (r.src === 'sheet' || r.sample || r.demo || map[r.id]) return;
    put_('runs', map, r.id, [r.id, r.at, r.trigger, STAGE[r.stage] || r.stage, NAMES[r.actor] || r.actor, r.result, r.summary, r.item || '', r.link || '', r.metric || '']);
  });
}
function mirrorEscalations_(s) {
  const map = indexBy_('escalations', 'esc_id', 'last_update');
  (s.escalations || []).forEach(function (e) {
    if (e.sample || e.demo) return;
    const now = map[e.id];
    if (now && now.at && now.at > e.updatedAt && now.at !== e.sheetAt) return;
    put_('escalations', map, e.id, [
      e.id, e.at, ESC_KIND[e.kind] || e.kind, e.title, e.why, (e.options || []).map(function (o) { return o.label; }).join(' | '), (e.recommend || 0) + 1, e.due || '', e.item || '',
      ESC_STATUS[e.status] || e.status, e.choice == null || !e.options[e.choice] ? '' : e.options[e.choice].label, e.decidedAt || '', e.updatedAt
    ]);
  });
}
function mirrorMetrics_(s) {
  const m = s.metrics || {};
  const seen = m.sheetAt || {};
  const map = indexBy_('metrics', 'date', 'updated');
  const hist = (m.history || []).filter(function (h) { return !h.base; });
  hist.forEach(function (h, i) {
    const now = map[h.date];
    if (now && now.at && now.at > m.updatedAt && now.at !== seen[h.date]) return;
    if (now && i < hist.length - 1) return; // 지난 날짜는 한 번만 쓴다
    put_('metrics', map, h.date, [h.date].concat(CH.map(function (c) { return h.values[c]; })).concat([m.updatedAt]));
  });
}
function mirrorControl_(s) {
  const c = s.control || {};
  const p = c.policy || {};
  const map = indexBy_('control', 'key', 'updated');
  [
    ['autopilot', c.autopilot ? 'on' : 'off'], ['interval_min', p.intervalMin], ['auto_publish', (p.autoPublish || []).map(function (f) { return FORMAT[f] || f; }).join(', ')],
    ['drop_pct', p.dropPct], ['low_score', p.lowScore], ['delay_hours', p.delayHours], ['risk_words', (p.riskWords || []).join(', ')]
  ].forEach(function (r) {
    const now = map[r[0]];
    if (now && now.at && now.at > c.updatedAt && now.at !== c.sheetAt) return;
    put_('control', map, r[0], [r[0], r[1], c.updatedAt]);
  });
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
