/**
 * 레버가치 HQ — Google Sheets 저장 엔드포인트 (2차 연동용 예시, 지금은 쓰지 않아도 됩니다)
 *
 * 설치 순서
 *  1) 구글 시트 '레버가치 콜장부 v0' 열기 → 확장 프로그램 → Apps Script
 *  2) 이 파일 내용을 Code.gs에 붙여넣고 저장
 *  3) 프로젝트 설정(톱니바퀴) → 스크립트 속성 → HQ_TOKEN 추가, 값은 길고 임의의 문자열
 *  4) 배포 → 새 배포 → 유형: 웹 앱 / 실행 사용자: 나 / 액세스 권한: 모든 사용자 → 배포
 *  5) 발급된 https://script.google.com/macros/s/.../exec 주소를 앱에 연결
 *     (주소와 토큰은 깃허브 코드에 적지 말 것)
 *
 * 호출 형식
 *  GET  ?action=load&key=lhq.hq.v1&token=...   → { ok:true, value:{...} }
 *  GET  ?action=scorecard&token=...             → { ok:true, value:{ 채점완료:160, 적중:..., ... } }
 *  POST (text/plain) {"action":"save","key":"lhq.hq.v1","value":{...},"token":"..."} → { ok:true }
 */

const STORE_SHEET = '운영판';
const KPI_SHEET = 'KPI';
const KPI_SCORE_RANGE = 'P12:Q23'; // 콜 성적(자동) 블록

function doGet(e) {
  const p = (e && e.parameter) || {};
  if (!checkToken_(p.token)) return json_({ ok: false, error: 'unauthorized' });
  if (p.action === 'ping') return json_({ ok: true, sheet: SpreadsheetApp.getActive().getName() });
  if (p.action === 'load') return json_({ ok: true, value: readKey_(p.key) });
  if (p.action === 'scorecard') return json_({ ok: true, value: readScorecard_() });
  return json_({ ok: false, error: 'unknown action' });
}

function doPost(e) {
  let body;
  try {
    body = JSON.parse(e.postData.contents);
  } catch (err) {
    return json_({ ok: false, error: 'bad json' });
  }
  if (!checkToken_(body.token)) return json_({ ok: false, error: 'unauthorized' });
  if (body.action === 'save') {
    if (!body.key) return json_({ ok: false, error: 'key required' });
    writeKey_(body.key, body.value);
    return json_({ ok: true });
  }
  return json_({ ok: false, error: 'unknown action' });
}

function checkToken_(token) {
  const want = PropertiesService.getScriptProperties().getProperty('HQ_TOKEN');
  return Boolean(want) && token === want;
}

function storeSheet_() {
  const ss = SpreadsheetApp.getActive();
  let sh = ss.getSheetByName(STORE_SHEET);
  if (!sh) {
    sh = ss.insertSheet(STORE_SHEET);
    sh.appendRow(['key', 'json', 'updatedAt']);
  }
  return sh;
}

function readKey_(key) {
  const rows = storeSheet_().getDataRange().getValues();
  for (let i = 1; i < rows.length; i++) {
    if (rows[i][0] === key) return JSON.parse(rows[i][1]);
  }
  return null;
}

function writeKey_(key, value) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const sh = storeSheet_();
    const rows = sh.getDataRange().getValues();
    const json = JSON.stringify(value);
    if (json.length > 49000) throw new Error('셀 용량(5만 자) 초과: key를 나눠 저장하세요');
    for (let i = 1; i < rows.length; i++) {
      if (rows[i][0] === key) {
        sh.getRange(i + 1, 2, 1, 2).setValues([[json, new Date()]]);
        return;
      }
    }
    sh.appendRow([key, json, new Date()]);
  } finally {
    lock.releaseLock();
  }
}

function readScorecard_() {
  const sh = SpreadsheetApp.getActive().getSheetByName(KPI_SHEET);
  if (!sh) return null;
  const out = {};
  sh.getRange(KPI_SCORE_RANGE).getValues().forEach(function (r) {
    if (r[0]) out[r[0]] = r[1];
  });
  return out;
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
