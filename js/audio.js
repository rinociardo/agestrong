// audio.js — beeps (Web Audio) and spoken cues (speech synthesis), FR-7/FR-20.
// iOS: audio and speech only start after a tap, so unlock() is called from the
// "Start session" tap. iOS 17+ honours navigator.audioSession.type = 'playback'
// so beeps sound even with the silent switch on. No vibration on iOS: the
// timer screen flashes instead (architecture §8.4).

let ctx = null;
let voice = null;
let mode = 'voice';            // 'voice' | 'beep' | 'off'

export function setMode(m) { mode = m; if (m !== 'voice') stopSpeaking(); }
export function getMode() { return mode; }

// iOS can leave the AudioContext 'interrupted' (or 'suspended') after the
// ring/silent switch, a call or Siri, and never resume it by itself: beeps
// then stop for good while speech still works (checkpoint 2 iPhone test).
const AC = typeof window !== 'undefined' ? (window.AudioContext || window.webkitAudioContext) : null;

function newContext() {
  try { ctx?.close?.(); } catch {}
  ctx = new AC();
  ctx.onstatechange = () => { if (ctx.state !== 'running' && ctx.state !== 'closed') wake(); };
}

/** Without a tap: try to bring the context back (works once iOS ends the interruption). */
export function wake() {
  try {
    if (!ctx || !AC) return;
    if (ctx.state === 'closed') return;
    if (ctx.state !== 'running' && document.visibilityState === 'visible') ctx.resume().catch(() => {});
  } catch {}
}

/** From a tap: make sure sound can play. A context that is not running is replaced
 *  (a new one made inside a tap starts running on iOS). */
export function unlock() {
  try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch {}
  try {
    if (AC) {
      if (!ctx || ctx.state !== 'running') newContext();
      if (ctx.state !== 'running') ctx.resume().catch(() => {});
      const o = ctx.createOscillator(), g = ctx.createGain(); g.gain.value = 0.0001;
      o.connect(g).connect(ctx.destination); o.start(); o.stop(ctx.currentTime + 0.02);
    }
  } catch {}
  try {
    if ('speechSynthesis' in window) {
      pickVoice();
      speechSynthesis.resume();
      const u = new SpeechSynthesisUtterance(' '); u.volume = 0; speechSynthesis.speak(u);
    }
  } catch {}
}
if (typeof document !== 'undefined') document.addEventListener('visibilitychange', wake);

function pickVoice() {
  const vs = speechSynthesis.getVoices();
  voice = vs.find(v => v.localService && /^en(-|_)US/i.test(v.lang))
       || vs.find(v => v.localService && /^en/i.test(v.lang))
       || vs.find(v => /^en/i.test(v.lang)) || null;
}
if (typeof window !== 'undefined' && 'speechSynthesis' in window) speechSynthesis.onvoiceschanged = () => pickVoice();

export function beep(freq = 880, ms = 140, vol = 0.35) {
  if (mode === 'off' || !ctx) return;
  wake();
  try {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.value = freq; o.type = 'sine';
    g.gain.setValueAtTime(vol, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + ms / 1000);
    o.connect(g).connect(ctx.destination); o.start(); o.stop(ctx.currentTime + ms / 1000 + 0.02);
  } catch {}
}

/** Say something (voice mode), or beep (beep mode). kind: 'phase' | 'count' | 'end' */
export function cue(text, kind = 'phase') {
  if (mode === 'off') return;
  if (mode === 'beep' || !('speechSynthesis' in window)) {
    if (kind === 'end') { beep(660, 180); setTimeout(() => beep(990, 260), 220); }
    else beep(kind === 'count' ? 660 : 990, kind === 'count' ? 80 : 160);
    return;
  }
  say(text);
}

export function say(text) {
  if (mode !== 'voice' || !('speechSynthesis' in window)) return;
  try {
    speechSynthesis.cancel();
    speechSynthesis.resume();
    const u = new SpeechSynthesisUtterance(text);
    if (voice) u.voice = voice;
    u.rate = 1.05; u.volume = 1;
    speechSynthesis.speak(u);
  } catch {}
}

/** A short sample of the current mode, played when the mode is switched. */
export function sample(word) {
  if (mode === 'voice') say(word);
  else if (mode === 'beep') { beep(660, 120); setTimeout(() => beep(990, 160), 160); }
}

export function stopSpeaking() { try { speechSynthesis.cancel(); } catch {} }

/** The end of a rest or hold: two beeps and a word, whatever the mode allows. */
export function alarm(text = 'go') {
  if (mode === 'off') return;
  wake();
  beep(880, 160); setTimeout(() => beep(1175, 260), 200);
  if (mode === 'voice') setTimeout(() => say(text), 480);
  try { navigator.vibrate?.([200, 100, 200]); } catch {}
}

/** Play a list of timed cues (tempo.js). Returns a stop() function. */
export function playCues(list, onStep) {
  const timers = list.map(c => setTimeout(() => { cue(c.say, c.kind); onStep && onStep(c); }, c.atMs));
  return () => { timers.forEach(clearTimeout); stopSpeaking(); };
}
