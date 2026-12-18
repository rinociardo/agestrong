// timer.js — countdowns that stay right when the app is in the background:
// they store their end time and recompute from the clock on every tick.

export function countdown(seconds, { onTick, onEnd, now = () => Date.now() } = {}) {
  let end = now() + seconds * 1000;
  let left = seconds, stopped = false, paused = null;
  const tick = () => {
    if (stopped || paused != null) return;
    const ms = end - now();
    const s = Math.max(0, Math.ceil(ms / 1000));
    if (s !== left) { left = s; onTick && onTick(s); }
    if (ms <= 0) { stopped = true; clearInterval(id); onEnd && onEnd(); }
  };
  const id = setInterval(tick, 200);
  onTick && onTick(seconds);
  return {
    get left() { return left; },
    add(sec) { end += sec * 1000; tick(); },
    stop() { stopped = true; clearInterval(id); },
    pause() { if (paused == null) paused = end - now(); },
    resume() { if (paused != null) { end = now() + paused; paused = null; } },
    elapsed() { return seconds - left; },
  };
}
