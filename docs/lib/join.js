'use strict';
// ---------- one target = one route ----------
// The source gives a new number to a target that was lost and noticed again, and sometimes mixes up places.
// The records stay as they are; the pieces are put together only for maps and counts. The same rule: desktop/map_alert.py (join_routes), Extras.kt (Join)
const JOIN = {uav: [5, 35], fpv: [5, 35], other: [5, 35], jet: [12, 20], kab: [18, 8], cruise: [18, 12]};   // kind: [km a minute at most, minutes unseen at most]
function wayClean(p, v){   // without the points where the target could not be: the longest chain with possible speeds
  const n = p.length; if (n < 3) return p; const best = Array(n).fill(1), prev = Array(n).fill(-1);
  for (let i = 1; i < n; i++) for (let j = i - 1; j >= Math.max(0, i - 20); j--) if (best[j] + 1 > best[i] && dist(p[j][1], p[j][2], p[i][1], p[i][2]) <= 6 + v * (p[i][0] - p[j][0]) / 60e3) { best[i] = best[j] + 1; prev[i] = j; }
  let i = 0; for (let k = 1; k < n; k++) if (best[k] >= best[i]) i = k; if (best[i] * 2 < n) return p;
  const out = []; for (; i >= 0; i = prev[i]) out.push(p[i]); return out.reverse(); }
const wayStop = p => { let e = p.length - 1, l = p[e]; while (e && dist(p[e-1][1], p[e-1][2], l[1], l[2]) < 1) e--; return e; };   // standing at the end = the source only repeats the last place
function joinRoutes(tr){   // {id: route} -> {id of the first piece: route with ids of all pieces}
  const rs = [], turn = (a, b) => Math.abs((b - a + 540) % 360 - 180), lb = (a, x, up) => { let l = 0, h = a.length; while (l < h) { const m = (l + h) >> 1; if (up ? a[m] <= x : a[m] < x) l = m + 1; else h = m; } return l; };
  for (const i in tr) { const h = tr[i]; if (!h.p || !h.p.length) continue; const k = rtKind(h), p = JOIN[k] ? wayClean(h.p, JOIN[k][0]) : h.p, e = wayStop(p), z = p[e], s = p[0]; let a = null, b = null;
    for (let j = e - 1; j >= 0; j--) if (dist(p[j][1], p[j][2], z[1], z[2]) >= 5) { a = p[j]; break; }
    for (let j = 1; j < p.length; j++) if (dist(p[j][1], p[j][2], s[1], s[2]) >= 5) { b = p[j]; break; }
    rs.push({i, h, k, p, z, c0: b ? brg(s[1], s[2], b[1], b[2]) : null, c1: a ? brg(a[1], a[2], z[1], z[2]) : null}); }
  rs.sort((x, y) => x.p[0][0] - y.p[0][0] || (x.i < y.i ? -1 : 1)); const starts = rs.map(r => r.p[0][0]), pairs = [];
  rs.forEach((a, x) => { if (!JOIN[a.k]) return; const [top, gap] = JOIN[a.k];
    for (let y = lb(starts, a.z[0] - 180e3), end = lb(starts, a.z[0] + gap * 60e3, true); y < end; y++) { const b = rs[y]; if (y === x || b.k !== a.k || starts[y] < starts[x] + 180e3 || b.z[0] <= a.z[0]) continue;   // noticed together = two different ones
      const m = Math.max(0, (starts[y] - a.z[0]) / 60e3), s = b.p[0], d = dist(a.z[1], a.z[2], s[1], s[2]);
      if (d > 6 + top * .7 * m || d < top * .16 * m - 6) continue;   // too far, or another one that came later to the same place
      const t1 = a.c1 != null && d > 8 ? turn(a.c1, brg(a.z[1], a.z[2], s[1], s[2])) : 0, t2 = a.c1 != null && b.c0 != null ? turn(a.c1, b.c0) : 0;
      if (t1 <= 70 && t2 <= 100) pairs.push([Math.round((Math.abs(d - top * .54 * m) + (t1 + t2) * .1) * 1000), x, y]); } });
  pairs.sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]); const nxt = {}, has = new Set(), out = {};
  for (const [, x, y] of pairs) if (nxt[x] == null && !has.has(y)) { nxt[x] = y; has.add(y); }
  rs.forEach((r, x) => { if (has.has(x)) return; let p = r.p.slice(), z = r.z[0]; const ids = [r.i];
    while (nxt[x] != null) { x = nxt[x]; const q = rs[x], s = q.p[0][0]; p = p.filter(u => u[0] <= z && u[0] < s).concat(q.p); z = q.z[0]; ids.push(q.i); }
    out[r.i] = {...r.h, p, ids}; });
  return out; }
let joinAll = null, joinLive = null;
function HJ(live){   // joined history; live = only the last hours, for the map that is redrawn all the time
  const o = live ? joinLive : joinAll, now = Date.now(); if (o && o.src === HIST && now - o.at < 5000) return o.r;
  let src = HIST; if (live) { src = {}; for (const id in HIST) { const p = HIST[id].p; if (p.length && p[p.length-1][0] > now - 3*3600e3) src[id] = HIST[id]; } }
  const r = joinRoutes(src), n = {src: HIST, at: now, r}; if (live) joinLive = n; else joinAll = n; return r; }
