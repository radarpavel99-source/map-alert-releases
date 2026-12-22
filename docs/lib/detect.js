// The same detector as in sensor/src/detect.h: a steady row of evenly spaced tones (piston engine with a propeller).
// Works on this device only; the sound is not sent or stored.
class SoundDetector {
  constructor(sens = 1){
    this.sens = sens; this.N = 4096; this.HOP = 2048; this.BINS = 1600; this.HIST = 20; this.T = 48;
    this.buf = new Float32Array(this.N); this.taps = new Float32Array(this.T); this.avg = [0,1,2].map(() => new Float64Array(this.BINS + 4));
    this.W = new Float64Array(this.BINS + 4); this.L = new Float64Array(this.BINS + 4); this.hist = []; this.fill = this.frames = this.tp = this.phase = 0;
    this.score = this.f0 = this.hits = this.good = this.freq = this.rms = 0; this.hum = this.detected = false;
    const FC = 1700 / 16000; let s = 0;
    this.fir = Float64Array.from({length: this.T}, (_, i) => { const x = i - (this.T - 1) / 2, w = .54 - .46 * Math.cos(2 * Math.PI * i / (this.T - 1));
      const v = w * (Math.abs(x) < 1e-6 ? 2 * FC : Math.sin(2 * Math.PI * FC * x) / (Math.PI * x)); s += v; return v; }).map(v => v / s);
    this.win = Float64Array.from({length: this.N}, (_, i) => .5 - .5 * Math.cos(2 * Math.PI * i / this.N));
  }
  feed(x){   // one sample at 16 kHz; true when a new half-second step is ready
    this.taps[this.tp] = x; this.tp = (this.tp + 1) % this.T;
    if (++this.phase < 4) return false;
    this.phase = 0; let y = 0;
    for (let i = 0; i < this.T; i++) y += this.fir[i] * this.taps[(this.tp + i) % this.T];
    this.buf[this.fill++] = y;
    if (this.fill < this.N) return false;
    this.step(); this.buf.copyWithin(0, this.HOP); this.fill = this.N - this.HOP; return true;
  }
  fft(re, im){
    const N = this.N;
    for (let i = 1, j = 0; i < N; i++) { let b = N >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; } }
    for (let len = 2; len <= N; len <<= 1) { const a = -2 * Math.PI / len, h = len / 2;
      for (let k = 0; k < h; k++) { const c = Math.cos(a * k), s = Math.sin(a * k);
        for (let i = k; i < N; i += len) { const j = i + h, r = re[j] * c - im[j] * s, q = re[j] * s + im[j] * c; re[j] = re[i] - r; im[j] = im[i] - q; re[i] += r; im[i] += q; } } }
  }
  at(f){ const i = Math.floor(f * this.N / 4000 + .5); return i < 2 || i > this.BINS - 2 ? 0 : Math.max(this.W[i], this.W[i - 1], this.W[i + 1]); }
  comb(f, off){ let s = 0, n = 0; for (let k = 0; k < 10; k++) { const v = this.at((k + off) * f); s += v; if (v > 5) n++; } this._n = n; return s / 10; }
  step(){
    const {N, BINS, buf, W, L, avg} = this, re = new Float64Array(N), im = new Float64Array(N);
    let m = 0, e = 0; for (let i = 0; i < N; i++) m += buf[i]; m /= N;
    for (let i = 0; i < N; i++) { const x = buf[i] - m; e += x * x; re[i] = x * this.win[i]; }
    this.rms = Math.sqrt(e / N); this.fft(re, im);
    const A = avg[this.frames++ % 3]; for (let i = 0; i < BINS + 4; i++) A[i] = re[i] * re[i] + im[i] * im[i];
    for (let i = 0; i < BINS + 4; i++) L[i] = 10 * Math.log10(avg[0][i] + avg[1][i] + avg[2][i] + 1e-12);
    for (let i = 0; i < BINS + 4; i++) { const a = Math.max(3, i - 24), b = Math.min(BINS + 3, i + 24); let s = 0, c = 0;
      for (let j = a; j <= b; j++) s += L[j]; const mean = s / (b - a + 1); s = 0;
      for (let j = a; j <= b; j++) if (L[j] < mean + 4) { s += L[j]; c++; }
      W[i] = Math.min(20, Math.max(0, L[i] - (c ? s / c : mean) - 3)); }
    let best = -99; this.f0 = 0;
    for (let k = 0; k <= 800; k++) { const f = 60 + k * .2, v = this.comb(f, 1) - this.comb(f, .5); if (v > best) { best = v; this.f0 = f; } }
    const on = this.comb(this.f0, 1); this.hits = this._n;
    const sub = Math.max(...[.5, .3333, .6667, .2, .4].map(p => this.comb(this.f0, p)));
    this.score = on - sub;
    this.hist.push([this.f0, this.rms > 1e-7 && this.frames >= 3 && this.hits >= 5 && this.score > 4.5 / this.sens && sub < on * .5]);
    if (this.hist.length > this.HIST) this.hist.shift();
    const v = this.hist.filter(h => h[1]).map(h => h[0]).sort((a, b) => a - b);
    this.good = 0; this.hum = false; this.freq = 0;
    if (v.length) { this.freq = v[v.length >> 1]; let s = 0; for (const x of v) if (Math.abs(x - this.freq) < this.freq * .04) { this.good++; s += Math.abs(x - this.freq); }
      this.hum = Math.abs(this.freq - 50 * Math.round(this.freq / 50)) < .6 && s / this.good < .35; }
    this.detected = this.good >= 13 && !this.hum;
  }
}
// Check of a sound or video file. progress(0..1); result {sec, heard, freq, first, best, hum}
async function soundCheckFile(file, sens, progress){
  if (file.size > 150e6) throw new Error('файл завеликий (понад 150 МБ)');
  const Ctx = window.OfflineAudioContext || window.webkitOfflineAudioContext, ctx = new Ctx(1, 16000, 16000);
  const data = await file.arrayBuffer(), a = await new Promise((ok, no) => { const p = ctx.decodeAudioData(data, ok, no); if (p && p.catch) p.catch(no); });
  const ch = [...Array(a.numberOfChannels).keys()].map(i => a.getChannelData(i)), n = Math.min(a.length, a.sampleRate * 600), d = new SoundDetector(sens);
  const r = {sec: n / a.sampleRate, heard: 0, freq: 0, first: null, best: 0, hum: false}, k = 16000 / a.sampleRate; let acc = 0;
  for (let i = 0; i < n; i++) {
    let x = 0; for (const c of ch) x += c[i]; x /= ch.length;
    for (acc += k; acc >= 1; acc--) if (d.feed(x)) {
      if (d.good > r.best) { r.best = d.good; r.hum = d.hum; if (!r.freq) r.near = d.freq; }
      if (d.detected) { r.heard += .5; r.freq = d.freq; r.first ??= i / a.sampleRate; } }
    if (i % 320000 === 319999) { progress && progress(i / n); await new Promise(z => setTimeout(z)); }
  }
  return r;
}
function soundCheckText(r){
  if (r.sec < 9) return ['⚠', 'Запис закороткий: потрібно хоча б 10 секунд, краще 20.'];
  if (r.heard) return ['✅', `Датчик упізнав би цей звук. Тон ${Math.round(r.freq)} Гц, спрацював на ${Math.round(r.first)}-й секунді.`];
  if (r.hum) return ['🔌', 'Це схоже на гул електромережі, датчик його пропустив би.'];
  if (r.best >= 5) return ['🟡', `Схожий звук є (${Math.round(r.near)} Гц), але надто слабкий або непостійний: ${r.best} із 13 потрібних збігів. Спробуйте більшу чутливість.`];
  return ['❌', 'Датчик не впізнав би цей звук.'];
}
if (typeof module !== 'undefined') module.exports = {SoundDetector};
