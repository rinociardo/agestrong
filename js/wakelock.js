// wakelock.js — keeps the screen on during a session (FR-7). Reliable in
// home-screen apps from iOS 18.4; re-acquired when the app comes back.

let sentinel = null, wanted = false;
const listeners = new Set();
const notify = () => listeners.forEach(f => f(status()));

export const supported = () => typeof navigator !== 'undefined' && 'wakeLock' in navigator;
export function status() { return !supported() ? 'unsupported' : sentinel && !sentinel.released ? 'on' : 'off'; }
export function onChange(f) { listeners.add(f); return () => listeners.delete(f); }

async function acquire() {
  if (!supported() || !wanted || document.visibilityState !== 'visible') return;
  try {
    sentinel = await navigator.wakeLock.request('screen');
    sentinel.addEventListener('release', notify);
  } catch { sentinel = null; }
  notify();
}

export async function keepAwake() { wanted = true; await acquire(); }
export async function release() {
  wanted = false;
  try { await sentinel?.release(); } catch {}
  sentinel = null; notify();
}
if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => { if (wanted && document.visibilityState === 'visible') acquire(); });
