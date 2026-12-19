// Recordings, the device's Chinese voice as the fallback, and the answer sounds. Ported from Audio.kt.
// Safari plays sound only after a touch: unlock() is called on the first one.

export class Audio {
  constructor() {
    this.el = new window.Audio();
    this.el.preload = "auto";
    this.words = null;
    fetch("data/audio/words/index.json").then(r => r.json()).then(a => { this.words = new Set(a); }).catch(() => { this.words = new Set(); });
    this.ctx = null;
    this.buffers = null;
    this.unlocked = false;
  }

  /** On the first touch: Safari lets a page make sound only from inside a user gesture. */
  unlock() {
    if (this.unlocked) return;
    this.unlocked = true;
    try {
      this.ctx = new (window.AudioContext || window.webkitAudioContext)();
      this.ctx.resume();
      const names = ["note0", "note1", "note2", "note3", "note4", "note5", "miss"];
      Promise.all(names.map(n => fetch(`data/audio/effects/${n}.wav`).then(r => r.arrayBuffer()).then(b => this.ctx.decodeAudioData(b))))
        .then(list => { this.buffers = list; }).catch(() => { });
    } catch { }
    this.el.muted = true;
    this.el.play().catch(() => { }).finally(() => { this.el.pause(); this.el.muted = false; });
    if ("speechSynthesis" in window) speechSynthesis.getVoices();
  }

  /** The recording of a word, if there is one. */
  wordRecording(text) { return this.words?.has(text) ? `data/audio/words/${text}.m4a` : null; }

  /**
   * Play to the end; resolves false when the recording cannot be played.
   * Aborting the signal stops the sound and resolves at once.
   */
  play(path, speed = 1, signal) {
    return new Promise(resolve => {
      if (signal?.aborted) return resolve(false);
      const el = this.el;
      let done = false;
      const finish = ok => {
        if (done) return; done = true;
        el.onended = el.onerror = null;
        signal?.removeEventListener("abort", stop);
        resolve(ok);
      };
      const stop = () => { el.pause(); finish(false); };
      signal?.addEventListener("abort", stop);
      el.onended = () => finish(true);
      el.onerror = () => finish(false);
      el.src = path.startsWith("data/") ? path : "data/" + path;
      el.playbackRate = speed;
      el.play().then(() => { el.playbackRate = speed; }).catch(() => finish(false));
    });
  }

  /** Say text with the device's Chinese voice; resolves when it is done. */
  speak(text, speed = 0.8, signal) {
    return new Promise(resolve => {
      if (!("speechSynthesis" in window) || signal?.aborted) return resolve(false);
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = "zh-CN";
      u.rate = speed;
      const voice = speechSynthesis.getVoices().find(v => v.lang.replace("_", "-").startsWith("zh-CN"));
      if (voice) u.voice = voice;
      let done = false;
      const finish = ok => { if (!done) { done = true; signal?.removeEventListener("abort", stop); resolve(ok); } };
      const stop = () => { speechSynthesis.cancel(); finish(false); };
      signal?.addEventListener("abort", stop);
      u.onend = () => finish(true);
      u.onerror = () => finish(false);
      speechSynthesis.speak(u);
      setTimeout(() => finish(false), 3000 + 1500 * text.length);
    });
  }

  stop() { this.el.pause(); if ("speechSynthesis" in window) speechSynthesis.cancel(); }

  /** Note k of the scale, staying on the top two once it is reached; -1 is the sound of a wrong answer. */
  effect(k) {
    if (!this.ctx || !this.buffers) return;
    const notes = 6;
    const i = k < 0 ? 6 : k < notes ? k : notes - 1 - (k - notes + 1) % 2;
    const src = this.ctx.createBufferSource();
    const gain = this.ctx.createGain();
    gain.gain.value = 0.6;
    src.buffer = this.buffers[i];
    src.connect(gain).connect(this.ctx.destination);
    src.start();
  }
}

/** Wait, or stop waiting when the signal is aborted. */
export function delay(ms, signal) {
  return new Promise(resolve => {
    const t = setTimeout(resolve, ms);
    signal?.addEventListener("abort", () => { clearTimeout(t); resolve(); });
  });
}
