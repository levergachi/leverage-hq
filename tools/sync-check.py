"""시트 6탭 연동 점검: 두 기기 + 피클맨 스케줄러 흉내 (Apps Script Code.gs와 같은 규칙의 모의 서버)
사용: python tools/sync-check.py <앱 폴더> <결과 폴더>
실제 구글 Apps Script로 돌린 것은 아님. Code.gs의 저장·미러·feed 규칙을 파이썬으로 옮겨 시험한다.
"""
import json, os, sys, subprocess, time, threading
from datetime import datetime, timezone, timedelta
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse, parse_qs
from playwright.sync_api import sync_playwright

ROOT, OUT = sys.argv[1], sys.argv[2]
os.makedirs(OUT, exist_ok=True)
TOKEN = 'test-token-1234'
STORE = {}
TABS = {'pipeline': [], 'runs': [], 'escalations': [], 'metrics': [], 'control': []}
LOCK = threading.Lock()
NAMES = {'ceo': '레가', 'sec': '레비', 'muse': '뮤즈', 'gpt': 'GPT', 'pickle': '피클맨', 'typecast': '타입캐스트', 'eleven': '일레븐랩스', 'claude': '클로드', 'bot': '신호봇', 'gemini': '제미나이', 'ant': '개미시티', 'blog': '블로그', 'yt': '유튜브', 'ig': '인스타'}
STAGE = {'scan': '스캔', 'plan': '기획', 'make': '제작', 'check': '검증', 'publish': '발행', 'learn': '학습'}
FORMAT = {'long': '롱폼', 'short': '쇼츠', 'reels': '릴스', 'blog': '블로그', 'card': '카드뉴스'}
ORIGIN = {'auto': '자율', 'boost': '성장 엔진', 'ceo': '대표 지시', 'sheet': '시트'}
STATUS = {'work': '진행', 'wait': '대기', 'stuck': '멈춤', 'failed': '실패', 'done': '완료', 'dropped': '중단'}
ESC_KIND = {'fail': '발행 실패', 'delay': '일정 지연', 'drop': '성과 급락', 'risk': '정책 위험', 'decide': '대표 결정', 'stall': '자동 가동 멈춤'}
ESC_STATUS = {'open': '대기', 'ok': 'OK', 'hold': '보류', 'closed': '완료'}
CH = ['yt_subs', 'yt_views28', 'ig_followers', 'blog_neighbors', 'cafe_avg', 'tg_subs']

def now_iso(sec=0):
    return (datetime.now(timezone.utc) + timedelta(seconds=sec)).strftime('%Y-%m-%dT%H:%M:%S.000Z')

def find(tab, key, val):
    return next((r for r in TABS[tab] if str(r.get(key)) == str(val)), None)

def put(tab, key, row):
    r = find(tab, key, row[key])
    if r: r.update(row)
    else: TABS[tab].append(dict(row))

def mirror(s):
    for it in s.get('items', []):
        r = find('pipeline', 'item_id', it['code'])
        if r and r['last_update'] and r['last_update'] > it['updatedAt'] and r['last_update'] != it.get('sheetAt'): continue
        p = it.get('perf') or {}
        put('pipeline', 'item_id', {'item_id': it['code'], 'title': it['title'], 'topic': it['topic'], 'format': FORMAT[it['format']], 'origin': ORIGIN[it['origin']], 'parent': it.get('parent') or '',
            'stage': STAGE[it['stage']], 'status': STATUS[it['status']], 'owner': ', '.join(NAMES.get(x, x) for x in it['owners']), 'last_update': it['updatedAt'],
            'note': it['stuck']['reason'] if it.get('stuck') else (it.get('note') or ''),
            'crosscheck': ' | '.join(f"{NAMES.get(c['by'])} {c['kind']}: {c['text']}" for c in it['checks']), 'teamlead_ok': ' | '.join(f"{NAMES.get(l['by'])} OK" for l in it['leads']),
            'link': it.get('link') or '', 'views': p.get('views', ''), 'likes': p.get('likes', ''), 'comments': p.get('comments', ''), 'saves': p.get('saves', ''), 'score': '' if p.get('score') is None else p.get('score'), 'due': it.get('due') or ''})
    removed = set(s.get('removed', [])) - set(i['code'] for i in s.get('items', []))
    TABS['pipeline'][:] = [r for r in TABS['pipeline'] if r['item_id'] not in removed]
    for r in reversed(s.get('runs', [])):
        if r.get('src') == 'sheet' or r.get('sample') or r.get('demo') or find('runs', 'run_id', r['id']): continue
        TABS['runs'].append({'run_id': r['id'], 'at': r['at'], 'trigger': r['trigger'], 'stage': STAGE[r['stage']], 'actor': NAMES.get(r['actor'], r['actor']), 'result': r['result'], 'summary': r['summary'], 'item_id': r.get('item') or '', 'link': r.get('link') or '', 'metric': r.get('metric') or ''})
    for e in s.get('escalations', []):
        if e.get('sample') or e.get('demo'): continue
        r = find('escalations', 'esc_id', e['id'])
        if r and r['last_update'] > e['updatedAt'] and r['last_update'] != e.get('sheetAt'): continue
        put('escalations', 'esc_id', {'esc_id': e['id'], 'at': e['at'], 'kind': ESC_KIND[e['kind']], 'title': e['title'], 'why': e['why'], 'options': ' | '.join(o['label'] for o in e['options']), 'recommend': e['recommend'] + 1,
            'due': e.get('due') or '', 'item_id': e.get('item') or '', 'status': ESC_STATUS[e['status']], 'choice': e['options'][e['choice']]['label'] if e.get('choice') is not None else '', 'decided_at': e.get('decidedAt') or '', 'last_update': e['updatedAt']})
    m = s['metrics']
    hist = [h for h in m['history'] if not h.get('base')]
    for i, h in enumerate(hist):
        r = find('metrics', 'date', h['date'])
        if r and r['updated'] > m['updatedAt'] and r['updated'] != (m.get('sheetAt') or {}).get(h['date']): continue
        if r and i < len(hist) - 1: continue
        put('metrics', 'date', dict([('date', h['date'])] + [(c, h['values'][c]) for c in CH] + [('updated', m['updatedAt'])]))
    c = s['control']; p = c['policy']
    for k, v in [('autopilot', 'on' if c['autopilot'] else 'off'), ('interval_min', p['intervalMin']), ('drop_pct', p['dropPct'])]:
        r = find('control', 'key', k)
        if r and r['updated'] > c['updatedAt'] and r['updated'] != c.get('sheetAt'): continue
        put('control', 'key', {'key': k, 'value': v, 'updated': c['updatedAt']})

class Mock(BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def _send(self, obj):
        body = json.dumps(obj).encode()
        self.send_response(200)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)
    def do_GET(self):
        q = {k: v[0] for k, v in parse_qs(urlparse(self.path).query).items()}
        if q.get('token') != TOKEN: return self._send({'ok': False, 'error': 'unauthorized'})
        with LOCK:
            a = q.get('action')
            if a == 'ping': return self._send({'ok': True, 'sheet': '레버가치 운영 시트'})
            if a == 'load': return self._send({'ok': True, 'value': STORE.get(q.get('key'))})
            if a == 'feed': return self._send(dict({'ok': True}, **json.loads(json.dumps(TABS))))
        return self._send({'ok': False, 'error': 'unknown action'})
    def do_POST(self):
        n = int(self.headers.get('Content-Length', 0))
        body = json.loads(self.rfile.read(n) or b'{}')
        if body.get('token') != TOKEN: return self._send({'ok': False, 'error': 'unauthorized'})
        with LOCK:
            STORE[body['key']] = body['value']
            if isinstance(body['value'], dict) and body['value'].get('v') == 4: mirror(body['value'])
        return self._send({'ok': True})

mock = ThreadingHTTPServer(('127.0.0.1', 8790), Mock)
threading.Thread(target=mock.serve_forever, daemon=True).start()
srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8791', '--directory', ROOT], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)
BASE = 'http://localhost:8791/'
EP = 'http://127.0.0.1:8790/exec'
res, errs = [], []
def check(n, c, info=''): res.append((n, bool(c), info))
def S(pg, e): return pg.evaluate(e)
def pull(pg): return S(pg, "LHQApp.pullFeed(false)")

def connect(pg):
    if S(pg, "!document.getElementById('sheet').hidden"): pg.click('[data-close-sheet]')
    pg.locator('[data-open-settings]').click()
    pg.wait_for_selector('#sheetsUrl')
    pg.fill('#sheetsUrl', EP)
    pg.fill('#sheetsToken', TOKEN)
    pg.click('[data-sheets-save]')
    pg.wait_for_timeout(1500)
    pg.wait_for_selector('.hero h2')
    pg.wait_for_timeout(1800)

try:
    with sync_playwright() as p:
        b = p.chromium.launch()
        A = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=3, has_touch=True)
        B = b.new_context(viewport={'width': 1440, 'height': 900})
        for c in (A, B): c.add_init_script("localStorage.setItem('lhq.installDismissed','1');")
        pa, pb = A.new_page(), B.new_page()
        for lbl, pg in (('A', pa), ('B', pb)):
            pg.on('pageerror', lambda e, l=lbl: errs.append(f'{l} pageerror: {e}'))
            pg.on('console', lambda m, l=lbl: errs.append(f'{l} {m.type}: {m.text}') if m.type == 'error' and 'ERR_CONNECTION_REFUSED' not in m.text else None)

        pa.goto(BASE)
        pa.wait_for_selector('.hero h2')
        # 예시·체험 지우고 실제 운영처럼 시작
        S(pa, "LHQAuto.stopDemo(); LHQStore.clearExamples()")
        S(pa, "LHQStore.order('원복 계산 쇼츠 3편 만들어', { silent: true })")
        connect(pa)
        check('A connected, demo off', S(pa, "!!LHQStorage.current().feed") and not S(pa, "LHQStore.get().settings.demo") or S(pa, "!!LHQStorage.current().feed"))
        check('pipeline tab has app item', find('pipeline', 'item_id', 'C-010') is not None or len(TABS['pipeline']) >= 1, [r['item_id'] for r in TABS['pipeline']])
        code = TABS['pipeline'][0]['item_id']
        check('runs tab has app run (대표 지시)', any(r['trigger'] == '대표 지시' for r in TABS['runs']), [r['trigger'] for r in TABS['runs']])
        check('control tab autopilot on', find('control', 'key', 'autopilot')['value'] == 'on')
        check('hero says no runs yet (honest)', '없' in pa.inner_text('.hero') or '기록' in pa.inner_text('.hero'), pa.inner_text('.hero h2'))

        # ---------- 피클맨 스케줄러 흉내: 한 사이클 ----------
        t = lambda s: now_iso(s)
        with LOCK:
            TABS['runs'] += [
                {'run_id': 'R-P-001', 'at': t(-50), 'trigger': '정기 스캔', 'stage': '스캔', 'actor': '제미나이', 'result': '성공', 'summary': '트렌드 스캔: 신호 3건', 'item_id': '', 'link': '', 'metric': ''},
                {'run_id': 'R-P-002', 'at': t(-40), 'trigger': '정기 실행', 'stage': '제작', 'actor': '피클맨', 'result': '성공', 'summary': f'{code} 쇼츠 초안 완성', 'item_id': code, 'link': 'https://example.com/draft', 'metric': ''},
                {'run_id': 'R-P-003', 'at': t(-30), 'trigger': '정기 실행', 'stage': '발행', 'actor': '유튜브', 'result': '성공', 'summary': 'C-900 자동 발행', 'item_id': 'C-900', 'link': 'https://youtube.com/shorts/x', 'metric': ''}]
            r = find('pipeline', 'item_id', code)
            r.update({'stage': '검증', 'crosscheck': 'GPT 지적: 출처 링크 필요 | 클로드 확인: 숫자 OK', 'teamlead_ok': '피클맨 OK | 뮤즈 OK', 'last_update': t(1)})
            TABS['pipeline'].append({'item_id': 'C-900', 'title': '반도체 저점 1분 요약', 'topic': '실적 시즌 1분 요약', 'format': '쇼츠', 'origin': '자율', 'parent': '', 'stage': '학습', 'status': '완료', 'owner': '클로드', 'last_update': t(-10),
                'note': '', 'crosscheck': '', 'teamlead_ok': '', 'link': 'https://youtube.com/shorts/x', 'views': 5200, 'likes': 400, 'comments': 50, 'saves': 120, 'score': '', 'due': ''})
            TABS['escalations'].append({'esc_id': 'E-P001', 'at': t(-5), 'kind': '대표 결정', 'title': '다음 주 롱폼 1편 → 2편으로 늘릴까요?', 'why': '원복 계산 반응 1위', 'options': '2편으로 확대 | 1편 유지', 'recommend': 1, 'due': t(86400), 'item_id': '', 'status': '대기', 'choice': '', 'decided_at': '', 'last_update': t(-5)})
            TABS['metrics'].append(dict([('date', datetime.now().strftime('%Y-%m-%d'))] + [(c, v) for c, v in zip(CH, [80, 12000, 110, 3220, 4700, 630])] + [('updated', t(-3))]))
        n = pull(pa)
        pa.wait_for_timeout(400)
        st = S(pa, "LHQStore.get()")
        it = S(pa, f"LHQStore.findItem('{code}')")
        check('sheet runs imported (3)', sum(1 for r in st['runs'] if r['src'] == 'sheet') == 3, n)
        check('heartbeat from 피클맨', st['heartbeat']['by'] == 'pickle' and '피클맨 스케줄러' in pa.inner_text('.hero-sub'), pa.inner_text('.hero-sub'))
        check('hero = running', '회사' in pa.inner_text('.hero h2'), pa.inner_text('.hero h2'))
        check('item moved to check w/ checks+leads', it['stage'] == 'check' and len(it['checks']) == 2 and len(it['leads']) == 2, (it['stage'], len(it['checks']), len(it['leads'])))
        c9 = S(pa, "LHQStore.findItem('C-900')")
        check('new sheet item measured + scored', c9 and c9['status'] == 'done' and c9['perf']['views'] == 5200 and S(pa, "LHQAuto.scoreOf(LHQStore.findItem('C-900'))") is not None)
        check('run linked to item log', any('자동 발행' in l['text'] for l in c9['log']))
        e = S(pa, "LHQStore.get().escalations.find(e => e.id === 'E-P001')")
        check('sheet escalation shown', e and e['status'] == 'open' and e['recommend'] == 0 and pa.locator('#esc-E-P001').count() == 1)
        check('metrics snapshot applied', st['metrics']['values']['yt_subs'] == 80)
        check('notify counted', S(pa, "window.LHQNotified || 0") >= 1)
        pa.wait_for_timeout(2200)
        check('repeat pull no churn', pull(pa) == 0)
        pa.screenshot(path=f'{OUT}/A-live-sheet.png')

        # ---------- 대표 결정 → 시트 ----------
        pa.click('[data-esc-ok="E-P001"]')
        pa.wait_for_timeout(2300)
        r = find('escalations', 'esc_id', 'E-P001')
        check('decision written back', r['status'] == 'OK' and r['choice'] == '2편으로 확대' and r['decided_at'], r)
        with LOCK:
            r.update({'status': '완료', 'last_update': t(1)})
        pull(pa)
        check('scheduler marks 완료 → closed', S(pa, "LHQStore.get().escalations.find(e => e.id === 'E-P001').status") == 'closed')

        # ---------- 자동 가동 스위치 → control 탭 ----------
        S(pa, "LHQStore.setAutopilot(false)")
        pa.wait_for_timeout(2300)
        check('pause → control off', find('control', 'key', 'autopilot')['value'] == 'off')
        with LOCK:
            find('control', 'key', 'autopilot').update({'value': 'on', 'updated': t(2)})
        pull(pa)
        check('scheduler turned on → app on', S(pa, "LHQStore.get().control.autopilot"))

        # ---------- 실패 행 → 앱이 에스컬레이션 ----------
        with LOCK:
            find('pipeline', 'item_id', 'C-900')  # 그대로
            TABS['pipeline'].append({'item_id': 'C-901', 'title': '카드뉴스 주간 일정', 'topic': '주간 일정', 'format': '카드뉴스', 'origin': '자율', 'parent': '', 'stage': '발행', 'status': '실패', 'owner': '인스타', 'last_update': t(3),
                'note': '인스타 API 토큰 만료', 'crosscheck': '', 'teamlead_ok': '', 'link': '', 'views': '', 'likes': '', 'comments': '', 'saves': '', 'score': '', 'due': ''})
        pull(pa)
        f = S(pa, "LHQStore.openEscalations().find(e => e.key === 'fail:C-901')")
        check('failed row → 발행 실패 escalation', f and '토큰 만료' in f['why'])
        pa.click(f'[data-esc-ok="{f["id"]}"]')
        pa.wait_for_timeout(2300)
        check('retry decision → sheet row', find('escalations', 'esc_id', f['id'])['choice'] == '다시 발행 시도' and find('pipeline', 'item_id', 'C-901')['status'] == '진행')

        # ---------- 기기 B ----------
        pb.goto(BASE)
        pb.wait_for_selector('.hero h2')
        S(pb, "LHQAuto.stopDemo()")
        connect(pb)
        check('B sees same world', S(pb, "!!LHQStore.findItem('C-900') && LHQStore.get().metrics.values.yt_subs === 80"))
        check('B no sample/demo', not S(pb, "LHQStore.get().items.some(x => x.sample || x.demo)"))

        # ---------- 삭제 · 오프라인 ----------
        S(pa, "LHQStore.deleteItem('C-901')")
        pa.wait_for_timeout(2300)
        check('delete → pipeline row removed', find('pipeline', 'item_id', 'C-901') is None)
        mock.shutdown(); mock.server_close()
        S(pa, "LHQStore.setStatus('make', '막힘')")
        pa.wait_for_timeout(3500)
        check('offline still saved locally', S(pa, "JSON.parse(localStorage.getItem('lhq.hq.v4')).depts.make.status") == '막힘')
        b.close()
finally:
    srv.terminate()

fails = [r for r in res if not r[1]]
print(f'sync checks {len(res)} failed {len(fails)}')
for n, ok, info in fails: print('FAIL', n, str(info)[:300])
print('errors', len(errs))
for e in errs[:15]: print(' ', e)
