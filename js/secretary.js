/*
 * 비서실장 레비: 사장의 명령을 받아 스스로 판단해 팀·담당자에게 나눠 준다.
 * 외부 AI 없이 규칙으로 판단하고, 왜 그렇게 배정했는지 이유를 함께 남긴다.
 *  1) 여러 일을 한 번에 말하면 "그리고 / 그 다음 / 끝나면 / 하고 나서 / 줄바꿈"으로 나눈다.
 *  2) 직원 이름이 나오면 그 직원에게, 없으면 팀별 단어 점수로 팀을 고르고 팀장에게 맡긴다.
 *  3) 우선순위·마감·자율성은 문장 전체와 각 부분에서 읽는다.
 */
(function () {
  'use strict';
  const CFG = window.LHQ_CONFIG;
  const Cmd = window.LHQCommand;

  const SPLIT = /\s*(?:그리고|그\s*다음(?:에)?|한\s*다음(?:에)?|하고\s*나서|끝나면|이어서|\n)+\s*/;
  const IMPERATIVE = /(해\s*줘|해\s*주세요|하세요|해라|해\s*줄래|부탁|만들어|올려|정리해|작성|검증해|찍어|준비해|분석해|써\s*줘|확인해\s*줘|조사해|업데이트해|뽑아|짜\s*줘|기획해|맡겨|시켜|진행해|넣어|보내)/;
  const QUESTION = /\?\s*$|어때|어떻게\s*돼|뭐야|뭐\s*있|몇\s*건|얼마|현황|상황|알려\s*줘|됐어|했어\s*$|있어\s*$|누가/;

  const agentOf = (id) => CFG.agents.find((a) => a.id === id);
  const teamOf = (id) => CFG.teams.find((t) => t.id === id);

  function scoreTeams(text) {
    return CFG.teams.map((t) => {
      const hits = text.match(new RegExp(t.kw.source, 'g')) || [];
      return { id: t.id, score: hits.length, words: hits.slice(0, 3) };
    }).sort((a, b) => b.score - a.score);
  }

  function pickMember(teamId, text) {
    const hit = CFG.aliases.find((a) => a.agent && a.dept === teamId && a.re.test(text));
    if (hit) return hit.agent;
    return teamOf(teamId).lead;
  }

  function isQuestion(q) { return QUESTION.test(q) && !IMPERATIVE.test(q); }
  function isCommand(q) { return IMPERATIVE.test(q); }

  // 명령 하나를 여러 업무로 나눠 배정안을 만든다
  function plan(text) {
    const whole = Cmd.parse(text);
    if (whole.intent !== 'task') return whole;
    const parts = text.split(SPLIT).map((s) => s.trim()).filter((s) => s.replace(/[\s,.]/g, '').length >= 2);
    const items = [];
    let prev = null;
    (parts.length ? parts : [text]).forEach((part) => {
      const p = Cmd.parse(part);
      const named = CFG.aliases.find((a) => a.agent && a.re.test(part));
      let team;
      let agent;
      let reason;
      const ranked0 = scoreTeams(part);
      const makeScore = (ranked0.find((r) => r.id === 'make') || {}).score || 0;
      const uploads = /올려|업로드|게시|발행/.test(part);
      const namedTeam = named ? agentOf(named.agent).dept : null;
      // 만들고 올리는 일은 제작팀(제작)과 SNS채널팀(게시)으로 나눠 맡긴다
      if (makeScore > 0 && uploads && (!namedTeam || namedTeam === 'sns' || namedTeam === 'make')) {
        const maker = namedTeam === 'make' ? named.agent : pickMember('make', part);
        const poster = namedTeam === 'sns' ? named.agent : pickMember('sns', part);
        const base = { priority: p.priority !== '보통' ? p.priority : whole.priority, autonomy: p.autonomy !== '확인 후' ? p.autonomy : whole.autonomy, due: p.due || whole.due };
        items.push(Object.assign({ text: `[제작] ${p.text || part}`, dept: 'make', agent: maker, reason: `제작과 게시가 함께 있어 나눔 · 제작은 ${agentOf(maker).name}` }, base));
        items.push(Object.assign({ text: `[게시] ${p.text || part} (제작본 받아서 게시)`, dept: 'sns', agent: poster, reason: `게시는 ${agentOf(poster).name}` }, base));
        prev = 'sns';
        return;
      }
      if (named) {
        agent = named.agent;
        team = agentOf(agent).dept;
        reason = `${agentOf(agent).name}을(를) 직접 지목`;
      } else {
        const ranked = scoreTeams(part);
        if (ranked[0].score > 0) {
          team = ranked[0].id;
          reason = `'${ranked[0].words.join("', '")}' → ${teamOf(team).name}`;
        } else if (prev) {
          team = prev;
          reason = `앞 지시와 같은 ${teamOf(team).name}`;
        } else {
          team = 'plan';
          reason = '맞는 팀이 분명하지 않아 전략기획팀이 먼저 검토';
        }
        agent = pickMember(team, part);
        if (agent === teamOf(team).lead) reason += ` · 팀장 ${agentOf(agent).name}`;
        else reason += ` · ${agentOf(agent).name}`;
      }
      items.push({
        text: p.text || part,
        dept: team,
        agent,
        priority: p.priority !== '보통' ? p.priority : whole.priority,
        autonomy: p.autonomy !== '확인 후' ? p.autonomy : whole.autonomy,
        due: p.due || whole.due,
        reason
      });
      prev = team;
    });
    return { intent: 'task', items };
  }

  window.LHQSecretary = { plan, isQuestion, isCommand, scoreTeams };
})();
