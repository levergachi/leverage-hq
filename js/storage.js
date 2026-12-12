/*
 * 저장소 어댑터
 * ------------------------------------------------------------
 * 화면 코드는 LHQStorage.load(key, 기본값) / LHQStorage.save(key, 값) 두 개만 씁니다.
 * 그래서 저장 위치를 바꿀 때는 이 파일과 app.js 한 줄만 고치면 됩니다.
 *
 * [1차] LocalStorageAdapter (기본값)
 *   - 지금 쓰는 브라우저 안에만 저장됩니다. 폰과 PC는 서로 공유되지 않습니다.
 *   - 사생활 보호 모드 등으로 저장이 막히면 이번 세션 동안만 메모리에 보관합니다.
 *
 * [2차] Google Sheets 연동 (준비만 해 둠, 기본값은 꺼져 있음)
 *   구글 시트 '레버가치 콜장부 v0'의 탭 구조
 *     - 콜장부  : A~Q 입력(call_id, 게시일, 채널, URL, 글제목, 티커, 배수, 방향, 근거요약, 원문인용,
 *                 목표가, 손절가, 기간일, 확신도, 벤치마크, 제외사유, 비고) / R~AI 자동 계산
 *     - 콘텐츠  : content_id, 제목, 형식, 채널, 단계, 담당, 마감일, 업로드일, URL, 연결 call_id, 숫자검증, 비고, 지연일
 *     - KPI     : A~M 주간 채널 지표 / P~Q 설정값과 콜 성적 집계(P12:Q23)
 *     - 팩트시트: fact_id, 티커, 항목, 수치, 단위, 기준일, 출처URL, 확인자, 사용 콘텐츠  (새로 추가할 탭)
 *     - 운영판  : key, json, updatedAt  (Apps Script가 처음 저장할 때 자동 생성)
 *
 *   Apps Script 웹앱 엔드포인트 (apps-script/Code.gs 참고)
 *     GET  {엔드포인트}?action=load&key=lhq.hq.v1&token=...   → { ok:true, value:{...} }
 *     GET  {엔드포인트}?action=scorecard&token=...             → { ok:true, value:{ 채점완료: 160, ... } }
 *     POST {엔드포인트}  body(text/plain): {"action":"save","key":"lhq.hq.v1","value":{...},"token":"..."}
 *       → { ok:true }
 *     예) https://script.google.com/macros/s/AKfycb.../exec
 *
 *   주의
 *     - 엔드포인트 URL과 토큰을 이 코드에 직접 적어 깃허브에 올리지 마세요(공개 저장소면 누구나 봅니다).
 *       토큰은 브라우저에서 한 번 입력해 그 기기에만 보관하는 방식으로 붙일 예정입니다.
 *     - POST를 text/plain으로 보내는 것은 브라우저의 CORS 사전 요청을 피하기 위해서입니다.
 *     - 시트 셀 하나는 5만 자까지라, 기록이 아주 많아지면 부서별 key로 나눠 저장해야 합니다.
 */
(function () {
  'use strict';

  const memory = {};

  const LocalStorageAdapter = {
    id: 'local',
    label: '이 브라우저 (localStorage)',
    async load(key, fallback) {
      try {
        const raw = window.localStorage.getItem(key);
        if (raw == null) return key in memory ? memory[key] : fallback;
        return JSON.parse(raw);
      } catch (e) {
        return key in memory ? memory[key] : fallback;
      }
    },
    async save(key, value) {
      memory[key] = value;
      try {
        window.localStorage.setItem(key, JSON.stringify(value));
      } catch (e) {
        throw new Error('브라우저 저장소를 쓸 수 없어 이번 세션에만 보관됩니다');
      }
    }
  };

  // Google Sheets 어댑터 (아직 사용하지 않음). 사용 예는 app.js 하단 주석 참고.
  function createSheetsAdapter({ endpoint, token }) {
    if (!endpoint || !token) throw new Error('엔드포인트와 토큰이 필요합니다');
    return {
      id: 'sheets',
      label: 'Google Sheets',
      async load(key, fallback) {
        const url = endpoint + '?action=load&key=' + encodeURIComponent(key) + '&token=' + encodeURIComponent(token);
        const res = await fetch(url);
        if (!res.ok) throw new Error('시트 불러오기 실패 (HTTP ' + res.status + ')');
        const json = await res.json();
        if (!json.ok) throw new Error('시트 불러오기 실패: ' + (json.error || '알 수 없음'));
        return json.value == null ? fallback : json.value;
      },
      async save(key, value) {
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify({ action: 'save', key, value, token })
        });
        if (!res.ok) throw new Error('시트 저장 실패 (HTTP ' + res.status + ')');
        const json = await res.json();
        if (!json.ok) throw new Error('시트 저장 실패: ' + (json.error || '알 수 없음'));
      }
    };
  }

  function withTimeout(promise, ms) {
    return Promise.race([promise, new Promise((_, rej) => setTimeout(() => rej(new Error('응답 시간 초과')), ms))]);
  }

  // 연결 테스트: Apps Script가 응답하고 토큰이 맞는지 확인
  async function ping({ endpoint, token }) {
    const url = endpoint + '?action=ping&token=' + encodeURIComponent(token);
    const res = await withTimeout(fetch(url), 10000);
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const json = await res.json();
    if (!json.ok) throw new Error(json.error === 'unauthorized' ? '토큰이 맞지 않습니다' : (json.error || '응답 오류'));
    return json;
  }

  /*
   * 이 기기(localStorage)에 먼저 저장하고, 1.2초 모아서 시트에도 저장한다.
   * 불러올 때는 시트와 이 기기 중 updatedAt이 더 최근인 쪽을 쓴다(마지막 저장 우선).
   * 시트에 닿지 않으면 이 기기 기록으로 계속 동작하고, 다음 저장 때 다시 보낸다.
   */
  function createHybridAdapter(local, remote, onStatus) {
    let timer = null;
    let pending = null;
    const say = (state, msg) => { if (onStatus) onStatus(state, msg || ''); };
    const newer = (a, b) => String((a && a.updatedAt) || '') > String((b && b.updatedAt) || '');
    async function flush() {
      if (!pending) return;
      const job = pending;
      pending = null;
      try {
        say('saving');
        await withTimeout(remote.save(job.key, job.value), 12000);
        say('ok');
      } catch (e) {
        if (!pending) pending = job;
        say('error', e.message);
      }
    }
    window.addEventListener('online', () => { flush(); });
    return {
      id: 'hybrid',
      label: 'Google Sheets 동기화 + 이 기기',
      async load(key, fallback) {
        const loc = await local.load(key, null);
        try {
          const rem = await withTimeout(remote.load(key, null), 8000);
          say('ok');
          // 처음 연결한 기기는 시트 기록을 기준으로 맞춘다 (새 기기의 빈 기록이 시트를 덮어쓰지 않게)
          let first = false;
          try { first = localStorage.getItem('lhq.sheets.first') === '1'; localStorage.removeItem('lhq.sheets.first'); } catch (e) { first = false; }
          if (rem && first) { await local.save(key, rem); return rem; }
          if (rem && (!loc || newer(rem, loc))) { await local.save(key, rem); return rem; }
          if (loc && (!rem || newer(loc, rem))) { pending = { key, value: loc }; clearTimeout(timer); timer = setTimeout(flush, 500); }
          return loc == null ? fallback : loc;
        } catch (e) {
          say('offline', e.message);
          return loc == null ? fallback : loc;
        }
      },
      async save(key, value) {
        await local.save(key, value);
        pending = { key, value };
        clearTimeout(timer);
        timer = setTimeout(flush, 1200);
      },
      async pull(key) {
        const rem = await withTimeout(remote.load(key, null), 8000);
        say('ok');
        return rem;
      },
      flush
    };
  }

  let current = LocalStorageAdapter;

  window.LHQStorage = {
    LocalStorageAdapter,
    createSheetsAdapter,
    createHybridAdapter,
    ping,
    current: () => current,
    use(adapter) { current = adapter; },
    label() { return current.label; },
    load(key, fallback) { return current.load(key, fallback); },
    save(key, value) { return current.save(key, value); }
  };
})();
