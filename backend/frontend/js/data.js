/* Shared helpers: API calls to the Flask backend, login screen and app shell. */
const DEPTS = ['Engineering', 'Design', 'Sales', 'Support', 'HR', 'Finance'];
const COLORS = ['#8a4b1e', '#4f8a7b', '#b5472a', '#d89614', '#6b5b95', '#3f7d9a', '#7a8b3c', '#78604a'];

const ICONS = {
  dash: '<rect x="3" y="3" width="7" height="9"/><rect x="14" y="3" width="7" height="5"/><rect x="14" y="12" width="7" height="9"/><rect x="3" y="16" width="7" height="5"/>',
  users: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8"/>',
  live: '<circle cx="12" cy="12" r="3"/><path d="M5.6 18.4a9 9 0 0 1 0-12.8M18.4 5.6a9 9 0 0 1 0 12.8"/>',
  cal: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
  report: '<path d="M3 3v18h18"/><path d="M7 15l4-4 3 3 5-6"/>',
  mega: '<path d="M3 11v2a1 1 0 0 0 1 1h3l7 4V6L7 10H4a1 1 0 0 0-1 1z"/><path d="M18 8a5 5 0 0 1 0 8"/>',
  task: '<path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  user: '<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
  out: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>',
  menu: '<path d="M3 6h18M3 12h18M3 18h18"/>',
  moon: '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>',
  bell: '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0"/>',
  plus: '<path d="M12 5v14M5 12h14"/>', down: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/>',
  smile: '<circle cx="12" cy="12" r="10"/><path d="M8 14s1.5 2 4 2 4-2 4-2M9 9h.01M15 9h.01"/>',
  chat: '<path d="M21 11.5a8.4 8.4 0 0 1-9 8.4 8.5 8.5 0 0 1-3.8-.9L3 21l1.9-5.2A8.4 8.4 0 1 1 21 11.5z"/>',
  mail: '<path d="M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z"/><path d="M22 6l-10 7L2 6"/>',
  play: '<path d="M5 3l14 9-14 9z"/>', stop: '<rect x="5" y="5" width="14" height="14" rx="1"/>',
};
const icon = (n) => `<svg class="i" viewBox="0 0 24 24">${ICONS[n]}</svg>`;

const today = () => new Date().toISOString().slice(0, 10);
const addDays = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };

/* ---------- talking to the Flask backend ---------- */
let DB = { employees: [], leaves: [], tasks: [], announcements: [], messages: [], clock: { inAt: null, loc: 'Office', log: [] }, trend: [], me: {} };
const Store = { get: () => DB }; // views read the data that was last loaded from the server

/* Each browser tab keeps its own sign-in token, so two tabs can be two different people */
const SITE = location.pathname.includes('admin') ? 'admin' : 'employee', TOKEN_KEY = 'tracker_token_' + SITE;
async function api(method, url, body) {
  const headers = { 'Content-Type': 'application/json', 'X-Role': SITE }, tok = sessionStorage.getItem(TOKEN_KEY); if (tok) headers.Authorization = 'Bearer ' + tok;
  const res = await fetch(url, { method, headers, body: body ? JSON.stringify(body) : undefined });
  let data = {}; try { data = await res.json(); } catch { /* empty body */ }
  if (res.status === 401 && url !== '/api/login') { sessionStorage.removeItem(TOKEN_KEY); location.reload(); throw new Error('Session expired'); }
  if (!res.ok) throw new Error(data.error || 'Something went wrong');
  return data;
}
async function load() { DB = await api('GET', '/api/bootstrap'); }
/* Send a change to the server, reload the data, then show a message. Returns the server reply, or null if it failed. */
async function act(method, url, body, okMsg) {
  try { const r = await api(method, url, body); await load(); onSelfChange(); if (okMsg) toast(okMsg); return r; }
  catch (e) { toast(e.message); return null; }
}

/* ---------- helpers ---------- */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const initials = (n) => n.split(' ').map((x) => x[0]).join('').slice(0, 2).toUpperCase();
const avatarColor = (e) => /^#(2f4ac0|0f766e|7c3aed|b45309|be123c|0369a1|4d7c0f|475569)$/i.test(e.color || '') ? COLORS[[...e.name].reduce((a, ch) => a + ch.charCodeAt(0), 0) % COLORS.length] : e.color;
const avatar = (e, c = '') => `<div class="avatar ${c}" style="background:${avatarColor(e)}">${initials(e.name)}</div>`;
const pill = (t, label) => `<span class="pill ${t}">${label || t[0].toUpperCase() + t.slice(1)}</span>`;
const STATUS_LABEL = { in: 'In office', remote: 'Remote', leave: 'On leave', out: 'Not checked in' };
const fmtDate = (d) => new Date(d).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
const pad = (n) => String(n).padStart(2, '0');
const hms = (ms) => { const s = Math.max(0, Math.floor(ms / 1000)); return `${pad(Math.floor(s / 3600))}:${pad(Math.floor(s % 3600 / 60))}:${pad(s % 60)}`; };
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const days = (a, b) => Math.round((new Date(b) - new Date(a)) / 864e5) + 1;
const LATE_AFTER = '09:15';

function stack(id) { let c = document.getElementById(id); if (!c) { c = document.createElement('div'); c.id = id; c.className = id; document.body.appendChild(c); } return c; }
function toast(msg) { const t = document.createElement('div'); t.className = 'toast'; t.textContent = msg; stack('toasts').appendChild(t); setTimeout(() => t.remove(), 3200); }
/* Alert card in the top-right corner: used when something happens on the site (new request, check-in, message...) */
function notify(title, sub, onClick) {
  const n = document.createElement('div'); n.className = 'alertcard'; n.innerHTML = `<div class="adot">${icon('bell')}</div><div class="grow"><b>${esc(title)}</b>${sub ? `<div class="small muted">${esc(sub)}</div>` : ''}</div><button class="aclose2" title="Dismiss">&times;</button>`;
  n.onclick = (e) => { n.remove(); if (!e.target.closest('.aclose2') && onClick) onClick(); }; stack('alerts').appendChild(n); setTimeout(() => n.remove(), 8000);
}
/* A saved list of "what happened" events for the bell (kept in this browser) */
const Activity = {
  key: () => 'tracker_activity_' + SITE + '_' + ((DB.me && DB.me.empId) || 'admin'),
  list() { try { return JSON.parse(localStorage.getItem(Activity.key()) || '[]'); } catch { return []; } },
  add(text, sub, view) { const l = Activity.list(); l.unshift({ text, sub: sub || '', view, at: Date.now(), seen: false }); localStorage.setItem(Activity.key(), JSON.stringify(l.slice(0, 30))); },
  markSeen() { localStorage.setItem(Activity.key(), JSON.stringify(Activity.list().map((x) => ({ ...x, seen: true })))); },
};
let onSelfChange = () => {}; /* the page sets this: called after YOUR own change so it is not announced as news */
function modal(html, onMount) {
  const m = document.createElement('div'); m.className = 'modal'; m.innerHTML = `<div class="card">${html}</div>`;
  m.addEventListener('click', (e) => { if (e.target === m) m.remove(); }); document.body.appendChild(m); onMount && onMount(m); return m;
}
function theme(toggle) {
  let t = localStorage.getItem('et_theme') || 'light'; if (toggle) t = t === 'light' ? 'dark' : 'light';
  localStorage.setItem('et_theme', t); document.documentElement.dataset.theme = t;
}
theme();
/* Excel (.xlsx) export, built in the browser with no library. rows = array of arrays; first row is the header. */
function exportExcel(filename, sheet, rows) {
  const enc = new TextEncoder(), X = (v) => String(v).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '');
  const col = (i) => { let n = '', k = i + 1; while (k) { n = String.fromCharCode(65 + (k - 1) % 26) + n; k = Math.floor((k - 1) / 26); } return n; };
  const widths = rows[0].map((_, c) => Math.min(40, Math.max(10, ...rows.map((r) => String(r[c] ?? '').length + 2))));
  const sheetXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>
    <cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData>${rows.map((r, ri) => `<row r="${ri + 1}">${r.map((v, ci) => {
      const ref = col(ci) + (ri + 1), st = ri === 0 ? ' s="1"' : '';
      return typeof v === 'number' && isFinite(v) ? `<c r="${ref}"${st}><v>${v}</v></c>` : `<c r="${ref}"${st} t="inlineStr"><is><t>${X(v ?? '')}</t></is></c>`; }).join('')}</row>`).join('')}</sheetData>
    <autoFilter ref="A1:${col(rows[0].length - 1)}${rows.length}"/></worksheet>`;
  const files = {
    '[Content_Types].xml': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>',
    '_rels/.rels': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
    'xl/workbook.xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${X(sheet).slice(0, 31)}" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>',
    'xl/styles.xml': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF2F4AC0"/></patternFill></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>',
    'xl/worksheets/sheet1.xml': sheetXml,
  };
  /* minimal ZIP (stored, no compression) */
  const T = new Uint32Array(256).map((_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
  const crc = (b) => { let c = ~0; for (const x of b) c = T[(c ^ x) & 255] ^ (c >>> 8); return ~c >>> 0; };
  const u16 = (n) => [n & 255, (n >> 8) & 255], u32 = (n) => [n & 255, (n >> 8) & 255, (n >> 16) & 255, (n >>> 24) & 255];
  const parts = [], central = []; let off = 0;
  for (const [name, text] of Object.entries(files)) {
    const nb = enc.encode(name), d = enc.encode(text), c = crc(d);
    const lh = new Uint8Array([0x50, 0x4b, 3, 4, ...u16(20), ...u16(0x800), ...u16(0), ...u16(0), ...u16(0x21), ...u32(c), ...u32(d.length), ...u32(d.length), ...u16(nb.length), ...u16(0), ...nb]);
    central.push(new Uint8Array([0x50, 0x4b, 1, 2, ...u16(20), ...u16(20), ...u16(0x800), ...u16(0), ...u16(0), ...u16(0x21), ...u32(c), ...u32(d.length), ...u32(d.length), ...u16(nb.length), ...u16(0), ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(off), ...nb]));
    parts.push(lh, d); off += lh.length + d.length;
  }
  const cs = central.reduce((a, b) => a + b.length, 0);
  parts.push(...central, new Uint8Array([0x50, 0x4b, 5, 6, 0, 0, 0, 0, ...u16(central.length), ...u16(central.length), ...u32(cs), ...u32(off), 0, 0]));
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(parts, { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })); a.download = filename; a.click();
}

/* Sign-in screen for a role. Calls start() once signed in. */
async function auth(role, { title, hint, demo, signup }, start) {
  if (location.protocol === 'file:') {
    document.body.innerHTML = '<div class="login"><div class="box"><h1>Start the backend first</h1><p class="muted" style="margin-top:8px">Open a terminal in the <b>backend</b> folder, run <b>python app.py</b>, then open <b>http://localhost:5000</b> in your browser.</p></div></div>';
    return;
  }
  let me = { role: null };
  try { me = await api('GET', '/api/me'); } catch { /* not signed in */ }
  if (me.role === role) { await load(); return start(); }
  let info = { codeRequired: false, departments: DEPTS };
  if (signup) { try { info = await api('GET', '/api/signup-info'); } catch { /* use defaults */ } }
  const brand = `<div class="brand"><div class="logo">${icon('users')}</div><div>TrackIt<small>HR &amp; Attendance</small></div></div>`;
  const signIn = () => {
    document.body.innerHTML = `<div class="login"><div class="box">${brand}
    <h1>${title}</h1><p class="muted" style="margin:4px 0 20px">${hint}</p>
    <form id="lf"><div class="field"><label>Email</label><input id="le" type="email" required autocomplete="username"></div>
    <div class="field"><label>Password</label><input id="lp" type="password" required autocomplete="current-password"></div>
    <label class="small muted" style="display:flex;gap:6px;align-items:center;margin:-4px 0 10px"><input type="checkbox" id="sp"> Show password</label>
    <p class="small" id="lerr" style="color:var(--bad);min-height:18px"></p><button class="btn" style="width:100%;justify-content:center;padding:10px">Sign in</button></form>
    ${signup ? '<p class="small" style="margin-top:16px;text-align:center">New here? <a href="#" id="tosu" style="color:var(--brand);font-weight:600">Create your account</a></p>' : ''}
    <p class="small muted" style="margin-top:12px">Demo login: ${demo}</p></div></div>`;
    $('#sp').onchange = (e) => { $('#lp').type = e.target.checked ? 'text' : 'password'; };
    $('#lf').onsubmit = async (e) => { e.preventDefault();
      try { const r = await api('POST', '/api/login', { role, email: $('#le').value, password: $('#lp').value }); sessionStorage.setItem(TOKEN_KEY, r.token); await load(); start(); }
      catch (err) { $('#lerr').textContent = err.message; } };
    if (signup) $('#tosu').onclick = (e) => { e.preventDefault(); signUp(); };
  };
  const signUp = () => {
    document.body.innerHTML = `<div class="login"><div class="box" style="max-width:440px">${brand}
    <h1>Create your account</h1><p class="muted" style="margin:4px 0 18px">Your manager will see you in the Employees list.</p>
    <form id="sf"><div class="field"><label>Full name</label><input id="sn" required maxlength="60" autocomplete="name"></div>
    <div class="field"><label>Work email</label><input id="se" type="email" required autocomplete="username"></div>
    <div class="grid g2" style="gap:0 12px"><div class="field"><label>Job title</label><input id="sr" required maxlength="60" placeholder="e.g. QA Engineer"></div>
    <div class="field"><label>Department</label><select id="sd">${(info.departments || DEPTS).map((d) => `<option>${d}</option>`).join('')}</select></div></div>
    <div class="grid g2" style="gap:0 12px"><div class="field"><label>Password</label><input id="s1" type="password" required minlength="6" autocomplete="new-password"></div>
    <div class="field"><label>Confirm password</label><input id="s2" type="password" required minlength="6" autocomplete="new-password"></div></div>
    ${info.codeRequired ? '<div class="field"><label>Access code (ask your manager)</label><input id="sc" required></div>' : ''}
    <p class="small" id="serr" style="color:var(--bad);min-height:18px"></p><button class="btn" style="width:100%;justify-content:center;padding:10px">Create account</button></form>
    <p class="small" style="margin-top:16px;text-align:center">Already have an account? <a href="#" id="tosi" style="color:var(--brand);font-weight:600">Sign in</a></p></div></div>`;
    $('#tosi').onclick = (e) => { e.preventDefault(); signIn(); };
    $('#sf').onsubmit = async (e) => { e.preventDefault();
      if ($('#s1').value !== $('#s2').value) return ($('#serr').textContent = 'The two passwords do not match.');
      try { const r = await api('POST', '/api/signup', { name: $('#sn').value, email: $('#se').value, role: $('#sr').value, dept: $('#sd').value, password: $('#s1').value, code: $('#sc') ? $('#sc').value : '' });
        sessionStorage.setItem(TOKEN_KEY, r.token); await load(); start(); setTimeout(() => toast('Welcome! Your account has been created.'), 400); }
      catch (err) { $('#serr').textContent = err.message; } };
  };
  signIn();
}

/* Shell: sidebar + topbar. items: [id, icon, label] */
function shell({ role, title, items, user, userLabel, onNav, autoRefresh = [], onRefresh = () => {} }) {
  document.body.innerHTML = `
  <div class="app"><aside class="side" id="side"><div class="brand"><div class="logo">${icon('users')}</div><div>TrackIt<small>HR &amp; Attendance</small></div></div>
    <div class="navlbl">MAIN NAVIGATION</div><nav class="nav">${items.map((i) => `<button data-v="${i[0]}">${icon(i[1])}<span>${i[2]}</span><span class="count" id="b-${i[0]}" style="display:none"></span></button>`).join('')}</nav>
    <div class="me">${avatar(user, 'sm')}<div class="who"><b>${esc(user.name)}</b><span class="small muted">${userLabel}</span></div><button class="out" id="logout" title="Sign out">${icon('out')}</button></div></aside>
  <div class="scrim" id="scrim"></div>
  <div class="main"><header class="top"><button class="iconbtn menu-btn" id="menu">${icon('menu')}</button><span class="title" id="ptitle">${title}</span>
    <div class="search"><input id="gsearch" placeholder="Search employees, leaves, attendance…"></div><span class="sp"></span>
    <button class="iconbtn" id="theme" title="Dark mode">${icon('moon')}</button><button class="iconbtn" id="bell" title="Notifications" style="position:relative">${icon('bell')}<span class="bdot" id="bdot" style="display:none"></span></button>
    <div class="userbox">${avatar(user, 'sm')}<div class="name"><b style="display:block;line-height:1.1">${esc(user.name)}</b><span class="small muted">${userLabel}</span></div></div></header>
  <main class="content" id="view"></main></div></div>`;
  const close = () => { $('#side').classList.remove('open'); $('#scrim').classList.remove('show'); };
  const go = (v, skipLoad) => { $$('.nav button[data-v]').forEach((b) => b.classList.toggle('active', b.dataset.v === v));
    $('#ptitle').textContent = items.find((i) => i[0] === v)[2]; close(); location.hash = v; window.scrollTo(0, 0);
    /* always show fresh data (e.g. something the admin just pinned) */
    const enter = () => { const vw = $('#view'); vw.classList.remove('enter'); void vw.offsetWidth; vw.classList.add('enter'); }; /* page animation only when you navigate */
    if (skipLoad) { onRefresh(); enter(); onNav(v); } else load().catch(() => {}).then(() => { onRefresh(); if (location.hash.slice(1) === v) { enter(); onNav(v); } }); };
  $$('.nav button[data-v]').forEach((b) => (b.onclick = () => go(b.dataset.v)));
  /* logo -> home page; your name / photo (top right or bottom of the menu) -> your profile */
  $('.brand', $('#side')).onclick = () => go(items[0][0]);
  $('.userbox').onclick = () => go('me'); $('.side .me .who').onclick = () => go('me'); $('.side .me .avatar').onclick = () => go('me');
  $('#menu').onclick = () => { $('#side').classList.add('open'); $('#scrim').classList.add('show'); }; $('#scrim').onclick = close;
  $('#theme').onclick = () => { theme(true); window.dispatchEvent(new Event('themechange')); };
  $('#logout').onclick = async () => { await api('POST', '/api/logout'); sessionStorage.removeItem(TOKEN_KEY); location.reload(); };
  /* keep the dashboard up to date: refresh when you return to the tab, and every 20 seconds */
  const tick = async () => { const v = location.hash.slice(1);
    if (document.hidden) return;
    try { await load(); onRefresh(); if (autoRefresh.includes(v) && !$('.modal') && location.hash.slice(1) === v) onNav(v); } catch { /* ignore, try again later */ } };
  setInterval(tick, 20000); document.addEventListener('visibilitychange', () => { if (!document.hidden) tick(); });
  return go;
}

/* Notification dropdown under the bell. getItems() -> [{title, sub, go}] ; also keeps the red count on the bell up to date */
function bellSetup(getItems, onOpen) {
  const badge = () => { const n = getItems().filter((x) => !x.old).length, d = $('#bdot'); if (d) { d.textContent = n; d.style.display = n ? '' : 'none'; } };
  const close = () => $('#notif') && $('#notif').remove();
  $('#bell').onclick = (e) => { e.stopPropagation(); if ($('#notif')) return close(); const items = getItems();
    const p = document.createElement('div'); p.id = 'notif'; p.className = 'notif';
    p.innerHTML = '<h3>Notifications</h3>' + (items.map((n, i) => `<button data-i="${i}"><b>${esc(n.title)}</b><span class="small muted">${esc(n.sub || '')}</span></button>`).join('') || '<div class="empty">You are all caught up.</div>');
    document.body.appendChild(p); if (onOpen) { onOpen(); badge(); } $$('button[data-i]', p).forEach((b) => (b.onclick = () => { close(); items[b.dataset.i].go(); })); };
  document.addEventListener('click', (e) => { if (!e.target.closest('#notif')) close(); });
  return badge;
}

/* Search box in the top bar: shows matching results in a list while you type. getResults(q) -> [{type, title, sub, go}] */
function searchSetup(getResults) {
  const inp = $('#gsearch'), wrap = inp.parentElement; let box = null, idx = -1, items = [];
  const close = () => { if (box) box.remove(); box = null; idx = -1; };
  const pick = (i) => { const r = items[i]; if (!r) return; close(); inp.value = ''; inp.blur(); r.go(); };
  const mark = () => $$('button', box).forEach((b, i) => b.classList.toggle('on', i === idx));
  const render = () => { const q = inp.value.trim().toLowerCase(); if (!q) return close(); items = getResults(q).slice(0, 12);
    if (!box) { box = document.createElement('div'); box.className = 'sresults'; wrap.appendChild(box); }
    box.innerHTML = items.length ? items.map((r, i) => `<button data-i="${i}"><span class="stype">${esc(r.type)}</span><span class="grow"><b>${esc(r.title)}</b><span class="small muted">${esc(r.sub || '')}</span></span></button>`).join('')
      : `<div class="empty">No results for "${esc(inp.value.trim())}"</div>`;
    $$('button', box).forEach((b) => (b.onclick = () => pick(+b.dataset.i))); };
  inp.addEventListener('input', () => { idx = -1; render(); });
  inp.addEventListener('focus', render);
  inp.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { close(); inp.blur(); }
    else if (e.key === 'ArrowDown' && box) { e.preventDefault(); idx = Math.min(items.length - 1, idx + 1); mark(); }
    else if (e.key === 'ArrowUp' && box) { e.preventDefault(); idx = Math.max(0, idx - 1); mark(); }
    else if (e.key === 'Enter' && items.length) pick(idx < 0 ? 0 : idx); });
  document.addEventListener('click', (e) => { if (!e.target.closest('.search')) close(); });
}

/* Change-password card */
function pwCard() {
  return `<div class="card"><div class="hd"><h2>Security</h2></div><div class="grid g2" style="gap:0 14px">
    <div class="field"><label>Current password</label><input id="pw0" type="password" autocomplete="current-password"></div><div></div>
    <div class="field"><label>New password</label><input id="pw1" type="password" autocomplete="new-password"></div>
    <div class="field"><label>Confirm new password</label><input id="pw2" type="password" autocomplete="new-password"></div></div>
    <div style="text-align:right"><button class="btn" id="pwsv">Update password</button></div></div>`;
}
function pwBind() {
  $('#pwsv').onclick = async () => {
    if ($('#pw1').value !== $('#pw2').value) return toast('Passwords do not match');
    if (await act('POST', '/api/password', { current: $('#pw0').value, new: $('#pw1').value }, 'Password updated')) ['pw0', 'pw1', 'pw2'].forEach((i) => ($('#' + i).value = ''));
  };
}

/* Ripple effect on buttons (a soft circle spreads from where you click) */
document.addEventListener('pointerdown', (e) => {
  const b = e.target.closest('.btn,.chip,.seg button,.nav button,.achip-row button,.achips button,.convo'); if (!b || b.disabled) return;
  const r = b.getBoundingClientRect(), size = Math.max(r.width, r.height) * 2, d = document.createElement('span');
  d.className = 'rip'; d.style.cssText = `width:${size}px;height:${size}px;left:${e.clientX - r.left - size / 2}px;top:${e.clientY - r.top - size / 2}px`;
  b.appendChild(d); d.addEventListener('animationend', () => d.remove());
});

/* Signature button effect for EVERY button: a jelly squash-and-bounce plus a small burst of sparks and a ring where you click */
document.addEventListener('pointerdown', (e) => {
  const b = e.target.closest('button'); if (!b || b.disabled || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  b.classList.remove('jelly'); void b.offsetWidth; b.classList.add('jelly'); setTimeout(() => b.classList.remove('jelly'), 560);
  const c = document.createElement('div'); c.className = 'burst'; c.style.left = e.clientX + 'px'; c.style.top = e.clientY + 'px';
  for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2 + Math.random() * 0.5, d = 24 + Math.random() * 16, p = document.createElement('i');
    p.style.setProperty('--x', Math.cos(a) * d + 'px'); p.style.setProperty('--y', Math.sin(a) * d + 'px'); p.style.background = i % 2 ? '#d89614' : '#8a4b1e'; c.appendChild(p); }
  document.body.appendChild(c); setTimeout(() => c.remove(), 700);
});
