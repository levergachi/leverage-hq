#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""미니앱 최신본을 GitHub Pages 정적 웹으로 옮긴다.

  원본  work/mini-apps/levergachi-studio/index.html   (피클 미니앱 빌드 결과, 한 파일)
        work/mini-apps/levergachi-studio/briefing.mp3
        work/hq-v3-miniapp/live_feed/*.json           (최신 상태 스냅샷)

  결과  ./index.html          미니앱 파일 + 정적 웹용 초기 상태 시드
        ./briefing.mp3
        ./live_feed/*.json

미니앱 파일은 그대로 쓰고, 딱 한 곳만 더한다: 피클 브리지(hq_* 키)가 하나도 없는
맨 브라우저에서 열리면 화면이 '예시 세계'로 떠서 폰 미니앱과 숫자가 달라진다.
그래서 LIVE_KEYS 선언 바로 뒤에 live_feed 스냅샷을 심는 블록을 넣어, 처음 연
사람도 미니앱과 같은 최신 상태(완료·진행 건, 실행 기록, 지표, 등급)를 보게 한다.
이미 값이 하나라도 있으면 손대지 않는다(사용자가 웹에서 누른 결과 보존).

사용: python3 tools/sync-miniapp.py
"""
import json
import pathlib
import shutil
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent          # leverage-hq
WORK = ROOT.parent                                             # /workspace/work
SRC = WORK / 'mini-apps' / 'levergachi-studio'
FEED = WORK / 'hq-v3-miniapp' / 'live_feed'

FEED_MAP = {
    'hq_autonomy': 'hq_autonomy.json',
    'hq_tasks_json': 'hq_tasks_json.json',
    'hq_decisions_json': 'hq_decisions_json.json',
    'hq_logs_json': 'hq_logs_json.json',
    'hq_growth_json': 'hq_growth_json.json',
}
ANCHOR = "  const LIVE_KEYS = [K.autonomy, K.tasks, K.decisions, K.logs, K.growth];"
MARK = "LHQ_BOOT_SEED"
TITLE = "  <title>레버가치 오피스</title>"
MARK_PWA = "정적 웹(PWA)"

PWA_HEAD = '''  <title>레버가치 오피스</title>
  <!-- 정적 웹(PWA): 미니앱 빌드에는 없는 홈 화면 설치·오프라인 부분만 배포본에 붙인다 -->
  <link rel="manifest" href="./manifest.webmanifest">
  <link rel="icon" type="image/png" sizes="192x192" href="./icon-192.png">
  <link rel="apple-touch-icon" sizes="180x180" href="./apple-touch-icon.png">'''

PWA_TAIL = '''  <script>
    /* 홈 화면 앱·오프라인용 서비스 워커 (정적 웹에서만) */
    if ('serviceWorker' in navigator && window.isSecureContext) {
      window.addEventListener('load', function () { navigator.serviceWorker.register('./sw.js').catch(function () {}); });
    }
  </script>
</body>'''

SEED_TMPL = '''
  /* ---------- 정적 웹 초기 상태(LHQ_BOOT_SEED) ----------
   * 피클 미니앱에서는 피클맨이 넣어 둔 hq_* 값을 읽지만, GitHub Pages 처럼 브리지가
   * 없는 곳에서는 그 값이 비어 있어 예시 세계가 뜬다. 배포 시점의 live_feed 스냅샷을
   * 심어 두어 처음 연 화면도 미니앱과 같은 상태로 시작하게 한다.
   * 값이 하나라도 이미 있으면 건드리지 않는다. */
  (function seedFeed() {
    const boot = {boot};
    try {
      const live = LIVE_KEYS.some((k) => {
        const v = window.localStorage.getItem(k);
        return v != null && v !== '' && v !== 'null';
      });
      if (live) return;
      Object.keys(boot).forEach((k) => {
        if (boot[k] != null) window.localStorage.setItem(k, typeof boot[k] === 'string' ? boot[k] : JSON.stringify(boot[k]));
      });
    } catch (e) { /* 저장소를 못 쓰면 예시 세계로 뜬다 */ }
  })();
'''


def main():
    html = (SRC / 'index.html').read_text(encoding='utf-8')
    if not (SRC / 'briefing.mp3').exists():
        sys.exit('briefing.mp3 없음: build_briefing.py 먼저 실행')

    feed = {}
    for key, name in FEED_MAP.items():
        p = FEED / name
        if not p.exists():
            sys.exit(f'live_feed 파일 없음: {p}')
        feed[key] = json.loads(p.read_text(encoding='utf-8'))

    if MARK in html:
        sys.exit('이미 시드가 들어간 파일입니다(원본이 오염됐거나 두 번 실행). 미니앱 원본을 다시 빌드하세요.')
    if html.count(ANCHOR) != 1:
        sys.exit(f'LIVE_KEYS 선언을 한 곳에서 찾지 못했습니다(count={html.count(ANCHOR)})')

    seed = SEED_TMPL.replace('{boot}', json.dumps(feed, ensure_ascii=False, separators=(',', ':')))
    html = html.replace(ANCHOR, ANCHOR + '\n' + seed)

    if html.count(TITLE) == 1:
        html = html.replace(TITLE, PWA_HEAD)
    else:
        sys.exit(f'<title> 을 한 곳에서 찾지 못했습니다(count={html.count(TITLE)})')

    if html.count('</body>') == 1:
        html = html.replace('</body>', PWA_TAIL)
    else:
        sys.exit('</body> 를 한 곳에서 찾지 못했습니다')

    (ROOT / 'index.html').write_text(html, encoding='utf-8')
    shutil.copy2(SRC / 'briefing.mp3', ROOT / 'briefing.mp3')

    out_feed = ROOT / 'live_feed'
    out_feed.mkdir(exist_ok=True)
    for name in FEED_MAP.values():
        shutil.copy2(FEED / name, out_feed / name)

    print('index.html', len(html.encode('utf-8')), 'bytes')
    print('briefing.mp3', (ROOT / 'briefing.mp3').stat().st_size, 'bytes')
    print('live_feed', len(FEED_MAP), 'files')


if __name__ == '__main__':
    main()
