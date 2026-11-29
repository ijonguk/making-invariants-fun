// Reveal whole Korean syllables and emoji together, keeping the full line's layout.
export function dialoguePlayer(story, soundButton, replayButton, readPages, saveProgress) {
  const visible = story.querySelector(".spoken");
  const pending = story.querySelector(".unspoken");
  const transcript = story.querySelector(".transcript");
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const segmenter = typeof Intl.Segmenter === "function" ? new Intl.Segmenter("ko") : null;
  const preference = "invariant-clinic.dialogue-muted";
  let muted = localStorage.getItem(preference) === "yes";
  const Context = window.AudioContext ?? window.webkitAudioContext;
  let audio, master, resume, queuedEffect, timer, currentKey, currentText, currentVoice;
  let lastTone = -Infinity, effectEnds = 0;
  const playing = new Set();
  const pageId = (text, key) => JSON.stringify([key, text]);
  const hasRead = (text, key) => readPages.includes(pageId(text, key));

  function unlock() {
    if (muted || document.hidden) return;
    if (!Context) return;
    try {
      if (!audio) {
        const context = new Context();
        const output = context.createGain();
        output.connect(context.destination);
        audio = context;
        master = output;
      }
      if (audio.state === "running" || resume) return;
      resume = audio.resume().then(() => {
        const name = queuedEffect;
        if (name && audio.state === "running") playEffect(name);
      }).catch(() => {}).finally(() => {
        queuedEffect = undefined;
        resume = undefined;
      });
    } catch { /* Text also works on devices without audio output. */ }
  }
  function activate(event) {
    if (soundButton.contains(event.target)) return;
    if (event.type === "pointerdown" && event.pointerType !== "mouse") return;
    unlock();
  }
  for (const event of ["pointerdown", "pointerup", "click", "keydown"]) {
    document.addEventListener(event, activate, {capture:true});
  }
  function updateSoundButton() {
    soundButton.textContent = muted ? "🔇" : "🔊";
    soundButton.setAttribute("aria-pressed", String(!muted));
    replayButton.disabled = muted || !Context || !currentText;
  }
  updateSoundButton();
  soundButton.onclick = () => {
    muted = !muted;
    if (muted) silence();
    localStorage.setItem(preference, muted ? "yes" : "no");
    updateSoundButton();
    unlock();
  };

  function silence() {
    queuedEffect = undefined;
    effectEnds = 0;
    lastTone = -Infinity;
    for (const oscillator of playing) oscillator.stop();
  }
  document.addEventListener("visibilitychange", () => { if (document.hidden) silence(); });

  function blip(voice, beat) {
    if (muted || audio?.state !== "running" || document.hidden) return;
    const now = audio.currentTime;
    if (now < effectEnds || now - lastTone < 0.072) return;
    lastTone = now;
    const pitch = 210 + (voice % 9) * 23 + (beat % 3) * 12;
    tone(pitch, now, 0.045, voice % 2 ? "sine" : "triangle");
  }

  function tone(pitch, start, duration, wave) {
    const oscillator = audio.createOscillator(), gain = audio.createGain();
    const end = start + duration;
    oscillator.type = wave;
    oscillator.frequency.setValueAtTime(pitch, start);
    oscillator.frequency.exponentialRampToValueAtTime(pitch * 0.85, end);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(0.035, start + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, end);
    oscillator.connect(gain).connect(master);
    oscillator.onended = () => {
      playing.delete(oscillator);
      oscillator.disconnect();
      gain.disconnect();
    };
    oscillator.start(start);
    oscillator.stop(end);
    playing.add(oscillator);
  }

  const cues = {
    place: [650], remove: [300], page: [520], submit: [265, 420],
    unlock: [520, 780], success: [440, 554, 660], counterexample: [370, 247]
  };
  function playEffect(name) {
    if (muted || document.hidden || !Object.hasOwn(cues, name)) return;
    if (audio?.state !== "running") {
      if (resume) queuedEffect = name;
      return;
    }
    const notes = cues[name];
    const duration = notes.length === 1 ? 0.035 : 0.09;
    const start = audio.currentTime;
    effectEnds = Math.max(effectEnds, start + (notes.length - 1) * 0.085 + duration);
    notes.forEach((pitch, i) => tone(pitch, start + i * 0.085, duration, "sine"));
  }

  function finish() {
    clearTimeout(timer);
    visible.textContent = currentText ?? "";
    pending.textContent = "";
    story.classList.remove("revealing");
    story.removeAttribute("tabindex");
    if (currentKey !== undefined && !hasRead(currentText, currentKey)) {
      readPages.push(pageId(currentText, currentKey));
      saveProgress();
    }
  }
  story.onclick = finish;
  story.onkeydown = event => {
    if (event.key === "Enter" || event.key === " ") { event.preventDefault(); finish(); }
  };
  reduced.addEventListener("change", () => { if (reduced.matches) finish(); });
  replayButton.onclick = () => {
    if (replayButton.disabled) return;
    unlock();
    finish();
    playDialogue(false);
  };

  function showDialogue(text, key, voice) {
    if (key === currentKey && text === currentText) return;
    clearTimeout(timer);
    currentKey = key;
    currentText = text;
    currentVoice = voice;
    transcript.textContent = text;
    updateSoundButton();
    if (hasRead(text, key) || !text) { finish(); return; }
    if (reduced.matches) {
      finish();
      if (!muted && audio) playDialogue(false);
    } else {
      playDialogue(true);
    }
  }

  function playDialogue(reveal) {
    const text = currentText;
    const parts = segmenter ? Array.from(segmenter.segment(text), part => part.segment) : Array.from(text);
    let index = 0, offset = 0;
    if (reveal) {
      visible.textContent = "";
      pending.textContent = text;
      story.classList.add("revealing");
      story.tabIndex = 0;
    }
    function tick() {
      // A user gesture can start Web Audio asynchronously. Keep the first syllables
      // when it resumes promptly, while allowing the text to proceed if it does not.
      if (index === 0 && resume && audio?.state !== "running" && !muted && performance.now() < startBy) {
        timer = setTimeout(tick, 16);
        return;
      }
      const part = parts[index++];
      if (reveal) {
        offset += part.length;
        visible.textContent = text.slice(0, offset);
        pending.textContent = text.slice(offset);
      }
      if (/[\p{L}\p{N}]/u.test(part)) blip(currentVoice, index);
      if (index === parts.length) { finish(); return; }
      timer = setTimeout(tick, /[.!?…]/u.test(part) ? 75 : /[,，]/u.test(part) ? 42 : 14);
    }
    const startBy = performance.now() + 200;
    tick();
  }
  return {showDialogue, playEffect, hasRead};
}
