'use strict';
// ---------- 1. warning by a familiar route: past targets flew this way and reached me ----------
// The same rule is in desktop/map_alert.py (fam_match) and Extras.kt (Familiar.match); all on the device.
const FAM_NEAR = 10, FAM_MAX = 300;
function famRoutes(src){   // {id, p, box}: finished routes that came within 300 km
  const out = []; if (cfg.lat == null) return out; const old = Date.now() - 30*60e3;
  for (const id in src) { const p = src[id].p; if (!p || p.length < 2 || p[p.length-1][0] > old || !p.some(q => dist(cfg.lat, cfg.lon, q[1], q[2]) <= FAM_MAX)) continue;
    const la = p.map(q => q[1]), lo = p.map(q => q[2]); out.push({id, p, box: [Math.min(...la) - .1, Math.max(...la) + .1, Math.min(...lo) - .17, Math.max(...lo) + .17]}); }
  return out; }
function famMatch(id, own, lib, lat, lon, radius){   // [similar routes, how many of them reached my zone]
  if (own.length < 2) return [0, 0]; const c = own[own.length-1]; let b = null;
  for (let i = own.length-2; i >= 0; i--) if (dist(own[i][1], own[i][2], c[1], c[2]) >= 8) { b = own[i]; break; }
  if (!b) return [0, 0]; const cr = brg(b[1], b[2], c[1], c[2]); let n = 0, m = 0;
  for (const r of lib) { if (r.id === id || c[1] < r.box[0] || c[1] > r.box[1] || c[2] < r.box[2] || c[2] > r.box[3]) continue;
    let best = FAM_NEAR, j = -1; for (let i = 0; i + 1 < r.p.length; i++) { const u = r.p[i], v = r.p[i+1], d = segDist(c[1], c[2], u, v);
      if (d <= best && Math.abs((brg(u[1], u[2], v[1], v[2]) - cr + 540) % 360 - 180) <= 40) { best = d; j = i; } }
    if (j < 0) continue; n++; for (let i = j; i + 1 < r.p.length; i++) if (segDist(lat, lon, r.p[i], r.p[i+1]) <= radius) { m++; break; } }
  return [n, m]; }
const famOk = f => !!f && f[1] >= 3 && f[1] / f[0] >= .6;
let famLib = [], famAt = 0, famBusy = false; const famRes = {}, famSaid = new Set(); let famLast = 0;
async function famLoad(){   // routes of the last 60 days from the calendar plus the current history
  if (famBusy) return; famBusy = true; famAt = Date.now(); const src = {};
  try { const now = Date.now(); for (const k of Object.keys(await daySums()).filter(k => k >= dayKey(now - 60*864e5))) { const d = await dayGet('days', k); for (const id in d.t) src[id + '|' + k] = d.t[id]; } } catch(e) {}
  for (const id in HIST) { for (const k in src) if (k.startsWith(id + '|')) delete src[k]; }
  const old = joinRoutes(src); famLib = famRoutes({...old, ...HJ()}); famBusy = false;
  if (NATIVE && NATIVE.routeLib) { const o = {}; famLib.forEach(r => { if (old[r.id]) o[r.id] = r.p; }); NATIVE.routeLib(JSON.stringify(o)); } }
function famCheck(list){
  if (!cfg.famWarn || !cfg.histOn || cfg.lat == null) return; const now = Date.now(); if (now - famAt > 3600e3) famLoad();
  const fresh = []; for (const t of list) { if (t.d <= cfg.radius || t.d > FAM_MAX || !HIST[t.id]) { if (t.d <= cfg.radius) delete famRes[t.id]; continue; }
    const o = famRes[t.id]; if (!o || now - o[2] > 60e3) famRes[t.id] = [...famMatch(t.id, [...HIST[t.id].p, [now, t.lat, t.lon]], famLib, cfg.lat, cfg.lon, cfg.radius), now];
    if (famOk(famRes[t.id]) && !famSaid.has(t.id) && typeOn(t) && !(nightNow() && t.d > cfg.nightKm)) { famSaid.add(t.id); fresh.push(t); } }
  const ids = new Set(list.map(t => t.id)); for (const id in famRes) if (!ids.has(id)) delete famRes[id];
  if (!fresh.length || svcOn() || now - famLast < 900e3) return;   // the background service warns by itself; one warning in 15 minutes
  famLast = now; const t = fresh.sort((a, b) => a.d - b.d)[0], [n, m] = famRes[t.id];
  banner(`🔁 ${tname(t)} летить знайомим маршрутом: ${m} з ${n} таких долетіли до вас. ${Math.round(t.d)} км`, '#8a2b12'); say(`Увага. ${tname(t)} летить знайомим маршрутом. ${Math.round(t.d)} кілометрів.`); notify('🔁 Знайомий маршрут', `${tname(t)}: ${m} з ${n} таких долетіли до вас`); }
{ const f = histRecord; histRecord = function(list){ f(list); try { famCheck(list); } catch(e) {} }; }
{ const f = tgCardExtra; tgCardExtra = function(t){ const r = famRes[t.id], s = f(t); return r && r[0] >= 3 ? s.replace('<button', `🔁 Схожих маршрутів раніше: ${r[0]}, до вас долетіло: <b>${r[1]}</b><br><button`) : s; }; }
setTimeout(famLoad, 20e3);

// ---------- 2. "I am in the shelter" to the friends in the chat ----------
let shSendT = 0;
{ const f = shelterToggle; shelterToggle = function(){ f(); shelterTell(); }; }
function shelterTell(){
  const l = CH_CAN ? CH.l.filter(c => (c.p || []).length) : []; if (!l.length || cfg.shelterChat === false) return;
  if (cfg.shelterChat == null) { cfg.shelterChat = confirm(`Коли натискаєте «Я в укритті», повідомляти друзів у чаті (${l.map(c => c.n).join(', ')})?\n\nМісце не передається. Змінити можна в налаштуваннях.`); save(); if (!cfg.shelterChat) return; }
  clearTimeout(shSendT); const on = !!cfg.shelterSince; shSendT = setTimeout(() => { if (!!cfg.shelterSince !== on || shTold === on) return; shTold = on; l.forEach(c => chSend(c, on ? '🛡 Я в укритті' : '✅ Вже не в укритті')); }, 3000); }   // pressed by mistake and pressed back: nothing is sent
let shTold = !!cfg.shelterSince;
function friendsRoll(){ const l = CH_CAN ? CH.l.filter(c => (c.p || []).length) : []; if (!l.length) return '';
  return `<div class="card" id="fRoll"><b>👥 Друзі</b>${l.map(c => { const [s, col] = chState(c); return `<div style="margin-top:4px"><b>${esc(c.n)}</b> <span style="color:${col}">${esc(s)}</span></div>`; }).join('')}
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px"><button class="btn" id="fAsk">❓ Всі в порядку?</button><button class="btn" id="fOk">✅ У мене все добре</button></div></div>`; }
function friendsRollOn(){ const go = (id, x) => { const b = $(id); if (b) b.onclick = () => { b.disabled = true; b.textContent = 'Надіслано ✓'; CH.l.filter(c => (c.p || []).length).forEach(c => chSend(c, x)); }; }; go('fAsk', '❓ Ти як?'); go('fOk', '✅ У мене все добре'); }
{ const f = clearSheet; clearSheet = function(e){ f(e); const n = $('sheet').querySelector('.note'); if (n) n.insertAdjacentHTML('beforebegin', friendsRoll()); friendsRollOn(); }; }

// ---------- 3. morning digest: what happened during the night ----------
function nightSpan(){ const b = new Date(); if (b.getHours() >= +cfg.nsHour) b.setHours(+cfg.nsHour, 0, 0, 0); const a = new Date(b); if (a.getHours() < 22) a.setDate(a.getDate() - 1); a.setHours(22, 0, 0, 0); return {a: a.getTime(), b: b.getTime()}; }
function nightInfo(s){ const eps = histEpisodes().filter(e => !e.day && e.a < s.b && e.b > s.a), al = eps.reduce((x, e) => x + Math.min(e.b, s.b) - Math.max(e.a, s.a), 0), r = epSum({a: s.a + 900e3, b: s.b});
  return {...r, eps: eps.length, al, ids: Object.keys(HJ()).filter(id => HJ()[id].p.some(q => q[0] >= s.a && q[0] <= s.b))}; }
nightSummary = function(force){
  const d = new Date(), key = dayKey(d); if (!force && (!cfg.nightSummary || d.getHours() < +cfg.nsHour || d.getHours() >= Math.max(13, +cfg.nsHour + 1) || localStorage.getItem('nsDay') === key)) return;
  if (!force && (cfg.alertOn || st.near.length || ($('sheet') && getComputedStyle($('sheet')).display !== 'none'))) return;   // danger now, or another window is open: the digest waits
  localStorage.setItem('nsDay', key); const s = nightSpan(), r = nightInfo(s), hm = ms => new Date(ms).toLocaleTimeString('uk-UA', {hour: '2-digit', minute: '2-digit'});
  const sh = Math.round(JSON.parse(localStorage.getItem('shelterLog') || '[]').reduce((x, q) => x + Math.max(0, Math.min(q[1], s.b) - Math.max(q[0], s.a)), 0)); if (!force && !r.n && !r.eps && !sh) return;
  sheet('🌅 Що було вночі', `<div class="card" style="font-size:18px;line-height:1.7"><b>${hm(s.a)}–${hm(s.b)}</b><br>🚨 Тривог: <b>${r.eps || 'не записано'}</b>${r.eps ? ` · ${fmtDur(r.al)}` : ''}<br>🎯 Цілей по Україні: <b>${r.n}</b><br>📍 Біля вас (до ${cfg.radius} км): <b>${r.near || 'не було'}</b>${r.min != null ? `<br>📏 Найближча: <b>${sumKm(r.min)}</b> · ${esc(r.name)}` : ''}${r.booms ? `<br>💥 Вибухів за даними каналів: <b>${r.booms}</b>` : ''}<br>🛡 В укритті: <b>${sh ? fmtDur(sh) : 'не були'}</b></div>
    ${r.n ? `<div class="card">${Object.keys(RT_KINDS).filter(k => r.kinds[k]).map(k => `<div style="color:${RT_KINDS[k][0]}">● ${RT_KINDS[k][1]}: <b>${r.kinds[k]}</b></div>`).join('')}</div><div style="display:flex;gap:8px;margin:8px 10px"><button class="btn" id="nsM">🗺 Мапа ночі</button> <button class="btn" id="nsP">📷 Фото мапи</button></div>` : ''}${friendsRoll()}
    <div class="note">За записом на цьому пристрої: що було, поки програма не працювала, сюди не потрапило.</div>`); friendsRollOn();
  const open = () => { $('sheet').style.display = 'none'; show('histView'); histShow({a: s.a + 900e3, b: s.b, ids: r.ids, many: true}); }; if ($('nsM')) { $('nsM').onclick = open; $('nsP').onclick = () => { open(); $('hPhoto').click(); }; }
};
setInterval(() => { if (!document.hidden) nightSummary(); }, 60e3);

// ---------- 4. when attacks are the most frequent ----------
const dayHours = d => { const h = Array(24).fill(0); for (const id in d.t) { const x = d.t[id]; if (!x.z && x.p.length) h[new Date(x.p[0][0]).getHours()]++; } return h; };   // z = it had been flying since before midnight
async function dayStats(){ const S = await daySums(), ks = Object.keys(S).sort(), r = {n: ks.length, h: Array(24).fill(0), w: Array(7).fill(0), wn: Array(7).fill(0), m: {}, from: ks[0]};
  for (const k of ks) { const h = S[k].h || dayHours(await dayGet('days', k)); h.forEach((v, i) => r.h[i] += v); const w = (new Date(dayStart(k)).getDay() + 6) % 7; r.w[w] += S[k].n; r.wn[w]++; const m = r.m[k.slice(0, 7)] = r.m[k.slice(0, 7)] || {n: 0, d: 0}; m.n += S[k].n; m.d++; }
  r.w = r.w.map((v, i) => r.wn[i] ? v / r.wn[i] : null); return r; }
function barChart(vals, labels, txt){ const W = 340, H = 130, n = vals.length, g = n > 12 ? 2 : 7, bw = (W - g * (n - 1)) / n, mx = Math.max(...vals.map(v => v || 0), 1e-9), top = vals.indexOf(Math.max(...vals.map(v => v || 0)));
  return `<svg viewBox="0 0 ${W} ${H + 18}" style="width:100%;display:block" font-size="11" fill="#cfeedd" text-anchor="middle">${vals.map((v, i) => { const h = v ? Math.max(2, v / mx * (H - 16)) : 0, x = i * (bw + g); return `<rect x="${x.toFixed(1)}" y="${(H - h).toFixed(1)}" width="${bw.toFixed(1)}" height="${h.toFixed(1)}" rx="2" fill="${i === top && v ? '#ff7a45' : '#b3541e'}"><title>${labels[i]}: ${v == null ? 'немає запису' : txt(v)}</title></rect>${v && (n <= 12 || i === top) ? `<text x="${(x + bw/2).toFixed(1)}" y="${(H - h - 4).toFixed(1)}" fill="#fff">${txt(v)}</text>` : ''}${n <= 12 || i % 3 === 0 ? `<text x="${(x + bw/2).toFixed(1)}" y="${H + 14}">${labels[i]}</text>` : ''}`; }).join('')}<rect x="0" y="${H}" width="${W}" height="1" fill="#3d5a48"/></svg>`; }
function bestSpan(h){ let b = 0, bi = 0; for (let i = 0; i < 24; i++) { const v = h[i] + h[(i+1)%24] + h[(i+2)%24]; if (v > b) { b = v; bi = i; } } const all = h.reduce((a, v) => a + v, 0); return all ? [bi, (bi + 3) % 24, Math.round(b / all * 100)] : null; }
async function statsSheet(){ let r; try { r = await dayStats(); } catch(e) { return alert('Не вдалося відкрити календар'); } const b = bestSpan(r.h), two = x => String(x).padStart(2, '0'), ms = Object.keys(r.m).sort().slice(-12), W = 'Пн Вт Ср Чт Пт Сб Нд'.split(' ');
  sheet('📊 Коли найчастіше атакують', !b ? '<div class="note">Записів ще немає. Графік зʼявиться, коли програма запише перші цілі.</div>' : `<div class="card" style="font-size:17px">Найчастіше зʼявляються <b>з ${two(b[0])}:00 до ${two(b[1])}:00</b>: ${b[2]}% усіх цілей.</div>
    <div class="card"><b>За годинами: коли ціль зʼявилась</b><div class="note" style="margin:2px 0 8px">усього цілей по Україні</div>${barChart(r.h, r.h.map((v, i) => String(i)), v => v)}</div>
    <div class="card"><b>За днями тижня</b><div class="note" style="margin:2px 0 8px">у середньому цілей за день</div>${barChart(r.w, W, v => v < 10 ? Math.round(v * 10) / 10 : Math.round(v))}</div>
    <div class="card"><b>За місяцями</b><div class="note" style="margin:2px 0 8px">усього цілей</div>${barChart(ms.map(k => r.m[k].n), ms.map(k => k.slice(5) + '.' + k.slice(2, 4)), v => v)}</div>
    <div class="note">Записаних днів: ${r.n}.${r.n < 14 ? ' Це ще мало: висновки стануть точнішими за кілька тижнів.' : ''} Це минуле, а не прогноз: атака можлива будь-коли.</div>`); }

// ---------- 5. calendar to another device by a file (times in the file are in seconds, as on the PC) ----------
async function daysSave(){ const out = {app: 'MapAlertDays', v: 1, days: {}}, ks = Object.keys(await daySums()).sort(); if (!ks.length) return alert('Календар ще порожній');
  for (const k of ks) { const d = await dayGet('days', k), t = {}; for (const id in d.t) t[id] = {...d.t[id], p: d.t[id].p.map(q => [Math.round(q[0]/1000), q[1], q[2]])}; out.days[k] = {t, b: d.b.map(q => [Math.round(q[0]/1000), q[1], q[2]])}; }
  fileOut(`MapAlert-kalendar-${dayKey(Date.now())}.json`, JSON.stringify(out)); }
async function fileOut(name, txt){ if (NATIVE && NATIVE.saveFile) return NATIVE.saveFile(name, txt); const f = new File([txt], name, {type: 'application/json'});
  if (/iPhone|iPad/.test(navigator.userAgent) && navigator.canShare && navigator.canShare({files: [f]})) try { return await navigator.share({files: [f]}); } catch(e) { if (e.name === 'AbortError') return; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }
function daysRead(txt){   // the file may come from anywhere: only the expected shapes get in
  const j = JSON.parse(txt); if (!j || j.app !== 'MapAlertDays' || typeof j.days !== 'object') throw new Error('це не файл календаря Map Alert'); const out = {}, s = (x, n) => String(x ?? '').replace(/[<>&"'`]/g, '').slice(0, n);
  const pts = (l, a, b) => (Array.isArray(l) ? l : []).slice(0, 2000).filter(q => Array.isArray(q) && q.every(Number.isFinite) && q[0]*1000 >= a - 1000 && q[0]*1000 <= b + 1000 && Math.abs(q[1]) <= 90 && Math.abs(q[2]) <= 180).map(q => [q[0]*1000, q[1], q[2]]);
  for (const k of Object.keys(j.days).slice(0, 800)) { if (!/^20\d\d-[01]\d-[0-3]\d$/.test(k)) continue; const a = dayStart(k), b = dayEnd(k), d = j.days[k] || {}, t = Object.create(null); if (a > Date.now() || a < Date.now() - DAY_KEEP*864e5) continue;
    for (const id of Object.keys(d.t || {}).slice(0, 5000)) { const h = d.t[id] || {}, p = pts(h.p, a, b), q = s(id, 80); if (p.length && q !== '__proto__') t[q] = {y: s(h.y, 20), j: h.j ? 1 : 0, n: s(h.n, 60), ...(h.k in RT_KINDS ? {k: h.k} : {}), ...(h.z ? {z: 1} : {}), c: Math.max(p.length, Math.min(5000, +h.c || 0)), p}; }
    out[k] = {t, b: pts(d.b, a, b)}; }
  return out; }
function daysMerge(old, add){ let n = 0; for (const id in add.t) { const o = old.t[id]; if (!o) n++; if (!o || add.t[id].c > o.c) old.t[id] = add.t[id]; }   // the same target on both devices: the more detailed record stays
  for (const x of add.b) if (!old.b.some(y => Math.abs(y[0] - x[0]) < 600e3 && Math.abs(y[1] - x[1]) < .02 && Math.abs(y[2] - x[2]) < .02)) old.b.push(x); return n; }
const daysLoad = file => dayJob = dayJob.then(async () => { try { const add = daysRead(await file.text()); let n = 0, nd = 0; for (const k in add) { const old = await dayGet('days', k); if (!old) nd++; const d = old || {t: {}, b: []}; n += daysMerge(d, add[k]); await dayPut(k, d); }
    famAt = 0; alert(`✅ Додано днів: ${nd}, нових цілей: ${n}. Те, що вже було, не задвоїлось.`); } catch(e) { alert('Не вдалося: ' + e.message); } }).then(() => histMode === 'c' && renderHistory());
document.addEventListener('click', e => { const id = e.target && e.target.id; if (id === 'dStat') statsSheet(); if (id === 'dOut') daysSave(); if (id === 'lanNew' && confirm('Створити новий код? На ПК його треба буде ввести знову.')) { NATIVE.lanNew(); lanLive(); } });
document.addEventListener('change', e => { if (e.target && e.target.id === 'dIn' && e.target.files[0]) { daysLoad(e.target.files[0]); e.target.value = ''; } });

// ---------- 6. this phone as a sensor for the PC in the same Wi-Fi ----------
function lanLive(){ const E = $('lanSt'); if (!E || !NATIVE || !NATIVE.lanState) return; const s = JSON.parse(NATIVE.lanState()); E.style.display = cfg.micLan ? '' : 'none'; if (!cfg.micLan) return; const on = JSON.parse(NATIVE.micState()).on;
  const h = `<div style="font-size:22px;font-weight:700;letter-spacing:1px;color:#fff;user-select:text;-webkit-user-select:text">${esc(s.code)}</div><div>${!on ? '⚠ Увімкніть датчик кнопкою вище' : s.err ? '⚠ ' + esc(s.err) : s.seen && Date.now() - s.seen < 40e3 ? '🟢 ПК на звʼязку' : '⏳ Чекаю на ПК…'}${s.ip ? ` · адреса ${esc(s.ip)}` : ' · немає Wi‑Fi'}</div>`;
  if (E.dataset.h !== h) { E.dataset.h = h; $('lanTx').innerHTML = h; } }
setInterval(lanLive, 1000);
quickToggles();   // the buttons take the functions extended above
