"""레버가치 HQ v3.0.0 브라우저 점검 (Playwright) — 오토파일럿 사옥
사용: python tools/browser-check.py <앱 폴더> <결과 폴더>
폰 390px(터치) · PC 1440px 두 번 돈다.
"""
import os, sys, subprocess, time
from playwright.sync_api import sync_playwright

ROOT, OUT = sys.argv[1], sys.argv[2]
os.makedirs(OUT, exist_ok=True)
srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8771', '--directory', ROOT], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)
BASE = 'http://localhost:8771/'
res, errs = [], []
def check(n, c, info=''):
    res.append((n, bool(c), info))

STOCK = ['적중률', '49.3', '방향수익', '콜 성적', '시장 승률', '메인 콜']

def S(pg, expr):
    return pg.evaluate(expr)

def close_sheet(pg):
    if S(pg, "!document.getElementById('sheet').hidden"):
        pg.click('[data-close-sheet]')
        pg.wait_for_timeout(150)

def item(pg, code):
    return S(pg, f"(() => {{ const j = LHQStore.findItem('{code}'); return j && JSON.parse(JSON.stringify(j)); }})()")

def esc_by_key(pg, key):
    return S(pg, f"(() => {{ const e = LHQStore.get().escalations.find(x => x.key === '{key}'); return e && JSON.parse(JSON.stringify(e)); }})()")

def open_item(pg, code):
    close_sheet(pg)
    S(pg, f"LHQLoop.openItem('{code}')")
    pg.wait_for_selector('.jd')

def no_overflow_in(pg, sel):
    return S(pg, f"[...document.querySelectorAll('{sel}')].every(e => e.scrollWidth <= e.clientWidth + 1)")

try:
    with sync_playwright() as p:
        b = p.chromium.launch()
        for label, vp, mobile in [('mobile', {'width': 390, 'height': 844}, True), ('desktop', {'width': 1440, 'height': 900}, False)]:
            ctx = b.new_context(viewport=vp, device_scale_factor=3 if mobile else 1, has_touch=mobile)
            ctx.grant_permissions(['clipboard-read', 'clipboard-write', 'notifications'], origin=BASE.rstrip('/'))
            ctx.add_init_script("localStorage.setItem('lhq.installDismissed','1');")
            pg = ctx.new_page()
            pg.on('console', lambda m, l=label: errs.append(f'{l} {m.type}: {m.text}') if m.type in ('error', 'warning') else None)
            pg.on('pageerror', lambda e, l=label: errs.append(f'{l} pageerror: {e}'))

            # ---------- 3초 판독 ----------
            t0 = time.time()
            pg.goto(BASE)
            pg.wait_for_selector('.hero h2')
            dt = time.time() - t0
            S(pg, "LHQAuto.stopDemo()")
            check(f'{label} hero within 3s ({dt:.2f}s)', dt < 3)
            hero = pg.inner_text('.hero')
            check(f'{label} hero status line', '회사는 돌고 있어요 · 대표 결정 3건' in hero, hero[:80])
            box = S(pg, "(() => { const r = document.querySelector('.hero').getBoundingClientRect(); return [r.top, r.bottom]; })()")
            check(f'{label} hero in first screen', box[0] >= 0 and box[1] <= vp['height'], box)
            check(f'{label} hero 4 numbers', pg.locator('.hero .hn').count() == 4)
            st = S(pg, "LHQStore.get()")
            check(f'{label} state v4 sample world', st['v'] == 4 and len(st['items']) == 9 and len(st['runs']) == 14 and st['cycle'] == 12, (len(st['items']), len(st['runs'])))
            check(f'{label} default route live', not S(pg, "document.getElementById('view-live').hidden"))
            check(f'{label} nav live first', S(pg, "document.querySelector('.tabs a').dataset.route") == 'live' and S(pg, "document.querySelector('.tabbar a').dataset.route") == 'live')
            kinds = sorted(S(pg, "LHQStore.openEscalations().map(e => e.kind + ':' + e.item)"))
            check(f'{label} 3 escalations detected', kinds == ['decide:C-006', 'drop:C-004', 'risk:C-008'], kinds)
            check(f'{label} esc badge 3', pg.text_content('.tabs [data-badge="esc"]') == '3')
            card = pg.inner_text('#decide .esc >> nth=0')
            check(f'{label} esc card why/options/rec/due', '추천' in card and '까지' in card and '보류' in card and 'OK' in card, card[:200])
            check(f'{label} esc cards fit', no_overflow_in(pg, '.esc'))
            check(f'{label} scores C-004 15 / C-003 89', S(pg, "LHQAuto.scoreOf(LHQStore.findItem('C-004'))") == 15 and S(pg, "LHQAuto.scoreOf(LHQStore.findItem('C-003'))") == 89)
            check(f'{label} ring 6 nodes 1 active', pg.locator('.ring .rnode').count() == 6 and pg.locator('.ring .rnode.now').count() == 1)
            check(f'{label} runs listed', pg.locator('#view-live .run').count() == 8)
            pg.screenshot(path=f'{OUT}/{label}-live.png')
            pg.screenshot(path=f'{OUT}/{label}-live-full.png', full_page=True)

            # ---------- 종목 콜 문구 없음 · 넘침 없음 ----------
            text_all = ''
            for r in ['live', 'loop', 'growth', 'office']:
                pg.goto(BASE + '#' + r)
                pg.wait_for_timeout(450)
                text_all += pg.inner_text('body')
                sw = S(pg, 'document.documentElement.scrollWidth')
                check(f'{label} no h-overflow #{r} ({sw})', sw <= vp['width'])
            check(f'{label} no stock phrases', not [w for w in STOCK if w in text_all], [w for w in STOCK if w in text_all])
            check(f'{label} old modules gone', S(pg, "!window.LHQFlow && !window.LHQScore && !window.LHQScorecard"))

            # ---------- 결정 카드: OK · 보류 ----------
            pg.goto(BASE + '#live')
            pg.wait_for_selector('#decide .esc')
            e_risk = esc_by_key(pg, 'risk:C-008')
            e_drop = esc_by_key(pg, 'drop:C-004')
            e_pub = esc_by_key(pg, 'pub:C-006')
            pg.locator(f'[data-esc-pick="{e_drop["id"]}"][data-i="2"]').click()
            pg.wait_for_timeout(120)
            okt = pg.inner_text(f'[data-esc-ok="{e_drop["id"]}"]')
            check(f'{label} pick non-recommended', 'on' in pg.get_attribute(f'[data-esc-pick="{e_drop["id"]}"][data-i="2"]', 'class') and '추천안' not in okt, okt)
            pg.locator(f'[data-esc-hold="{e_drop["id"]}"]').click()
            pg.wait_for_timeout(200)
            e = esc_by_key(pg, 'drop:C-004')
            check(f'{label} hold → 24h snooze', e['status'] == 'hold' and e['holdUntil'] > e['decidedAt'])
            pg.locator(f'[data-esc-ok="{e_risk["id"]}"]').click()
            pg.wait_for_timeout(200)
            e = esc_by_key(pg, 'risk:C-008')
            it = item(pg, 'C-008')
            check(f'{label} OK risk → rewrite', e['status'] == 'ok' and e['choice'] == 0 and it['approved'] and it['status'] == 'work' and '대표' in it['note'], (e['status'], it['status'], it['note']))
            pg.locator(f'[data-esc-ok="{e_pub["id"]}"]').click()
            pg.wait_for_timeout(200)
            check(f'{label} OK publish approval', item(pg, 'C-006')['approved'] and esc_by_key(pg, 'pub:C-006')['status'] == 'ok')
            check(f'{label} calm when none', '대표님이 결정할 일 없음' in pg.inner_text('.hero') and '회사가 알아서 돌고 있습니다' in pg.inner_text('.hero h2'), pg.inner_text('.hero')[:80])
            check(f'{label} recent decisions', '최근 결정' in pg.inner_text('#decide'))
            check(f'{label} decision logged on item', any('대표' in l['text'] for l in item(pg, 'C-008')['log']))
            S(pg, f"(() => {{ const e = LHQStore.get().escalations.find(x => x.id === '{e_drop['id']}'); e.holdUntil = new Date(Date.now() - 1000).toISOString(); LHQStore.commit(); }})()")
            pg.wait_for_timeout(150)
            check(f'{label} hold expires → back', S(pg, "LHQStore.openEscalations().length") == 1)

            # ---------- 딥링크 #esc/E-xxx ----------
            pg.goto(BASE + '#loop')
            pg.wait_for_timeout(200)
            pg.goto(BASE + f'#esc/{e_drop["id"]}')
            pg.wait_for_timeout(1000)
            fl = S(pg, f"(() => {{ const el = document.getElementById('esc-{e_drop['id']}'); if (!el) return null; const r = el.getBoundingClientRect(); return [r.top, r.bottom, innerHeight]; }})()")
            check(f'{label} deep link opens card', S(pg, "location.hash") == '#live' and fl and fl[0] < fl[2] and fl[1] > 0, fl)

            # ---------- 체험 시뮬레이터 ----------
            r0 = len(S(pg, "LHQStore.get().runs"))
            c0 = S(pg, "LHQStore.get().cycle")
            for _ in range(14):
                S(pg, "LHQAuto.step(true)")
            st = S(pg, "LHQStore.get()")
            new = st['runs'][:len(st['runs']) - r0]
            stages = set(r['stage'] for r in new)
            check(f'{label} sim covers all 6 stages', stages >= {'scan', 'plan', 'make', 'check', 'publish', 'learn'}, sorted(stages))
            check(f'{label} sim runs flagged demo', all(r['demo'] for r in new) and len(new) >= 14, len(new))
            check(f'{label} sim cycle++', st['cycle'] > c0)
            c6 = item(pg, 'C-006')
            check(f'{label} approved long published (or failed → escalated)', c6['publishedAt'] is not None or (c6['status'] == 'failed' and esc_by_key(pg, 'fail:C-006') is not None), (c6['stage'], c6['status']))
            chk = [i for i in st['items'] if i['demo'] and i['stage'] in ('publish', 'learn')]
            check(f'{label} sim checks + 2 leads before publish', all(len(i['leads']) >= 2 and len(i['checks']) >= 2 for i in chk), [(i['code'], len(i['leads'])) for i in chk])
            check(f'{label} item log who/when/what', all(all(l['who'] and l['at'] and l['text'] for l in i['log']) for i in st['items']))
            pg.goto(BASE + '#live')
            pg.wait_for_timeout(300)
            check(f'{label} ring active = last run stage', S(pg, "document.querySelector('.rnode.now').dataset.loopGo") == st['runs'][0]['stage'])

            # ---------- 루프 · 건 상세 ----------
            pg.locator('.ring .rnode[data-loop-go="check"]').click()
            pg.wait_for_timeout(400)
            check(f'{label} ring node → loop lane', S(pg, "location.hash") == '#loop' and S(pg, "document.querySelector('.lanes').dataset.active") == 'check')
            check(f'{label} 6 lanes', pg.locator('.lane').count() == 6)
            check(f'{label} signals', pg.locator('.sigc').count() >= 5)
            check(f'{label} improvements', pg.locator('.imp').count() >= 3)
            sid = S(pg, "LHQStore.get().signals.find(s => !s.used).id")
            if mobile:
                pg.locator('[data-lane="scan"]').first.click()
                pg.wait_for_timeout(150)
            pg.locator(f'[data-sig-plan="{sid}"]').click()
            pg.wait_for_timeout(200)
            sig = S(pg, f"LHQStore.get().signals.find(s => s.id === '{sid}')")
            check(f'{label} signal → plan item', sig['used'] and item(pg, sig['used'])['stage'] == 'plan')
            pg.screenshot(path=f'{OUT}/{label}-loop.png')
            cc = S(pg, "LHQStore.addItem({ title: '테스트 쇼츠', topic: '테스트', format: 'short', stage: 'check' }).code")
            open_item(pg, cc)
            pg.fill('#c-text', '숫자 출처 표기 필요')
            pg.select_option('#c-kind', '지적')
            pg.click(f'[data-i-check="{cc}"]')
            pg.wait_for_timeout(150)
            check(f'{label} check recorded', any(c['text'] == '숫자 출처 표기 필요' for c in item(pg, cc)['checks']))
            pg.locator(f'[data-i-lead="{cc}"]').first.click()
            pg.wait_for_timeout(150)
            check(f'{label} 1 lead keeps check', item(pg, cc)['stage'] == 'check')
            pg.locator(f'[data-i-lead="{cc}"]').first.click()
            pg.wait_for_timeout(150)
            check(f'{label} 2 leads → publish', item(pg, cc)['stage'] == 'publish')
            check(f'{label} timeline shows who', '팀장 승인' in pg.inner_text('.jd .tline'))
            if mobile:
                pg.screenshot(path=f'{OUT}/mobile-item.png')
            lc = S(pg, "(() => { const it = LHQStore.addItem({ title: '측정 테스트', topic: '테스트', format: 'short' }); LHQStore.publish(it.code, '', 'yt', true); return it.code; })()")
            open_item(pg, lc)
            pg.click('[data-i-form="perf"]')
            pg.fill('#p-views', '9000')
            pg.fill('#p-likes', '700')
            pg.fill('#p-comments', '90')
            pg.fill('#p-saves', '400')
            pg.click(f'[data-i-perf="{lc}"]')
            pg.wait_for_timeout(200)
            it = item(pg, lc)
            sc = S(pg, f"LHQAuto.scoreOf(LHQStore.findItem('{lc}'))")
            check(f'{label} perf → done + score', it['status'] == 'done' and sc is not None and sc > 50, (it['status'], sc))
            wi = S(pg, "LHQStore.get().items.find(x => x.status === 'work' && x.stage !== 'learn').code")
            open_item(pg, wi)
            pg.click('[data-i-form="stuck"]')
            pg.fill('#i-stuck', '자료 캡처 필요')
            pg.click(f'[data-i-stuck="{wi}"]')
            pg.wait_for_timeout(150)
            check(f'{label} stuck', item(pg, wi)['status'] == 'stuck' and '자료 캡처 필요' in pg.inner_text('.jd'))
            pg.click(f'[data-i-resume="{wi}"]')
            pg.wait_for_timeout(150)
            check(f'{label} resume', item(pg, wi)['status'] == 'work')
            pg.click(f'[data-i-copy="{wi}"]')
            pg.wait_for_timeout(200)
            clip = S(pg, "navigator.clipboard.readText()")
            check(f'{label} handoff mentions runs tab', wi in clip and 'runs 탭' in clip and '유튜브 구독자' in clip, clip[:100])
            close_sheet(pg)

            # ---------- 성장 엔진 ----------
            pg.goto(BASE + '#growth')
            pg.wait_for_selector('#view-growth .trow')
            tops = S(pg, "LHQAuto.topics()")
            check(f'{label} topics ranked, push/cut', all(tops[i]['avg'] >= tops[i + 1]['avg'] for i in range(len(tops) - 1)) and tops[0]['verdict'] == 'push' and any(t['verdict'] == 'cut' for t in tops), [(t['topic'], t['avg']) for t in tops][:4])
            check(f'{label} allocation = 7', sum(a['slots'] for a in S(pg, "LHQAuto.allocation(7)")) == 7 and pg.locator('.alloc span').count() >= 2)
            n0 = len(S(pg, "LHQStore.get().items"))
            sugs = pg.locator('#view-growth [data-boost]').count()
            check(f'{label} follow-up suggestions', sugs >= 1, sugs)
            if sugs:
                pg.locator('#view-growth [data-boost]').first.click()
                pg.wait_for_timeout(200)
                nb = S(pg, "LHQStore.get().items[0]")
                check(f'{label} boost queued', len(S(pg, "LHQStore.get().items")) == n0 + 1 and nb['origin'] == 'boost' and nb['parent'] and S(pg, "LHQStore.get().runs[0].trigger") == '성장 엔진', (nb['origin'], nb['parent']))
            check(f'{label} channel cards 6 + kpi 4', pg.locator('.chan').count() == 6 and pg.locator('.kpi1').count() == 4)
            pg.click('[data-sns-edit]')
            pg.wait_for_selector('#m-yt_subs')
            pg.fill('#m-yt_subs', '72')
            pg.fill('#m-yt_views28', '5000')
            pg.click('[data-sns-save]')
            pg.wait_for_timeout(250)
            yt = pg.inner_text('.chan[data-ch="yt_subs"]')
            check(f'{label} metrics ▲12', '▲ 12' in yt and '72.0%' in yt, yt)
            check(f'{label} sparkline drawn', pg.locator('.chan[data-ch="yt_subs"] svg.spark').count() == 1)
            keys = S(pg, "LHQStore.openEscalations().map(e => e.key)")
            check(f'{label} channel drop >30% → escalation', any(k.startswith('drop:yt_views28') for k in keys), keys)
            check(f'{label} growth fits', no_overflow_in(pg, '#view-growth .section'))
            pg.screenshot(path=f'{OUT}/{label}-growth.png', full_page=True)

            # ---------- 레비 ----------
            pg.locator('[data-secretary]:visible').first.click()
            pg.wait_for_selector('#secText')
            check(f'{label} sec greet = today card', '오늘 자동 가동 현황' in pg.inner_text('#sheetBody'))
            pg.fill('#secText', '원복 계산 쇼츠 3편 더 만들어')
            pg.click('[data-sec-send]')
            pg.wait_for_timeout(250)
            ni = S(pg, "LHQStore.get().items[0]")
            check(f'{label} order → ceo item + run', ni['origin'] == 'ceo' and ni['stage'] == 'plan' and S(pg, "LHQStore.get().runs[0].trigger") == '대표 지시' and '기획 대기열' in pg.inner_text('#sheetBody'))
            pg.fill('#secText', '결정할 거 있어?')
            pg.press('#secText', 'Enter')
            pg.wait_for_timeout(250)
            check(f'{label} sec shows esc cards', pg.locator('#sheetBody .msg.them').last.locator('.esc').count() >= 1)
            pg.fill('#secText', '뭐가 잘 돼?')
            pg.press('#secText', 'Enter')
            pg.wait_for_timeout(250)
            check(f'{label} sec shows growth', pg.locator('#sheetBody .msg.them').last.locator('.trow').count() >= 1)
            if mobile:
                pg.screenshot(path=f'{OUT}/mobile-secretary.png')
            close_sheet(pg)

            # ---------- 자동 가동 스위치 ----------
            pg.goto(BASE + '#live')
            pg.wait_for_selector('[data-autopilot="off"]')
            pg.click('[data-autopilot="off"]')
            pg.click('#modalOk')
            pg.wait_for_timeout(200)
            check(f'{label} autopilot off', not S(pg, "LHQStore.get().control.autopilot") and 't-off' in pg.get_attribute('.hero', 'class') and '멈춰' in pg.inner_text('.hero h2'))
            check(f'{label} sim respects pause', S(pg, "LHQAuto.step(false)") is None)
            pg.click('[data-autopilot="on"]')
            pg.wait_for_timeout(200)
            check(f'{label} autopilot on', S(pg, "LHQStore.get().control.autopilot"))

            # ---------- 규칙 · 알림 ----------
            n_before = S(pg, "window.LHQNotified || 0")
            S(pg, "LHQStore.addItem({ title: '이 종목 지금 사라 확정', topic: '테스트 위험', format: 'short' }); LHQAuto.detect()")
            pg.wait_for_timeout(300)
            check(f'{label} risk word → escalation + notify', any(e['kind'] == 'risk' for e in S(pg, "LHQStore.openEscalations()")) and S(pg, "window.LHQNotified") > n_before)
            pg.click('[data-open-settings]')
            pg.wait_for_selector('[data-autopub="long"]')
            pg.click('[data-autopub="long"]')
            pg.wait_for_timeout(150)
            check(f'{label} auto publish long toggled', 'long' in S(pg, "LHQStore.get().control.policy.autoPublish"))
            pg.fill('#pol-drop', '40')
            pg.click('[data-policy-save]')
            pg.wait_for_timeout(150)
            check(f'{label} policy saved', S(pg, "LHQStore.get().control.policy.dropPct") == 40)
            close_sheet(pg)

            # ---------- 브리핑 ----------
            S(pg, "LHQBrief.open(null)")
            pg.wait_for_selector('#briefScript li')
            script = ' '.join(pg.locator('#briefScript li').all_inner_texts())
            check(f'{label} brief autopilot script', '자율로 기획' in script and '결정' in script and not [w for w in STOCK if w in script], script[:160])
            pg.check('#briefMute')
            pg.click('[data-brief-rate="1.5"]')
            pg.wait_for_timeout(2600)
            bs = S(pg, "LHQBrief.state()")
            check(f'{label} brief advances', bs['i'] >= 1 and bs['rate'] == 1.5, bs)
            pg.click('[data-brief-act="pause"]')
            i0 = S(pg, "LHQBrief.state().i")
            pg.wait_for_timeout(1800)
            check(f'{label} brief pause holds', S(pg, "LHQBrief.state().i") == i0 and S(pg, "LHQBrief.state().state") == 'paused')
            pg.click('[data-brief-act="stop"]')
            check(f'{label} brief stop', S(pg, "LHQBrief.state().state") == 'idle')
            close_sheet(pg)

            # ---------- 오피스 ----------
            pg.goto(BASE + '#office')
            pg.wait_for_selector('.office-canvas')
            pg.wait_for_timeout(500)
            check(f'{label} office status line', pg.locator('.ostat').count() == 1)
            check(f'{label} office 3 actions + 4 teams', pg.locator('.office-ctl3 .btn').count() == 3 and pg.locator('#deptChips .dept-chip').count() == 4)
            S(pg, "LHQAuto.step(true)")
            pg.wait_for_timeout(300)
            pg.screenshot(path=f'{OUT}/{label}-office.png')
            pg.locator('#deptChips [data-open-dept="make"]').click()
            pg.wait_for_selector('#deptText')
            pg.fill('#deptText', '카드뉴스 2편 만들어 줘')
            pg.click('[data-dept-send]')
            pg.wait_for_timeout(200)
            ni = S(pg, "LHQStore.get().items[0]")
            check(f'{label} dept order', ni['origin'] == 'ceo' and ni['owners'] == ['pickle'] and ni['format'] == 'card', (ni['owners'], ni['format']))
            pg.locator('.dept-sheet [data-talk="typecast"]').click()
            pg.wait_for_selector('#talkText')
            pg.fill('#talkText', '롱폼 내레이션 녹음해 줘')
            pg.click('[data-talk-send]')
            pg.wait_for_timeout(200)
            check(f'{label} employee order', S(pg, "LHQStore.get().items[0].owners[0]") == 'typecast' and '접수' in pg.locator('.msg.them').last.inner_text())
            close_sheet(pg)
            for rid in ['esc', 'comment', 'idea', 'signal', 'metrics']:
                pg.locator(f'[data-routine="{rid}"]').click()
                pg.wait_for_timeout(50)
            check(f'{label} routine done', '오늘 완료' in pg.inner_text('#routineSec'))
            pg.locator('#view-office [data-meeting="all"]').click()
            pg.wait_for_selector('.brief2', timeout=14000)
            check(f'{label} meeting → briefing', '전사 회의 브리핑' in pg.inner_text('#sheetTitle'))
            pg.click('[data-end-meeting]')

            # ---------- 예시·체험 지우기 ----------
            pg.click('[data-open-settings]')
            pg.wait_for_selector('[data-clear-examples]')
            pg.click('[data-clear-examples]')
            pg.click('#modalOk')
            pg.wait_for_timeout(250)
            st = S(pg, "LHQStore.get()")
            check(f'{label} examples cleared', not any(x['sample'] or x['demo'] for x in st['items'] + st['runs']) and not st['settings']['demo'] and len(st['items']) >= 3)
            close_sheet(pg)

            n = len(st['items'])
            pg.goto(BASE + '#live')
            pg.reload()
            pg.wait_for_selector('.hero h2')
            check(f'{label} persisted', len(S(pg, "LHQStore.get().items")) == n)

            if label == 'desktop':
                pg.wait_for_timeout(1200)
                ok = S(pg, "navigator.serviceWorker.ready.then(r => !!r.active)")
                cached = S(pg, "caches.open('lhq-v3.0.0').then(c => c.keys()).then(k => k.map(r => r.url.split('/').pop()))")
                check('sw v3.0.0 caches new files', ok and all(f in cached for f in ['auto.js', 'live.js', 'loop.js', 'growth.js', 'parts.js']) and 'flow.js' not in cached, cached)
                ctx.set_offline(True)
                pg.reload()
                pg.wait_for_selector('.hero h2', timeout=8000)
                check('offline reload works', True)
                ctx.set_offline(False)
            ctx.close()

        # ---------- v3 → v4 이전 ----------
        ctx = b.new_context(viewport={'width': 390, 'height': 844})
        ctx.add_init_script("""if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded','1'); localStorage.setItem('lhq.installDismissed','1');
          localStorage.setItem('lhq.hq.v3', JSON.stringify({v:3, seq:7, depts:{sns:{status:'막힘'}}, settings:{dayMode:'day'},
            jobs:[{id:'a',code:'J-001',title:'예시 건',command:'x',sample:true,stage:2,status:'work'},
                  {id:'b',code:'J-006',title:'릴스 썸네일 개선',command:'릴스 썸네일 개선해',stage:4,status:'wait',leadReviews:[{by:'muse',ok:true},{by:'pickle',ok:true}]}],
            metrics:{asOf:'2026-12-10',values:{yt_subs:65}}, game:{xp:40,streak:3,badges:['first_approve']}})); }""")
        pg = ctx.new_page()
        pg.on('pageerror', lambda e: errs.append(f'migrate pageerror: {e}'))
        pg.goto(BASE)
        pg.wait_for_selector('.hero h2')
        st = S(pg, "LHQStore.get()")
        mig = [i for i in st['items'] if not i['sample']]
        check('v3 migrated (sample dropped)', len(mig) == 1 and mig[0]['title'] == '릴스 썸네일 개선' and mig[0]['origin'] == 'ceo' and mig[0]['format'] == 'reels', [(i['code'], i['title']) for i in mig])
        check('v3 metrics/settings kept', st['metrics']['values']['yt_subs'] == 65 and st['settings']['dayMode'] == 'day' and st['depts']['sns']['status'] == '막힘')
        ctx.close()
        b.close()
finally:
    srv.terminate()

fails = [r for r in res if not r[1]]
print(f'checks {len(res)} failed {len(fails)}')
for n, ok, info in fails:
    print('FAIL', n, str(info)[:300])
print('errors', len(errs))
for e in errs[:20]:
    print(' ', e)
