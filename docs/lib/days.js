'use strict';
// ---------- calendar of attacks: every day is kept apart in a compact form (IndexedDB, only on this device), up to a year ----------
const DAY_KEEP = 366, dayKey = ms => { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const dayStart = k => { const [y, m, d] = k.split('-'); return new Date(+y, m - 1, +d).getTime(); }, dayEnd = k => { const [y, m, d] = k.split('-'); return new Date(+y, m - 1, +d + 1).getTime() - 1; };
let dayDb = null;
function dayOpen(){ return dayDb = dayDb || new Promise((ok, no) => { const r = indexedDB.open('mapalert-days', 1); r.onupgradeneeded = () => { r.result.createObjectStore('days'); r.result.createObjectStore('sum'); }; r.onsuccess = () => ok(r.result); r.onerror = () => { dayDb = null; no(r.error); }; }); }
const dayReq = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const dayGet = async (s, k) => dayReq((await dayOpen()).transaction(s).objectStore(s).get(k));
function daySimplify(p){   // leaves only the points that shape the way: nothing moves by more than ~0.7 km
  if (p.length < 3) return p; const keep = new Set([0, wayStop(p), p.length - 1]), st = [[0, p.length - 1]];
  while (st.length) { const [a, b] = st.pop(); let w = .7, j = -1; for (let i = a + 1; i < b; i++) { const d = segDist(p[i][1], p[i][2], p[a], p[b]); if (d > w) { w = d; j = i; } } if (j > 0) { keep.add(j); st.push([a, j], [j, b]); } }
  return p.filter((q, i) => keep.has(i)); }
let dayJob = Promise.resolve();
function dayKeep(all){ return dayJob = dayJob.then(() => dayKeepGo(all)).catch(() => {}); }
async function dayKeepGo(all){
  if (!cfg.histOn) return; const now = Date.now(), days = {};
  const from = all ? 0 : dayStart(dayKey(now - 30*60e3));
  for (const id in HIST) for (const q of HIST[id].p) if (q[0] >= from) { const k = dayKey(q[0]), d = days[k] = days[k] || {}; (d[id] = d[id] || []).push(q); }
  days[dayKey(now)] = days[dayKey(now)] || {};   // a quiet day is a record too
  for (const k in days) { const old = await dayGet('days', k) || {t: {}, b: []}, a = dayStart(k), b = dayEnd(k);
    for (const id in days[k]) { const p = days[k][id], o = old.t[id], h = HIST[id]; if (h && (!o || p.length > o.c)) old.t[id] = {y: h.y, j: h.j, n: h.n, ...(h.k ? {k: h.k} : {}), ...(h.p[0][0] < a ? {z: 1} : {}), c: p.length, p: daySimplify(p)}; }
    for (const x of HBOOM) if (x[0] >= a && x[0] <= b && !old.b.some(y => y[0] === x[0] && y[1] === x[1])) old.b.push(x);
    await dayPut(k, old); }
  const S = await daySums(); for (const k in S) if (S[k].v !== 2) { const d = await dayGet('days', k); if (d) await dayPut(k, d); }   // counted before the pieces of one target were put together
  const tx = (await dayOpen()).transaction(['days', 'sum'], 'readwrite'), old = IDBKeyRange.upperBound(dayKey(now - DAY_KEEP*864e5)); tx.objectStore('days').delete(old); tx.objectStore('sum').delete(old);
}
async function dayPut(k, d){ const kinds = {}, R = joinRoutes(d.t); for (const id in R) { const q = rtKind(R[id]); kinds[q] = (kinds[q] || 0) + 1; }
  const tx = (await dayOpen()).transaction(['days', 'sum'], 'readwrite'); tx.objectStore('days').put(d, k); tx.objectStore('sum').put({n: Object.keys(R).length, kinds, b: d.b.length, h: dayHours({t: R}), v: 2}, k);
  await new Promise((ok, no) => { tx.oncomplete = ok; tx.onerror = tx.onabort = () => no(tx.error); }); }
async function daySums(){ const s = (await dayOpen()).transaction('sum').objectStore('sum'), [k, v] = await Promise.all([dayReq(s.getAllKeys()), dayReq(s.getAll())]); return Object.fromEntries(k.map((x, i) => [x, v[i]])); }
async function dayShow(k){ const d = await dayGet('days', k); if (!d) return; const R = joinRoutes(d.t); histShow({a: dayStart(k) + 900e3, b: Math.min(dayEnd(k), Date.now()), ids: Object.keys(R), src: R, booms: d.b, many: true}); }

const DAY_COL = [[1, '#4a3a16'], [20, '#8a4b12'], [60, '#c04a12'], [150, '#e0241c']], dayCol = n => DAY_COL.reduce((a, [m, c]) => n >= m ? c : a, '#1d3a2a');
let dayMonth = null;
async function dayCalendar(tabs){
  const V = $('histView'), wrap = x => { if (histMode !== 'c') return; V.innerHTML = `<div style="padding:10px"><h2 style="margin:4px 0 8px">📅 Календар атак</h2>${tabs}${x}</div>`; V.querySelectorAll('[data-hm]').forEach(b => b.onclick = () => { histMode = b.dataset.hm; renderHistory(); }); };
  if (!$('dayGrid')) wrap('<div class="note" id="dayGrid">Збираю дні…</div>');
  let S; try { histMerge(); await dayKeep(true); S = await daySums(); } catch(e) { return wrap('<div class="note">Не вдалося відкрити сховище на цьому пристрої (приватне вікно браузера?).</div>'); }
  if (histMode !== 'c' || histMap && $('hMap')) return;
  const now = new Date(), M = dayMonth || [now.getFullYear(), now.getMonth()], first = new Date(M[0], M[1], 1), len = new Date(M[0], M[1] + 1, 0).getDate(), today = dayKey(now), pre = `${M[0]}-${String(M[1] + 1).padStart(2, '0')}-`;
  const ks = Object.keys(S).filter(k => k.startsWith(pre)), sum = ks.reduce((a, k) => a + S[k].n, 0), top = ks.filter(k => S[k].n).sort((a, b) => S[b].n - S[a].n)[0], kinds = {}; ks.forEach(k => Object.entries(S[k].kinds).forEach(([x, n]) => kinds[x] = (kinds[x] || 0) + n));
  const cells = Array((first.getDay() + 6) % 7).fill('<span></span>'); for (let d = 1; d <= len; d++) { const k = pre + String(d).padStart(2, '0'), s = S[k];
    cells.push(s ? `<button data-day="${k}" style="background:${dayCol(s.n)};${k === today ? 'outline:2px solid #7CFC9A' : ''}"><b>${d}</b><small>${s.n || '0'}${s.b ? ' 💥' : ''}</small></button>` : `<button disabled style="background:#0b2014;color:#6d8a77;${k === today ? 'outline:2px solid #7CFC9A' : ''}"><b>${d}</b><small>–</small></button>`); }
  const min = Object.keys(S).sort()[0] || today, canPrev = pre > min, canNext = pre < today.slice(0, 8), dm = k => k.slice(8) + '.' + k.slice(5, 7);
  wrap(`<div id="dayGrid" class="card"><div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px"><button class="btn alt" id="dPrev" ${canPrev ? '' : 'disabled style="opacity:.35"'}>‹</button><b style="font-size:18px">${first.toLocaleDateString('uk-UA', {month: 'long'}).toUpperCase()} ${M[0]}</b><button class="btn alt" id="dNext" ${canNext ? '' : 'disabled style="opacity:.35"'}>›</button></div>
    <div class="dayG">${'Пн Вт Ср Чт Пт Сб Нд'.split(' ').map(x => `<i>${x}</i>`).join('')}${cells.join('')}</div>
    <div style="display:flex;gap:9px;flex-wrap:wrap;font-size:12px;margin-top:9px;opacity:.9">${[['0', '#1d3a2a'], ['1–19', DAY_COL[0][1]], ['20–59', DAY_COL[1][1]], ['60–149', DAY_COL[2][1]], ['150+', DAY_COL[3][1]]].map(([t, c]) => `<span><i style="display:inline-block;width:12px;height:12px;border-radius:3px;background:${c};vertical-align:-2px"></i> ${t}</span>`).join('')}<span>– немає запису</span></div></div>
    <div class="card"><b>За місяць: ${sum} цілей</b>${top ? `<br>Найважчий день: <b>${dm(top)}</b>, ${S[top].n} цілей` : ''}${Object.keys(RT_KINDS).filter(k => kinds[k]).map(k => `<div style="color:${RT_KINDS[k][0]}">● ${RT_KINDS[k][1]}: <b>${kinds[k]}</b></div>`).join('')}</div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin:8px 10px"><button class="btn" id="dStat">📊 Коли найчастіше атакують</button><button class="btn alt" id="dOut">📤 Зберегти у файл</button><label class="btn alt">📥 Додати з файлу<input type="file" id="dIn" accept=".json,application/json" style="display:none"></label></div>
    <div class="note">Файл переносить календар між телефоном і ПК: дні зберуться разом. Вашого місця в ньому немає.</div>
    <div class="note">Натисніть на день, щоб побачити його мапу. Число — скільки цілей записав цей пристрій по всій Україні; нічна атака ділиться опівночі. Дні зберігаються рік.${NATIVE ? ' Відкривайте програму хоча б раз на тиждень, щоб фоновий запис потрапив у календар.' : ' Запис іде, поки програма відкрита.'}</div>`);
  const go = n => { const d = new Date(M[0], M[1] + n, 1); dayMonth = [d.getFullYear(), d.getMonth()]; dayCalendar(tabs); }; $('dPrev').onclick = () => go(-1); $('dNext').onclick = () => go(1);
  V.querySelectorAll('[data-day]').forEach(b => b.onclick = () => dayShow(b.dataset.day));
}
document.head.insertAdjacentHTML('beforeend', `<style>.dayG{display:grid;grid-template-columns:repeat(7,1fr);gap:5px}.dayG>i{font-style:normal;font-size:12px;text-align:center;color:#8fb89a}.dayG button{border:0;border-radius:8px;color:#fff;padding:6px 0;min-height:46px;font-size:15px;line-height:1.2}.dayG small{display:block;font-size:11px;font-weight:600}</style>`);
setTimeout(() => { histMerge(); dayKeep(true); }, 15e3); setInterval(() => dayKeep(false), 600e3);
document.addEventListener('visibilitychange', () => { if (document.hidden) dayKeep(false); });

// ---------- online map in the style of attack reviews ----------
let rvCv = null, rvLand = null, rvKey = '';
const rvSm = new WeakMap(), rvSmooth = h => { const o = rvSm.get(h); if (o && o[0] === h.p.length) return o[1]; const s = rtSmooth(h.p); rvSm.set(h, [h.p.length, s]); return s; };
const rvKind = t => rtKind({k: rtTitleKind(t.title), j: isJet(t), y: t.type}), rvType = k => { const m = cfg.mapType || 'all'; return m === 'all' || (m === 'missile' ? !['uav','jet','fpv','kab','aircraft','other'].includes(k) : m === k); };
function reviewDraw(){
  if (!map) return; if (!cfg.mapReview) { if (rvCv) rvCv.style.display = 'none'; return; }
  if (!rvCv) { rvCv = document.createElement('canvas'); rvCv.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;z-index:0;pointer-events:none'; $('map').prepend(rvCv); map.on('move zoom resize viewreset', reviewDraw); }
  rvCv.style.display = ''; const W = $('map').clientWidth, H = $('map').clientHeight, dpr = Math.min(3, window.devicePixelRatio || 1); if (!W || !H) return;
  if (rvCv.width !== Math.round(W*dpr) || rvCv.height !== Math.round(H*dpr)) { rvCv.width = Math.round(W*dpr); rvCv.height = Math.round(H*dpr); rvKey = ''; }
  const g = rvCv.getContext('2d'), P = (la, lo) => { const q = map.latLngToContainerPoint([la, lo]); return [q.x, q.y]; }, z = map.getZoom(), key = [P(49, 31), z, !!AREAS.oblasts, PLACES.length, cfg.hidePlaces].join();
  if (key !== rvKey) { rvKey = key; rvLand = document.createElement('canvas'); rvLand.width = rvCv.width; rvLand.height = rvCv.height; const lg = rvLand.getContext('2d'); lg.scale(dpr, dpr); rtLand(lg, W, H, P, z); }
  g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(rvLand, 0, 0); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.lineCap = g.lineJoin = 'round';
  const now = replay ? replay.t : Date.now(), live = new Map(st.all.map(t => [t.id, t])), q = Math.max(.6, Math.min(1, (z - 3.4) / 2.8)), cnt = {}, from = replay ? replay.from : now - 30*60e3;
  if (cfg.tracks !== 'off' || replay) { const R = HJ(!replay); for (const id in R) { const h = R[id], t = replay ? null : live.get(h.ids.slice().reverse().find(i => live.has(i))), last = h.p[h.p.length-1]; if (!last || !t && last[0] < from || h.p[0][0] > now) continue;   // flying now, or gone less than 30 min ago (dim)
    const k = rtKind(h); if (!rvType(k)) continue; let s = rvSmooth(h); if (replay) s = s.filter(x => x[0] >= from && x[0] <= now); const xy = s.map(x => P(x[1], x[2])); if (t) xy.push(P(t.lat, t.lon)); if (xy.length < 2) { if (replay && xy.length) rtShape(g, ...xy[0], 0, k, 9*q); continue; }
    const rocket = RT_KINDS[k][2] === 'missile', line = (c, w) => { g.beginPath(); xy.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](p[0], p[1])); g.strokeStyle = c; g.lineWidth = w; g.stroke(); }, a = xy[xy.length-1]; let b = xy[0]; for (let i = xy.length-2; i >= 0; i--) if (Math.hypot(xy[i][0]-a[0], xy[i][1]-a[1]) > 9) { b = xy[i]; break; }
    const fly = replay && last[0] > now; g.globalAlpha = t || fly ? 1 : .4; line('rgba(8,10,11,.75)', (rocket ? 4.2 : 3)*q); line(RT_KINDS[k][0], (rocket ? 2.6 : 1.6)*q); if (rocket) line('rgba(10,12,13,.8)', .8*q);
    g.beginPath(); g.arc(...xy[0], 3*q, 0, 7); g.fillStyle = RT_KINDS[k][0]; g.fill(); if (fly) { rtShape(g, ...a, Math.atan2(a[0]-b[0], b[1]-a[1]), k, 9*q); cnt[k] = (cnt[k] || 0) + 1; }
    g.globalAlpha = 1; } }
  const bm = HBOOM.filter(b => b[0] <= now && b[0] >= (replay ? from : now - 60*60e3)); for (const b of bm) rtBurst(g, ...P(b[1], b[2]), 12*q);
  if (!replay) for (const t of st.all) { const k = rvKind(t); if (rvType(k)) cnt[k] = (cnt[k] || 0) + 1; }
  const ks = Object.keys(RT_KINDS).filter(k => cnt[k]), n = ks.reduce((a, k) => a + cnt[k], 0); const zl = $('zoneLive').getBoundingClientRect(), mt = $('map').getBoundingClientRect().top, B = zl.height && $('zoneLive').style.visibility !== 'hidden' ? Math.max(H * .45, Math.min(H, zl.top - mt - 4)) : H;   // above the table of the nearest targets
  const nl = B < H ? 0 : ks.length + (bm.length ? 1 : 0); let y = B - 12 - nl * 20;   // with the table on the screen only the first line stays
  g.fillStyle = 'rgba(20,22,23,.75)'; g.fillRect(4, y - 17, 236, B - y + 13); g.textAlign = 'left'; g.beginPath(); g.arc(17, y - 4, 5, 0, 7); g.fillStyle = replay ? '#ffb347' : st.error ? '#777' : '#ff3b3b'; g.fill();
  otx(g, `${replay ? 'ПОВТОР' : st.error ? 'НЕМАЄ ЗВʼЯЗКУ' : 'НАЖИВО'} ${new Date(now).toLocaleTimeString('uk-UA', {hour: '2-digit', minute: '2-digit'})} · цілей: ${n}`, 32, y, '#fff', 13); y += 20; if (!nl) return;
  for (const k of ks) { rtShape(g, 17, y - 4, .8, k, 6.5); otx(g, `${RT_KINDS[k][1]}: ${cnt[k]}`, 32, y, RT_KINDS[k][0], 12); y += 20; }
  if (bm.length) { rtBurst(g, 17, y - 4, 8); otx(g, `Вибухи за ${replay ? 'цей час' : 'годину'}, канали: ${bm.length}`, 32, y, '#ffb35c', 12); }
}
