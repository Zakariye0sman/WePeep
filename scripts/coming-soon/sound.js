// The soundtrack of prosophic.com's opening (stage.js), made by the browser as it plays: nothing is recorded or
// downloaded. Browsers let a page make sound only once the visitor has touched it, clicked or pressed a key, so the
// film starts silent and the music comes in at the first touch, at the moment the film has reached, and stays in step
// with it. The times are the film's own (stage.js, MOMENTS).

const NOTE = (name) => {
  const m = /^([A-G])(#|b)?(-?\d)$/.exec(name);
  const steps = { C: -9, D: -7, E: -5, F: -4, G: -2, A: 0, B: 2 }[m[1]] + (m[2] === "#" ? 1 : m[2] === "b" ? -1 : 0);
  return 440 * 2 ** ((steps + (Number(m[3]) - 4) * 12) / 12);
};

/** How loud the whole mix is (below full scale, with the compressor catching the peaks). */
const LEVEL = 0.55;

export function soundtrack(MOMENTS) {
  let c = null;
  let out = null;
  let verb = null;
  let echo = null;
  let zero = 0;   // (the audio clock's time at the film's 0)
  let noise = null;
  const at = (moment) => zero + moment;

  function build() {
    const Context = window.AudioContext || window.webkitAudioContext;
    if (!Context) return false;
    c = new Context();
    const squeeze = c.createDynamicsCompressor();
    squeeze.threshold.value = -18;
    squeeze.ratio.value = 10;
    out = c.createGain();
    out.gain.value = LEVEL;
    out.connect(squeeze);
    squeeze.connect(c.destination);
    // (a hall: a long, dark reverberation, made from noise that dies away)
    verb = c.createConvolver();
    const length = Math.floor(c.sampleRate * 3.6);
    const hall = c.createBuffer(2, length, c.sampleRate);
    for (let side = 0; side < 2; side++) {
      const data = hall.getChannelData(side);
      for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length) ** 2.6;
    }
    verb.buffer = hall;
    const wet = c.createGain();
    wet.gain.value = 0.42;
    verb.connect(wet);
    wet.connect(out);
    // (an echo, for the spotlight's thud)
    echo = c.createDelay(1);
    echo.delayTime.value = 0.34;
    const back = c.createGain();
    back.gain.value = 0.38;
    const darker = c.createBiquadFilter();
    darker.type = "lowpass";
    darker.frequency.value = 900;
    echo.connect(darker);
    darker.connect(back);
    back.connect(echo);
    darker.connect(out);
    noise = c.createBuffer(2, c.sampleRate * 2, c.sampleRate);
    for (let side = 0; side < 2; side++) {
      const data = noise.getChannelData(side);
      let brown = 0;
      for (let i = 0; i < data.length; i++) {
        const white = Math.random() * 2 - 1;
        brown = (brown + 0.02 * white) / 1.02;
        data[i] = side === 0 ? white : brown * 3.5;
      }
    }
    return true;
  }

  // ---- instruments
  const send = (node, dry = 1, wet = 0.4, echoed = 0) => {
    const d = c.createGain();
    d.gain.value = dry;
    node.connect(d);
    d.connect(out);
    if (wet) {
      const w = c.createGain();
      w.gain.value = wet;
      node.connect(w);
      w.connect(verb);
    }
    if (echoed) {
      const e = c.createGain();
      e.gain.value = echoed;
      node.connect(e);
      e.connect(echo);
    }
  };
  /** Noise (white, or the deeper "brown"), through a filter, shaped by an envelope. */
  function hiss({ from, to, brown = false, type = "lowpass", freq = 800, freqTo = null, q = 0.7, peak = 0.5, attack = 0.01, wet = 0.4, echoed = 0, pan = 0 }) {
    const source = c.createBufferSource();
    source.buffer = noise;
    source.loop = true;
    const filter = c.createBiquadFilter();
    filter.type = type;
    filter.frequency.setValueAtTime(freq, from);
    if (freqTo) filter.frequency.exponentialRampToValueAtTime(freqTo, to);
    filter.Q.value = q;
    const level = c.createGain();
    level.gain.setValueAtTime(0.0001, from);
    level.gain.exponentialRampToValueAtTime(peak, from + attack);
    level.gain.exponentialRampToValueAtTime(0.0001, to);
    const split = c.createChannelSplitter(2);
    source.connect(split);
    split.connect(filter, brown ? 1 : 0);
    filter.connect(level);
    let last = level;
    if (pan && c.createStereoPanner) {
      const p = c.createStereoPanner();
      p.pan.value = pan;
      level.connect(p);
      last = p;
    }
    send(last, 1, wet, echoed);
    source.start(from, Math.random());
    source.stop(to + 0.05);
  }
  /** A falling tone: the body of a drum, a thud, a boom. */
  function drop({ from, f1, f2, length, peak = 0.8, wet = 0.3, echoed = 0, type = "sine" }) {
    const o = c.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f1, from);
    o.frequency.exponentialRampToValueAtTime(f2, from + length * 0.7);
    const level = c.createGain();
    level.gain.setValueAtTime(0.0001, from);
    level.gain.exponentialRampToValueAtTime(peak, from + 0.008);
    level.gain.exponentialRampToValueAtTime(0.0001, from + length);
    o.connect(level);
    send(level, 1, wet, echoed);
    o.start(from);
    o.stop(from + length + 0.05);
  }
  /** A bowed or blown chord: detuned saws through a filter that opens. */
  function chord({ notes, from, to, peak = 0.05, attack = 0.6, release = 0.5, cutoff = 500, cutoffTo = 2200, type = "sawtooth", wet = 0.55, detune = 8, vibrato = 4 }) {
    const filter = c.createBiquadFilter();
    filter.type = "lowpass";
    filter.Q.value = 0.8;
    filter.frequency.setValueAtTime(cutoff, from);
    filter.frequency.linearRampToValueAtTime(cutoffTo, Math.min(to, from + attack * 1.6));
    const level = c.createGain();
    level.gain.setValueAtTime(0.0001, from);
    level.gain.linearRampToValueAtTime(peak, from + attack);
    level.gain.setValueAtTime(peak, Math.max(from + attack, to - release));
    level.gain.linearRampToValueAtTime(0.0001, to);
    filter.connect(level);
    send(level, 1, wet);
    const wobble = c.createOscillator();
    wobble.frequency.value = 5.2;
    const depth = c.createGain();
    depth.gain.value = vibrato;
    wobble.connect(depth);
    wobble.start(from);
    wobble.stop(to + 0.1);
    for (const name of notes) {
      for (const cents of [-detune, detune]) {
        const o = c.createOscillator();
        o.type = type;
        o.frequency.value = typeof name === "number" ? name : NOTE(name);
        o.detune.value = cents;
        depth.connect(o.detune);
        o.connect(filter);
        o.start(from);
        o.stop(to + 0.1);
      }
    }
  }
  /** A short plucked string. */
  function pluck(name, from, peak = 0.05, cutoff = 1400) {
    const o = c.createOscillator();
    o.type = "sawtooth";
    o.frequency.value = NOTE(name);
    const filter = c.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(cutoff, from);
    filter.frequency.exponentialRampToValueAtTime(200, from + 0.2);
    const level = c.createGain();
    level.gain.setValueAtTime(0.0001, from);
    level.gain.exponentialRampToValueAtTime(peak, from + 0.006);
    level.gain.exponentialRampToValueAtTime(0.0001, from + 0.22);
    o.connect(filter);
    filter.connect(level);
    send(level, 1, 0.25);
    o.start(from);
    o.stop(from + 0.25);
  }
  /** A bell (frequency modulation): the chime, the stars of sound over the logo. */
  function bell(name, from, peak = 0.08, length = 3.2) {
    const f = typeof name === "number" ? name : NOTE(name);
    const carrier = c.createOscillator();
    carrier.frequency.value = f;
    const mod = c.createOscillator();
    mod.frequency.value = f * 1.4;
    const index = c.createGain();
    index.gain.setValueAtTime(f * 2.2, from);
    index.gain.exponentialRampToValueAtTime(f * 0.05, from + length * 0.6);
    mod.connect(index);
    index.connect(carrier.frequency);
    const level = c.createGain();
    level.gain.setValueAtTime(0.0001, from);
    level.gain.exponentialRampToValueAtTime(peak, from + 0.005);
    level.gain.exponentialRampToValueAtTime(0.0001, from + length);
    carrier.connect(level);
    send(level, 1, 0.7);
    carrier.start(from);
    mod.start(from);
    carrier.stop(from + length + 0.05);
    mod.stop(from + length + 0.05);
  }
  function chirp(from, f1, f2, length, pan, peak) {
    const o = c.createOscillator();
    o.frequency.setValueAtTime(f1, from);
    o.frequency.exponentialRampToValueAtTime(f2, from + length);
    const level = c.createGain();
    level.gain.setValueAtTime(0.0001, from);
    level.gain.exponentialRampToValueAtTime(peak, from + length * 0.25);
    level.gain.exponentialRampToValueAtTime(0.0001, from + length);
    o.connect(level);
    let last = level;
    if (c.createStereoPanner) {
      const p = c.createStereoPanner();
      p.pan.value = pan;
      level.connect(p);
      last = p;
    }
    send(last, 1, 0.3);
    o.start(from);
    o.stop(from + length + 0.02);
  }
  const taiko = (from, peak = 0.7) => {
    drop({ from, f1: 120, f2: 46, length: 0.55, peak, wet: 0.25 });
    hiss({ from, to: from + 0.12, brown: true, freq: 500, peak: peak * 0.5, wet: 0.2 });
  };
  const snare = (from, peak = 0.22) => {
    hiss({ from, to: from + 0.16, type: "highpass", freq: 1500, peak, wet: 0.25 });
    drop({ from, f1: 230, f2: 160, length: 0.1, peak: peak * 0.6, wet: 0.1 });
  };

  // ---- the score, moment by moment: [when it starts, when it is over, what plays]. A part already under way when the
  // music comes in starts where it would be; something struck (a drum, the boom) is not played late.
  const M = MOMENTS;
  const parts = [
    // the bass rumble, from the dark
    [M.rumble, M.thunder + 0.5, true, (from, to) => {
      chord({ notes: [36.7, 55], from, to, type: "sine", peak: 0.32, attack: Math.max(0.4, at(M.spotlight) - from), release: 0.8, cutoff: 200, cutoffTo: 260, wet: 0.2, vibrato: 0 });
      hiss({ from, to, brown: true, freq: 110, peak: 0.28, attack: 1.2, wet: 0.2 });
    }],
    // the spotlight: a heavy thud, echoing round the empty stage
    [M.spotlight, M.spotlight + 2, false, (from) => {
      drop({ from, f1: 95, f2: 30, length: 1.6, peak: 1.0, wet: 0.6, echoed: 0.55 });
      hiss({ from, to: from + 0.35, brown: true, freq: 320, peak: 0.55, wet: 0.6, echoed: 0.4 });
    }],
    // the stage lights, one by one, each with a swell of strings
    ...M.lights.map((when, i) => [when, M.thunder + 0.4, true, (from, to) => chord({ notes: [["D3", "A3"], ["F3", "D4"], ["A3", "A4"], ["D4", "F4"]][i], from, to, peak: 0.045, attack: 1.1, release: 0.6, cutoff: 350, cutoffTo: 1800 })]),
    // morning: wind and birdsong
    [M.lights[2] - 0.4, M.vortex, true, (from, to) => hiss({ from, to, type: "bandpass", freq: 600, freqTo: 900, q: 0.6, peak: 0.07, attack: 1.5, wet: 0.3 })],
    [M.lights[2], M.thunder, false, (from, to) => {
      for (let when = from + 0.2; when < to - 0.3; when += 0.35 + Math.random() * 0.6) {
        const pan = Math.random() * 1.6 - 0.8;
        const pitch = 0.85 + Math.random() * 0.4;
        for (let k = 0; k < 2 + Math.floor(Math.random() * 3); k++) chirp(when + k * 0.11, 2700 * pitch, 3900 * pitch, 0.075, pan, 0.03);
      }
    }],
    // thunder, then the gust
    [M.thunder, M.thunder + 4, false, (from) => {
      hiss({ from, to: from + 0.3, type: "highpass", freq: 1200, peak: 0.25, wet: 0.5, pan: -0.3 });
      hiss({ from: from + 0.05, to: from + 3.6, brown: true, freq: 260, peak: 0.6, attack: 0.25, wet: 0.6 });
      drop({ from: from + 0.1, f1: 60, f2: 28, length: 3, peak: 0.5, wet: 0.4 });
    }],
    [M.thunder + 1.1, M.thunder + 3.5, false, (from) => hiss({ from, to: from + 2.4, brown: true, freq: 200, peak: 0.35, attack: 0.4, wet: 0.6, pan: 0.4 })],
    [M.gust - 0.1, M.vortex + 0.5, true, (from, to) => hiss({ from, to, type: "bandpass", freq: 300, freqTo: 1700, q: 0.9, peak: 0.3, attack: 0.8, wet: 0.4 })],
    // the storm: rising strings and drums
    ...[[["D3", "F3", "A3"], 0, 1], [["Bb2", "D3", "F3"], 1, 2], [["C3", "E3", "G3"], 2, 2.5], [["D3", "F3", "A3", "D4"], 2.5, 3.5], [["Bb2", "F3", "Bb3", "D4"], 3.5, 4], [["C3", "G3", "C4", "E4"], 4, 4.5], [["A2", "E3", "A3", "C#4", "E4"], 4.5, 5.45]].map(([notes, a, b], i) => [
      M.gust + a, M.gust + b, true, (from, to) => chord({ notes, from, to, peak: 0.035 + i * 0.008, attack: 0.25, release: 0.08, cutoff: 600 + i * 300, cutoffTo: 1600 + i * 450, wet: 0.45 }),
    ]),
    [M.gust, M.freeze, false, (from, to) => {
      const line = ["D3", "D3", "F3", "D3", "A3", "D3", "F3", "D3"];
      let n = Math.round((from - at(M.gust)) / 0.25);
      for (let when = at(M.gust) + n * 0.25; when < to - 0.01; when += 0.25, n++) {
        if (when < from - 0.01) continue;
        const k = (when - at(M.gust)) / (to - at(M.gust));
        pluck(line[n % 8], when, 0.03 + k * 0.05, 900 + k * 2600);
      }
    }],
    [M.gust, M.freeze, false, (from, to) => {
      for (let when = at(M.gust); when < to - 0.02; ) {
        const step = when < at(M.vortex) ? 1 : when < at(M.freeze) - 1.05 ? 0.5 : 0.25;
        if (when >= from - 0.01) {
          taiko(when, when < at(M.vortex) ? 0.55 : 0.8);
          if (when >= at(M.vortex) && step <= 0.5) snare(when + step / 2, 0.16);
        }
        when += step;
      }
      // (the roll into the peak)
      for (let when = to - 0.55; when < to - 0.02; when += 0.0625) if (when >= from) snare(when, 0.1 + (when - (to - 0.55)) * 0.5);
    }],
    // the vortex: voices, and a rise to the top
    [M.vortex, M.freeze, true, (from, to) => chord({ notes: ["D4", "A4", "D5"], from, to, type: "triangle", peak: 0.05, attack: 1.4, release: 0.02, cutoff: 900, cutoffTo: 1300, wet: 0.7, vibrato: 7 })],
    [M.freeze - 1.6, M.freeze, true, (from, to) => {
      hiss({ from, to, type: "highpass", freq: 800, freqTo: 6000, peak: 0.25, attack: Math.max(0.05, to - from - 0.05), wet: 0.4 });
      const o = c.createOscillator();
      o.type = "sawtooth";
      o.frequency.setValueAtTime(110, from);
      o.frequency.exponentialRampToValueAtTime(880, to);
      const level = c.createGain();
      level.gain.setValueAtTime(0.0001, from);
      level.gain.exponentialRampToValueAtTime(0.05, to - 0.02);
      level.gain.linearRampToValueAtTime(0, to);
      o.connect(level);
      send(level, 1, 0.3);
      o.start(from);
      o.stop(to + 0.01);
    }],
    // (everything stops: a beat of silence; then the boom)
    [M.boom, M.boom + 5, false, (from) => {
      drop({ from, f1: 72, f2: 22, length: 3.6, peak: 1.0, wet: 0.5 });
      hiss({ from, to: from + 2.6, brown: true, freq: 900, freqTo: 120, peak: 0.85, attack: 0.01, wet: 0.7 });
      hiss({ from, to: from + 1.2, type: "highpass", freq: 2500, peak: 0.3, wet: 0.7 });
      chord({ notes: [36.7, 55, 73.4], from, to: from + 3.2, peak: 0.12, attack: 0.03, release: 2.2, cutoff: 1400, cutoffTo: 300, wet: 0.7, vibrato: 0 });
    }],
    [M.boom + 0.6, M.rise + 1.6, true, (from, to) => chord({ notes: ["A5", "D6", "E6"], from, to, type: "sine", peak: 0.018, attack: 0.8, release: 1.2, cutoff: 4000, cutoffTo: 4000, wet: 0.8, vibrato: 3 })],
    // the phone rises: a swell, then the triumphant chord
    [M.rise, M.hit, true, (from, to) => chord({ notes: ["D3", "A3", "D4"], from, to: to + 0.05, peak: 0.04, attack: Math.max(0.1, to - from), release: 0.05, cutoff: 400, cutoffTo: 2000, wet: 0.5 })],
    [M.hit, M.hit + 4.5, false, (from) => {
      chord({ notes: ["D2", "A2", "D3", "F#3", "A3"], from, to: from + 4.2, peak: 0.1, attack: 0.04, release: 2.4, cutoff: 2600, cutoffTo: 1100, wet: 0.6, detune: 6 });
      drop({ from, f1: 98, f2: 70, length: 1.4, peak: 0.75, wet: 0.5 });
      hiss({ from, to: from + 2.8, type: "highpass", freq: 5000, peak: 0.12, wet: 0.6 });
    }],
    [M.hit + 1.2, M.text, true, (from, to) => chord({ notes: ["D3", "A3", "E4", "F#4"], from, to, type: "triangle", peak: 0.03, attack: 1.2, release: 1, cutoff: 1500, cutoffTo: 1500, wet: 0.7 })],
    // the screen lights, and the shimmer across it
    [M.shimmer, M.shimmer + 1, false, (from) => ["D6", "F#6", "A6", "D7"].forEach((name, i) => bell(name, from + i * 0.09, 0.02, 1.4))],
    // the words: a last, soft chime
    [M.text, M.text + 4, false, (from) => {
      bell("D6", from, 0.07, 3.6);
      bell("A6", from + 0.02, 0.03, 3);
    }],
  ];

  // ---- after it: a calm loop, for as long as the page is open
  function settle(from) {
    chord({ notes: ["D2", "A2", "E3"], from, to: from + 12.2, type: "triangle", peak: 0.035, attack: 3, release: 3, cutoff: 700, cutoffTo: 900, wet: 0.7, vibrato: 2 });
    hiss({ from, to: from + 12.2, type: "bandpass", freq: 500, q: 0.5, peak: 0.02, attack: 3, wet: 0.4 });
    const tones = ["D5", "E5", "F#5", "A5", "B5", "D6"];
    for (let when = from + 1 + Math.random() * 2; when < from + 11.5; when += 2.5 + Math.random() * 3.5) bell(tones[Math.floor(Math.random() * tones.length)], when, 0.025, 4);
  }
  function loop(from) {
    settle(from);
    // (the next round is laid out a little before it begins: a tab in the background may run late)
    setTimeout(() => loop(from + 10), Math.max(0, (from + 10 - c.currentTime - 1.5) * 1000));
  }

  let started = false;
  return {
    /** Starts the music at the film's moment `moment` (seconds). Returns false where a browser cannot make sound. */
    start(moment) {
      if (started) return true;
      if (!c && !build()) return false;
      started = true;
      c.resume();
      zero = c.currentTime + 0.05 - moment;
      const now = c.currentTime + 0.05;
      for (const [from, to, held, play] of parts) {
        const a = at(from);
        const b = at(to);
        if (b <= now) continue;
        if (a >= now) play(a, b);
        else if (held) play(now, b);
      }
      // (the beat of stillness before the boom is silent: even the hall's echo is cut)
      if (at(M.freeze) > now) {
        out.gain.setValueAtTime(LEVEL, at(M.freeze) - 0.005);
        out.gain.linearRampToValueAtTime(0.0001, at(M.freeze) + 0.03);
        out.gain.setValueAtTime(LEVEL, at(M.boom));
      }
      loop(Math.max(now, at(M.settled)));
      return true;
    },
    /** Whether the browser would play sound now, before anyone has touched the page (some let a page play at once). */
    allowed() {
      if (!c && !build()) return false;
      return c.state === "running";
    },
    pause() {
      if (c && started) c.suspend();
    },
    resume() {
      if (c && started) c.resume();
    },
  };
}
