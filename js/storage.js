/*
 * 저장소 어댑터
 * ------------------------------------------------------------
 * 화면 코드는 LHQStorage.load(key, 기본값) / LHQStorage.save(key, 값) 두 개만 씁니다.
 *
 * [기본] LocalStorageAdapter: 지금 쓰는 브라우저 안에만 저장. 막히면 이번 세션 동안 메모리에 보관.
 * [연결 시] 이 기기 + Google Sheets 하이브리드 (설정 → 구글 시트 동기화)
 *
 *   Apps Script 웹 앱 (apps-script/Code.gs)
 *     GET  ?action=ping&token=…                → { ok, sheet }
 *     GET  ?action=load&key=lhq.hq.v3&token=…  → { ok, value }       운영판 탭(전체 기록 JSON)
 *     GET  ?action=feed&token=…                → { ok, pipeline, runs, escalations, metrics, control } (피클맨 스케줄러가 쓴 값)
 *     POST (text/plain) {"action":"save","key":…,"value":…,"token":…} → { ok }
 *          저장할 때 Apps Script가 pipeline · runs · escalations · metrics · control 탭도 같이 갱신합니다.
 *
 *   주의: 엔드포인트 URL과 토큰은 코드에 적지 않습니다. 설정 화면에서 입력해 그 기기에만 보관합니다.
 *         POST를 text/plain으로 보내는 것은 브라우저 CORS 사전 요청을 피하기 위해서입니다.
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

  // Google Sheets 어댑터 (하이브리드 어댑터 안에서 쓴다)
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
      },
      // pipeline 탭과 sns 탭 (피클맨 등 다른 곳에서 고친 값)
      async feed() {
        const res = await fetch(endpoint + '?action=feed&token=' + encodeURIComponent(token));
        if (!res.ok) throw new Error('시트 읽기 실패 (HTTP ' + res.status + ')');
        const json = await res.json();
        if (!json.ok) throw new Error('시트 읽기 실패: ' + (json.error || '알 수 없음'));
        return { pipeline: json.pipeline || json.rows || [], runs: json.runs || [], escalations: json.escalations || [], metrics: json.metrics || [], control: json.control || [] };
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
      async feed() {
        const f = await withTimeout(remote.feed(), 8000);
        say('ok');
        return f;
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
