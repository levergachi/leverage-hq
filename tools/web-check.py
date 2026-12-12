#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""레버가치 오피스 정적 웹 점검 (Playwright) — 폰 390px · PC 1440px

사용: LD_LIBRARY_PATH=/workspace/.libs python3 tools/web-check.py <앱 폴더 또는 https://…/> <결과 폴더>

확인
  - 콘솔 error/warning 0건, pageerror 0건 (외부 요청 0)
  - 3초 안에 첫 화면, 제목·탭·상태 줄
  - live_feed 시드로 실제 상태(완료·진행 건, 실행 기록, 지표)가 뜨는지 — 예시 세계가 아니라
  - 오피스: 일하는 캐릭터/쉬는 캐릭터, 작업 라벨, 직급·XP, 회사 Lv.1~50
  - 브리핑 음성(briefing.mp3) 로드·재생 길이, 자막 큐
  - 금기어(riskWords) 비어 있음
  - 가로 넘침 없음
"""
import functools
import http.server
import json
import pathlib
import socketserver
import sys
import threading

from playwright.sync_api import sync_playwright

TARGET = sys.argv[1]
OUT = pathlib.Path(sys.argv[2]).resolve()
OUT.mkdir(parents=True, exist_ok=True)
PORT = 8791

if TARGET.startswith('http'):
    # 이미 배포된 사이트를 그대로 점검한다
    BASE = TARGET if TARGET.endswith('/') else TARGET + '/'
else:
    ROOT = pathlib.Path(TARGET).resolve()

    class Quiet(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a):
            pass

    socketserver.TCPServer.allow_reuse_address = True
    httpd = socketserver.TCPServer(('127.0.0.1', PORT), functools.partial(Quiet, directory=str(ROOT)))
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    BASE = f'http://127.0.0.1:{PORT}/'

res, console, pageerrors = [], [], []

def check(name, ok, detail=''):
    res.append({'name': name, 'ok': bool(ok), 'detail': str(detail)[:400]})

def S(pg, expr):
    return pg.evaluate(expr)

with sync_playwright() as p:
    b = p.chromium.launch()
    for label, vp, mobile, scale in [
        ('mobile', {'width': 390, 'height': 844}, True, 2),
        ('desktop', {'width': 1440, 'height': 900}, False, 1),
    ]:
        ctx = b.new_context(viewport=vp, device_scale_factor=scale, is_mobile=mobile, has_touch=mobile)
        pg = ctx.new_page()
        pg.on('console', lambda m, l=label: console.append(f'{l} {m.type}: {m.text[:200]}') if m.type in ('error', 'warning') else None)
        pg.on('pageerror', lambda e, l=label: pageerrors.append(f'{l} pageerror: {str(e)[:300]}'))
        reqs = []
        pg.on('request', lambda r, l=label: reqs.append(r.url) if not r.url.startswith(BASE) else None)

        pg.goto(BASE, wait_until='load')
        pg.wait_for_timeout(2500)

        check(f'{label} title', pg.title().startswith('레버가치 오피스'), pg.title())
        hero = pg.inner_text('.hero') if pg.locator('.hero').count() else ''
        check(f'{label} 첫 화면 상태 줄', '회사는' in hero or '대표 결정' in hero or '자동 가동' in hero, hero[:120].replace('\n', ' | '))
        check(f'{label} 탭 4개', pg.locator('.tabs a').count() >= 4, pg.locator('.tabs a').count())

        # 시드가 살아 있는지: 피드 기록이 화면에 있어야 한다
        st = S(pg, "() => window.LHQStore.get()")
        items = st.get('items') or []
        runs = st.get('runs') or []
        check(f'{label} 피드에서 온 일감', len(items) >= 5, len(items))
        check(f'{label} 실행 기록', len(runs) >= 5, len(runs))
        check(f'{label} 예시 세계 아님', not any(x.get('sample') or x.get('demo') for x in items), [x.get('code') for x in items][:5])
        check(f'{label} 자동 가동 켜짐', st['control']['autopilot'] is True, st['control']['autopilot'])
        hb = (st.get('heartbeat') or {}).get('at')
        check(f'{label} 마지막 자율 실행 시각', bool(hb), hb)
        check(f'{label} 금기어 비어 있음', st['control']['policy']['riskWords'] == [], st['control']['policy']['riskWords'])

        # 등급 · 직급
        lv = S(pg, "() => window.LHQLevel && window.LHQLevel.get()")
        check(f'{label} 회사 등급 계산', bool(lv) and lv['lv'] >= 8, lv)
        check(f'{label} 등급 1~50', S(pg, "() => window.LHQLevel && window.LHQLevel.max") == 50, S(pg, "() => window.LHQLevel && window.LHQLevel.max"))
        hud = S(pg, "() => (document.querySelector('.hud-btn')||{}).innerText || ''")
        check(f'{label} HUD 에 Lv·게이지', ('Lv.' in hud and '/' in hud), hud[:120].replace('\n', ' '))

        # 오피스 화면
        pg.locator('a[data-route="office"]:visible').first.click()
        pg.wait_for_timeout(2500)
        # 사옥은 픽셀 캔버스에 그린다 → 캔버스가 실제로 칠해졌는지(빈 화면 아님) 확인
        ink = S(pg, """() => { const c = document.querySelector('#officeWrap canvas'); if (!c) return null;
            const g = c.getContext('2d'); const d = g.getImageData(0, 0, c.width, c.height).data;
            const set = new Set(); for (let i = 0; i < d.length; i += 4 * 97) set.add(d[i] + ',' + d[i+1] + ',' + d[i+2]);
            return {w: c.width, h: c.height, colors: set.size}; }""")
        check(f'{label} 사옥 캔버스 렌더', bool(ink) and ink['w'] > 100 and ink['colors'] >= 4, ink)
        labels = S(pg, "() => window.LHQBridge.liveWork()")
        check(f'{label} 작업 라벨', isinstance(labels, dict) and len(labels) >= 1 and all(len(v['label']) <= 12 for v in labels.values()), labels)
        strip = S(pg, "() => (document.getElementById('officeLive')||{}).innerText || ''")
        check(f'{label} 일하는/쉬는 캐릭터 구분', ('일하는 중' in strip and '쉬는 중' in strip), strip[:120].replace('\n', ' | '))
        check(f'{label} 상태 판 직급·XP', any(r in strip for r in ['인턴', '사원', '주임', '대리', '과장', '차장', '팀장', '부장', '이사', '상무']) and 'XP' in strip, strip[:200].replace('\n', ' | '))
        pg.screenshot(path=str(OUT / f'{label}-office.png'))

        # 브리핑 오디오
        audio = S(pg, """() => { const a = document.querySelector('audio'); return a ? {src: a.getAttribute('src'), ready: a.readyState, dur: a.duration} : null; }""")
        check(f'{label} 브리핑 음성 요소', bool(audio) and (audio.get('src') or '').endswith('briefing.mp3'), audio)
        dur = S(pg, "() => { const a = document.querySelector('audio'); return a ? a.duration : null; }")
        check(f'{label} 브리핑 음성 길이', dur and abs(dur - 16.759) < 0.5, dur)
        cues = S(pg, "() => (window.LHQ_BRIEF_AUDIO||{}).cues || []")
        check(f'{label} 자막 큐', len(cues) >= 5, len(cues))

        # 성장 화면
        pg.locator('a[data-route="growth"]:visible').first.click()
        pg.wait_for_timeout(1800)
        card = S(pg, "() => (document.getElementById('companyLevel')||{}).innerText || ''")
        check(f'{label} 성장 탭 등급 카드', 'Lv.' in card and 'XP' in card, card[:160].replace('\n', ' | '))
        pg.screenshot(path=str(OUT / f'{label}-growth.png'))

        ow = S(pg, "() => ({sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth})")
        check(f'{label} 가로 넘침 없음', ow['sw'] <= ow['cw'] + 1, ow)

        # 관제로 돌아와 첫 화면 캡처
        pg.locator('a[data-route="live"]:visible').first.click()
        pg.wait_for_timeout(1200)
        pg.screenshot(path=str(OUT / f'{label}-live.png'))
        pg.screenshot(path=str(OUT / f'{label}-live-full.png'), full_page=True)

        check(f'{label} 바깥 요청 0', len(reqs) == 0, reqs[:5])
        ctx.close()
    b.close()

out = {'checks': res, 'console': console, 'pageerrors': pageerrors}
print(json.dumps(out, ensure_ascii=False, indent=1))
bad = [c for c in res if not c['ok']]
print('FAIL', len(bad), '/', len(res))
for x in bad:
    print(' -', x['name'], x['detail'][:300])
print('console', len(console), 'pageerror', len(pageerrors))
sys.exit(1 if (bad or console or pageerrors) else 0)
