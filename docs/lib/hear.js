'use strict';
// ---------- several sound sensors together: is it one flying engine, and which way does it go ----------
// A sensor only says "I hear it"; the direction comes from the order and the times. The same rule: desktop/hear.py, Hear.kt
function hearSolve(ev, now, me, weak = []){   // ev = [[time s, key, lat, lon]]
  const RUN = 300, FRESH = 600, APART = .8, FAR = 40, last = {}, runs = {}, cmp = (a, b) => a < b ? -1 : a > b ? 1 : 0;
  for (const e of [...ev].sort((a, b) => a[0] - b[0] || cmp(a[1], b[1]))) { const [t, k] = e; if (t > now + 60) continue; if (last[k] == null || t - last[k] > RUN) runs[k] = e; last[k] = t; }
  const s = Object.keys(runs).filter(k => now - last[k] <= FRESH).map(k => runs[k]).sort((a, b) => b[0] - a[0] || cmp(a[1], b[1])); if (!s.length) return null;
  const [t0, , la0, lo0] = s[0], kx = 111.32 * Math.cos(la0 * D2R), g = [];
  for (const [t, k, la, lo] of s) { const m = (t - t0) / 60, x = (lo - lo0) * kx, y = (la - la0) * 110.57, h = Math.hypot(x, y);
    if (!g.length || (h <= FAR && -m <= 1.5 + h / 2 && g.every(q => Math.hypot(x - q[1], y - q[2]) >= APART))) g.push([m, x, y, k]); }
  const n = g.length, r = {n, keys: g.map(q => q[3]).reverse(), sure: n - .5 * g.filter(q => weak.includes(q[3])).length >= 2, course: null, kmh: null, exact: false, eta: null, at: [la0, lo0]};
  if (!r.sure || Math.max(...g.map(q => q[0])) - Math.min(...g.map(q => q[0])) < 1/3) return r;
  const S = f => g.reduce((a, q) => a + f(q), 0), mt = S(q => q[0]) / n, mx = S(q => q[1]) / n, my = S(q => q[2]) / n, D = f => S(q => f(q[0] - mt, q[1] - mx, q[2] - my));
  const xx = D((t, x) => x*x), yy = D((t, x, y) => y*y), xy = D((t, x, y) => x*y), tx = D((t, x) => t*x), ty = D((t, x, y) => t*y);
  const a = .5 * Math.atan2(2*xy, xx - yy), ux = Math.cos(a), uy = Math.sin(a), along = xx*ux*ux + yy*uy*uy + 2*xy*ux*uy, across = xx*uy*uy + yy*ux*ux - 2*xy*ux*uy; let sx, sy, v;
  if (n > 2 && Math.sqrt(Math.max(0, across) / n) >= .8) { const det = xx*yy - xy*xy; sx = (tx*yy - ty*xy) / det; sy = (ty*xx - tx*xy) / det;
    const rms = Math.sqrt(D((t, x, y) => (t - sx*x - sy*y) ** 2) / n); v = 60 / Math.max(1e-6, Math.hypot(sx, sy)); if (!(v >= 80 && v <= 450) || rms > 1) return r; r.kmh = Math.round(v / 10) * 10; r.exact = true; }
  else { if (Math.sqrt(along) < .7) return r; const b = (tx*ux + ty*uy) / along; v = 60 / Math.max(1e-6, Math.abs(b)); if (!(v >= 80 && v <= 300)) return r; sx = b*ux; sy = b*uy; v = 180; }   // in one line: only along it, "roughly"
  const c = r.course = (Math.atan2(sx, sy) * R2D + 360) % 360;
  if (me) { const x = (me[1] - lo0) * kx, y = (me[0] - la0) * 110.57, cx = Math.sin(c*D2R), cy = Math.cos(c*D2R), go = x*cx + y*cy, side = Math.abs(x*cy - y*cx), left = go / v * 60 - (now - t0) / 60;
    if (go > 0 && side <= 3 + go * .3 && left > -1) r.eta = Math.max(0, Math.round(left)); }
  return r; }
const hearSide = c => ['північ','північний схід','схід','південний схід','південь','південний захід','захід','північний захід'][Math.floor((c + 22.5) / 45) % 8];
function hearText(r){ return !r.sure ? (r.n === 1 ? 'Чує лише один датчик: не підтверджено' : `Чує датчиків: ${r.n}, але серед них є ненадійні: не підтверджено`) : `✔ Почуло датчиків: ${r.n}` + (r.course == null ? '\nНапрямок поки неясний' : `\nЛетить ${r.exact ? '' : 'приблизно '}на ${hearSide(r.course)}${r.kmh ? `, ~${r.kmh} км/г` : ''}${r.eta != null ? `\nУ ваш бік, поруч ${r.eta ? `приблизно за ${r.eta} хв` : 'вже зараз'}` : ''}`); }

// ---------- reports: this phone and the friends' sensors (they come through the encrypted chat, k = "s") ----------
let HEAR = []; try { HEAR = JSON.parse(localStorage.getItem('hear') || '[]').filter(e => e[0] > Date.now()/1000 - 900); } catch(e) {}
let hearSaid = {n: 0, t: 0, c: null}, hearMic = 0, hearI = {s: [], weak: []};
const hearInfo = () => { try { if (NATIVE && NATIVE.hearInfo) hearI = JSON.parse(NATIVE.hearInfo()); } catch(e) {} return hearI; };
const hearRate = k => { const s = hearI.s.find(s => s.k === k); return s && s.of ? ` · 🎯 ${s.ok} з ${s.of}${hearI.weak.includes(k) ? ' ⚠ ненадійний' : ''}` : ''; };
function hearFeed(list){ if (NATIVE && NATIVE.hearRadar && !svcOn()) NATIVE.hearRadar(JSON.stringify(list.filter(t => t.type === 'uav').map(t => [t.lat, t.lon, isJet(t) ? 1 : 0]))); hearInfo(); }   // the service does it by itself
function hearAdd(t, key, la, lo, name, quiet, hz = 0){ const now = Date.now() / 1000; t = Math.min(now, t); if (t < now - 600 || !isFinite(la) || !isFinite(lo) || Math.abs(la) > 90 || Math.abs(lo) > 180 || HEAR.some(e => e[1] === key && Math.abs(e[0] - t) < 20)) return;
  HEAR = HEAR.filter(e => e[0] > now - 900).slice(-300); HEAR.push([t, key, la, lo, String(name || 'Датчик').slice(0, 40)]); localStorage.setItem('hear', JSON.stringify(HEAR));
  const hush = !quiet && !svcOn() && NATIVE && NATIVE.hearLog && NATIVE.hearLog(t, key, la, lo, hz, String(name)); hearInfo();
  const r = hearNow(); if (!r || r.n === 1 && hush || quiet || svcOn() || !r.keys.includes(key)) return;   // the background service warns by itself
  if (now - hearSaid.t > 600) hearSaid = {n: 0, t: 0, c: null}; const turn = r.course != null && (hearSaid.c == null || Math.abs((r.course - hearSaid.c + 540) % 360 - 180) > 45);
  if (cfg.lat != null && dist(cfg.lat, cfg.lon, la, lo) > Math.max(20, cfg.radius) || r.n <= hearSaid.n && !turn) return; hearSaid = {n: r.n, t: now, c: r.course};
  banner(`🎤 ${r.sure ? 'Спільне виявлення' : 'Звук схожий на шахед'}: ${hearText(r).replace(/\n/g, '. ')}`, r.sure ? '#8b1c1c' : '#7a5a10'); beep(r.sure ? 4 : 2, r.sure ? 1200 : 800);
  say(r.sure ? `Увага. Звук шахеда почули датчики: ${r.n}.${r.course != null ? ` Летить на ${hearSide(r.course)}.` : ''}${r.eta != null ? ' У ваш бік.' : ''}` : 'Датчик друга чує звук, схожий на шахед. Не підтверджено.'); }
const hearNow = () => hearSolve(HEAR, Date.now() / 1000, cfg.lat != null ? [cfg.lat, cfg.lon] : null, hearI.weak);
function hearGot(c, d){ if (cfg.hearFriends === false || typeof d.la !== 'number' || typeof d.lo !== 'number') return; hearAdd(d.t / 1000, 'f:' + String(d.f).slice(0, 20) + ':' + String(d.q || '').slice(0, 20), d.la, d.lo, c.n, false, Math.max(0, Math.min(999, Math.round(+d.h || 0)))); }
setInterval(() => { if (!NATIVE || !NATIVE.micState || cfg.lat == null) return; try { const s = JSON.parse(NATIVE.micState()); if (s.on && s.heard && s.heard - hearMic > 20e3) { hearMic = s.heard; hearAdd(s.heard / 1000, 'me', +cfg.lat, +cfg.lon, 'Цей телефон', true); } } catch(e) {} }, 3000);
function hearDraw(g, P, kmPx){   // P(lat, lon) -> [x, y] or null; kmPx = pixels in a kilometre
  const now = Date.now() / 1000, by = {}; if (PLAN && kmPx) planDraw(g, P, kmPx); for (const e of HEAR) if (now - e[0] < 600) by[e[1]] = by[e[1]] && by[e[1]][0] > e[0] ? by[e[1]] : e; if (!Object.keys(by).length) return; g.save();
  const r = hearNow(), ord = r && r.sure ? r.keys : []; g.textAlign = 'center';
  for (const k in by) { const e = by[k], p = P(e[2], e[3]); if (!p) continue; const col = now - e[0] < 90 ? '#ff5050' : '#ffb000', R = Math.max(10, 2 * kmPx), i = ord.indexOf(k);
    g.setLineDash([6, 4]); g.strokeStyle = col; g.lineWidth = 2.5; g.beginPath(); g.arc(...p, R, 0, 7); g.stroke(); g.setLineDash([]); g.fillStyle = col; g.beginPath(); g.arc(...p, i < 0 ? 4 : 9, 0, 7); g.fill();
    if (i >= 0) { g.fillStyle = '#111'; g.font = '700 12px sans-serif'; g.fillText(i + 1, p[0], p[1] + 4); } if (kmPx > 9 || i < 0) otx(g, `🎤 ${e[4]}`, p[0], p[1] - R - 6, col, 12); }
  if (r && r.course != null) { const a = P(...r.at), q = [Math.sin(r.course*D2R), -Math.cos(r.course*D2R)]; if (a) { let v = q; const f = P(...dest(...r.at, r.course, 1)); if (f) { const l = Math.hypot(f[0]-a[0], f[1]-a[1]) || 1; v = [(f[0]-a[0])/l, (f[1]-a[1])/l]; }   // the radar may be turned by the compass
    const L = Math.max(46, 9 * kmPx), x = a[0] + v[0]*L, y = a[1] + v[1]*L; g.strokeStyle = g.fillStyle = '#ff5050'; g.lineWidth = 4; if (!r.exact) g.setLineDash([10, 6]); g.beginPath(); g.moveTo(a[0] + v[0]*11, a[1] + v[1]*11); g.lineTo(x, y); g.stroke(); g.setLineDash([]);
    g.beginPath(); g.moveTo(x + v[0]*14, y + v[1]*14); g.lineTo(x - v[1]*8, y + v[0]*8); g.lineTo(x + v[1]*8, y - v[0]*8); g.fill(); } }
  g.restore(); }
function hearHtml(){ return hearHtml2() + (CH_CAN ? `<h2>Датчик звуку · спільно з друзями</h2>
  <div class="row"><span>👥 Попереджати, коли чує датчик друга</span><input type="checkbox" data-k="hearFriends" ${cfg.hearFriends !== false ? 'checked' : ''}></div>
  <div class="row"><span>📤 Мій датчик передає друзям із чату</span><input type="checkbox" data-k="hearShare" id="hearSh" ${cfg.hearShare ? 'checked' : ''}></div>
  <div class="note">Коли звук чують два датчики або більше, програма підтверджує ціль і за порядком спрацювань показує, куди вона летить. Найкраще — 3 чи більше датчиків не в одну лінію, за 1,5–4 км один від одного. Датчики ближче 1 км один одного не підтверджують: вони чують той самий мотоцикл.<br><br>🔒 Друзям іде час і місце датчика, округлене приблизно до 500 м, — зашифровано, через сервер чату. Звук не передається. Потрібен інтернет. На військових позиціях не вмикайте.</div>` : ''); }
function hearHtml2(){ if (!NATIVE || !NATIVE.hearInfo) return ''; const s = hearInfo().s; return `<h2>Надійність датчиків</h2>${s.length ? s.map(x => `<div class="row"><span>🎤 ${esc(x.n)}</span><b>${x.of ? `🎯 ${x.ok} з ${x.of}${hearI.weak.includes(x.k) ? ' ⚠' : ''}` : 'ще немає даних'}</b></div>`).join('') : '<div class="note">Датчики ще нічого не чули.</div>'}
  <div class="note">🎯 8 з 10 — скільки разів поруч (до 8 км) справді був шахед на радарі. Ненадійний датчик (менше 30% після 5 перевірок) рахується за половину. Якщо чули мотоцикл, натисніть «🏍 Це був мотоцикл»: схожий звук цього датчика в цей час доби буде без сигналу. Під час тривоги датчик попереджає завжди.</div>
  <button class="btn" id="planGo">🗺 Де поставити наступний датчик</button>`; }
document.addEventListener('change', e => { if (e.target && e.target.id === 'hearSh' && e.target.checked && !confirm('Коли ваш датчик почує звук, схожий на шахед, друзі з чату отримають час і приблизне місце датчика (з точністю до ~500 м). Увімкнути?')) { e.target.checked = false; cfg.hearShare = false; save(); } });

// ---------- the button "it was a motorcycle" while something is heard ----------
setInterval(() => { const now = Date.now() / 1000, on = NATIVE && NATIVE.hearMoto && !PLAN && HEAR.some(e => now - e[0] < 300) && ['radarView', 'mapView'].includes(document.body.dataset.v || 'radarView'); let b = $('hearChip');
  if (!on) { if (b) b.remove(); return; } const r = hearNow(); if (!r) return; if (!b) { b = document.createElement('div'); b.id = 'hearChip'; b.style.cssText = 'position:fixed;left:8px;right:8px;bottom:calc(66px + env(safe-area-inset-bottom));z-index:900;background:#241313ee;border:1px solid #ff6b6b;border-radius:14px;padding:8px 10px;display:flex;gap:8px;align-items:center;color:#fff;font-size:14px'; b.innerHTML = '<span style="flex:1"></span><button class="btn alt" id="hearMoto" style="white-space:nowrap">🏍 Це був мотоцикл</button>'; document.body.append(b); }
  const k = r.keys[r.n - 1], e = HEAR.find(e => e[1] === k); b.firstChild.textContent = `🎤 ${r.sure ? `Чують ${r.n} датчики${r.course != null ? ', летить на ' + hearSide(r.course) : ''}` : e ? e[4] : 'Датчик'}${r.sure ? '' : hearRate(k)}`; }, 1000);
document.addEventListener('click', e => { const id = e.target && e.target.id;
  if (id === 'hearMoto') { const r = hearNow(), ok = NATIVE.hearMoto(); HEAR = HEAR.filter(x => !r || !r.keys.includes(x[1])); localStorage.setItem('hear', JSON.stringify(HEAR)); hearSaid = {n: 0, t: 0, c: null}; hearInfo(); const b = $('hearChip'); if (b) b.remove();
    banner(ok ? '🏍 Запамʼятав. Схожий звук у цей час доби буде без сигналу, але під час тривоги датчик попереджає завжди' : '🏍 Враховано в надійності датчика', '#1f4d2e'); }
  if (id === 'planGo') planStart(); if (id === 'planX') { PLAN = null; $('planBox').remove(); drawMap(); }
  if (id === 'planAdd' && PLAN && PLAN.p) { PLAN.add.push([...PLAN.p, `план ${PLAN.add.length + 1}`]); planCount(); } if (id === 'planTop' && PLAN) planCount(); });

// ---------- where to put the next sensor: model flights past the home are tried on every place around (the same: desktop/hear.py) ----------
let PLAN = null;
function hearShares(sens, home){ const kx = 111.32 * Math.cos(home[0]*D2R), p = sens.map(([la, lo]) => [(lo - home[1]) * kx, (la - home[0]) * 110.57, la, lo]); let a = 0, b = 0, c = 0;
  for (let i = 0; i < 24; i++) { const ux = Math.sin(i*15*D2R), uy = Math.cos(i*15*D2R); for (const off of [-3, -1.5, 0, 1.5, 3]) { const ev = [];
    p.forEach(([x, y, la, lo], j) => { const s = x*uy - y*ux - off; if (Math.abs(s) < 2) ev.push([(x*ux + y*uy - Math.sqrt(4 - s*s)) * 20, j, la, lo]); });
    if (!ev.length) continue; a++; if (ev.length < 2) continue; const t = Math.max(...ev.map(e => e[0])), r = hearSolve(ev.filter(e => t - e[0] <= 300), t); if (r.sure) b++; if (r.course != null && Math.abs((r.course - i*15 + 540) % 360 - 180) <= 45) c++; } }
  return [a/120, b/120, c/120]; }
function hearBest(sens, home, reach = 7){ const kx = 111.32 * Math.cos(home[0]*D2R), p = sens.map(([la, lo]) => [(lo - home[1]) * kx, (la - home[0]) * 110.57]); let top = null;
  for (let y = -reach; y <= reach; y++) for (let x = -reach; x <= reach; x++) { if (x*x + y*y > reach*reach || p.some(q => Math.hypot(x - q[0], y - q[1]) < 1)) continue;
    const la = home[0] + y / 110.57, lo = home[1] + x / kx, s = hearShares([...sens, [la, lo]], home), v = .25*s[0] + .35*s[1] + .4*s[2] - .002*Math.hypot(x, y); if (!top || v > top[0] + 1e-9) top = [v, la, lo]; }
  return top && top.slice(1); }
function planStart(){ if (cfg.lat == null) return alert('Спочатку вкажіть своє місце.'); const home = [+cfg.lat, +cfg.lon]; PLAN = {home, add: [], p: null, have: []};
  let mic = false; try { mic = JSON.parse(NATIVE.micState()).on; } catch(e) {} if (mic || hearInfo().s.some(s => s.k === 'me')) PLAN.have.push([...home, 'Цей телефон']);
  for (const s of hearInfo().s) if (s.k !== 'me' && dist(...home, s.la, s.lo) <= 15) PLAN.have.push([s.la, s.lo, s.n]);
  show('mapView'); if (!$('planBox')) { const b = document.createElement('div'); b.id = 'planBox'; b.style.cssText = 'position:fixed;left:8px;right:8px;bottom:calc(66px + env(safe-area-inset-bottom));z-index:900;background:#0f2a18f2;border:1px solid #2bd46a;border-radius:14px;padding:10px;color:#eafff0;font-size:14px;line-height:1.4';
    b.innerHTML = '<div id="planTx" style="user-select:text;-webkit-user-select:text"></div><div style="display:flex;gap:6px;margin-top:8px;flex-wrap:wrap"><button class="btn" id="planAdd">＋ Ще один</button><button class="btn alt" id="planTop">⭐ Найкраще</button><button class="btn alt" id="planX">✕ Закрити</button></div>'; document.body.append(b); }
  setTimeout(() => { if (!PLAN) return; map.setView(home, 11); if (!map._plan) { map._plan = 1; map.on('click', e => PLAN && planCount([e.latlng.lat, e.latlng.lng])); } planCount(); }, 120); }
function planCount(point){ $('planTx').textContent = '⏳ Рахую…'; setTimeout(() => { if (!PLAN) return; const s = [...PLAN.have, ...PLAN.add], h = PLAN.home, pc = x => Math.round(x*100) + '%', pr = x => `почують ${pc(x[0])}, підтвердять ${pc(x[1])}, напрямок ${pc(x[2])}`;
  PLAN.p = point || hearBest(s, h); $('planTx').innerHTML = `<b>Прольоти повз вас (до 3 км)</b><br>Зараз (${s.length}): ${pr(hearShares(s, h))}<br><span style="color:#ffd60a">⭐ З датчиком тут: ${pr(hearShares([...s, PLAN.p], h))}</span><br>📍 ${PLAN.p[0].toFixed(4)}, ${PLAN.p[1].toFixed(4)} · ${dist(...h, ...PLAN.p).toFixed(1)} км від вас<br><small>Торкніться мапи, щоб перевірити своє місце. Чутність 2 км, без вітру.</small>`; }, 30); }
function planDraw(g, P, kmPx){ g.save(); g.textAlign = 'center'; for (const [la, lo, n, c] of [...PLAN.have.map(x => [...x, '#46b4ff']), ...PLAN.add.map(x => [...x, '#7CFC9A']), ...(PLAN.p ? [[...PLAN.p, '⭐ сюди', '#ffd60a']] : [])]) { const p = P(la, lo); if (!p) continue;
  g.strokeStyle = g.fillStyle = c; g.lineWidth = 2.5; g.setLineDash(c === '#ffd60a' ? [6, 4] : []); g.beginPath(); g.arc(...p, 2*kmPx, 0, 7); g.stroke(); g.setLineDash([]); g.beginPath(); g.arc(...p, 5, 0, 7); g.fill(); otx(g, n, p[0], p[1] - 10, c, 12); } g.restore(); }
