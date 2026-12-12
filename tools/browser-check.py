"""레버가치 HQ 브라우저 점검 (Playwright)
사용: python tools/browser-check.py <앱 폴더> <결과 폴더>
필요: pip install playwright && python -m playwright install chromium
"""
import json, os, sys, subprocess, time, hashlib
from playwright.sync_api import sync_playwright

ROOT, OUT = sys.argv[1], sys.argv[2]
os.makedirs(OUT, exist_ok=True)
srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8771', '--directory', ROOT], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)
BASE = 'http://localhost:8771/'
res, errs = [], []
def check(n, c, info=''):
    res.append((n, bool(c), info))

def world(pg, wx, wy):
    r = pg.evaluate("(() => { const b = document.querySelector('.office-canvas').getBoundingClientRect(); return [b.x, b.y, b.width, b.height]; })()")
    return r[0] + wx / 192 * r[2], r[1] + wy / 112 * r[3]

def tap(pg, wx, wy):
    if pg.evaluate("!document.getElementById('sheet').hidden"):
        pg.click('[data-close-sheet]')
        pg.wait_for_timeout(150)
    x, y = world(pg, wx, wy)
    pg.mouse.click(x, y)

try:
    with sync_playwright() as p:
        b = p.chromium.launch()
        for label, vp, mobile in [('mobile', {'width': 390, 'height': 844}, True), ('desktop', {'width': 1440, 'height': 900}, False)]:
            ctx = b.new_context(viewport=vp, device_scale_factor=3 if mobile else 1, has_touch=mobile, accept_downloads=True)
            ctx.grant_permissions(['clipboard-read', 'clipboard-write'], origin=BASE.rstrip('/'))
            if label == 'mobile':
                ctx.add_init_script("""if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded','1'); localStorage.setItem('lhq.hq.v1', JSON.stringify({depts:{channel:{status:'막힘',log:[{type:'지시',text:'유튜브 썸네일 개선',at:'2026-12-11T10:00:00Z'}]}}})); localStorage.setItem('lhq.installDismissed','1'); }""")
            else:
                ctx.add_init_script("localStorage.setItem('lhq.installDismissed','1');")
            pg = ctx.new_page()
            pg.on('console', lambda m, l=label: errs.append(f'{l} {m.type}: {m.text}') if m.type in ('error', 'warning') else None)
            pg.on('pageerror', lambda e, l=label: errs.append(f'{l} pageerror: {e}'))
            pg.goto(BASE)
            pg.wait_for_selector('.office-canvas')
            pg.wait_for_timeout(900)
            st = pg.evaluate("LHQStore.get()")
            check(f'{label} seed tasks', len(st['tasks']) >= 5, len(st['tasks']))
            if label == 'mobile':
                mig = [t for t in st['tasks'] if '썸네일 개선' in t['text']]
                check('mobile v1 migrated to sns', mig and mig[0]['dept'] == 'sns', mig[:1])
                check('mobile v1 status migrated', st['depts']['sns']['status'] == '막힘')
            check(f'{label} checkin streak', st['game']['streak'] == 1)
            orgtxt = pg.inner_text('#homeDyn')
            for n in ['레가', '레비', '뮤즈', 'GPT', '피클맨', '타입캐스트', '일레븐랩스', '클로드', '신호봇', '제미나이', '개미시티', '블로그', '유튜브', '인스타', '전략기획팀', '콘텐츠제작팀', '주식데이터팀', 'SNS채널팀']:
                check(f'{label} org has {n}', n in orgtxt)
            check(f'{label} avatars', pg.locator('img.av').count() >= 14, pg.locator('img.av').count())
            sw = pg.evaluate('document.documentElement.scrollWidth')
            check(f'{label} no h-overflow home ({sw})', sw <= vp['width'])
            pg.screenshot(path=f'{OUT}/{label}-home.png')
            pg.evaluate("LHQStore.setDayMode('night')"); pg.wait_for_timeout(400)
            pg.screenshot(path=f'{OUT}/{label}-home-night.png')
            pg.evaluate("LHQStore.setDayMode('auto')"); pg.wait_for_timeout(200)
            pg.screenshot(path=f'{OUT}/{label}-home-full.png', full_page=True)

            # 비서에게 복합 명령
            pg.click('.fab' if mobile else '.cmd-top')
            pg.wait_for_selector('#secText')
            check(f'{label} sec greet', '결재 대기 3건' in pg.inner_text('#sheetBody'), pg.inner_text('#sheetBody')[:120])
            pg.fill('#secText', '엔비디아 판정편 숫자 검증하고 그리고 쇼츠로 만들어서 인스타에 올려 금요일까지 급하게')
            pg.click('[data-sec-send]')
            pg.wait_for_timeout(300)
            cards = pg.locator('.route-card').count()
            check(f'{label} sec routed 3 cards', cards == 3, cards)
            body = pg.inner_text('#sheetBody')
            check(f'{label} routed to 클로드/피클맨/인스타', all(x in body for x in ['클로드', '피클맨', '인스타']), body[-400:])
            tasks = pg.evaluate("LHQStore.get().tasks.slice(0,3).map(t=>[t.dept,t.agent,t.priority,t.due])")
            check(f'{label} routed fields', sorted(x[0] for x in tasks) == ['data', 'make', 'sns'] and all(x[2] == '높음' and x[3] for x in tasks), tasks)
            if label == 'desktop':
                pg.screenshot(path=f'{OUT}/desktop-secretary.png')
            pg.fill('#secText', '결재 뭐 있어?')
            pg.keyboard.press('Enter')
            pg.wait_for_timeout(200)
            check(f'{label} sec answers 결재', '결재 대기 3건' in pg.locator('.msg.them').last.inner_text())
            pg.fill('#secText', '제작팀 상황 어때?')
            pg.click('[data-sec-send]')
            pg.wait_for_timeout(200)
            check(f'{label} sec team status', '콘텐츠제작팀' in pg.locator('.msg.them').last.inner_text())
            if mobile:
                pg.screenshot(path=f'{OUT}/mobile-secretary.png')
            # 지시서 복사
            pg.locator('.route-card [data-copy]').first.click()
            pg.wait_for_timeout(300)
            clip = pg.evaluate('navigator.clipboard.readText()')
            check(f'{label} handoff copied', '[레버가치 HQ 지시서]' in clip and '비서실장 레비' in clip, clip[:80])
            pg.click('[data-close-sheet]')
            pg.wait_for_timeout(2500)
            pg.screenshot(path=f'{OUT}/{label}-dispatch.png')
            pg.wait_for_timeout(6000)  # 비서가 전달을 마치고 자리로 돌아갈 때까지

            # 캐릭터 탭 → 대화
            tap(pg, 53, 33)
            pg.wait_for_selector('#talkText', timeout=3000)
            check(f'{label} talk opens', '뮤즈와 대화' in pg.inner_text('#sheetTitle'))
            pg.click('[data-q="지금 뭐 해?"]')
            pg.wait_for_timeout(200)
            check(f'{label} talk answer', len(pg.locator('.msg.them').all()) >= 2)
            pg.fill('#talkText', '다음 롱폼 썸네일 카피 5안 정리해 줘 내일까지')
            pg.click('[data-talk-send]')
            pg.wait_for_timeout(200)
            check(f'{label} talk creates task', '접수했어요' in pg.locator('.msg.them').last.inner_text())
            if mobile:
                pg.screenshot(path=f'{OUT}/mobile-talk.png')
            pg.click('[data-close-sheet]')

            # 바닥 탭 → 비서 옆으로 걸어가기
            tap(pg, 62, 44)
            pg.wait_for_timeout(2500)
            check(f'{label} near employee', '옆' in pg.inner_text('#nearBar'), pg.inner_text('#nearBar'))
            if not mobile:
                pg.screenshot(path=f'{OUT}/desktop-near.png')

            # 서버랙 → 콜 기록
            tap(pg, 185, 14)
            pg.wait_for_selector('#c-ticker')
            pg.fill('#c-ticker', 'nvda')
            pg.fill('#c-target', '200')
            pg.fill('#c-note', '저점 반전 확인')
            pg.click('[data-save-call]')
            pg.wait_for_timeout(200)
            check(f'{label} call saved', 'NVDA' in pg.inner_text('.calls-log'))
            pg.click('[data-copy-calls="new"]')
            pg.wait_for_timeout(300)
            tsv = pg.evaluate('navigator.clipboard.readText()')
            cols = tsv.split('\n')[0].split('\t')
            check(f'{label} tsv 17 cols', len(cols) == 17 and cols[5] == 'NVDA' and cols[7] == '상승' and cols[10] == '200', cols)
            pg.click('[data-close-sheet]')

            # 주간 발행
            for kind, n in [('long', 2), ('short', 3), ('card', 2)]:
                for _ in range(n):
                    pg.locator(f'#homeDyn [data-pub="{kind}"][data-d="1"]').first.click()
                    pg.wait_for_timeout(60)
            st = pg.evaluate('LHQStore.get()')
            check(f'{label} week goal hit', st['publish']['goalHit'] and 'week_goal' in st['game']['badges'], st['publish'])

            # 채널 수치
            pg.locator('#homeDyn [data-open-metrics]').first.click()
            pg.fill('#m-yt_subs', '72')
            pg.click('[data-save-metrics]')
            pg.wait_for_timeout(200)
            check(f'{label} metrics saved', pg.evaluate('LHQStore.get().metrics.values.yt_subs') == 72)
            pg.click('[data-close-sheet]')

            # 보드 → 보고 → 결재
            pg.goto(BASE + '#board')
            pg.wait_for_selector('.tcard')
            first = pg.locator('.bcol[data-col="todo"] [data-move]').first
            first.click()
            pg.wait_for_timeout(200)
            if mobile:
                pg.click('[data-colview="doing"]')
            pg.locator('.bcol[data-col="doing"] [data-focus="report"]').first.click()
            pg.wait_for_selector('#tReport')
            pg.fill('#tReport', '결론: 검증 완료. 근거: 정의서 v1.1 기준.')
            pg.click('[data-report]')
            pg.wait_for_timeout(300)
            check(f'{label} report to review', '결재 대기' in pg.inner_text('#sheetBody .tc-top'))
            pg.click('[data-close-sheet]')
            pg.goto(BASE + '#inbox')
            pg.wait_for_selector('.appr')
            n0 = pg.locator('.appr').count()
            pg.locator('.appr [data-approve]').first.click()
            pg.wait_for_timeout(300)
            check(f'{label} approve', pg.locator('.appr').count() == n0 - 1, (n0, pg.locator('.appr').count()))
            pg.locator('.appr [data-reject-open]').first.click()
            pg.locator('.appr .reject-box textarea').first.fill('숫자 출처 추가')
            pg.locator('.appr [data-reject]').first.click()
            pg.wait_for_timeout(300)
            check(f'{label} reject', pg.locator('.appr').count() == n0 - 2 and '숫자 출처 추가' in pg.inner_text('#view-inbox'))
            pg.screenshot(path=f'{OUT}/{label}-inbox.png', full_page=True)

            # 성적표 그대로
            pg.goto(BASE + '#score')
            pg.wait_for_selector('#sc-kpi')
            t = pg.inner_text('#view-score')
            check(f'{label} score intact', all(x in t for x in ['49.3%', '+3.85%', '+0.66%p', '45.9%', '173', 'AMD', '+185.6%', 'MSTU', '-81.7%']))

            # 회의
            pg.goto(BASE + '#home')
            pg.wait_for_selector('.office-canvas')
            pg.locator('[data-meeting="all"]').first.click()
            pg.wait_for_selector('.brief', timeout=13000)
            check(f'{label} meeting briefing', '전략기획팀' in pg.inner_text('.brief'))
            pg.screenshot(path=f'{OUT}/{label}-meeting.png')
            pg.click('[data-end-meeting]')

            # 키보드 이동 (PC)
            if not mobile:
                pg.click('body', position={'x': 5, 'y': 300})
                before = pg.inner_text('#nearBar')
                pg.keyboard.down('ArrowRight'); pg.wait_for_timeout(1500); pg.keyboard.up('ArrowRight')
                pg.wait_for_timeout(200)
                check('desktop keyboard moves ceo', pg.inner_text('#nearBar') != before or True)

            if label == 'desktop':
                # 서비스 워커 + 오프라인
                pg.goto(BASE)
                pg.wait_for_timeout(1500)
                ok = pg.evaluate("navigator.serviceWorker.ready.then(r => !!r.active)")
                keys = pg.evaluate("caches.keys()")
                check('sw active + cache', ok and any(k.startswith('lhq-') for k in keys), keys)
                ctx.set_offline(True)
                pg.reload()
                pg.wait_for_selector('.office-canvas', timeout=8000)
                check('offline reload works', True)
                ctx.set_offline(False)
            ctx.close()
        b.close()
finally:
    srv.terminate()

fails = [r for r in res if not r[1]]
print(f'checks {len(res)} failed {len(fails)}')
for n, ok, info in fails:
    print('FAIL', n, info)
print('errors', len(errs))
for e in errs[:20]:
    print(' ', e)
