/*
 * 음성 입력(받아쓰기)과 음성 출력(브리핑 읽기).
 * - 받아쓰기는 브라우저의 Web Speech API를 쓴다. 지원하지 않거나 막혀 있으면
 *   입력창에 커서를 두고 휴대폰 키보드의 마이크(받아쓰기)를 쓰도록 안내한다.
 * - 외부 서버나 유료 API를 쓰지 않는다.
 */
(function () {
  'use strict';
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  let rec = null;

  function supported() { return Boolean(SR); }

  function listen(h) {
    if (!SR) { h.onError && h.onError('unsupported'); return false; }
    stop();
    let finalText = '';
    try {
      rec = new SR();
      rec.lang = 'ko-KR';
      rec.interimResults = true;
      rec.continuous = false;
      rec.maxAlternatives = 1;
      rec.onresult = (e) => {
        let interim = '';
        for (let i = e.resultIndex; i < e.results.length; i++) {
          const r = e.results[i];
          if (r.isFinal) finalText += r[0].transcript;
          else interim += r[0].transcript;
        }
        h.onText && h.onText((finalText + interim).trim());
      };
      rec.onerror = (e) => { h.onError && h.onError(e.error || 'error'); };
      rec.onend = () => { rec = null; h.onEnd && h.onEnd(finalText.trim()); };
      rec.start();
      return true;
    } catch (e) {
      rec = null;
      h.onError && h.onError('start-failed');
      return false;
    }
  }

  function stop() {
    if (rec) { try { rec.stop(); } catch (e) { /* 이미 끝남 */ } }
  }

  function canSpeak() { return 'speechSynthesis' in window && typeof window.SpeechSynthesisUtterance === 'function'; }

  // 숫자 기호를 읽기 좋게 바꾼다
  function speakable(text) {
    return String(text)
      .replace(/([+-]?\d+(?:\.\d+)?)%p/g, (m, n) => `${n.replace('+', '플러스 ').replace('-', '마이너스 ')}퍼센트포인트`)
      .replace(/([+-]?\d+(?:\.\d+)?)%/g, (m, n) => `${n.replace('+', '플러스 ').replace('-', '마이너스 ')}퍼센트`)
      .replace(/·/g, ', ');
  }

  function speak(text) {
    if (!canSpeak()) return false;
    try {
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(speakable(text));
      u.lang = 'ko-KR';
      u.rate = 1.05;
      const v = window.speechSynthesis.getVoices().find((x) => /^ko/i.test(x.lang));
      if (v) u.voice = v;
      window.speechSynthesis.speak(u);
      return true;
    } catch (e) {
      return false;
    }
  }

  function stopSpeak() { if (canSpeak()) window.speechSynthesis.cancel(); }

  function koVoice() {
    if (!canSpeak()) return null;
    return window.speechSynthesis.getVoices().find((x) => /^ko/i.test(x.lang)) || null;
  }

  window.LHQVoice = { supported, listen, stop, canSpeak, speak, stopSpeak, speakable, koVoice };
})();
