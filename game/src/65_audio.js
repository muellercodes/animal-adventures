/* ---------- sound: everything is synthesized with Web Audio (no sound files) ---------- */
const Sound = (() => {
  let ac = null, master = null, sfx = null, amb = null, mus = null, noiseBuf = null;
  let on = true, musicOn = true;
  const A = {};          // ambience nodes
  let nextBird = 2, nextNote = 0, beat = 0, waterNear = 0, waterCheck = 0, stepAcc = 0, lastMode = '', flapT = 0, fireT = 0;

  function init() {
    if (ac) return true;
    try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { ac = null; return false; }
    master = ac.createGain(); master.gain.value = on ? 0.85 : 0; master.connect(ac.destination);
    const comp = ac.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4; comp.connect(master);
    sfx = gainNode(0.9, comp); amb = gainNode(0.55, comp); mus = gainNode(musicOn ? 0.16 : 0, comp);
    const len = ac.sampleRate * 2; noiseBuf = ac.createBuffer(1, len, ac.sampleRate);
    const d = noiseBuf.getChannelData(0); for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    startAmbience();
    return true;
  }
  function gainNode(v, to) { const g = ac.createGain(); g.gain.value = v; if (to) g.connect(to); return g; }
  function now() { return ac.currentTime; }
  function env(g, t, a, peak, d, sustain = 0) {
    g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + a);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0001, sustain || 0.0001), t + a + d);
  }
  function out(vol, pan, bus) {
    const g = gainNode(vol, null);
    if (pan && ac.createStereoPanner) { const p = ac.createStereoPanner(); p.pan.value = clamp(pan, -1, 1); g.connect(p); p.connect(bus || sfx); }
    else g.connect(bus || sfx);
    return g;
  }
  // a tone with a pitch glide and an envelope
  function tone(o) {
    const t = o.t || now(), osc = ac.createOscillator(), g = ac.createGain();
    osc.type = o.type || 'sine'; osc.frequency.setValueAtTime(o.f, t);
    if (o.f2) osc.frequency.exponentialRampToValueAtTime(o.f2, t + (o.glide || o.dur));
    if (o.vib) { const l = ac.createOscillator(), lg = ac.createGain(); l.frequency.value = o.vib; lg.gain.value = o.vibAmt || o.f * 0.03; l.connect(lg); lg.connect(osc.frequency); l.start(t); l.stop(t + o.dur + 0.1); }
    let node = osc;
    if (o.bp) { const f = ac.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = o.bp; f.Q.value = o.q || 2; node.connect(f); node = f; }
    if (o.lp) { const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = o.lp; node.connect(f); node = f; }
    node.connect(g); g.connect(o.dest || out(o.vol || 0.3, o.pan));
    env(g, t, o.a || 0.01, 1, o.dur);
    osc.start(t); osc.stop(t + o.dur + 0.1);
  }
  // filtered noise burst
  function noise(o) {
    const t = o.t || now(), src = ac.createBufferSource(), g = ac.createGain(), f = ac.createBiquadFilter();
    src.buffer = noiseBuf; src.loop = true;
    f.type = o.type || 'bandpass'; f.frequency.setValueAtTime(o.f, t); f.Q.value = o.q || 1;
    if (o.f2) f.frequency.exponentialRampToValueAtTime(o.f2, t + o.dur);
    src.connect(f); f.connect(g); g.connect(o.dest || out(o.vol || 0.3, o.pan));
    env(g, t, o.a || 0.005, 1, o.dur);
    src.start(t, Math.random() * 1.5); src.stop(t + o.dur + 0.1);
  }

  /* ---- ambience: wind, birds, crickets, water ---- */
  function startAmbience() {
    const wind = ac.createBufferSource(); wind.buffer = noiseBuf; wind.loop = true;
    const wf = ac.createBiquadFilter(); wf.type = 'lowpass'; wf.frequency.value = 380;
    const wg = gainNode(0.0, amb); wind.connect(wf); wf.connect(wg); wind.start();
    A.wind = wg; A.windF = wf;
    const water = ac.createBufferSource(); water.buffer = noiseBuf; water.loop = true;
    const lf = ac.createBiquadFilter(); lf.type = 'bandpass'; lf.frequency.value = 700; lf.Q.value = 0.7;
    const lg = gainNode(0.0, amb); water.connect(lf); lf.connect(lg); water.start(0, 0.7);
    A.water = lg;
    // crickets: a high tone gated quickly
    const cr = ac.createOscillator(); cr.frequency.value = 4600; const crg = ac.createGain(); crg.gain.value = 0;
    const gate = ac.createOscillator(); gate.type = 'square'; gate.frequency.value = 28; const gateG = ac.createGain(); gateG.gain.value = 0.5;
    gate.connect(gateG); gateG.connect(crg.gain);
    const crOut = gainNode(0.0, amb); cr.connect(crg); crg.connect(crOut); cr.start(); gate.start();
    A.crickets = crOut;
    // round 18: the Coral Reef: surf (low rolling noise, swelling with each wave in update), and under the water a soft
    // low hush and the crackle of snapping shrimp (a loop of sparse sharp clicks)
    const surf = ac.createBufferSource(); surf.buffer = noiseBuf; surf.loop = true;
    const sf = ac.createBiquadFilter(); sf.type = 'lowpass'; sf.frequency.value = 520; sf.Q.value = 0.4;
    const sg = gainNode(0.0, amb); surf.connect(sf); sf.connect(sg); surf.start(0, 1.3);
    A.surf = sg;
    const hush = ac.createBufferSource(); hush.buffer = noiseBuf; hush.loop = true;
    const hf = ac.createBiquadFilter(); hf.type = 'lowpass'; hf.frequency.value = 220;
    const hg = gainNode(0.0, amb); hush.connect(hf); hf.connect(hg); hush.start(0, 0.4);
    A.under = hg;
    const len = Math.floor(ac.sampleRate * 4.7), cb = ac.createBuffer(1, len, ac.sampleRate), cd = cb.getChannelData(0);
    for (let i = 0; i < 260; i++) { const at = Math.floor(Math.random() * (len - 400)), amp = 0.3 + Math.random() * 0.7, dk = 0.002 * ac.sampleRate * (0.5 + Math.random()); for (let k = 0; k < 300; k++) cd[at + k] += (Math.random() * 2 - 1) * amp * Math.exp(-k / dk); }
    const crk = ac.createBufferSource(); crk.buffer = cb; crk.loop = true;
    const cf = ac.createBiquadFilter(); cf.type = 'highpass'; cf.frequency.value = 2400;
    const cg = gainNode(0.0, amb); crk.connect(cf); cf.connect(cg); crk.start();
    A.crackle = cg;
  }
  function birdCall(kind, vol, pan) {
    const t = now();
    if (kind === 'jungle') {
      const f = 500 + Math.random() * 500;
      tone({ t, f, f2: f * 1.8, dur: 0.35, type: 'sine', vol: vol * 0.7, pan, vib: 6, vibAmt: 40 });
      tone({ t: t + 0.4, f: f * 1.8, f2: f, dur: 0.4, type: 'sine', vol: vol * 0.6, pan });
      return;
    }
    if (kind === 'woodpecker') { for (let i = 0; i < 9; i++) noise({ t: t + i * 0.06, f: 1600, q: 3, dur: 0.03, vol: vol * 0.6, pan }); return; }
    const n = 2 + ((Math.random() * 5) | 0), base = 2400 + Math.random() * 2400;
    for (let i = 0; i < n; i++) {
      const f = base * (0.85 + Math.random() * 0.35);
      tone({ t: t + i * (0.09 + Math.random() * 0.06), f, f2: f * (Math.random() < 0.5 ? 1.25 : 0.8), dur: 0.07 + Math.random() * 0.05, vol: vol * 0.35, pan });
    }
  }
  function croak(vol, pan) {
    const t = now();
    for (let i = 0; i < 2; i++) tone({ t: t + i * 0.18, f: 170 + Math.random() * 40, dur: 0.14, type: 'sawtooth', lp: 700, vol: vol * 0.5, pan, vib: 30, vibAmt: 40 });
  }

  /* ---- music: soft plucked notes over slow chords ---- */
  const DAY_SCALE = [0, 2, 4, 7, 9], NIGHT_SCALE = [0, 3, 5, 7, 10];
  const CHORDS = [[0, 4, 7], [-3, 0, 4], [5, 9, 12], [7, 11, 14]];
  function scheduleMusic(night) {
    if (!musicOn || !ac) return;
    const spb = night ? 0.95 : 0.72;
    while (nextNote < now() + 0.4) {
      const t = Math.max(nextNote, now());
      const bar = Math.floor(beat / 4), chord = CHORDS[bar % CHORDS.length];
      const root = night ? 57 : 60;
      if (beat % 8 === 0) for (const c of chord) tone({ t, f: midi(root - 12 + c), dur: spb * 7.5, a: 0.8, type: 'sine', vol: 0.1, dest: mus });
      if (Math.random() < (night ? 0.45 : 0.7)) {
        const sc = night ? NIGHT_SCALE : DAY_SCALE, n = sc[(Math.random() * sc.length) | 0] + (Math.random() < 0.3 ? 12 : 0);
        tone({ t, f: midi(root + n), dur: spb * 1.6, a: 0.01, type: 'triangle', vol: 0.18, dest: mus });
      }
      beat++; nextNote = t + spb;
    }
  }
  const midi = (n) => 440 * Math.pow(2, (n - 69) / 12);

  /* ---- animal calls ---- */
  function call(b, opts = {}) {
    if (!ac || !on) return;
    const sp = b.sp, k = b.age < 0.6 ? 1.55 : 1, t = now(), vol = (opts.vol || 0.5), pan = opts.pan || 0;
    const T = (o) => tone(Object.assign({ vol, pan }, o));
    switch (sp) {
      case 'duck': for (let i = 0; i < 2; i++) T({ t: t + i * 0.2, f: 300 * k, f2: 230 * k, dur: 0.14, type: 'sawtooth', bp: 1100, q: 2.5 }); break;
      case 'swan': T({ t, f: 390 * k, f2: 340 * k, dur: 0.35, type: 'square', bp: 900, q: 2, vol: vol * 0.7 }); break;
      // round 20: water birds. Canada goose: a loud two-part "ah-HONK", twice (a gosling's are thin peeps)
      case 'goose': if (k > 1) { for (let i = 0; i < 3; i++) T({ t: t + i * 0.18, f: 2600, f2: 3000, dur: 0.08, type: 'triangle', vol: vol * 0.45 }); } else {
        for (let i = 0; i < 2; i++) { const t0 = t + i * 0.42; T({ t: t0, f: 330, f2: 300, dur: 0.07, type: 'sawtooth', bp: 900, q: 2.5, vol: vol * 0.6 }); T({ t: t0 + 0.06, f: 420, f2: 560, dur: 0.11, a: 0.01, type: 'sawtooth', bp: 1300, q: 2.2, vol: vol * 0.9 }); T({ t: t0 + 0.17, f: 560, f2: 380, dur: 0.14, type: 'sawtooth', bp: 1200, q: 2.2, vol: vol * 0.8 }); } } break;
      // mandarin duck: quiet, a drake's rising whistle "pfrruib", a hen's soft clucks (a duckling peeps)
      case 'mandarin': if (k > 1) { for (let i = 0; i < 3; i++) T({ t: t + i * 0.15, f: 3000, f2: 3400, dur: 0.07, type: 'triangle', vol: vol * 0.4 }); } else if (b.sex === 'f') {
        for (let i = 0; i < 2; i++) T({ t: t + i * 0.16, f: 700, f2: 560, dur: 0.06, type: 'square', bp: 1200, q: 3, vol: vol * 0.4 }); } else {
        T({ t, f: 1300, f2: 2500, dur: 0.2, type: 'sine', vib: 34, vibAmt: 70, vol: vol * 0.55 }); T({ t: t + 0.28, f: 1500, f2: 2300, dur: 0.12, type: 'sine', vol: vol * 0.4 }); } break;
      // common loon: the haunting wail (a long rising note falling away) or the laughing tremolo (a chick peeps)
      case 'loon': if (k > 1) { for (let i = 0; i < 2; i++) T({ t: t + i * 0.2, f: 2400, f2: 2200, dur: 0.12, type: 'sine', vol: vol * 0.4 }); } else if (Math.random() < 0.55) {
        T({ t, f: 520, f2: 790, dur: 0.75, a: 0.18, type: 'triangle', vib: 5, vibAmt: 6, vol: vol * 0.75 }); T({ t: t + 0.7, f: 790, f2: 690, dur: 1.0, a: 0.05, type: 'triangle', vib: 5, vibAmt: 9, vol: vol * 0.7 });
        T({ t, f: 1040, f2: 1580, dur: 0.75, a: 0.18, type: 'sine', vol: vol * 0.12 }); } else {
        for (let i = 0; i < 11; i++) T({ t: t + i * 0.085, f: 880 + (i % 2) * 70, f2: 840 + (i % 2) * 70, dur: 0.075, a: 0.01, type: 'triangle', vol: vol * (0.45 + 0.02 * i) }); } break;
      // great blue heron: a deep hoarse croak, "frahnk" (a chick clacks)
      case 'heron': if (k > 1) { for (let i = 0; i < 4; i++) T({ t: t + i * 0.09, f: 1800, f2: 1500, dur: 0.04, type: 'square', bp: 2000, q: 3, vol: vol * 0.35 }); } else {
        T({ t, f: 250, f2: 170, dur: 0.38, a: 0.01, type: 'sawtooth', bp: 650, q: 1.3, vol: vol * 0.9 }); noise({ t, f: 900, q: 0.8, dur: 0.32, vol: vol * 0.35, pan }); } break;
      // brown pelican: nearly silent, a soft low grunt (a chick's begging squeal)
      case 'pelican': if (k > 1) { T({ t, f: 1600, f2: 1300, dur: 0.25, type: 'sawtooth', bp: 1800, q: 2, vol: vol * 0.35 }); } else {
        T({ t, f: 120, f2: 95, dur: 0.22, type: 'sawtooth', bp: 420, q: 1.5, vol: vol * 0.55 }); } break;
      case 'chicken': for (let i = 0; i < 3; i++) T({ t: t + i * 0.13, f: (520 + i * 40) * k, f2: 460 * k, dur: 0.07, type: 'square', bp: 1400, q: 3 }); T({ t: t + 0.45, f: 700 * k, f2: 520 * k, dur: 0.3, type: 'square', bp: 1500, q: 3 }); break;
      case 'frog': croak(vol * 1.6, pan); break;
      case 'lizard': T({ t, f: 3200, f2: 3600, dur: 0.05 }); T({ t: t + 0.08, f: 3300, f2: 3700, dur: 0.05 }); break;
      // round 11: bearded dragon: a soft puffing hiss with its beard out (a hatchling's is two tiny chirps)
      case 'beardeddragon': if (k > 1) { T({ t, f: 3600, f2: 4000, dur: 0.04, vol: vol * 0.5 }); T({ t: t + 0.1, f: 3700, f2: 4100, dur: 0.04, vol: vol * 0.5 }); } else { noise({ t, f: 2600, q: 0.7, dur: 0.45, vol: vol * 0.55, pan }); noise({ t: t + 0.05, f: 700, q: 1.2, dur: 0.2, vol: vol * 0.3, pan }); } break;
      // round 11: green iguana: a long breathy hiss (a hatchling's is short and thin)
      case 'iguana': if (k > 1) { noise({ t, f: 4200, q: 0.9, dur: 0.18, vol: vol * 0.35, pan }); } else { noise({ t, f: 1800, q: 0.6, dur: 0.75, vol: vol * 0.6, pan }); noise({ t: t + 0.05, f: 500, q: 1.0, dur: 0.4, vol: vol * 0.3, pan }); } break;
      // round 11: chameleon: chameleons are nearly silent; a soft short hiss (a hatchling's a tiny click)
      case 'chameleon': if (k > 1) { noise({ t, f: 5200, q: 2, dur: 0.03, vol: vol * 0.25, pan }); } else { noise({ t, f: 3000, q: 0.8, dur: 0.3, vol: vol * 0.35, pan }); } break;
      // round 11: komodo dragon: a deep, rough hiss with a growl under it (a hatchling's is a thin hiss)
      case 'komodo': if (k > 1) { noise({ t, f: 3200, q: 0.9, dur: 0.3, vol: vol * 0.4, pan }); } else { noise({ t, f: 900, q: 0.5, dur: 1.0, vol: vol * 0.8, pan }); T({ t, f: 60, f2: 48, dur: 0.9, a: 0.1, type: 'sawtooth', lp: 240, vib: 18, vibAmt: 5, vol: vol * 0.9 }); } break;
      case 'snake': noise({ t, f: 5000, type: 'highpass', dur: 0.8, vol: vol * 0.5, pan }); break;
      case 'bunny': T({ t, f: 95, f2: 60, dur: 0.12, vol: vol * 1.4 }); T({ t: t + 0.25, f: 95, f2: 60, dur: 0.12, vol: vol * 1.4 }); break;
      case 'squirrel': for (let i = 0; i < 8; i++) T({ t: t + i * 0.06, f: (2600 + Math.random() * 900) * (k > 1 ? 1.2 : 1), dur: 0.035, vol: vol * 0.6 }); break;
      case 'hedgehog': for (let i = 0; i < 4; i++) noise({ t: t + i * 0.11, f: 900, q: 1.5, dur: 0.06, vol: vol * 0.5, pan }); break;
      case 'turtle': for (let i = 0; i < 3; i++) T({ t: t + i * 0.12, f: 380, f2: 900, dur: 0.06, vol: vol * 0.5 }); break;
      case 'pig': for (let i = 0; i < 2; i++) T({ t: t + i * 0.28, f: 150 * k, f2: 120 * k, dur: 0.2, type: 'sawtooth', bp: 520, q: 3, vib: 25, vibAmt: 15 }); break;
      case 'goat': T({ t, f: 430 * k, f2: 380 * k, dur: 0.65, type: 'sawtooth', bp: 1100, q: 2, vib: 7.5, vibAmt: 35 }); break;
      case 'fox': for (let i = 0; i < 2; i++) T({ t: t + i * 0.3, f: 900 * k, f2: 1400 * k, glide: 0.08, dur: 0.22, type: 'triangle' }); break;
      case 'weasel': for (let i = 0; i < 7; i++) T({ t: t + i * 0.05, f: (1700 + Math.random() * 700) * k, dur: 0.03, type: 'square', bp: 2200, q: 3, vol: vol * 0.45 }); break;
      case 'otter': for (let i = 0; i < 2; i++) T({ t: t + i * 0.16, f: 2100, f2: 2900, dur: 0.1, vol: vol * 0.6 }); break;
      case 'raccoon': for (let i = 0; i < 6; i++) T({ t: t + i * 0.07, f: 1100 + Math.random() * 400, dur: 0.05, type: 'triangle', vol: vol * 0.6 }); break;
      case 'owl': T({ t, f: 410 * k, f2: 380 * k, dur: 0.5, a: 0.08, vol: vol * 0.9 }); T({ t: t + 0.7, f: 400 * k, f2: 370 * k, dur: 0.25, a: 0.05, vol: vol * 0.8 }); T({ t: t + 1.0, f: 400 * k, f2: 360 * k, dur: 0.45, a: 0.06, vol: vol * 0.8 }); break;
      case 'deer': T({ t, f: 900 * k, f2: 760 * k, dur: 0.35, vib: 9, vibAmt: 40, vol: vol * 0.6 }); break;
      case 'parrot': T({ t, f: 1150, f2: 1500, dur: 0.12, type: 'sawtooth', bp: 2000, q: 2, vib: 30, vibAmt: 150 }); T({ t: t + 0.18, f: 1400, f2: 1000, dur: 0.18, type: 'sawtooth', bp: 2100, q: 2, vib: 25, vibAmt: 120 }); break;
      case 'horse': T({ t, f: 650 * k, f2: 300 * k, dur: 1.1, type: 'sawtooth', bp: 1200, q: 1.5, vib: 13, vibAmt: 60 }); break;
      case 'moose': T({ t, f: 120 * k, f2: 90 * k, dur: 1.2, type: 'sawtooth', lp: 650, vol: vol * 1.2 }); break;
      // woof woof: two short barks, a voiced drop with a puff of breath (a puppy's are higher and yappier)
      case 'dog': for (let i = 0; i < 2; i++) { const t0 = t + i * 0.32; T({ t: t0, f: 330 * k, f2: 210 * k, dur: 0.16, type: 'sawtooth', bp: 800 * k, q: 1.6, vol: vol * 1.2 }); T({ t: t0, f: 660 * k, f2: 380 * k, dur: 0.1, type: 'square', bp: 1400 * k, q: 2, vol: vol * 0.35 }); noise({ t: t0, f: 900 * k, q: 1.2, dur: 0.09, vol: vol * 0.4, pan }); } break;
      // meow: rising into the "ee", then a long falling "ow"
      case 'cat': T({ t, f: 520 * k, f2: 760 * k, dur: 0.2, type: 'sawtooth', bp: 1500 * k, q: 1.8, vib: 6, vibAmt: 12, vol: vol * 0.8 }); T({ t: t + 0.18, f: 760 * k, f2: 470 * k, dur: 0.42, a: 0.03, type: 'sawtooth', bp: 1100 * k, q: 1.8, vib: 6, vibAmt: 14, vol: vol * 0.8 }); break;
      // round 7: dog breeds
      // Black Lab and Dalmatian: two barks like the golden's, the Lab's a little deeper, the Dalmatian's a little higher
      case 'lab': case 'dalmatian': { const f0 = sp === 'lab' ? 290 : 360; for (let i = 0; i < 2; i++) { const t0 = t + i * 0.3; T({ t: t0, f: f0 * k, f2: f0 * 0.62 * k, dur: 0.16, type: 'sawtooth', bp: (f0 * 2.4) * k, q: 1.6, vol: vol * 1.2 }); T({ t: t0, f: f0 * 2 * k, f2: f0 * 1.15 * k, dur: 0.1, type: 'square', bp: f0 * 4.3 * k, q: 2, vol: vol * 0.35 }); noise({ t: t0, f: f0 * 2.7 * k, q: 1.2, dur: 0.09, vol: vol * 0.4, pan }); } break; }
      // Husky: a howl, "awoo": a rising start, then a long falling, wavering note
      case 'husky': T({ t, f: 400 * k, f2: 600 * k, dur: 0.32, a: 0.06, type: 'sawtooth', bp: 1000 * k, q: 2, vol: vol * 0.8 }); T({ t: t + 0.28, f: 600 * k, f2: 470 * k, dur: 1.1, a: 0.05, type: 'sawtooth', bp: 900 * k, q: 2.2, vib: 5, vibAmt: 10, vol: vol * 0.8 }); break;
      // Beagle: baying, "aroo": a quick rise and a long ringing fall
      case 'beagle': T({ t, f: 470 * k, f2: 660 * k, dur: 0.22, type: 'sawtooth', bp: 1300 * k, q: 2, vol: vol * 0.9 }); T({ t: t + 0.2, f: 660 * k, f2: 520 * k, dur: 0.75, a: 0.03, type: 'sawtooth', bp: 1200 * k, q: 2.2, vib: 6.5, vibAmt: 18, vol: vol * 0.85 }); break;
      // Chihuahua: high, quick yaps
      case 'chihuahua': for (let i = 0; i < 3; i++) { const t0 = t + i * 0.14; T({ t: t0, f: 900 * k, f2: 640 * k, dur: 0.07, type: 'sawtooth', bp: 1900 * k, q: 2, vol: vol * 0.8 }); noise({ t: t0, f: 2400 * k, q: 1.5, dur: 0.05, vol: vol * 0.3, pan }); } break;
      // round 7: eagle, chickadee, rhino
      // bald eagle: a high, thin, chattering whistle (a stutter of short notes that rises, then a few falling ones), not a hawk's scream
      case 'eagle': {
        const n = 9;
        for (let i = 0; i < n; i++) {
          const u = i / (n - 1), t0 = t + i * (0.075 + 0.02 * u), f = (2300 + 900 * Math.sin(u * Math.PI * 0.9)) * (k > 1 ? 1.15 : 1);
          T({ t: t0, f, f2: f * (i < 4 ? 1.12 : 0.88), dur: 0.055 + 0.02 * u, a: 0.006, type: 'triangle', vib: 38, vibAmt: f * 0.025, vol: vol * (0.42 + 0.18 * Math.sin(u * Math.PI)) });
          T({ t: t0, f: f * 2.02, dur: 0.04, a: 0.004, vol: vol * 0.08 });
        }
        break;
      }
      // chick-a-dee-dee-dee (now and then the clear two-note fee-bee song instead)
      case 'chickadee': {
        if (Math.random() < 0.3) { T({ t, f: 3950 * k, f2: 3900 * k, dur: 0.32, a: 0.02, vol: vol * 0.55 }); T({ t: t + 0.42, f: 3400 * k, f2: 3380 * k, dur: 0.26, a: 0.02, vol: vol * 0.5 }); break; }
        T({ t, f: 7200, f2: 4800, dur: 0.035, vol: vol * 0.35 });
        T({ t: t + 0.06, f: 3700 * k, f2: 3300 * k, dur: 0.06, vol: vol * 0.4 });
        for (let i = 0; i < 3; i++) {
          const t0 = t + 0.17 + i * 0.13;
          T({ t: t0, f: 3700 * k, f2: 3500 * k, dur: 0.1, type: 'sawtooth', bp: 3600 * k, q: 3, vib: 90, vibAmt: 220, vol: vol * 0.45 });
          noise({ t: t0, f: 3600 * k, q: 2.5, dur: 0.09, vol: vol * 0.25, pan });
        }
        break;
      }
      // a deep snort and a huff of breath (a calf's is higher)
      case 'rhino': {
        noise({ t, f: 420 * k, f2: 260 * k, type: 'lowpass', q: 0.8, dur: 0.22, vol: vol * 0.9, pan });
        T({ t, f: 95 * k, f2: 70 * k, dur: 0.24, type: 'sawtooth', lp: 380 * k, vol: vol * 0.9, vib: 32, vibAmt: 10 });
        noise({ t: t + 0.42, f: 900 * k, f2: 380 * k, q: 0.6, dur: 0.5, a: 0.05, vol: vol * 0.55, pan });
        T({ t: t + 0.42, f: 70 * k, f2: 55 * k, dur: 0.45, type: 'sawtooth', lp: 300 * k, vol: vol * 0.45 });
        break;
      }
      // round 10: fruit bat: a loud, harsh, squabbling chatter (a run of grating squawks that wobble up and down)
      case 'bat': {
        const n = 4 + Math.floor(Math.random() * 3);
        for (let i = 0; i < n; i++) {
          const t0 = t + i * (0.09 + 0.03 * Math.random()), f = (1700 + 900 * Math.random()) * k;
          T({ t: t0, f, f2: f * (i % 2 ? 0.7 : 1.3), dur: 0.07, a: 0.005, type: 'sawtooth', bp: f * 1.4, q: 2.2, vib: 70, vibAmt: f * 0.08, vol: vol * 0.5 });
          noise({ t: t0, f: f * 1.6, q: 1.8, dur: 0.06, vol: vol * 0.28, pan });
        }
        break;
      }
      // round 10: butterflies make no call: a soft papery flutter of wingbeats; a caterpillar's is a tiny munch
      case 'butterfly': for (let i = 0; i < 5; i++) noise({ t: t + i * 0.06, f: 2400 + 600 * Math.random(), q: 0.9, dur: 0.03, vol: vol * 0.12, pan }); break;
      case 'caterpillar': for (let i = 0; i < 3; i++) noise({ t: t + i * 0.11, f: 3800, q: 2.5, dur: 0.025, vol: vol * 0.15, pan }); break;
      // round 7: the other cats meow a little higher or lower; the Siamese yowls long and loud; the fluffy white cat's
      // is soft and short; the hamster squeaks
      case 'blackcat': case 'orangecat': case 'calico': case 'whitecat': {
        const m = k * { blackcat: 0.94, orangecat: 0.86, calico: 1.08, whitecat: 1.16 }[sp], v = vol * (sp === 'whitecat' ? 0.6 : 0.8), d = sp === 'whitecat' ? 0.75 : 1;
        T({ t, f: 520 * m, f2: 760 * m, dur: 0.2 * d, type: 'sawtooth', bp: 1500 * m, q: 1.8, vib: 6, vibAmt: 12, vol: v });
        T({ t: t + 0.18 * d, f: 760 * m, f2: 470 * m, dur: 0.42 * d, a: 0.03, type: 'sawtooth', bp: 1100 * m, q: 1.8, vib: 6, vibAmt: 14, vol: v });
        break;
      }
      case 'siamese': T({ t, f: 430 * k, f2: 700 * k, dur: 0.3, type: 'sawtooth', bp: 1700 * k, q: 2.6, vib: 5, vibAmt: 18, vol: vol }); T({ t: t + 0.28, f: 700 * k, f2: 380 * k, dur: 0.7, a: 0.04, type: 'sawtooth', bp: 1250 * k, q: 2.6, vib: 5, vibAmt: 22, vol: vol }); break;
      case 'hamster': for (let i = 0; i < 2; i++) T({ t: t + i * 0.11, f: 3400 * (k > 1 ? 1.15 : 1), f2: 4300 * (k > 1 ? 1.15 : 1), dur: 0.06, type: 'triangle', vol: vol * 0.5 }); break;
      // round 7: cockatiel and crocodile
      // Cockatiel: a bright rising whistle and a quick two-note chirp ("wee-oo, cheep")
      case 'cockatiel': T({ t, f: 2100 * k, f2: 2900 * k, dur: 0.22, type: 'sine', vib: 9, vibAmt: 40, vol: vol * 0.7 }); T({ t: t + 0.26, f: 2900 * k, f2: 2300 * k, dur: 0.16, type: 'sine', vol: vol * 0.6 }); T({ t: t + 0.5, f: 3200 * k, f2: 3400 * k, dur: 0.06, type: 'triangle', vol: vol * 0.5 }); break;
      // Crocodile: a deep rumbling growl with a hiss (hatchlings chirp instead)
      case 'crocodile': if (k > 1) { for (let i = 0; i < 2; i++) T({ t: t + i * 0.18, f: 900, f2: 1300, dur: 0.1, type: 'triangle', vol: vol * 0.6 }); } else { T({ t, f: 62, f2: 48, dur: 1.1, a: 0.12, type: 'sawtooth', lp: 260, vib: 7, vibAmt: 6, vol: vol * 1.4 }); noise({ t: t + 0.05, f: 1800, q: 0.6, dur: 0.7, vol: vol * 0.35, pan }); } break;
      // round 8: brachiosaurus
      // Brachiosaurus: a long deep bellow that swells and falls over a low rumble (a hatchling gives a short honk)
      case 'brachiosaurus': if (k > 1) { T({ t, f: 320, f2: 220, dur: 0.35, type: 'sawtooth', lp: 900, vol: vol * 0.7 }); } else { T({ t, f: 55, f2: 70, dur: 0.8, a: 0.25, type: 'sawtooth', lp: 220, vib: 4, vibAmt: 3, vol: vol * 1.5 }); T({ t: t + 0.7, f: 70, f2: 42, dur: 1.4, type: 'sawtooth', lp: 200, vib: 3, vibAmt: 4, vol: vol * 1.4 }); T({ t, f: 28, f2: 24, dur: 2.0, a: 0.4, type: 'sine', vol: vol * 1.2 }); } break;
      // round 10: t. rex
      // T. rex: a deep closed-mouth boom that swells and fades, like a big bird's or a crocodile's (a hatchling peeps)
      case 'trex': if (k > 1) { for (let i = 0; i < 3; i++) T({ t: t + i * 0.16, f: 700, f2: 520, dur: 0.12, type: 'triangle', vol: vol * 0.6 }); } else { T({ t, f: 42, f2: 36, dur: 1.8, a: 0.35, type: 'sine', vib: 2.5, vibAmt: 2, vol: vol * 1.6 }); T({ t, f: 84, f2: 70, dur: 1.5, a: 0.3, type: 'sawtooth', lp: 180, vol: vol * 0.7 }); T({ t: t + 0.9, f: 40, f2: 34, dur: 1.2, a: 0.2, type: 'sine', vol: vol * 1.2 }); } break;
      // round 10: giraffe
      // Giraffe: a low soft hum with a snort (giraffes are quiet; they hum at night); a calf gives a soft bleat
      case 'giraffe': if (k > 1) { T({ t, f: 380, f2: 300, dur: 0.45, type: 'sawtooth', bp: 900, q: 2, vib: 6, vibAmt: 12, vol: vol * 0.7 }); } else { T({ t, f: 92, f2: 88, dur: 1.4, a: 0.3, type: 'sine', vib: 3, vibAmt: 2, vol: vol * 1.1 }); T({ t, f: 184, f2: 176, dur: 1.3, a: 0.3, type: 'triangle', lp: 500, vol: vol * 0.35 }); noise({ t: t + 1.35, f: 900, q: 0.8, dur: 0.25, vol: vol * 0.4, pan }); } break;
      // round 10: polar bear: a deep chuffing huff and a low growl (a cub's is a bleating squall)
      case 'polarbear': if (k > 1) { T({ t, f: 420, f2: 300, dur: 0.35, type: 'sawtooth', bp: 900, q: 1.5, vib: 9, vibAmt: 30, vol: vol * 0.8 }); } else { for (let i = 0; i < 2; i++) noise({ t: t + i * 0.28, f: 380, q: 0.9, dur: 0.18, vol: vol * 0.9, pan }); T({ t: t + 0.6, f: 85, f2: 70, dur: 0.9, a: 0.1, type: 'sawtooth', lp: 380, vib: 22, vibAmt: 6, vol: vol * 1.3 }); } break;
      // round 10: snow leopard: a low puffing chuff, a mew and a moan (snow leopards do not roar; a cub mews higher)
      case 'snowleopard': for (let i = 0; i < 2; i++) noise({ t: t + i * 0.22, f: 700 * k, q: 1.2, dur: 0.12, vol: vol * 0.7, pan }); T({ t: t + 0.5, f: 300 * k, f2: 420 * k, dur: 0.25, type: 'sawtooth', bp: 900 * k, q: 1.6, vib: 6, vibAmt: 10, vol: vol * 0.8 }); T({ t: t + 0.72, f: 420 * k, f2: 230 * k, dur: 0.6, a: 0.04, type: 'sawtooth', bp: 700 * k, q: 1.6, vib: 5, vibAmt: 14, vol: vol * 0.8 }); break;
      // round 10: saber-toothed cat: a deep rasping growl rising to a roar (a kitten's is a rasping mew)
      case 'smilodon': if (k > 1) { T({ t, f: 380, f2: 250, dur: 0.4, type: 'sawtooth', bp: 800, q: 1.4, vib: 14, vibAmt: 25, vol: vol * 0.8 }); } else { T({ t, f: 70, f2: 95, dur: 0.6, a: 0.1, type: 'sawtooth', lp: 360, vib: 30, vibAmt: 6, vol: vol * 1.1 }); T({ t: t + 0.55, f: 120, f2: 70, dur: 1.2, a: 0.08, type: 'sawtooth', lp: 480, vib: 26, vibAmt: 8, vol: vol * 1.4 }); noise({ t: t + 0.5, f: 320, q: 0.7, dur: 1.0, vol: vol * 0.45, pan }); } break;
      // round 11: cow (a long low moo; the calf's is higher and shorter)
      case 'cow': if (k > 1) { T({ t, f: 260, f2: 210, dur: 0.6, a: 0.06, type: 'sawtooth', bp: 800, q: 1.8, vib: 5, vibAmt: 8, vol: vol * 0.8 }); } else { T({ t, f: 118, f2: 96, dur: 1.3, a: 0.18, type: 'sawtooth', lp: 520, vib: 4, vibAmt: 3, vol: vol * 1.3 }); T({ t: t + 0.1, f: 236, f2: 190, dur: 1.1, a: 0.2, type: 'triangle', lp: 700, vol: vol * 0.35 }); } break;
      // round 11: camel (a low gurgling grumble; the calf bleats)
      case 'camel': if (k > 1) { T({ t, f: 330, f2: 270, dur: 0.5, type: 'sawtooth', bp: 900, q: 2, vib: 7, vibAmt: 20, vol: vol * 0.7 }); } else { T({ t, f: 92, f2: 120, dur: 0.5, a: 0.1, type: 'sawtooth', lp: 480, vib: 24, vibAmt: 10, vol: vol * 1.2 }); T({ t: t + 0.45, f: 120, f2: 78, dur: 0.9, type: 'sawtooth', lp: 420, vib: 18, vibAmt: 12, vol: vol * 1.2 }); noise({ t: t + 0.1, f: 500, q: 0.8, dur: 1.1, vol: vol * 0.35, pan }); } break;
      // round 11: leopard gecko (soft chirps; the baby squeaks higher)
      case 'gecko': for (let i = 0; i < 3; i++) T({ t: t + i * 0.09, f: 2400 * (k > 1 ? 1.25 : 1), f2: 1900 * (k > 1 ? 1.25 : 1), dur: 0.045, type: 'triangle', vol: vol * 0.45 }); break;
      // round 11: winged cat: a soft chirping trill and a short sweet meow (a kitten's is higher)
      case 'wingcat': for (let i = 0; i < 3; i++) T({ t: t + i * 0.045, f: 900 * k, f2: 1150 * k, dur: 0.04, type: 'triangle', vol: vol * 0.45 }); T({ t: t + 0.2, f: 600 * k, f2: 820 * k, dur: 0.16, type: 'sawtooth', bp: 1600 * k, q: 1.8, vib: 6, vibAmt: 12, vol: vol * 0.7 }); T({ t: t + 0.34, f: 820 * k, f2: 560 * k, dur: 0.34, a: 0.03, type: 'sawtooth', bp: 1200 * k, q: 1.8, vib: 6, vibAmt: 14, vol: vol * 0.7 }); break;
      // round 11: unicorn: a horse's whinny, higher, softer and more musical, with a shimmer on top (a foal's is higher)
      case 'unicorn': T({ t, f: 760 * k, f2: 420 * k, dur: 1.0, type: 'sawtooth', bp: 1300 * k, q: 1.6, vib: 11, vibAmt: 45, vol: vol * 0.8 }); for (let i = 0; i < 4; i++) T({ t: t + 0.1 + i * 0.12, f: (1900 + i * 260) * k, f2: (2050 + i * 260) * k, dur: 0.3, type: 'sine', vol: vol * 0.12 }); break;
      // round 11: lion: a long swelling roar that falls away into a run of deep grunts (a cub gives a rough, rising mew)
      case 'lion': if (k > 1) { T({ t, f: 520, f2: 760, dur: 0.18, type: 'sawtooth', bp: 1200, q: 1.6, vib: 18, vibAmt: 20, vol: vol * 0.75 }); T({ t: t + 0.16, f: 760, f2: 430, dur: 0.35, type: 'sawtooth', bp: 1000, q: 1.6, vib: 16, vibAmt: 24, vol: vol * 0.75 }); } else { T({ t, f: 150, f2: 210, dur: 0.5, a: 0.18, type: 'sawtooth', lp: 650, vib: 24, vibAmt: 7, vol: vol * 1.2 }); T({ t: t + 0.45, f: 210, f2: 120, dur: 1.1, a: 0.05, type: 'sawtooth', lp: 560, vib: 22, vibAmt: 9, vol: vol * 1.4 }); noise({ t: t + 0.3, f: 420, q: 0.7, dur: 1.1, vol: vol * 0.35, pan }); for (let i = 0; i < 4; i++) T({ t: t + 1.75 + i * 0.42, f: 120 - i * 8, f2: 80 - i * 6, dur: 0.24, a: 0.03, type: 'sawtooth', lp: 420, vib: 26, vibAmt: 5, vol: vol * (1.0 - i * 0.18) }); } break;
      // round 11: tiger: a friendly chuff (puffs of breath through the nose), then a deep rasping roar (a cub gives a high, rough mew)
      case 'tiger': if (k > 1) { T({ t, f: 600, f2: 820, dur: 0.16, type: 'sawtooth', bp: 1300, q: 1.6, vib: 20, vibAmt: 25, vol: vol * 0.75 }); T({ t: t + 0.15, f: 820, f2: 480, dur: 0.3, type: 'sawtooth', bp: 1100, q: 1.6, vib: 18, vibAmt: 30, vol: vol * 0.75 }); } else { for (let i = 0; i < 3; i++) noise({ t: t + i * 0.13, f: 520, q: 0.9, dur: 0.09, vol: vol * 0.7, pan }); T({ t: t + 0.5, f: 110, f2: 175, dur: 0.35, a: 0.08, type: 'sawtooth', lp: 700, vib: 30, vibAmt: 10, vol: vol * 1.2 }); T({ t: t + 0.82, f: 175, f2: 95, dur: 0.9, a: 0.04, type: 'sawtooth', lp: 600, vib: 28, vibAmt: 12, vol: vol * 1.4 }); noise({ t: t + 0.6, f: 380, q: 0.7, dur: 0.9, vol: vol * 0.4, pan }); } break;
      // round 11: leopard: the rasping "sawing" call, a run of hoarse grunts in and out like a saw through wood (a cub mews)
      case 'leopard': if (k > 1) { T({ t, f: 700, f2: 950, dur: 0.14, type: 'sawtooth', bp: 1500, q: 1.8, vib: 14, vibAmt: 20, vol: vol * 0.7 }); T({ t: t + 0.13, f: 950, f2: 600, dur: 0.28, type: 'sawtooth', bp: 1300, q: 1.8, vib: 12, vibAmt: 24, vol: vol * 0.7 }); } else { for (let i = 0; i < 6; i++) { const t0 = t + i * 0.3; T({ t: t0, f: i % 2 ? 125 : 150, f2: i % 2 ? 105 : 115, dur: 0.17, a: 0.02, type: 'sawtooth', lp: 700, vib: 32, vibAmt: 9, vol: vol * (1.1 - i * 0.08) }); noise({ t: t0, f: 650, q: 0.8, dur: 0.15, vol: vol * 0.45, pan }); } } break;
      // round 11: cheetah: high bird-like chirps and a churr (cheetahs do not roar; a cub's chirps are higher and thinner)
      case 'cheetah': for (let i = 0; i < 2; i++) T({ t: t + i * 0.3, f: 1250 * k, f2: 1650 * k, glide: 0.05, dur: 0.14, type: 'triangle', vib: 18, vibAmt: 30, vol: vol * 0.7 }); if (k <= 1) T({ t: t + 0.7, f: 160, f2: 150, dur: 0.6, a: 0.05, type: 'sawtooth', lp: 600, vib: 24, vibAmt: 10, vol: vol * 0.6 }); break;
      // round 11: ocelot: a low yowling meow, longer and hoarser than a house cat's (a kitten mews)
      case 'ocelot': T({ t, f: 330 * k, f2: 520 * k, dur: 0.25, type: 'sawtooth', bp: 1000 * k, q: 1.6, vib: 5, vibAmt: 12, vol: vol * 0.8 }); T({ t: t + 0.22, f: 520 * k, f2: 300 * k, dur: 0.6, a: 0.04, type: 'sawtooth', bp: 800 * k, q: 1.6, vib: 5, vibAmt: 18, vol: vol * 0.8 }); noise({ t: t + 0.2, f: 900 * k, q: 1.0, dur: 0.4, vol: vol * 0.25, pan }); break;
      // round 11: giant panda: a bleating honk and a soft huff (a cub squeals)
      case 'panda': if (k > 1) { T({ t, f: 900, f2: 1300, dur: 0.3, type: 'sawtooth', bp: 1600, q: 1.5, vib: 12, vibAmt: 40, vol: vol * 0.7 }); T({ t: t + 0.35, f: 1200, f2: 800, dur: 0.35, type: 'sawtooth', bp: 1500, q: 1.5, vib: 10, vibAmt: 30, vol: vol * 0.6 }); } else { T({ t, f: 300, f2: 340, dur: 0.45, type: 'sawtooth', bp: 800, q: 2, vib: 7, vibAmt: 25, vol: vol * 0.8 }); noise({ t: t + 0.55, f: 420, q: 0.9, dur: 0.2, vol: vol * 0.6, pan }); } break;
      // round 13: griffin: an eagle's scream over a low growl (a chick-cub gives a chirpy squeak)
      case 'griffin': if (k > 1) { for (let i = 0; i < 3; i++) T({ t: t + i * 0.13, f: 1700 + i * 120, f2: 2300 + i * 80, dur: 0.09, a: 0.008, type: 'triangle', vib: 30, vibAmt: 60, vol: vol * 0.5 }); T({ t: t + 0.42, f: 1500, f2: 1100, dur: 0.14, type: 'sawtooth', bp: 2200, q: 2, vol: vol * 0.3 }); } else { T({ t, f: 2600, f2: 3100, dur: 0.18, a: 0.01, type: 'sawtooth', bp: 2900, q: 3, vib: 22, vibAmt: 120, vol: vol * 0.55 }); T({ t: t + 0.16, f: 3100, f2: 1900, dur: 0.75, a: 0.02, type: 'sawtooth', bp: 2400, q: 2.4, vib: 18, vibAmt: 90, vol: vol * 0.6 }); noise({ t: t + 0.12, f: 2600, q: 1.2, dur: 0.6, vol: vol * 0.18, pan }); T({ t: t + 0.05, f: 92, f2: 70, dur: 1.2, a: 0.15, type: 'sawtooth', lp: 380, vib: 26, vibAmt: 6, vol: vol * 1.0 }); noise({ t: t + 0.2, f: 300, q: 0.7, dur: 0.9, vol: vol * 0.3, pan }); } break;
      // round 13: winged lion: the lion's roar (a cub gives the lion cub's rough, rising mew)
      case 'wingedlion': call({ sp: 'lion', age: b.age }, opts); break;
      // round 14: narwhal: a train of clicks speeding up into a buzz, then a whistle that rises and falls; a calf's
      // softer, higher squeaks
      // round 15: zebra: the plains zebra's barking "kwa-ha-ha", not a whinny: a run of harsh yelps, each with a
      // breathy "ha" drawn in after it, quicker and softer toward the end (a foal's are fewer, higher and thinner)
      case 'zebra': {
        const n = k > 1 ? 3 : 5;
        let tc = t;
        for (let i = 0; i < n; i++) {
          const fl = 1 - i * 0.05, v = vol * (1 - i * 0.1);
          T({ t: tc, f: 520 * k * fl, f2: 740 * k * fl, glide: 0.05, dur: 0.13, a: 0.006, type: 'sawtooth', bp: 1300 * k, q: 1.3, vib: 32, vibAmt: 45, vol: v * 0.95 });
          T({ t: tc + 0.05, f: 760 * k * fl, f2: 460 * k * fl, dur: 0.1, type: 'square', bp: 2200 * k, q: 2, vol: v * 0.22 });
          noise({ t: tc + 0.14, f: 1150 * k, q: 0.8, dur: 0.12, vol: v * 0.45, pan });
          T({ t: tc + 0.14, f: 250 * k, f2: 210 * k, dur: 0.12, type: 'sawtooth', lp: 650, vol: v * 0.5 });
          tc += 0.3 - i * 0.025;
        }
        break;
      }
      case 'narwhal': if (k > 1) { for (let i = 0; i < 3; i++) T({ t: t + i * 0.17, f: 2500 + i * 180, f2: 3300 + i * 140, dur: 0.1, a: 0.015, type: 'sine', vib: 24, vibAmt: 90, vol: vol * 0.3 }); } else { let tc = t; for (let i = 0; i < 12; i++) { noise({ t: tc, f: 3800, q: 5, dur: 0.012, vol: vol * 0.55, pan }); tc += 0.06 * Math.pow(0.82, i) + 0.012; } T({ t: t + 0.55, f: 1400, f2: 2500, dur: 0.38, a: 0.04, type: 'sine', vib: 9, vibAmt: 70, vol: vol * 0.42 }); T({ t: t + 0.92, f: 2500, f2: 1250, dur: 0.5, a: 0.02, type: 'sine', vib: 7, vibAmt: 55, vol: vol * 0.38 }); } break;
      // round 18: dolphin: a fast train of clicks speeding up into a creaky buzz, then whistles that rise and fall (its
      // own signature whistle, a little different each time), now and then a chirpy burst of squeaks; a calf's whistles
      // are higher and thinner, with fewer clicks
      case 'dolphin': {
        const c = k > 1, f0 = c ? 1.3 : 1;
        let tc = t;
        const nc = c ? 7 : 16;
        for (let i = 0; i < nc; i++) { noise({ t: tc, f: 4200 + Math.random() * 600, q: 6, dur: 0.008, vol: vol * 0.5, pan }); tc += 0.05 * Math.pow(0.86, i) + 0.006; }
        const w0 = tc + 0.12, up = 0.8 + Math.random() * 0.25;
        T({ t: w0, f: 3200 * f0, f2: 7600 * f0 * up, dur: 0.32, a: 0.03, type: 'sine', vib: 11, vibAmt: 160, vol: vol * 0.36 });
        T({ t: w0 + 0.3, f: 7600 * f0 * up, f2: 4200 * f0, dur: 0.28, a: 0.01, type: 'sine', vib: 8, vibAmt: 120, vol: vol * 0.34 });
        T({ t: w0 + 0.62, f: 4300 * f0, f2: 6400 * f0, dur: 0.22, a: 0.02, type: 'sine', vib: 14, vibAmt: 140, vol: vol * 0.3 });
        if (!c && Math.random() < 0.45) for (let i = 0; i < 5; i++) T({ t: w0 + 1.0 + i * 0.07, f: 2600 + i * 150, f2: 3400 + i * 120, dur: 0.05, a: 0.005, type: 'sawtooth', bp: 3200, q: 3, vol: vol * 0.16 });
        break;
      }
      // round 15: manatee: soft chirps and squeaks, the way a mother and her calf call to each other (short rising and
      // falling whistles with a squeaky edge); a calf's are higher and thinner
      case 'manatee': { const c = [[0, 2900, 3700, 0.13], [0.2, 3500, 2700, 0.16], [0.52, 3100, 4000, 0.1], [0.68, 3900, 3300, 0.18]]; const n = k > 1 ? 3 : 4;
        for (let i = 0; i < n; i++) { const [dt, f, f2, d] = c[i]; T({ t: t + dt * (k > 1 ? 0.8 : 1), f: f * (k > 1 ? 1.25 : 1), f2: f2 * (k > 1 ? 1.25 : 1), dur: d, a: 0.02, type: 'sine', vib: 22, vibAmt: 120, vol: vol * 0.32 }); T({ t: t + dt * (k > 1 ? 0.8 : 1), f: f * 2.01 * (k > 1 ? 1.25 : 1), f2: f2 * 2.01 * (k > 1 ? 1.25 : 1), dur: d * 0.8, a: 0.02, type: 'triangle', vol: vol * 0.05 }); }
        break; }
      // round 16: small and tree birds
      // cardinal: loud clear whistles, "cheer cheer cheer" (falling) or "birdie birdie birdie" (two-part, rising), and
      // now and then just the sharp metallic chip (a chick's: thin begging peeps)
      case 'cardinal': {
        if (k > 1) { for (let i = 0; i < 3; i++) T({ t: t + i * 0.16, f: 5200, f2: 5600, dur: 0.07, a: 0.01, vol: vol * 0.3 }); break; }
        const r = Math.random();
        if (r < 0.2) { T({ t, f: 7400, f2: 4200, dur: 0.025, a: 0.002, type: 'triangle', vol: vol * 0.45 }); T({ t: t + 0.003, f: 9800, f2: 6000, dur: 0.018, a: 0.002, vol: vol * 0.15 }); break; }
        const birdie = r < 0.6, n = 3 + (Math.random() < 0.5 ? 1 : 0);
        for (let i = 0; i < n; i++) {
          const t0 = t + i * (birdie ? 0.36 : 0.42);
          if (birdie) { T({ t: t0, f: 2300, f2: 3700, dur: 0.12, a: 0.01, vol: vol * 0.5 }); T({ t: t0 + 0.14, f: 3700, f2: 2600, dur: 0.15, a: 0.01, vol: vol * 0.5 }); }
          else T({ t: t0, f: 3900, f2: 2100, dur: 0.3, a: 0.015, vol: vol * 0.55 });
        }
        break;
      }
      // blue jay: the loud harsh "jay! jay!" (a rough, nasal scream that drops), or the squeaky "queedle" (a wobbling
      // two-tone whistle, like a rusty pump handle)
      case 'bluejay': {
        if (k > 1) { for (let i = 0; i < 3; i++) T({ t: t + i * 0.18, f: 3400, f2: 3000, dur: 0.1, type: 'sawtooth', bp: 3200, q: 3, vol: vol * 0.3 }); break; }
        if (Math.random() < 0.3) { for (let i = 0; i < 2; i++) { const t0 = t + i * 0.34; T({ t: t0, f: 1600, f2: 2400, dur: 0.08, a: 0.01, type: 'triangle', vol: vol * 0.45 }); T({ t: t0 + 0.09, f: 2400, f2: 1500, dur: 0.12, a: 0.01, type: 'triangle', vib: 40, vibAmt: 120, vol: vol * 0.45 }); } break; }
        const n = 2 + (Math.random() < 0.5 ? 1 : 0);
        for (let i = 0; i < n; i++) {
          const t0 = t + i * 0.32;
          T({ t: t0, f: 2600, f2: 1900, dur: 0.24, a: 0.01, type: 'sawtooth', bp: 2400, q: 1.6, vib: 70, vibAmt: 180, vol: vol * 0.55 });
          T({ t: t0, f: 1300, f2: 950, dur: 0.22, type: 'square', bp: 1500, q: 2, vol: vol * 0.25 });
          noise({ t: t0, f: 3000, q: 1.2, dur: 0.2, vol: vol * 0.25, pan });
        }
        break;
      }
      // ruby-throated hummingbird: a hum of wings and a few high, squeaky chips
      case 'hummingbird': {
        T({ t, f: 92, f2: 98, dur: 0.6, a: 0.08, type: 'sawtooth', lp: 380, vol: vol * 0.5 });
        for (let i = 0; i < 4; i++) T({ t: t + 0.12 + i * (0.09 + Math.random() * 0.05), f: 6400 * (k > 1 ? 1.1 : 1), f2: 7600 * (k > 1 ? 1.1 : 1), dur: 0.035, a: 0.003, type: 'triangle', vol: vol * 0.32 });
        break;
      }
      // toco toucan: deep, rough, croaking grunts, like a big frog (a chick's: higher, wheezy squeaks)
      case 'toucan': {
        const n = 3 + (Math.random() < 0.5 ? 1 : 0);
        for (let i = 0; i < n; i++) {
          const t0 = t + i * 0.3, f = (210 - i * 8) * k;
          T({ t: t0, f, f2: f * 0.8, dur: 0.17, a: 0.01, type: 'sawtooth', bp: 640 * k, q: 1.4, vib: 34, vibAmt: f * 0.18, vol: vol * 0.85 });
          noise({ t: t0, f: 900 * k, q: 1.0, dur: 0.12, vol: vol * 0.22, pan });
        }
        break;
      }
      // snowy owl: one or two deep, booming hoots (now and then the harsh barking alarm, "krek-krek"); an owlet's thin
      // rising whistle-hiss
      case 'snowyowl': {
        if (k > 1) { noise({ t, f: 3800, f2: 5200, q: 2, dur: 0.5, vol: vol * 0.3, pan }); T({ t, f: 2400, f2: 3000, dur: 0.45, a: 0.05, vol: vol * 0.15 }); break; }
        if (Math.random() < 0.3) { for (let i = 0; i < 3; i++) { const t0 = t + i * 0.2; T({ t: t0, f: 900, f2: 650, dur: 0.09, a: 0.005, type: 'sawtooth', bp: 1400, q: 1.5, vol: vol * 0.6 }); noise({ t: t0, f: 1800, q: 1, dur: 0.08, vol: vol * 0.3, pan }); } break; }
        T({ t, f: 300, f2: 285, dur: 0.75, a: 0.09, type: 'triangle', lp: 900, vol: vol * 0.9 });
        if (Math.random() < 0.6) T({ t: t + 1.05, f: 295, f2: 278, dur: 0.6, a: 0.08, type: 'triangle', lp: 900, vol: vol * 0.8 });
        break;
      }
      // round 16: flamingo: goose-like nasal honks, two or three at a time, a little uneven (a chick's thin squeaky
      // peeps)
      case 'flamingo': if (k > 1) { for (let i = 0; i < 3; i++) T({ t: t + i * 0.16, f: 1500 + i * 90, f2: 1900, dur: 0.09, type: 'triangle', vol: vol * 0.45 }); } else {
        for (let i = 0; i < 3; i++) { const t0 = t + i * 0.24 + (i === 2 ? 0.06 : 0), f = [430, 470, 400][i]; T({ t: t0, f, f2: f * 0.86, dur: 0.17, a: 0.01, type: 'sawtooth', bp: 1150, q: 2.2, vib: 26, vibAmt: 14, vol: vol * 0.8 }); T({ t: t0, f: f * 2, f2: f * 1.7, dur: 0.14, type: 'square', bp: 2300, q: 2.5, vol: vol * 0.16 }); } } break;
      // round 16: peafowl: the peacock's very loud "may-AWE", two or three times (a peahen's is a shorter, softer honk;
      // a chick's are peeps)
      case 'peafowl': if (k > 1) { for (let i = 0; i < 2; i++) T({ t: t + i * 0.2, f: 2300, f2: 2600, dur: 0.1, type: 'triangle', vol: vol * 0.45 }); } else if (b.sex === 'f') {
        for (let i = 0; i < 2; i++) T({ t: t + i * 0.3, f: 620, f2: 540, dur: 0.18, type: 'sawtooth', bp: 1400, q: 2, vol: vol * 0.6 }); } else {
        for (let i = 0; i < 3; i++) { const t0 = t + i * 0.95; T({ t: t0, f: 700, f2: 980, dur: 0.16, a: 0.01, type: 'sawtooth', bp: 1700, q: 2.2, vol: vol * 0.9 }); T({ t: t0 + 0.15, f: 1180, f2: 860, dur: 0.55, a: 0.02, type: 'sawtooth', bp: 1900, q: 1.8, vib: 7, vibAmt: 25, vol: vol * 1.25 }); T({ t: t0 + 0.15, f: 2360, f2: 1720, dur: 0.45, type: 'square', bp: 3200, q: 2.5, vol: vol * 0.22 }); } } break;
      // round 16: ostrich: the male's deep booming, two short booms and a long one, felt as much as heard (a chick
      // whistles)
      case 'ostrich': if (k > 1) { for (let i = 0; i < 3; i++) T({ t: t + i * 0.22, f: 1700, f2: 1350, dur: 0.14, type: 'sine', vib: 9, vibAmt: 40, vol: vol * 0.45 }); } else {
        const bo = [[0, 0.32], [0.5, 0.32], [1.0, 1.1]]; for (const [dt, d] of bo) { T({ t: t + dt, f: 68, f2: 58, dur: d, a: 0.08, type: 'sine', vib: 4, vibAmt: 2, vol: vol * 1.6 }); T({ t: t + dt, f: 136, f2: 116, dur: d * 0.9, a: 0.08, type: 'sawtooth', lp: 260, vol: vol * 0.6 }); } } break;
      // round 16: emperor penguin: a trumpeting call, a run of quick warbling pulses rising and falling (two voices
      // beating), and a chick's high whistling trill
      case 'penguin': if (k > 1) { for (let i = 0; i < 6; i++) T({ t: t + i * 0.08, f: 2600 + (i % 2) * 400, f2: 3000 - (i % 2) * 300, dur: 0.07, type: 'sine', vol: vol * 0.4 }); } else {
        let tc = t; for (let i = 0; i < 7; i++) { const f = 520 + 160 * Math.sin(i * 0.9); T({ t: tc, f, f2: f * 1.12, dur: 0.12, a: 0.01, type: 'sawtooth', bp: 1300, q: 1.8, vib: 34, vibAmt: 30, vol: vol * 0.8 }); T({ t: tc, f: f * 1.5, f2: f * 1.62, dur: 0.11, type: 'sawtooth', bp: 2100, q: 2, vol: vol * 0.3 }); tc += 0.13; } } break;
      // round 17: American robin: the clear caroling song, "cheerily, cheer-up, cheerio", phrases of two or three
      // whistled notes rising and falling (a chick's thin begging peeps)
      case 'robin': {
        if (k > 1) { for (let i = 0; i < 4; i++) T({ t: t + i * 0.12, f: 4200, f2: 4700, dur: 0.06, a: 0.005, vol: vol * 0.3 }); break; }
        const ph = [[[2600, 3000, 0.11], [3000, 2500, 0.12], [2500, 2700, 0.1]], [[2400, 2900, 0.12], [2900, 2300, 0.15]], [[2700, 3100, 0.1], [3100, 2650, 0.12], [2600, 2200, 0.14]]];
        let tc = t;
        for (const p of ph) { for (const [f, f2, d] of p) { T({ t: tc, f, f2, dur: d, a: 0.012, vib: 28, vibAmt: 40, vol: vol * 0.5 }); tc += d + 0.03; } tc += 0.28; }
        break;
      }
      // round 17: barn owl: a long, harsh, hissing screech that falls a little (not a hoot); an owlet's wheezy snore
      case 'barnowl': {
        if (k > 1) { noise({ t, f: 4200, f2: 3600, q: 1.4, dur: 0.6, a: 0.08, vol: vol * 0.3, pan }); break; }
        noise({ t, f: 3600, f2: 2600, q: 1.6, dur: 1.5, a: 0.06, vol: vol * 0.75, pan });
        noise({ t, f: 6200, f2: 5200, q: 2.2, dur: 1.4, a: 0.06, vol: vol * 0.3, pan });
        T({ t, f: 1500, f2: 1150, dur: 1.4, a: 0.06, type: 'sawtooth', bp: 2800, q: 1.2, vib: 55, vibAmt: 260, vol: vol * 0.32 });
        break;
      }
      // round 17: common raven: deep, hollow croaks, "kronk kronk" (now and then a hollow knocking); a chick's
      // hoarse begging squawks
      case 'raven': {
        if (k > 1) { for (let i = 0; i < 3; i++) { T({ t: t + i * 0.22, f: 900, f2: 760, dur: 0.14, type: 'sawtooth', bp: 1400, q: 2, vib: 40, vibAmt: 60, vol: vol * 0.4 }); noise({ t: t + i * 0.22, f: 1800, q: 1.2, dur: 0.12, vol: vol * 0.2, pan }); } break; }
        if (Math.random() < 0.2) { for (let i = 0; i < 4; i++) { T({ t: t + i * 0.09, f: 620, f2: 480, dur: 0.05, a: 0.003, type: 'triangle', vol: vol * 0.6 }); noise({ t: t + i * 0.09, f: 1100, q: 2, dur: 0.04, vol: vol * 0.3, pan }); } break; }
        const n = 2 + (Math.random() < 0.5 ? 1 : 0);
        for (let i = 0; i < n; i++) {
          const t0 = t + i * 0.42, f = 330 - i * 10;
          T({ t: t0, f, f2: f * 0.86, dur: 0.24, a: 0.015, type: 'sawtooth', bp: 720, q: 1.6, vib: 30, vibAmt: f * 0.12, vol: vol * 0.95 });
          T({ t: t0, f: f * 2, f2: f * 1.7, dur: 0.2, type: 'square', bp: 1500, q: 2.2, vol: vol * 0.2 });
          noise({ t: t0, f: 900, q: 1.0, dur: 0.18, vol: vol * 0.25, pan });
        }
        break;
      }
      // round 17: robot eagle: the bald eagle's chattering whistle with a metallic, synthesized edge (square waves and
      // a ringing partial that is not in tune with them), a click before it
      case 'roboteagle': {
        noise({ t, f: 6000, q: 4, dur: 0.02, vol: vol * 0.3, pan });
        const n = 9;
        for (let i = 0; i < n; i++) {
          const u = i / (n - 1), t0 = t + 0.04 + i * (0.075 + 0.02 * u), f = (2300 + 900 * Math.sin(u * Math.PI * 0.9)) * (k > 1 ? 1.15 : 1);
          T({ t: t0, f, f2: f * (i < 4 ? 1.12 : 0.88), dur: 0.055 + 0.02 * u, a: 0.004, type: 'square', bp: f * 1.2, q: 3, vib: 38, vibAmt: f * 0.02, vol: vol * (0.3 + 0.14 * Math.sin(u * Math.PI)) });
          T({ t: t0, f: f * 1.414, dur: 0.07, a: 0.003, vol: vol * 0.12 });
        }
        break;
      }
      // round 20: wild turkey: a tom's gobble, a fast rattling run of falling gurgles; a hen's yelps, "keow keow"; a poult's
      // peeps
      case 'turkey': {
        if (k > 1) { for (let i = 0; i < 3; i++) T({ t: t + i * 0.16, f: 2400, f2: 2900, dur: 0.09, vol: vol * 0.35 }); break; }
        if (b.sex === 'f') { for (let i = 0; i < 4; i++) T({ t: t + i * 0.32, f: 900, f2: 620, dur: 0.16, a: 0.01, type: 'sawtooth', bp: 1200, q: 1.6, vol: vol * 0.55 }); break; }
        for (let i = 0; i < 11; i++) { const f0 = 760 - i * 22; T({ t: t + i * 0.065, f: f0 * 1.15, f2: f0 * 0.8, dur: 0.06, a: 0.005, type: 'sawtooth', bp: 1100, q: 2.2, vol: vol * (0.75 - i * 0.03) }); }
        noise({ t, f: 900, q: 1.2, dur: 0.7, vol: vol * 0.15, pan });
        break;
      }
      // round 20: ring-necked pheasant: a cock's harsh two-note crow, "kork-kok", then a whirr of his wings; a hen's soft
      // clucks; a chick's peeps
      case 'pheasant': {
        if (k > 1) { for (let i = 0; i < 3; i++) T({ t: t + i * 0.15, f: 2800, f2: 3300, dur: 0.08, vol: vol * 0.35 }); break; }
        if (b.sex === 'f') { for (let i = 0; i < 3; i++) T({ t: t + i * 0.25, f: 520, f2: 440, dur: 0.08, a: 0.005, type: 'triangle', lp: 1200, vol: vol * 0.5 }); break; }
        for (const [t0, f0] of [[0, 1300], [0.24, 1250]]) { T({ t: t + t0, f: f0, f2: f0 * 0.8, dur: 0.17, a: 0.01, type: 'sawtooth', bp: 1500, q: 2.5, vol: vol * 0.8 }); noise({ t: t + t0, f: 1700, q: 1.5, dur: 0.15, vol: vol * 0.3, pan }); }
        for (let i = 0; i < 10; i++) noise({ t: t + 0.5 + i * 0.04, f: 380, q: 0.7, dur: 0.035, vol: vol * 0.3, pan });
        break;
      }
      // round 20: California quail: the loud three-note call, "chi-CA-go" (a chick's peeps)
      case 'quail': {
        if (k > 1) { for (let i = 0; i < 3; i++) T({ t: t + i * 0.13, f: 3200, f2: 3600, dur: 0.06, vol: vol * 0.3 }); break; }
        T({ t, f: 1500, f2: 1750, dur: 0.1, a: 0.008, type: 'triangle', vol: vol * 0.5 });
        T({ t: t + 0.14, f: 2200, f2: 2550, dur: 0.16, a: 0.01, type: 'triangle', vol: vol * 0.85 });
        T({ t: t + 0.34, f: 1950, f2: 1400, dur: 0.18, a: 0.01, type: 'triangle', vol: vol * 0.6 });
        break;
      }
      // round 20: rock pigeon: a soft rolling coo, "coo-crroo-coo" (a squab's thin squeaks)
      case 'pigeon': {
        if (k > 1) { for (let i = 0; i < 4; i++) T({ t: t + i * 0.18, f: 2000, f2: 2300, dur: 0.1, vol: vol * 0.3 }); break; }
        T({ t, f: 420, f2: 480, dur: 0.25, a: 0.04, type: 'triangle', lp: 900, vib: 18, vibAmt: 25, vol: vol * 0.7 });
        T({ t: t + 0.3, f: 500, f2: 380, dur: 0.55, a: 0.05, type: 'triangle', lp: 900, vib: 22, vibAmt: 30, vol: vol * 0.8 });
        T({ t: t + 0.95, f: 400, f2: 340, dur: 0.3, a: 0.04, type: 'triangle', lp: 800, vib: 18, vibAmt: 20, vol: vol * 0.55 });
        break;
      }
      // round 20: emu: a deep booming drum, a run of low thumps, then a grunt (a chick's whistles)
      case 'emu': {
        if (k > 1) { for (let i = 0; i < 3; i++) T({ t: t + i * 0.3, f: 2200, f2: 1800, dur: 0.18, vol: vol * 0.35 }); break; }
        for (let i = 0; i < 7; i++) { const t0 = t + i * 0.22; T({ t: t0, f: 95, f2: 70, dur: 0.18, a: 0.02, type: 'sine', vol: vol * 1.2 }); T({ t: t0, f: 190, f2: 140, dur: 0.12, a: 0.01, type: 'triangle', lp: 400, vol: vol * 0.4 }); }
        T({ t: t + 1.7, f: 140, f2: 110, dur: 0.3, a: 0.02, type: 'sawtooth', lp: 500, vol: vol * 0.5 });
        break;
      }
      // round 17: brown kiwi: a boy's shrill rising whistle, "ki-wi", over and over; a girl's lower, hoarse cry (a chick
      // peeps)
      case 'kiwi': {
        if (k > 1) { for (let i = 0; i < 3; i++) T({ t: t + i * 0.18, f: 2600, f2: 3200, dur: 0.08, vol: vol * 0.35 }); break; }
        const n = 6 + Math.floor(Math.random() * 3), girl = b.sex === 'f';
        for (let i = 0; i < n; i++) {
          const t0 = t + i * (girl ? 0.42 : 0.36);
          if (girl) { T({ t: t0, f: 700, f2: 820, dur: 0.22, a: 0.02, type: 'sawtooth', bp: 1100, q: 1.4, vib: 45, vibAmt: 90, vol: vol * 0.6 }); noise({ t: t0, f: 1500, q: 0.9, dur: 0.2, vol: vol * 0.35, pan }); }
          else T({ t: t0, f: 1500 + i * 40, f2: 3100 + i * 30, dur: 0.24, a: 0.02, vib: 8, vibAmt: 30, vol: vol * 0.55 });
        }
        break;
      }
      // round 17: dodo: a deep honking coo, two or three hollow hoots (a chick's soft peeps)
      case 'dodo': {
        if (k > 1) { for (let i = 0; i < 3; i++) T({ t: t + i * 0.2, f: 1600, f2: 1900, dur: 0.1, type: 'triangle', vol: vol * 0.4 }); break; }
        const n = 2 + (Math.random() < 0.5 ? 1 : 0);
        for (let i = 0; i < n; i++) {
          const t0 = t + i * 0.55;
          T({ t: t0, f: 190, f2: 160, dur: 0.38, a: 0.05, type: 'triangle', lp: 700, vib: 6, vibAmt: 6, vol: vol * 1.1 });
          T({ t: t0, f: 380, f2: 320, dur: 0.3, a: 0.04, type: 'sawtooth', bp: 620, q: 2.2, vol: vol * 0.35 });
        }
        break;
      }
      // round 16: Atlantic puffin: a low growling purr, like a far-off motorbike, "arr-arr-arrr" (a puffling peeps)
      case 'puffin': if (k > 1) { for (let i = 0; i < 3; i++) T({ t: t + i * 0.14, f: 3000, f2: 3400, dur: 0.06, type: 'sine', vol: vol * 0.35 }); } else {
        for (let i = 0; i < 3; i++) { const t0 = t + i * 0.42, d = i === 2 ? 0.75 : 0.3; T({ t: t0, f: 170, f2: 140, dur: d, a: 0.03, type: 'sawtooth', lp: 900, vib: 34, vibAmt: 40, vol: vol * 0.9 }); noise({ t: t0, f: 600, q: 1.2, dur: d * 0.9, vol: vol * 0.25, pan }); } } break;
      // round 17: Chinese dragon: a deep rumbling roar that swells and falls over a low breath, with a soft bell-like
      // chime ringing in it (two bell tones, each a few inharmonic partials dying away); a baby dragon gives a little
      // squeaky growl and a high tinkle
      case 'chinesedragon': {
        const bell = (t0, f, v) => { T({ t: t0, f, dur: 1.7, a: 0.004, type: 'sine', vol: v }); T({ t: t0, f: f * 2.76, dur: 1.0, a: 0.003, type: 'sine', vol: v * 0.42 }); T({ t: t0, f: f * 5.4, dur: 0.55, a: 0.002, type: 'sine', vol: v * 0.2 }); };
        if (k > 1) { T({ t, f: 300, f2: 430, dur: 0.18, type: 'sawtooth', bp: 950, q: 1.5, vib: 18, vibAmt: 22, vol: vol * 0.65 }); T({ t: t + 0.16, f: 430, f2: 260, dur: 0.42, a: 0.02, type: 'sawtooth', bp: 800, q: 1.5, vib: 16, vibAmt: 26, vol: vol * 0.65 }); bell(t + 0.3, 1320, vol * 0.14); }
        else {
          T({ t, f: 76, f2: 104, dur: 0.55, a: 0.14, type: 'sawtooth', lp: 430, vib: 27, vibAmt: 7, vol: vol * 1.2 });
          T({ t: t + 0.48, f: 104, f2: 64, dur: 1.35, a: 0.06, type: 'sawtooth', lp: 380, vib: 21, vibAmt: 8, vol: vol * 1.35 });
          T({ t, f: 38, f2: 32, dur: 1.9, a: 0.3, type: 'sine', vol: vol * 1.1 });
          noise({ t: t + 0.08, f: 360, q: 0.7, dur: 1.5, a: 0.1, vol: vol * 0.32, pan });
          bell(t + 0.38, 660, vol * 0.17); bell(t + 0.9, 990, vol * 0.11);
        }
        break;
      }
      // round 17: king cobra: a low growling hiss, the breath rasping over a deep growl (a hatchling's is a thin hiss)
      case 'kingcobra': if (k > 1) { noise({ t, f: 4200, type: 'highpass', dur: 0.4, vol: vol * 0.35, pan }); } else {
        noise({ t, f: 1300, q: 0.6, dur: 1.1, a: 0.08, vol: vol * 0.8, pan }); noise({ t, f: 380, q: 1.2, dur: 0.9, a: 0.1, vol: vol * 0.45, pan });
        T({ t: t + 0.05, f: 85, f2: 70, dur: 0.95, a: 0.12, type: 'sawtooth', lp: 320, vib: 23, vibAmt: 9, vol: vol * 0.75 }); } break;
      // round 17: rattlesnake: the rattle's fast dry buzz, swelling and holding (a baby's single button barely clicks,
      // with a short hiss)
      case 'rattlesnake': if (k > 1) { for (let i = 0; i < 4; i++) noise({ t: t + i * 0.05, f: 6000, q: 2, dur: 0.02, vol: vol * 0.2, pan }); noise({ t: t + 0.2, f: 5000, type: 'highpass', dur: 0.35, vol: vol * 0.3, pan }); } else {
        // (band-passed noise chopped by a fast square wave: the rattle's segments clicking about 55 times a second)
        const d = 1.6, src = ac.createBufferSource(), f = ac.createBiquadFilter(), am = ac.createGain(), g = ac.createGain(), lfo = ac.createOscillator(), lg = ac.createGain();
        src.buffer = noiseBuf; src.loop = true; f.type = 'bandpass'; f.frequency.value = 5200; f.Q.value = 1.1;
        lfo.type = 'square'; lfo.frequency.setValueAtTime(48, t); lfo.frequency.linearRampToValueAtTime(58, t + 0.4); lg.gain.value = 0.5; am.gain.value = 0.5; lfo.connect(lg); lg.connect(am.gain);
        src.connect(f); f.connect(am); am.connect(g); g.connect(out(vol * 0.9, pan));
        g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.6, t + 0.08); g.gain.linearRampToValueAtTime(1, t + 0.4); g.gain.setValueAtTime(1, t + d - 0.25); g.gain.linearRampToValueAtTime(0.0001, t + d);
        src.start(t, Math.random() * 1.5); src.stop(t + d + 0.05); lfo.start(t); lfo.stop(t + d + 0.05); } break;
      // round 17: green anaconda: a deep, long, breathy hiss (a baby's is short and higher)
      case 'anaconda': if (k > 1) { noise({ t, f: 3000, q: 0.7, dur: 0.45, vol: vol * 0.4, pan }); } else {
        noise({ t, f: 700, q: 0.5, dur: 1.5, a: 0.15, vol: vol * 0.9, pan }); noise({ t, f: 2200, q: 0.8, dur: 1.3, a: 0.12, vol: vol * 0.35, pan }); } break;
      // round 17: Pallas's cat: a growly yip, a short rough bark that drops, twice (a kitten's are higher squeaks)
      case 'pallascat': for (let i = 0; i < 2; i++) { const t0 = t + i * 0.38; T({ t: t0, f: 520 * k, f2: 330 * k, dur: 0.16, type: 'sawtooth', bp: 1200 * k, q: 1.6, vib: 38, vibAmt: 30, vol: vol * 0.85 }); noise({ t: t0, f: 1100 * k, q: 1.0, dur: 0.12, vol: vol * 0.35, pan }); T({ t: t0, f: 160 * k, f2: 120 * k, dur: 0.18, type: 'sawtooth', lp: 420, vib: 30, vibAmt: 12, vol: vol * 0.4 }); } break;
      // round 17: triceratops: a deep bellow that rises and falls twice over a low rumble (a hatchling bleats)
      case 'triceratops': if (k > 1) { for (let i = 0; i < 2; i++) T({ t: t + i * 0.3, f: 360, f2: 280, dur: 0.24, type: 'sawtooth', lp: 1000, vib: 8, vibAmt: 14, vol: vol * 0.6 }); } else {
        for (let i = 0; i < 2; i++) { const t0 = t + i * 0.9; T({ t: t0, f: 70, f2: 92, dur: 0.45, a: 0.12, type: 'sawtooth', lp: 300, vib: 5, vibAmt: 4, vol: vol * 1.3 }); T({ t: t0 + 0.42, f: 92, f2: 58, dur: 0.5, type: 'sawtooth', lp: 260, vib: 4, vibAmt: 4, vol: vol * 1.2 }); }
        T({ t, f: 34, f2: 30, dur: 1.9, a: 0.3, type: 'sine', vol: vol * 1.1 }); } break;
      // round 17: stegosaurus: low grunts, three short and one longer (a hatchling squeaks)
      case 'stegosaurus': if (k > 1) { for (let i = 0; i < 3; i++) T({ t: t + i * 0.18, f: 600, f2: 480, dur: 0.1, type: 'triangle', vol: vol * 0.5 }); } else {
        for (let i = 0; i < 4; i++) { const t0 = t + i * 0.38, d = i === 3 ? 0.55 : 0.2; T({ t: t0, f: 78, f2: 64, dur: d, a: 0.02, type: 'sawtooth', lp: 320, vib: 18, vibAmt: 5, vol: vol * 1.2 }); noise({ t: t0, f: 300, q: 1, dur: d * 0.8, vol: vol * 0.3, pan }); } } break;
      // round 17: velociraptor: a chirping hiss, then a sharp call like a big bird's (a chick cheeps)
      case 'velociraptor': if (k > 1) { for (let i = 0; i < 3; i++) T({ t: t + i * 0.12, f: 2800, f2: 3300, dur: 0.07, type: 'sine', vol: vol * 0.45 }); } else {
        for (let i = 0; i < 4; i++) { const t0 = t + i * 0.09; T({ t: t0, f: 1700, f2: 2300, dur: 0.06, type: 'triangle', vol: vol * 0.45 }); }
        noise({ t: t + 0.38, f: 3200, q: 0.8, dur: 0.35, vol: vol * 0.4, pan });
        T({ t: t + 0.8, f: 900, f2: 1600, dur: 0.12, a: 0.005, type: 'sawtooth', bp: 1800, q: 2.4, vol: vol * 0.8 }); T({ t: t + 0.92, f: 1600, f2: 700, dur: 0.3, type: 'sawtooth', bp: 1500, q: 2.2, vib: 22, vibAmt: 40, vol: vol * 0.8 }); } break;
      // round 17: pterodactyl: croaking screeches, a hoarse rasp sliding down, twice (a hatchling's thin squeaks)
      case 'pterodactyl': if (k > 1) { for (let i = 0; i < 3; i++) T({ t: t + i * 0.15, f: 2200, f2: 1700, dur: 0.1, type: 'sawtooth', bp: 2400, q: 3, vol: vol * 0.4 }); } else {
        for (let i = 0; i < 2; i++) { const t0 = t + i * 0.7; T({ t: t0, f: 820, f2: 520, dur: 0.5, a: 0.02, type: 'sawtooth', bp: 1300, q: 1.6, vib: 38, vibAmt: 60, vol: vol * 0.9 }); T({ t: t0, f: 1640, f2: 1100, dur: 0.45, type: 'square', bp: 2600, q: 2, vol: vol * 0.25 }); noise({ t: t0 + 0.05, f: 1900, q: 0.9, dur: 0.4, vol: vol * 0.3, pan }); } } break;
      // ===== round 20: small and pet birds =====
      // house sparrow: a run of plain chirps, "cheep cheep chirrup" (a chick's fast begging peeps)
      case 'sparrow': {
        if (k > 1) { for (let i = 0; i < 6; i++) T({ t: t + i * 0.09, f: 4600, f2: 5200, dur: 0.05, a: 0.004, vol: vol * 0.3 }); break; }
        const n = 3 + Math.floor(Math.random() * 3);
        for (let i = 0; i < n; i++) { const t0 = t + i * 0.2 + Math.random() * 0.04, f = 3300 + Math.random() * 500; T({ t: t0, f, f2: f * 0.78, dur: 0.07, a: 0.004, type: 'triangle', vol: vol * 0.55 }); T({ t: t0 + 0.06, f: f * 0.8, f2: f * 1.05, dur: 0.05, a: 0.004, type: 'square', bp: 3600, q: 2.5, vol: vol * 0.18 }); }
        break;
      }
      // American goldfinch: a bright, long twittering song of quick varied notes and trills; in flight its "po-ta-to-chip"
      // (a chick's thin peeps)
      case 'goldfinch': {
        if (k > 1) { for (let i = 0; i < 4; i++) T({ t: t + i * 0.11, f: 5200, f2: 5600, dur: 0.05, a: 0.004, vol: vol * 0.28 }); break; }
        if (b && b.mode === 'fly') { const fs = [3800, 4400, 4100, 5000]; for (let i = 0; i < 4; i++) T({ t: t + i * 0.1, f: fs[i], f2: fs[i] * (i === 3 ? 0.8 : 1.1), dur: 0.06, a: 0.004, vol: vol * 0.45 }); break; }
        let tc = t;
        for (let i = 0; i < 12; i++) {
          const f = 3600 + Math.random() * 2400;
          if (i % 4 === 3) { for (let j = 0; j < 5; j++) T({ t: tc + j * 0.035, f: f * 1.1, f2: f * 0.9, dur: 0.025, a: 0.003, vol: vol * 0.35 }); tc += 0.2; }
          else { T({ t: tc, f, f2: f * (0.8 + Math.random() * 0.45), dur: 0.07, a: 0.005, vib: 40, vibAmt: 120, vol: vol * 0.42 }); tc += 0.09 + Math.random() * 0.04; }
        }
        break;
      }
      // eastern bluebird: a soft, low warble, "chur-lee, chur-chur-lee" (a chick's soft peeps)
      case 'bluebird': {
        if (k > 1) { for (let i = 0; i < 3; i++) T({ t: t + i * 0.14, f: 3800, f2: 4200, dur: 0.06, a: 0.005, vol: vol * 0.26 }); break; }
        const ph = [[1700, 2300, 0.14], [2300, 2000, 0.16], [1600, 2100, 0.12], [1700, 2200, 0.12], [2200, 1900, 0.2]];
        let tc = t;
        for (let i = 0; i < ph.length; i++) { const [f, f2, d] = ph[i]; T({ t: tc, f, f2, dur: d, a: 0.02, vib: 22, vibAmt: 70, vol: vol * 0.42 }); T({ t: tc, f: f * 2, f2: f2 * 2, dur: d * 0.8, a: 0.02, vol: vol * 0.08 }); tc += d + (i === 1 ? 0.3 : 0.04); }
        break;
      }
      // pileated woodpecker: a loud, wild, laughing "wuk-wuk-wuk-wuk", rising and falling; on a trunk it drums instead, a
      // fast roll of knocks that slows and fades (a chick's hoarse begging churrs)
      case 'woodpecker': {
        if (k > 1) { for (let i = 0; i < 5; i++) { T({ t: t + i * 0.1, f: 2000, f2: 1700, dur: 0.07, type: 'sawtooth', bp: 2400, q: 2, vol: vol * 0.3 }); } break; }
        if (b && b.mode === 'climb') {
          let tc = t;
          for (let i = 0; i < 20; i++) { const g = 1 - i / 22; noise({ t: tc, f: 650, q: 1.6, dur: 0.03, a: 0.002, vol: vol * 0.9 * g, pan }); T({ t: tc, f: 260, f2: 180, dur: 0.035, a: 0.002, type: 'triangle', vol: vol * 0.6 * g }); tc += 0.06 + i * 0.002; }
          break;
        }
        const n = 9 + Math.floor(Math.random() * 5);
        for (let i = 0; i < n; i++) {
          const u = i / (n - 1), env = Math.sin(Math.PI * Math.min(1, u * 1.3 + 0.1)), f = 1050 + 180 * Math.sin(u * Math.PI);
          T({ t: t + i * 0.13, f, f2: f * 0.86, dur: 0.09, a: 0.006, type: 'sawtooth', bp: 1500, q: 1.8, vol: vol * (0.35 + 0.6 * env) });
          T({ t: t + i * 0.13, f: f * 2, f2: f * 1.7, dur: 0.07, a: 0.006, type: 'square', bp: 2600, q: 2.2, vol: vol * 0.12 * env });
        }
        break;
      }
      // budgerigar: a cheerful chattering warble, quick squeaks and whistles running up and down (a chick's begging
      // squeaks)
      case 'budgie': {
        if (k > 1) { for (let i = 0; i < 5; i++) T({ t: t + i * 0.1, f: 3400, f2: 3000, dur: 0.06, type: 'triangle', vol: vol * 0.3 }); break; }
        let tc = t;
        for (let i = 0; i < 14; i++) {
          const f = 2200 + Math.random() * 2600, d = 0.04 + Math.random() * 0.06;
          T({ t: tc, f, f2: f * (0.7 + Math.random() * 0.7), dur: d, a: 0.004, type: i % 3 === 0 ? 'square' : 'triangle', bp: i % 3 === 0 ? 3200 : undefined, q: 2, vib: 50, vibAmt: 200, vol: vol * 0.38 });
          tc += d + 0.015 + Math.random() * 0.03;
        }
        break;
      }
      // sulphur-crested cockatoo: a very loud, harsh, grating screech, often two (a chick's rasping begging)
      case 'cockatoo': {
        if (k > 1) { noise({ t, f: 2400, q: 1.5, dur: 0.35, a: 0.03, vol: vol * 0.35, pan }); T({ t, f: 1400, f2: 1250, dur: 0.3, type: 'sawtooth', bp: 2200, q: 2, vol: vol * 0.25 }); break; }
        const n = Math.random() < 0.5 ? 2 : 1;
        for (let i = 0; i < n; i++) {
          const t0 = t + i * 0.75;
          T({ t: t0, f: 1250, f2: 1050, dur: 0.6, a: 0.02, type: 'sawtooth', bp: 2100, q: 1.3, vib: 48, vibAmt: 140, vol: vol * 1.0 });
          T({ t: t0, f: 2500, f2: 2100, dur: 0.55, a: 0.02, type: 'square', bp: 3400, q: 1.6, vib: 48, vibAmt: 260, vol: vol * 0.3 });
          noise({ t: t0, f: 2600, f2: 2200, q: 0.9, dur: 0.6, a: 0.02, vol: vol * 0.5, pan });
        }
        break;
      }
      // ===== round 20: small and pet birds (end) =====
      // ===== round 20: special birds =====
      // peregrine falcon: a harsh, rapid "kak-kak-kak-kak" (an eyass's thin, wheezy begging whine)
      case 'falcon': {
        if (k > 1) { T({ t, f: 2600, f2: 3000, dur: 0.5, a: 0.04, type: 'sawtooth', bp: 3000, q: 3, vib: 22, vibAmt: 120, vol: vol * 0.3 }); noise({ t, f: 4000, q: 2, dur: 0.45, vol: vol * 0.12, pan }); break; }
        const n = 6 + Math.floor(Math.random() * 4);
        for (let i = 0; i < n; i++) {
          const t0 = t + i * 0.13;
          T({ t: t0, f: 1500, f2: 1250, dur: 0.075, a: 0.004, type: 'sawtooth', bp: 2200, q: 2.4, vib: 60, vibAmt: 90, vol: vol * 0.7 });
          T({ t: t0, f: 3000, f2: 2600, dur: 0.06, a: 0.003, type: 'square', bp: 3400, q: 3, vol: vol * 0.16 });
          noise({ t: t0, f: 2600, q: 1.6, dur: 0.05, vol: vol * 0.18, pan });
        }
        break;
      }
      // herring gull: the loud laughing "kyow-kyow-kyow", a long call first and then quicker shorter ones (a chick peeps)
      case 'gull': {
        if (k > 1) { for (let i = 0; i < 3; i++) T({ t: t + i * 0.2, f: 2400, f2: 2900, dur: 0.1, vol: vol * 0.35 }); break; }
        const n = 5 + Math.floor(Math.random() * 3);
        let tc = t;
        for (let i = 0; i < n; i++) {
          const d = i === 0 ? 0.42 : 0.2 - i * 0.008, f = i === 0 ? 1050 : 1250 - i * 25;
          T({ t: tc, f: f * 0.9, f2: f * 1.25, glide: d * 0.35, dur: d, a: 0.02, type: 'sawtooth', bp: 1800, q: 1.8, vib: 26, vibAmt: 40, vol: vol * 0.62 });
          T({ t: tc + d * 0.35, f: f * 1.25, f2: f * 0.8, dur: d * 0.65, type: 'triangle', vol: vol * 0.3 });
          noise({ t: tc, f: 2400, q: 1.4, dur: d * 0.8, vol: vol * 0.1, pan });
          tc += d + (i === 0 ? 0.18 : 0.07);
        }
        break;
      }
      // phoenix: a clear rising song, bell-like whistles climbing higher with a shimmer, ending on a long high note (a
      // chick's bright rising chirps)
      case 'phoenix': {
        if (k > 1) { for (let i = 0; i < 4; i++) T({ t: t + i * 0.16, f: 1800 + i * 200, f2: 2600 + i * 250, dur: 0.1, a: 0.01, vol: vol * 0.4 }); break; }
        const notes = [[660, 0.22], [784, 0.22], [880, 0.26], [1047, 0.3], [1319, 0.75]];
        let tc = t;
        for (const [f, d] of notes) {
          T({ t: tc, f: f * 0.97, f2: f * 1.02, glide: 0.06, dur: d, a: 0.02, vib: 6, vibAmt: f * 0.012, vol: vol * 0.55 });
          T({ t: tc, f: f * 2, dur: d * 0.8, a: 0.02, vol: vol * 0.16 });
          T({ t: tc, f: f * 3.01, dur: d * 0.5, a: 0.01, vol: vol * 0.06 });
          tc += d * 0.85;
        }
        break;
      }
      // Archaeopteryx: a hissing chirp, a reptile's hiss under a short squeaky chirp, twice (a chick's tiny squeaks)
      case 'archaeopteryx': {
        if (k > 1) { for (let i = 0; i < 3; i++) { T({ t: t + i * 0.14, f: 3200, f2: 2600, dur: 0.06, type: 'triangle', vol: vol * 0.35 }); noise({ t: t + i * 0.14, f: 5000, q: 2, dur: 0.06, vol: vol * 0.12, pan }); } break; }
        for (let i = 0; i < 2; i++) {
          const t0 = t + i * 0.38;
          noise({ t: t0, f: 4200, f2: 3000, q: 1.2, dur: 0.28, a: 0.02, vol: vol * 0.45, pan });
          T({ t: t0 + 0.04, f: 2100, f2: 2900, glide: 0.05, dur: 0.12, a: 0.005, type: 'sawtooth', bp: 2600, q: 2.5, vib: 50, vibAmt: 120, vol: vol * 0.4 });
        }
        break;
      }
      // ===== round 20: special birds (end) =====
    }
  }

  /* ---- per-frame: footsteps, splashes, flaps, ambience ---- */
  function update(dt, s) {
    if (!ac || ac.state !== 'running') return;
    const t = now();
    const daylight = 1 - s.night;
    // wind, crickets, water near the player
    const reef = s.world === 'reef' && !s.inside, under = reef && !!(Env.underwater && Env.underwater.under);   // (round 18)
    A.wind.gain.setTargetAtTime(s.inside || under ? 0.0 : (s.world === 'sky' ? 0.32 : 0.12) * (0.7 + 0.3 * Math.sin(G.t * 0.21)), t, 0.6);
    // (round 14: no crickets, songbirds or frogs out on the Arctic Ocean)
    // (round 18: on the Coral Reef: surf on the island and at the surface, the hush and the snapping shrimp under the water,
    // and no wind, crickets or birds down there)
    if (A.surf) {
      const swell = Math.pow(0.5 + 0.5 * Math.sin(G.t * 0.83) * Math.sin(G.t * 0.31 + 1), 2);
      A.surf.gain.setTargetAtTime(reef && !under ? (0.04 + 0.11 * swell) * (waterNear ? 1 : 0.55) : 0, t, 0.35);
      A.under.gain.setTargetAtTime(under ? 0.1 : 0, t, 0.3);
      A.crackle.gain.setTargetAtTime(under ? 0.07 : 0, t, 0.3);
    }
    A.crickets.gain.setTargetAtTime(!s.inside && !under && s.world !== 'sky' && s.world !== 'arctic' && s.night > 0.6 ? 0.018 : 0, t, 1.2);
    waterCheck -= dt;
    if (waterCheck <= 0 && s.pos && G.world) {
      waterCheck = 1; waterNear = 0;
      if (G.world.def.water && !s.inside) for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU; if (G.world.H(s.pos.x + Math.cos(a) * 6, s.pos.z + Math.sin(a) * 6) < 0) { waterNear = 1; break; } }
    }
    A.water.gain.setTargetAtTime(waterNear * 0.09, t, 0.8);
    nextBird -= dt;
    if (nextBird <= 0 && !s.inside && s.world !== 'arctic' && s.world !== 'reef') {   // (round 18: none on the Coral Reef)
      nextBird = 2 + Math.random() * 5;
      const pan = Math.random() * 1.6 - 0.8;
      if (daylight > 0.5) {
        if (s.world === 'jungle') birdCall('jungle', 0.5, pan);
        else if (s.world === 'forest' && Math.random() < 0.25) birdCall('woodpecker', 0.4, pan);
        else if (s.world !== 'swamp' || Math.random() < 0.4) birdCall('song', 0.5, pan);
      } else if (s.world === 'swamp' || waterNear) croak(0.35, pan);
      else if (Math.random() < 0.15) call({ sp: 'owl', age: 1 }, { vol: 0.15, pan });
    }
    if (s.inside && s.night > 0.5) { fireT -= dt; if (fireT <= 0) { fireT = 0.08 + Math.random() * 0.4; noise({ f: 2500 + Math.random() * 2000, q: 4, dur: 0.02, vol: 0.06 }); } }
    scheduleMusic(s.night > 0.6);
    // the player's own movement
    const b = s.body; if (!b) return;
    const size = clamp(b.m.height, 0.08, 2), vol = clamp(0.06 + size * 0.12, 0.05, 0.3);
    if (lastMode !== b.mode) {
      if (b.mode === 'swim' && (lastMode === 'ground' || lastMode === 'air' || lastMode === 'fly')) splash(size);
      // round 14: going under: a soft gulp of water (coming up again blows, Sound.blow)
      if (b.mode === 'dive' && lastMode === 'swim') noise({ f: 700, f2: 220, type: 'lowpass', dur: 0.35, vol: clamp(0.08 + size * 0.08, 0.08, 0.22) });
      // round 20: SPECIES takeoff: a pigeon's wings clap as it takes off, a turkey's, pheasant's and quail's whirr
      if (SPECIES[b.sp].takeoff && b.mode === 'fly' && (lastMode === 'ground' || lastMode === 'air')) takeoffSound(SPECIES[b.sp].takeoff, size);
      lastMode = b.mode;
    }
    if (b.mode === 'ground' && b.speed > 0.1 && !SPECIES[b.sp].hop) {
      stepAcc += (b.speed * dt) / Math.max(0.05, b.rig.stride * b.k * 0.5);
      if (stepAcc >= 1) { stepAcc = 0; step(s.inside ? 'floor' : 'grass', vol); }
    } else if (b.mode === 'swim' && b.speed > 0.2) {
      stepAcc += dt * 1.4; if (stepAcc >= 1) { stepAcc = 0; noise({ f: 900, q: 0.8, dur: 0.18, vol: vol * 0.5 }); }
    } else if (b.mode === 'fly' && SPECIES[b.sp].hover) {
      // (round 16: a hummingbird's wings hum all the time it flies)
      flapT -= dt; if (flapT <= 0) { flapT = 0.12; tone({ f: 94 + Math.random() * 8, dur: 0.16, a: 0.04, type: 'sawtooth', lp: 420, vol: 0.05 }); }
    } else if (b.mode === 'fly' && b.vy > 0.5 && !SPECIES[b.sp].silent) {
      // (round 17: a barn owl flies silently, SPECIES silent; a robot eagle's wings whir like servos, SPECIES servo)
      flapT -= dt; if (flapT <= 0) { flapT = 0.28; noise({ f: 500, f2: 260, q: 0.7, dur: 0.16, vol: 0.12 }); if (SPECIES[b.sp].servo) tone({ f: 820, f2: 1250, dur: 0.2, a: 0.03, type: 'sawtooth', bp: 1500, q: 5, vol: 0.05 }); }
    }
  }
  function step(surface, vol) {
    if (surface === 'floor') { tone({ f: 180, f2: 120, dur: 0.05, vol: vol * 0.6 }); noise({ f: 1400, q: 2, dur: 0.03, vol: vol * 0.3 }); }
    else noise({ f: 1600 + Math.random() * 800, q: 0.9, dur: 0.06, vol: vol * 0.5 });
  }
  // round 20: a takeoff sound (SPECIES takeoff): 'clap', three sharp claps of the wings; 'whirr', a burst of quick beats
  function takeoffSound(kind, size) {
    const t = now(), v = clamp(0.1 + size * 0.15, 0.1, 0.3);
    if (kind === 'clap') for (let i = 0; i < 3; i++) noise({ t: t + i * 0.085, f: 2400, q: 0.9, dur: 0.025, vol: v * (1.2 - i * 0.25) });
    else for (let i = 0; i < 14; i++) noise({ t: t + i * 0.032, f: 260 + size * 100, q: 0.6, dur: 0.028, vol: v * (1 - i * 0.05) });
  }
  function splash(size) { noise({ f: 1800, f2: 400, type: 'lowpass', dur: 0.45, vol: clamp(0.15 + size * 0.2, 0.15, 0.45) }); }

  const api = {
    init, get ready() { return !!ac; },
    resume() { if (!init()) return; if (ac.state === 'suspended') ac.resume(); },
    setOn(v) { on = v; if (master) master.gain.setTargetAtTime(v ? 0.85 : 0, now(), 0.05); },
    setMusic(v) { musicOn = v; if (mus) mus.gain.setTargetAtTime(v ? 0.16 : 0, now(), 0.3); },
    update,
    call(b, opts) { call(b, opts); },
    hop(b) { if (ac && on) tone({ f: 120, f2: 70, dur: 0.07, vol: clamp(0.05 + b.m.height * 0.12, 0.04, 0.2) }); },
    land(b) { if (ac && on) noise({ f: 700, q: 0.8, dur: 0.08, vol: clamp(0.06 + b.m.height * 0.15, 0.05, 0.3) }); },
    eat() { if (!ac || !on) return; const t = now(); for (let i = 0; i < 3; i++) noise({ t: t + i * 0.11, f: 2600, type: 'highpass', dur: 0.05, vol: 0.18 }); },
    leaf(n) { if (!ac || !on) return; const t = now(); tone({ t, f: 1046, dur: 0.18, vol: 0.18, type: 'triangle' }); tone({ t: t + 0.08, f: 1568, dur: 0.22, vol: 0.16, type: 'triangle' }); if (n > 1) tone({ t: t + 0.16, f: 2093, dur: 0.3, vol: 0.14, type: 'triangle' }); },
    chime() { if (!ac || !on) return; const t = now(); [523, 659, 784, 1046].forEach((f, i) => tone({ t: t + i * 0.12, f, dur: 0.5, vol: 0.18, type: 'triangle' })); },
    door() { if (!ac || !on) return; const t = now(); tone({ t, f: 140, f2: 90, dur: 0.5, type: 'sawtooth', bp: 600, q: 4, vol: 0.12 }); tone({ t: t + 0.5, f: 80, f2: 50, dur: 0.15, vol: 0.3 }); },
    // a wooden gate swinging on its hinges, quieter the farther away it is
    creak(g) {
      if (!ac || !on) return;
      const P = Player.b, d = P ? Math.hypot(P.pos.x - g.x, P.pos.z - g.z) : 3, v = clamp(1 - d / 14, 0, 1);
      if (v <= 0) return;
      const t = now();
      tone({ t, f: 420, f2: 300, dur: 0.35, type: 'sawtooth', bp: 900, q: 9, vol: 0.05 * v, vib: 22, vibAmt: 40 });
      tone({ t: t + 0.32, f: 120, f2: 90, dur: 0.08, vol: 0.12 * v });
    },
    // a trap door snapping shut
    snap() { if (!ac || !on) return; const t = now(); noise({ t, f: 2400, q: 1.2, dur: 0.05, vol: 0.4 }); tone({ t, f: 300, f2: 120, dur: 0.12, type: 'square', vol: 0.18 }); },
    // the pound phone ringing
    ring() { if (!ac || !on) return; const t = now(); for (let i = 0; i < 4; i++) { tone({ t: t + i * 0.42, f: 880, dur: 0.16, type: 'triangle', vol: 0.12, vib: 20, vibAmt: 30 }); tone({ t: t + i * 0.42 + 0.18, f: 880, dur: 0.16, type: 'triangle', vol: 0.12, vib: 20, vibAmt: 30 }); } },
    // the school bell
    bell(d) { if (!ac || !on) return; const v = clamp(1 - (d || 0) / 120, 0.08, 1), t = now(); for (let i = 0; i < 5; i++) { tone({ t: t + i * 0.32, f: 1318, dur: 1.2, type: 'sine', vol: 0.16 * v }); tone({ t: t + i * 0.32, f: 2637, dur: 0.6, type: 'sine', vol: 0.05 * v }); } },
    // a car horn: two notes together; the bus has a lower, longer one
    honk(d, big) { if (!ac || !on) return; const v = clamp(1 - (d || 0) / 90, 0.1, 1), t = now(); for (const f of big ? [233, 294] : [415, 523]) { tone({ t, f, dur: big ? 0.55 : 0.32, type: 'square', bp: big ? 900 : 1500, q: 2, vol: 0.07 * v }); tone({ t: t + (big ? 0.7 : 0.42), f, dur: big ? 0.4 : 0.22, type: 'square', bp: big ? 900 : 1500, q: 2, vol: 0.07 * v }); } },
    knock() { if (!ac || !on) return; const t = now(); for (let i = 0; i < 3; i++) { tone({ t: t + i * 0.22, f: 190, f2: 120, dur: 0.08, vol: 0.4 }); noise({ t: t + i * 0.22, f: 500, q: 2, dur: 0.05, vol: 0.2 }); } },
    crack() { if (!ac || !on) return; noise({ f: 3000, type: 'highpass', dur: 0.06, vol: 0.3 }); tone({ f: 900, f2: 600, dur: 0.05, vol: 0.12 }); },
    tummy() { if (ac && on) tone({ f: 70, f2: 55, dur: 0.9, vol: 0.25, vib: 6, vibAmt: 10 }); },
    sneeze() { if (!ac || !on) return; const t = now(); tone({ t, f: 500, f2: 900, dur: 0.25, a: 0.18, vol: 0.12 }); noise({ t: t + 0.32, f: 3000, f2: 900, dur: 0.22, vol: 0.35 }); },
    click() { if (ac && on) tone({ f: 900, dur: 0.04, vol: 0.08, type: 'triangle' }); },
    hatch() { if (!ac || !on) return; const t = now(); noise({ t, f: 2500, type: 'highpass', dur: 0.15, vol: 0.4 }); [784, 988, 1175, 1568].forEach((f, i) => tone({ t: t + 0.15 + i * 0.1, f, dur: 0.4, vol: 0.16, type: 'triangle' })); },
    splash,
    // round 14: a diver's breath when it comes up: a quick puff of air out of its blowhole (fainter far away)
    blow(b, camPos, camYaw) {
      if (!ac || !on) return;
      const dx = b.pos.x - camPos.x, dz = b.pos.z - camPos.z, d = Math.hypot(dx, dz);
      if (d > 45) return;
      const pan = clamp((dx * -Math.cos(camYaw) + dz * Math.sin(camYaw)) / Math.max(1, d), -0.9, 0.9), v = clamp(0.12 + b.m.height * 0.15, 0.1, 0.35) / (1 + d / 10), t = now();
      // round 15: manatee (blow: false): a quiet breath through the nostrils, a soft huff out and a short draw in
      if (SPECIES[b.sp] && SPECIES[b.sp].blow === false) { noise({ t, f: 900, f2: 500, q: 0.7, dur: 0.32, a: 0.04, vol: v * 0.4, pan }); noise({ t: t + 0.42, f: 1300, f2: 1700, q: 0.8, dur: 0.38, a: 0.12, vol: v * 0.22, pan }); return; }
      // round 18: a dolphin's quick sharp "pfoosh" (SPECIES puff): out with a burst, a quick draw in
      if (SPECIES[b.sp] && SPECIES[b.sp].puff) { noise({ t, f: 2400, f2: 900, q: 0.7, dur: 0.24, a: 0.008, vol: v * 1.1, pan }); noise({ t, f: 520, type: 'lowpass', dur: 0.16, a: 0.005, vol: v * 0.5, pan }); noise({ t: t + 0.3, f: 1600, f2: 2400, q: 0.9, dur: 0.16, a: 0.04, vol: v * 0.35, pan }); return; }
      noise({ t, f: 1500, f2: 650, q: 0.6, dur: 0.55, a: 0.03, vol: v, pan });
      noise({ t, f: 420, type: 'lowpass', dur: 0.4, a: 0.02, vol: v * 0.6, pan });
    },
    // round 18: a dolphin's leap: a swish of water as it shoots out (inW false), a bigger splash as it dives back in
    // (inW true), fainter far away
    leap(b, camPos, camYaw, inW) {
      if (!ac || !on) return;
      const dx = b.pos.x - camPos.x, dz = b.pos.z - camPos.z, d = Math.hypot(dx, dz);
      if (d > 50) return;
      const pan = clamp((dx * -Math.cos(camYaw) + dz * Math.sin(camYaw)) / Math.max(1, d), -0.9, 0.9), v = clamp(0.18 + b.m.height * 0.3, 0.15, 0.45) / (1 + d / 12), t = now();
      if (!inW) { noise({ t, f: 2600, f2: 1200, q: 0.6, dur: 0.3, a: 0.02, vol: v * 0.55, pan }); return; }
      noise({ t, f: 1900, f2: 380, type: 'lowpass', dur: 0.6, a: 0.005, vol: v, pan });
      noise({ t: t + 0.03, f: 3200, f2: 1400, q: 0.8, dur: 0.35, vol: v * 0.5, pan });
      tone({ t, f: 140, f2: 60, dur: 0.18, vol: v * 0.6 });
    },
    // a wild animal calling from somewhere in the world
    wildCall(b, camPos, camYaw) {
      if (!ac || !on) return;
      const dx = b.pos.x - camPos.x, dz = b.pos.z - camPos.z, d = Math.hypot(dx, dz);
      if (d > 40) return;
      const pan = (dx * -Math.cos(camYaw) + dz * Math.sin(camYaw)) / Math.max(1, d);
      call(b, { vol: 0.45 / (1 + d / 6), pan: clamp(pan, -0.9, 0.9) });
    },
  };
  return api;
})();
