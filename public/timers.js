// Small cooking timers for computers. They sit in the header, beep when done, and a click removes them.
import { countdown } from "./times.js";

const $ = id => document.getElementById(id);
export const canTime = matchMedia("(hover: hover) and (pointer: fine)").matches; // phones have better timers of their own
let timers = [], ticking, audio, lastBeep = 0;

export function startTimer(name, seconds) {
  try { audio ??= new AudioContext(); audio.resume(); } catch {} // browsers only allow sound after a click
  const button = document.createElement("button"), label = document.createElement("span"), clock = document.createElement("span");
  const t = { name, clock, button, ends: Date.now() + seconds * 1000 };
  button.type = "button"; button.className = "timer"; button.title = "Click to remove";
  button.setAttribute("aria-label", `Remove timer: ${name}`);
  label.textContent = name; label.className = "name"; clock.className = "clock";
  button.append(label, clock);
  button.onclick = () => { timers = timers.filter(x => x !== t); button.remove(); if (!timers.length) { clearInterval(ticking); ticking = null; } };
  timers.push(t);
  $("timers").append(button);
  ticking ??= setInterval(tick, 250);
  tick();
}

function tick() {
  const now = Date.now();
  let ringing = false;
  for (const t of timers) {
    const left = Math.max(0, Math.ceil((t.ends - now) / 1000));
    t.clock.textContent = left ? countdown(left) : "Done";
    if (left) continue;
    if (!t.done) { t.done = true; t.button.classList.add("done"); $("announce").textContent = `${t.name}: time's up.`; }
    ringing ||= now - t.ends < 60_000; // then it stays marked as done, without the noise
  }
  if (ringing && now - lastBeep > 1800) { lastBeep = now; beep(); }
}

function beep() {
  if (audio?.state !== "running") return;
  for (const at of [0, .25]) {
    const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + at;
    o.frequency.value = 880; o.connect(g).connect(audio.destination);
    g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(.3, t + .02); g.gain.exponentialRampToValueAtTime(.0001, t + .2);
    o.start(t); o.stop(t + .22);
  }
}
