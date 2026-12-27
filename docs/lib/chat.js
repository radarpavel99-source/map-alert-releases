'use strict';
// ---------- chat with friends over the internet, encrypted on the devices (AES-256-GCM) ----------
// The relay ntfy.sh sees only a random topic, sizes, times and the IP address. The key is in the invitation only.
// The same protocol is in desktop/chat.py and Chat.kt:
//   topic = "ma" + hex(sha256("ma-topic|" + secret))[0:40], key = sha256("ma-key|" + secret)
//   body = base64url(iv[12] + AES-GCM(JSON padded with spaces to 256 bytes, aad = topic))
//   JSON: i id, f sender, n sender's name, t ms, k m (text) | h (hello) | a (received, r = ids) | s (a sound sensor hears it: la lo place, q sensor, h tone in Hz), x text
const RELAY = 'https://ntfy.sh/', CH_DAYS = 7, CH_MAX = 200;
const CH_QUICK = ['✅ У мене все добре', '🛡 Я в укритті', '🚨 Потрібна допомога', '❓ Ти як?', '📞 Подзвони'];
let CH = {me: '', l: []}; try { const c = JSON.parse(localStorage.getItem('chats') || 'null'); if (c && Array.isArray(c.l)) CH = c; } catch(e) {}
const b64u = b => { let s = ''; for (const x of new Uint8Array(b)) s += String.fromCharCode(x); return btoa(s).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,''); };
const unb64u = s => Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')), c => c.charCodeAt(0));
const chRand = n => b64u(crypto.getRandomValues(new Uint8Array(n)));
if (!CH.me) CH.me = chRand(9);
const chEnc = new TextEncoder(), chKeys = {};
async function chKey(c){ if (chKeys[c.s]) return chKeys[c.s];
  const h = p => crypto.subtle.digest('SHA-256', chEnc.encode(p + c.s)), raw = await h('ma-key|');
  c.o = 'ma' + [...new Uint8Array(await h('ma-topic|'))].map(x => x.toString(16).padStart(2, '0')).join('').slice(0, 40);
  return chKeys[c.s] = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']); }
async function chSeal(c, m){ const key = await chKey(c), iv = crypto.getRandomValues(new Uint8Array(12)); let p = chEnc.encode(JSON.stringify(m)); const q = new Uint8Array(Math.ceil(p.length / 256) * 256).fill(32); q.set(p);
  const e = new Uint8Array(await crypto.subtle.encrypt({name: 'AES-GCM', iv, additionalData: chEnc.encode(c.o)}, key, q)), out = new Uint8Array(12 + e.length); out.set(iv); out.set(e, 12); return b64u(out); }
async function chOpen(c, body){ const key = await chKey(c), b = unb64u(body);
  return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({name: 'AES-GCM', iv: b.slice(0, 12), additionalData: chEnc.encode(c.o)}, key, b.slice(12)))); }

function chSave(){ const old = Date.now() - CH_DAYS * 864e5;
  for (const c of CH.l) { c.m = c.m.filter(m => m.t > old).slice(-CH_MAX); c.seen = (c.seen || []).slice(-400); }
  localStorage.setItem('chats', JSON.stringify(CH));
  if (NATIVE && NATIVE.chatCfg) NATIVE.chatCfg(JSON.stringify({me: CH.me, l: CH.l.map(c => ({o: c.o, s: c.s, n: c.n}))})); }   // the background service receives with the same keys
// ntfy.sh takes messages from programs, not from web pages, so the app itself sends them; the web (iPhone) version has no chat
const CH_CAN = !!(NATIVE && NATIVE.chatPost), chWait = {};
window.chPosted = (id, code) => { const f = chWait[id]; delete chWait[id]; if (f) f(code); };
async function chPost(c, m){ const body = await chSeal(c, m), code = await new Promise(ok => { const id = chRand(6); chWait[id] = ok; NATIVE.chatPost(c.o, body, id); setTimeout(() => window.chPosted(id, 0), 30e3); }); if (code !== 200) throw new Error(code); }
const chMsg = (k, more) => ({i: chRand(9), f: CH.me, n: (cfg.myName || '').trim().slice(0, 40), t: Date.now(), k, ...more});
async function chSend(c, text, again){   // again = a message that was not sent before
  text = String(text).trim().slice(0, 500); if (!text && !again) return;
  const m = again || {i: chRand(9), me: 1, x: text, t: Date.now()}; m.st = 0; if (!again) c.m.push(m); chSave(); chDraw();
  try { await chPost(c, {...chMsg('m'), i: m.i, x: m.x, t: m.t}); if (m.st < 2) m.st = 1; } catch(e) { m.st = -1; m.lim = /^4(03|29)$/.test(e.message) ? 1 : 0; }   // 0 going, 1 sent, 2 delivered, -1 failed
  chSave(); chDraw();
}
// not sent: tried again every minute for 15 minutes, with the time when it was written
setInterval(() => { for (const c of CH.l) for (const m of c.m) if (m.me && m.st === -1 && Date.now() - m.t < 900e3) chSend(c, '', m); }, 60e3);
function chFail(c, m){ if (confirm(`Не надіслано: ${m.lim ? 'сервер чату вичерпав добовий ліміт для вашої мережі. Спробуйте інший інтернет (Wi‑Fi замість мобільного чи навпаки)' : 'немає звʼязку із сервером чату'}.\n\nOK — надіслати цей текст через месенджер або SMS.\nСкасувати — спробувати в чаті ще раз.`)) shareText(m.x); else { m.t = Date.now(); chSend(c, '', m); } }
async function chGot(c, body, quiet){   // one encrypted line from the relay
  let d; try { d = await chOpen(c, body); } catch(e) { return; }   // not ours or damaged
  if (!d || typeof d.i !== 'string' || d.f === CH.me || (c.seen = c.seen || []).includes(d.i) || !(d.t > Date.now() - 864e5)) return;
  c.seen.push(d.i); c.last = Math.max(c.last || 0, Math.min(Date.now(), d.t)); const name = String(d.n || '').slice(0, 40);
  if (d.k === 'a') { for (const m of c.m) if (m.me && Array.isArray(d.r) && d.r.includes(m.i)) m.st = 2; chSave(); chDraw(); return; }
  c.p = c.p || [];
  if (!c.p.includes(d.f)) { c.p.push(d.f); if (c.p.length === 1) { if (name && !c.own) c.n = name; } else c.m.push({i: chRand(6), sys: 1, t: Date.now(), x: `⚠ До чату приєднався ще хтось: «${name || 'без імені'}». Якщо це не ваш друг, видаліть чат і створіть новий.`}); }
  if (d.k === 'h') { c.m.push({i: d.i, sys: 1, t: Math.min(Date.now(), d.t), x: `🤝 ${name || 'Друг'} на звʼязку`}); chSave(); chDraw(); return; }
  if (d.k === 's') { chSave(); if (typeof hearGot === 'function') hearGot(c, d); return; }
  if (d.k !== 'm') return;
  const x = String(d.x || '').slice(0, 500); c.m.push({i: d.i, x, t: Math.min(Date.now(), d.t), n: c.p.length > 1 ? name : ''}); c.m.sort((a, b) => a.t - b.t);
  const open = chCur === c && !document.hidden; if (!open) c.un = (c.un || 0) + 1;
  chSave(); chDraw();
  if (!svcOn()) { chAck[c.s] = chAck[c.s] || {c, r: []}; chAck[c.s].r.push(d.i); clearTimeout(chAckT); chAckT = setTimeout(chAckGo, 700); }   // the service confirms by itself
  if (!open && !quiet) { const help = x.startsWith('🚨'); if (help) chSos = Date.now(); if (help || Date.now() - chSos > 8000) { banner(`💬 ${c.n}: ${x}`, help ? '#b00020' : '#12324a'); $('banner').onclick = () => { $('banner').style.display = 'none'; chShow(c); }; }   // a call for help is not covered by the next message
    beep(help ? 4 : 1, help ? 1200 : 760); if (document.hidden && !NATIVE) notify(`💬 ${c.n}`, x); }
}
let chAck = {}, chAckT = 0;
function chAckGo(){ const q = chAck; chAck = {}; for (const {c, r} of Object.values(q)) chPost(c, chMsg('a', {r: r.slice(-50)})).catch(() => {}); }
let chCtl = null, chQueue = Promise.resolve();
async function chLive(){   // one open connection for all chats; no chats = no connection at all
  if (chCtl) chCtl.abort(); chCtl = null; if (!CH.l.length) return; const me = chCtl = new AbortController(); let wait = 3000;
  while (chCtl === me) {
    let dog = 0;
    try { for (const c of CH.l) await chKey(c);
      const since = Math.max(0, Math.floor((CH.at || 0) / 1000)) || 'all', r = await fetch(`${RELAY}${CH.l.map(c => c.o).join(',')}/json?since=${since}`, {signal: me.signal});
      if (!r.ok) throw new Error(r.status);
      chOnline = true; wait = 3000; chDraw(); const rd = r.body.getReader(), dec = new TextDecoder(); let buf = '';
      while (chCtl === me) { clearTimeout(dog); dog = setTimeout(() => rd.cancel().catch(() => {}), 100e3);   // the relay sends a sign of life every 45 s
        const {value, done} = await rd.read(); if (done) break; buf += dec.decode(value, {stream: true}); const ls = buf.split('\n'); buf = ls.pop();
        for (const l of ls) { if (!l) continue; const e = JSON.parse(l); if (e.event === 'message') await chLine(e); } }
    } catch(e) { if (chCtl !== me) return; wait = Math.min(120e3, wait * 2); }
    clearTimeout(dog); if (chCtl !== me) return; chOnline = false; chDraw(); await new Promise(r => setTimeout(r, wait));
  }
}
let chOnline = false, chSos = 0;
async function chLine(e, quiet){ const c = CH.l.find(c => c.o === e.topic); if (c) await chGot(c, String(e.message || ''), quiet || e.time * 1000 < Date.now() - 600e3); if (e.time * 1000 > (CH.at || 0)) { CH.at = e.time * 1000; chSave(); } }
async function chPull(){ if (NATIVE && NATIVE.chatPull) for (const l of JSON.parse(NATIVE.chatPull() || '[]')) await chLine(l); }   // came while the screen was closed

// ---------- invitation ----------
const chCode = c => b64u(chEnc.encode(JSON.stringify({v: 1, s: c.s, n: (cfg.myName || '').trim().slice(0, 40)})));
function chRead(txt){ const m = String(txt).match(/#c=([A-Za-z0-9_-]+)/) || String(txt).match(/^\s*([A-Za-z0-9_-]{50,})\s*$/); if (!m) return null;
  try { const j = JSON.parse(new TextDecoder().decode(unb64u(m[1]))); return /^[A-Za-z0-9_-]{43}$/.test(j.s) ? j : null; } catch(e) { return null; } }
function chName(){ if ((cfg.myName || '').trim()) return true; const n = prompt('Ваше імʼя (його побачить друг)', ''); if (!n || !n.trim()) return false; cfg.myName = n.trim().slice(0, 40); save(); return true; }
async function chNew(){ if (CH.l.length >= 20) return alert('Не більше 20 чатів'); if (!chName()) return;
  const c = {s: chRand(32), n: 'Очікуємо друга…', m: [], p: [], seen: []}; await chKey(c); CH.l.push(c); chSave(); chLive(); chInvite(c); }
async function chJoin(txt){ const j = chRead(txt); if (!j) { alert('Запрошення не розпізнано'); return false; }
  const old = CH.l.find(c => c.s === j.s); if (old) { chShow(old); return true; }
  const n = String(j.n || '').slice(0, 40) || 'Друг'; if (!confirm(`Почати зашифрований чат: «${n}»?\n\nПовідомлення йдуть через сервер ntfy.sh. Він бачить лише шифр і вашу IP-адресу.`)) return false;
  if (!chName()) return false; const c = {s: j.s, n, m: [], p: [], seen: []}; await chKey(c); CH.l.push(c); chSave(); chLive(); chPost(c, chMsg('h')).catch(() => {}); chShow(c); return true; }
window.chJoin = chJoin;
const chLink = c => SHARE_URL + '#c=' + chCode(c);
function chQr(el, text){ const go = () => { const q = qrcode(0, 'M'); q.addData(text); q.make(); el.innerHTML = q.createSvgTag({cellSize: 4, margin: 8, scalable: true}); };
  if (window.qrcode) return go(); const s = document.createElement('script'); s.src = 'lib/qrcode.js'; s.onload = go; document.body.appendChild(s); }
function chPage(html){ let B = $('chatBox'); if (!B) { B = document.createElement('div'); B.id = 'chatBox'; document.body.appendChild(B); } B.style.display = 'flex'; document.body.classList.add('chOn'); B.innerHTML = html; return B; }
function chClose(){ if ($('chatBox')) $('chatBox').style.display = 'none'; document.body.classList.remove('chOn'); chCur = null; chDraw(); }
function chInvite(c){ chCur = null;
  chPage(`<div class="chH"><button class="btn alt" id="chX">←</button><b>Запросити друга</b></div><div class="chI"><div id="chQ"></div>
    <div>Друг сканує код камерою або відкриває посилання.</div><button class="btn" id="chS">📤 Надіслати посилання</button><button class="btn alt" id="chC">📋 Скопіювати (для програми на ПК)</button>
    <div class="note">🔒 У коді є ключ до чату. Показуйте його тільки цьому другу: хто має ключ, той читає переписку. Найнадійніше — дати відсканувати при зустрічі.<br><br>На кожного друга — свій код.</div></div>`);
  chQr($('chQ'), chLink(c)); $('chX').onclick = chClose;
  $('chS').onclick = () => shareText('💬 Запрошення в зашифрований чат Map Alert (лише для вас):\n' + chLink(c));
  $('chC').onclick = async () => { try { await navigator.clipboard.writeText(chLink(c)); $('chC').textContent = '✅ Скопійовано'; } catch(e) { prompt('Скопіюйте посилання', chLink(c)); } }; }
// the link was opened in the browser: the chat should live where the friend has the program
function chLanding(txt){ const j = chRead(txt); if (!j) return; const andr = /Android/i.test(navigator.userAgent), code = '#c=' + txt.match(/#c=([A-Za-z0-9_-]+)/)[1];
  if (NATIVE) return chJoin(code);
  chPage(`<div class="chH"><b>💬 Запрошення в чат: ${esc(String(j.n || 'друг').slice(0, 40))}</b></div><div class="chI"><div>Де ви користуєтесь Map Alert?</div>
    ${andr ? `<a class="btn" href="mapalert://chat${code}">📱 Відкрити в програмі для Android</a>` : ''}<button class="btn alt" id="chC2">💻 У програмі на ПК (скопіювати код)</button><div class="note">На ПК: значок Map Alert біля годинника → «Чат із друзями» → «Ввести код».<br><br>На iPhone чату поки немає: сервер не приймає повідомлень із веб-сторінок.</div><button class="btn alt" id="chX">Закрити</button></div>`);
  $('chatBox').style.zIndex = 4100; $('chX').onclick = chClose;   // above the start screen
  $('chC2').onclick = async () => { try { await navigator.clipboard.writeText(code); $('chC2').textContent = '✅ Скопійовано'; } catch(e) { prompt('Скопіюйте код', code); } }; }
function chHash(){ if (location.hash.startsWith('#c=')) { const h = location.hash; history.replaceState(null, '', location.pathname); setTimeout(() => chLanding(h), 600); } }

// ---------- screens ----------
let chCur = null;
const chT = t => { const d = new Date(t); return (Date.now() - t > 864e5 / 2 ? d.toLocaleDateString('uk-UA', {day: '2-digit', month: '2-digit'}) + ' ' : '') + d.toLocaleTimeString('uk-UA', {hour: '2-digit', minute: '2-digit'}); };
const chAgo = t => { const m = Math.round((Date.now() - t) / 60e3); return m < 1 ? 'щойно' : m < 60 ? m + ' хв тому' : m < 1440 ? Math.round(m / 60) + ' год тому' : Math.round(m / 1440) + ' дн тому'; };
function chState(c){   // what is known about the friend now: [text, colour]
  const l = c.m.filter(m => !m.sys), z = l[l.length - 1]; if (!(c.p || []).length) return ['⏳ ще не приєднався', '#ffb52e'];
  if (!z) return ['на звʼязку', '#7CFC9A']; const ask = [...l].reverse().find(m => m.me && m.x.startsWith('❓')), got = [...l].reverse().find(m => !m.me);
  if (ask && !(got && got.t > ask.t) && Date.now() - ask.t > 120e3) return [`⏳ не відповідає · запит ${chAgo(ask.t)}`, '#ffb52e'];
  if (!got) return ['на звʼязку', '#7CFC9A']; return [`${got.x.length > 34 ? got.x.slice(0, 33) + '…' : got.x} · ${chAgo(got.t)}`, got.x.startsWith('🚨') ? '#ff6b6b' : got.x.startsWith('✅') ? '#7CFC9A' : '#8fd3ff']; }
function chList(){ const E = $('chList'); if (!E) return;
  if (!CH_CAN) { E.innerHTML = '<div class="card"><h3>💬 Чат із друзями</h3><div class="note">Працює в програмі для Android і на ПК. У веб-версії (iPhone) його поки немає: сервер не приймає повідомлень із веб-сторінок. Напишіть друзям через месенджер — кнопки нижче.</div></div>'; return; }
  E.innerHTML = `<div class="card"><h3>💬 Чат із друзями ${CH.l.length ? `<span class="fr-st" style="background:${chOnline ? '#1f6b3a' : '#7c5a12'}">${chOnline ? 'звʼязок є' : 'зʼєднання…'}</span>` : ''}</h3>
    ${CH.l.map((c, i) => { const [s, col] = chState(c); return `<div class="chR" data-chat="${i}" style="border-color:${col}"><b>👤 ${esc(c.n)}${c.un ? ` <i>${c.un}</i>` : ''}</b><span style="color:${col}">${esc(s)}</span></div>`; }).join('')
      || '<div class="note">Повідомлення в реальному часі, зашифровані на вашому пристрої. Без реєстрації й номера телефону, місце не передається.</div>'}
    <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:8px">${CH.l.length ? '<button class="btn" data-all="✅ У мене все добре">✅ Все добре — усім</button><button class="btn" data-all="❓ Ти як?">❓ Ти як? — усім</button>' : ''}
      <button class="btn ${CH.l.length ? 'alt' : ''}" id="chN">➕ Запросити</button><button class="btn alt" id="chE">🔑 Ввести код</button></div>
    ${CH.l.length && !svcOn() ? '<div class="note">Повідомлення приходять, поки програма відкрита. Пропущені за останні 12 годин зʼявляться, коли відкриєте її.</div>' : ''}</div>`;
  E.querySelectorAll('[data-chat]').forEach(d => d.onclick = () => chShow(CH.l[d.dataset.chat]));
  E.querySelectorAll('[data-all]').forEach(b => b.onclick = () => { const l = CH.l.filter(c => (c.p || []).length); if (l.length && confirm(`Надіслати «${b.dataset.all}»: ${l.map(c => c.n).join(', ')}?`)) l.forEach(c => chSend(c, b.dataset.all)); });
  $('chN').onclick = chNew; $('chE').onclick = () => { const t = prompt('Вставте посилання або код від друга', ''); if (t) chJoin(t); }; }
function chShow(c){ chCur = c; c.un = 0;
  chPage(`<div class="chH"><button class="btn alt" id="chX">←</button><div style="flex:1;min-width:0"><b id="chTn"></b><small id="chSt"></small></div><button class="btn alt" id="chM">⋯</button></div>
    <div class="chL" id="chL"></div><div class="chQ">${CH_QUICK.map(q => `<button data-q="${q}">${q}</button>`).join('')}</div>
    <div class="chF"><input id="chT" maxlength="500" placeholder="Повідомлення…" autocomplete="off"><button class="btn" id="chG">➤</button></div>`);
  $('chX').onclick = chClose; const go = () => { const v = $('chT').value; $('chT').value = ''; chSend(c, v); }; $('chG').onclick = go; $('chT').onkeydown = e => { if (e.key === 'Enter') go(); };
  $('chatBox').querySelectorAll('[data-q]').forEach(b => b.onclick = () => { if (!b.dataset.q.startsWith('🚨') || confirm(`Надіслати «${b.dataset.q}»?`)) chSend(c, b.dataset.q); });
  $('chM').onclick = () => { const B = chPage(`<div class="chH"><button class="btn alt" id="chX">←</button><b>${esc(c.n)}</b></div><div class="chI">${(c.p || []).length ? '' : '<button class="btn" id="m0">📷 Показати код запрошення</button>'}<button class="btn alt" id="m1">✏ Імʼя</button><button class="btn alt" id="m2">🧹 Очистити переписку в мене</button><button class="btn" id="m3" style="background:#5a1f1f">🗑 Видалити чат</button>
      <div class="note">🔒 Шифрування AES-256, ключ є лише в тих, хто має код. Переписка зберігається на цьому пристрої ${CH_DAYS} днів. На сервері шифр лежить до 12 годин.</div></div>`);
    chCur = null; $('chX').onclick = () => chShow(c); if ($('m0')) $('m0').onclick = () => chInvite(c);
    $('m1').onclick = () => { const n = prompt('Імʼя друга', c.n); if (n && n.trim()) { c.n = n.trim().slice(0, 40); c.own = 1; chSave(); } chShow(c); };
    $('m2').onclick = () => { if (confirm('Стерти всі повідомлення цього чату на цьому пристрої?')) { c.m = []; chSave(); chShow(c); } };
    $('m3').onclick = () => { if (confirm(`Видалити чат «${c.n}» разом із ключем? Для нового чату треба нове запрошення.`)) { CH.l = CH.l.filter(q => q !== c); chSave(); chClose(); chLive(); } }; };
  chSave(); chDraw(true); }
window.chOpenUnread = async () => { await chPull().catch(() => {}); show('friendsView'); const l = CH.l.filter(c => c.un); if (l.length) chShow(l[l.length - 1]); };   // a tap on the notification
function chDraw(jump){ const nb = document.querySelector('nav [data-v="friendsView"]'), un = CH.l.reduce((a, c) => a + (c.un || 0), 0); if (nb) nb.classList.toggle('chU', un > 0);
  if ($('friendsView').classList.contains('on')) chList(); const c = chCur; if (!c || !$('chL')) return;
  $('chTn').textContent = '👤 ' + c.n; $('chSt').textContent = (chOnline ? '🔒 зашифровано' : '⚠ немає звʼязку, пробую ще') + (c.last ? ' · був на звʼязку ' + chAgo(c.last) : ' · ще не приєднався');
  const L = $('chL'), low = jump === true || L.scrollHeight - L.scrollTop - L.clientHeight < 60;
  L.innerHTML = c.m.map((m, i) => m.sys ? `<div class="chY">${esc(m.x)}</div>` : `<div class="chB ${m.me ? 'me' : ''} ${m.x.startsWith('🚨') ? 'sos' : ''}" ${m.st === -1 ? `data-re="${i}"` : ''}>${m.n ? `<b>${esc(m.n)}</b><br>` : ''}${esc(m.x)}<small>${chT(m.t)}${m.me ? [' ⚠ не надіслано, натисніть',' …',' ✓',' ✓✓'][m.st + 1] : ''}</small></div>`).join('') || '<div class="chY">Напишіть перше повідомлення</div>';
  L.querySelectorAll('[data-re]').forEach(d => d.onclick = () => chFail(c, c.m[d.dataset.re])); if (low) L.scrollTop = L.scrollHeight; }

document.head.insertAdjacentHTML('beforeend', `<style>#chatBox{position:fixed;inset:0;z-index:2500;background:#061a0d;color:#eafff0;display:none;flex-direction:column;padding:env(safe-area-inset-top) 0 env(safe-area-inset-bottom)}
.chH{display:flex;gap:10px;align-items:center;background:#0f2a18;padding:9px 10px;font-size:18px}.chH small{display:block;font-size:12px;color:#a9d8b6}.chL{flex:1;overflow-y:auto;padding:12px;display:flex;flex-direction:column;gap:8px}
.chB{background:#1c3a28;border-radius:14px;padding:8px 12px;font-size:16px;align-self:flex-start;max-width:80%;overflow-wrap:anywhere;white-space:pre-wrap}.chB.me{background:#1f7a3a;align-self:flex-end}.chB.sos{background:#b00020}.chB small{display:block;font-size:11px;color:#d5efdc;text-align:right;margin-top:2px}
.chY{align-self:center;color:#a9d8b6;font-size:13px;text-align:center;max-width:90%}.chQ{display:flex;gap:7px;flex-wrap:wrap;padding:8px 10px}.chQ button{background:#12324a;color:#fff;border:0;border-radius:18px;padding:9px 12px;font-size:14px;font-weight:600}
.chF{display:flex;gap:7px;padding:4px 10px 10px}.chF input{flex:1;min-width:0;padding:11px 14px;border-radius:20px;border:1px solid #2a5;background:#0b2414;color:#fff;font-size:16px}
.chI{flex:1;overflow-y:auto;display:flex;flex-direction:column;gap:11px;padding:16px;max-width:460px;width:100%;box-sizing:border-box;margin:0 auto;text-align:center;font-size:17px}.chI a.btn{text-decoration:none}#chQ svg{width:min(270px,70vw);height:auto;background:#fff;border-radius:12px;display:block;margin:0 auto}
.chR{border-left:5px solid;background:#0f2a18;border-radius:9px;padding:9px 12px;margin-top:7px;cursor:pointer;color:#eafff0}.chR b{display:block}.chR i{background:#d62828;border-radius:10px;padding:1px 8px;font-style:normal;font-size:12px}.chR span{font-size:14px}body.chOn #zoneLive{bottom:auto;top:calc(env(safe-area-inset-top) + 60px)}nav .chU b::after{content:'●';color:#ff4d4d;font-size:11px;vertical-align:top}</style>`);
(async () => { if (!(window.crypto && crypto.subtle)) return; if (!CH_CAN) { chHash(); addEventListener('hashchange', chHash); return; }
  setInterval(() => { if (!document.hidden) chPull().catch(() => {}); }, 5000);   // also what the background service has received for (const c of CH.l) await chKey(c); if (CH.l.length) chSave(); await chPull().catch(() => {}); chDraw(); chLive(); chHash(); addEventListener('hashchange', chHash);
  setInterval(() => { if ($('friendsView').classList.contains('on') || chCur) chDraw(); }, 30e3);
  document.addEventListener('visibilitychange', () => { if (document.hidden) return; chPull().catch(() => {}); if (chCur && chCur.un) { chCur.un = 0; chSave(); } if (!chOnline && CH.l.length) chLive(); chDraw(); }); })();
