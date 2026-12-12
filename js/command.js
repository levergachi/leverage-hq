/*
 * 말이나 글로 내린 명령을 해석한다. 외부 AI를 부르지 않고 규칙으로만 처리한다.
 * 예) "뮤즈, 원복 계산 쇼츠 기획안 금요일까지 급하게"
 *   → 담당 뮤즈(기획팀), 우선순위 높음, 마감 이번 금요일
 */
(function () {
  'use strict';
  const CFG = window.LHQ_CONFIG;
  const Store = window.LHQStore;

  const DAYS = ['일', '월', '화', '수', '목', '금', '토'];

  function addDays(d, n) {
    const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    x.setDate(x.getDate() + n);
    return x;
  }

  function parseDue(t, base) {
    const today = base || new Date();
    let m;
    if (/오늘/.test(t)) return addDays(today, 0);
    if (/내일/.test(t)) return addDays(today, 1);
    if (/모레/.test(t)) return addDays(today, 2);
    if ((m = t.match(/(\d{1,2})\s*월\s*(\d{1,2})\s*일/))) {
      let d = new Date(today.getFullYear(), Number(m[1]) - 1, Number(m[2]));
      if (d < addDays(today, 0)) d = new Date(today.getFullYear() + 1, Number(m[1]) - 1, Number(m[2]));
      return d;
    }
    if ((m = t.match(/(\d{1,2})\s*일\s*(까지|마감|전)/))) {
      let d = new Date(today.getFullYear(), today.getMonth(), Number(m[1]));
      if (d < addDays(today, 0)) d = new Date(today.getFullYear(), today.getMonth() + 1, Number(m[1]));
      return d;
    }
    if ((m = t.match(/(\d{1,2})\s*일\s*(안에|이내|뒤|후)/))) return addDays(today, Number(m[1]));
    const nextWeek = /다음\s*주/.test(t);
    if ((m = t.match(/([월화수목금토일])요일/))) {
      const target = DAYS.indexOf(m[1]);
      let diff = (target - today.getDay() + 7) % 7;
      if (nextWeek) diff += 7;
      return addDays(today, diff);
    }
    if (/이번\s*주/.test(t)) return addDays(today, (5 - today.getDay() + 7) % 7);
    if (nextWeek) return addDays(today, ((5 - today.getDay() + 7) % 7) + 7);
    return null;
  }

  function cleanTitle(t) {
    return t
      .replace(/^(레비|비서|뮤즈|클로드|지피티|GPT|피클맨|피클|타입캐스트|일레븐랩스|일레븐|제미나이|신호봇|개미시티|블로그|유튜브|인스타)\s*(야|아|님|씨|실장님)?\s*[,.]?\s*/i, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function parse(text, base) {
    const t = String(text || '').trim();
    if (!t) return { intent: 'empty' };
    const short = t.length <= 18;

    if (short && /(성적표|성적|성장)\s*(보여|열어|확인|$)/.test(t)) return { intent: 'nav', route: 'growth', label: '성장 화면 열기' };
    if (short && /(결재\s*함|결정\s*함|관제)\s*(보여|열어|확인|$)?/.test(t) && /보여|열어|확인|함$|관제/.test(t)) return { intent: 'nav', route: 'live', label: '관제 열기' };
    if (short && /(보드|루프|할\s*일\s*목록|업무\s*목록|진행\s*현황|파이프\s*라인)\s*(보여|열어|$)/.test(t)) return { intent: 'nav', route: 'loop', label: '루프 열기' };
    if (/회의/.test(t) && /(소집|열어|시작|모여|모아)/.test(t)) {
      const hit = CFG.aliases.find((a) => a.re.test(t.replace(/회의.*/, '')));
      return { intent: 'meeting', dept: hit && !/전사|전원|모두|다/.test(t) ? hit.dept : null, label: '회의 소집' };
    }
    if (short && /브리핑|보고\s*(읽어|들려)|상황\s*(읽어|알려)/.test(t)) return { intent: 'briefing', label: '브리핑 듣기' };

    let agent = null;
    let dept = null;
    for (const a of CFG.aliases) {
      if (a.re.test(t)) { agent = a.agent; dept = a.dept; break; }
    }

    let priority = '보통';
    if (/긴급|급하게|급히|급해|최우선|당장|바로|ASAP|우선\s*처리/i.test(t)) priority = '높음';
    else if (/천천히|여유|나중에|시간\s*날\s*때|급하지\s*않/.test(t)) priority = '낮음';

    let autonomy = '확인 후';
    if (/결재|컨펌|승인\s*받/.test(t)) autonomy = '대표 결재';
    else if (/알아서|자율|맡길게|맡긴다/.test(t)) autonomy = '자율';

    const d = parseDue(t, base);
    return {
      intent: 'task',
      text: cleanTitle(t) || t,
      dept: dept || 'plan',
      deptGuessed: !dept,
      agent,
      priority,
      autonomy,
      due: d ? Store.localDate(d) : null
    };
  }

  window.LHQCommand = { parse, parseDue };
})();
