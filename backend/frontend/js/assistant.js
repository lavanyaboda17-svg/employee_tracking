/* HR Assistant: a chat helper for the admin site.
   It answers questions from the live data already loaded in the page (no external service, nothing leaves your computer).
   startAssistant({ S, go, after }) is called once from admin.js. */
function startAssistant({ S, go, after }) {
  const isPresent = (e) => e.status === 'in' || e.status === 'remote';
  const lc = (t) => t.toLowerCase();
  const has = (q, ...w) => w.some((x) => q.includes(x));
  const person = (e, right = '') => `<div class="arow">${avatar(e, 'sm')}<div class="grow"><b>${esc(e.name)}</b><div class="small muted">${esc(e.role)} · ${esc(e.dept)}</div></div><span class="small">${right}</span></div>`;
  const people = (list, right) => (list.length ? list.map((e) => person(e, right ? right(e) : '')).join('') : '<span class="muted">Nobody.</span>');
  const link = (view, label) => `<button class="alink" data-go="${view}">${label} &rarr;</button>`;
  const nameOf = (id) => (S().employees.find((e) => e.id === id) || { name: 'Unknown' }).name;

  const HELP = `<b>Ask me</b><ul><li>"Who is absent today?"</li><li>"Who came late?"</li><li>"What is Priya working on?"</li></ul><b>Or tell me to do something</b><ul><li>"Add employee"</li><li>"Remove Priya"</li><li>"Assign a ticket"</li><li>"Approve Priya's leave"</li><li>"Post an announcement"</li><li>"Message Priya"</li></ul>`;

  const pendingCards = (p) => p.map((l) => `<div class="acard"><b>${esc(nameOf(l.empId))}</b> &middot; ${l.type}<div class="small muted">${fmtDate(l.from)} to ${fmtDate(l.to)} (${days(l.from, l.to)} day${days(l.from, l.to) > 1 ? 's' : ''})${l.reason ? ' &middot; ' + esc(l.reason) : ''}</div>
        <div class="aacts"><button class="btn sm" data-dec="approved" data-id="${l.id}">Approve</button><button class="btn ghost sm" data-dec="rejected" data-id="${l.id}">Reject</button></div></div>`).join('');

  /* ================= the "brain": answers any question about this website's data ================= */
  const QUOTA = { Annual: 18, Casual: 8, Sick: 10 };
  const iso = (d) => d.toLocaleDateString('en-CA');
  const COLN = { todo: 'To do', doing: 'In progress', done: 'Done' }, PRIN = { high: 'High', med: 'Medium', low: 'Low' };
  const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  const code = (t) => 'TKT-' + (1000 + t.id);
  let lastPerson = null;

  const lev = (a, b) => { const m = a.length, n = b.length, d = Array.from({ length: m + 1 }, (_, i) => [i, ...Array(n).fill(0)]); for (let j = 1; j <= n; j++) d[0][j] = j;
    for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); return d[m][n]; };
  const STOP = new Set(['the', 'and', 'for', 'who', 'what', 'when', 'how', 'are', 'was', 'has', 'his', 'her', 'did', 'does', 'show', 'tell', 'about', 'with', 'from', 'that', 'this', 'all', 'any', 'new', 'add', 'can', 'you', 'give', 'list', 'get', 'today', 'now', 'please', 'tomorrow', 'week', 'much', 'many', 'there', 'have', 'tell', 'write', 'poem', 'weather', 'joke']);

  function find(q) { // employees mentioned by full name, first/last name, id, email, or a close spelling
    const E = S().employees, words = q.split(/[^a-z0-9.@']+/).filter((w) => w.length > 2 && !STOP.has(w));
    const hit = E.filter((e) => q.includes(lc(e.name)) || q.includes(e.id.toLowerCase()) || q.includes(lc(e.email)) || lc(e.name).split(' ').some((p) => p.length > 2 && words.includes(p)));
    if (hit.length) return hit;
    return E.filter((e) => lc(e.name).split(' ').some((p) => p.length >= 4 && words.some((w) => w.length >= 4 && lev(p, w) <= (p.length >= 7 ? 2 : 1)))); // typos: "priyaa", "rahull"
  }
  const deptOf = (q) => DEPTS.find((d) => new RegExp('\\b' + lc(d) + '\\b').test(q)) || (/\beng(ineers?)?\b/.test(q) ? 'Engineering' : null);

  function dateRange(q) { // today / tomorrow / this week / next week / this month / "5 dec" -> {a, b, label}
    const t = new Date(); t.setHours(12, 0, 0, 0); const add = (n) => { const d = new Date(t); d.setDate(d.getDate() + n); return d; };
    const mon = add(-((t.getDay() + 6) % 7));
    if (/\btomorrow\b/.test(q)) return { a: iso(add(1)), b: iso(add(1)), label: 'tomorrow' };
    if (/\byesterday\b/.test(q)) return { a: iso(add(-1)), b: iso(add(-1)), label: 'yesterday' };
    if (/\bnext week\b/.test(q)) { const m = new Date(mon); m.setDate(m.getDate() + 7); const e = new Date(m); e.setDate(e.getDate() + 6); return { a: iso(m), b: iso(e), label: 'next week' }; }
    if (/\bthis week\b|\bweek\b/.test(q)) { const e = new Date(mon); e.setDate(e.getDate() + 6); return { a: iso(mon), b: iso(e), label: 'this week' }; }
    if (/\bthis month\b|\bmonth\b/.test(q)) return { a: iso(new Date(t.getFullYear(), t.getMonth(), 1)), b: iso(new Date(t.getFullYear(), t.getMonth() + 1, 0)), label: 'this month' };
    const dm = q.match(/\b(\d{1,2})(?:st|nd|rd|th)?\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b/);
    if (dm) { const d = new Date(t.getFullYear(), MONTHS.indexOf(dm[2]), +dm[1], 12); return { a: iso(d), b: iso(d), label: 'on ' + dm[1] + ' ' + dm[2] }; }
    if (/\btoday\b|\bnow\b/.test(q)) return { a: iso(t), b: iso(t), label: 'today' };
    return null;
  }
  const overlaps = (l, r) => l.from <= r.b && l.to >= r.a;
  const used = (empId, type) => S().leaves.filter((l) => l.empId === empId && l.type === type && l.status !== 'rejected').reduce((a, l) => a + days(l.from, l.to), 0);
  const tkRow = (t, showWho) => `<div class="arow"><div class="grow"><b>${code(t)}</b> ${esc(t.title)}<div class="small muted">${showWho ? esc(nameOf(t.empId)) + ' &middot; ' : ''}${t.due ? 'Due ' + fmtDate(t.due) : 'No due date'} &middot; ${PRIN[t.pri]} priority</div></div><span class="small">${COLN[t.col]}</span></div>`;
  const leaveRow = (l, who = true) => `<div class="arow"><div class="grow">${who ? '<b>' + esc(nameOf(l.empId)) + '</b> &middot; ' : ''}${l.type}<div class="small muted">${fmtDate(l.from)} to ${fmtDate(l.to)} (${days(l.from, l.to)}d)${l.reason ? ' &middot; ' + esc(l.reason) : ''}</div></div><span class="small">${l.status}</span></div>`;
  const stat = (label, n) => `<div class="astat"><b>${n}</b><span>${label}</span></div>`;

  /* "How do I...?" guide for the website */
  const GUIDE = [
    [['add employee', 'new employee', 'new joiner', 'onboard', 'hire'], 'To add someone: open <b>Employees</b> and click <b>Add employee</b>, or just tell me "add employee". Their email is made from the name and the first password is <b>welcome123</b>.', 'people'],
    [['remove employee', 'delete employee', 'offboard', 'resign', 'terminate'], 'Open <b>Employees</b> and click <b>Remove</b> next to the person, or tell me "remove &lt;name&gt;". This deletes their login, attendance, leave, tickets and messages.', 'people'],
    [['login', 'sign in', 'password', 'forgot', 'credential'], 'Employees sign in at <b>/employee.html</b> and admins at <b>/admin.html</b>. New employees start with password <b>welcome123</b> and can change it in <b>My profile &rarr; Security</b>. (A "reset password" button does not exist yet.)', 'me'],
    [['approve leave', 'reject leave', 'leave request', 'decide leave', 'leave approval'], 'Open <b>Leave requests</b>, click Review, add an optional comment and Approve or Reject. You can also tell me "approve Priya\'s leave" or use the bell.', 'leaves'],
    [['attendance', 'mark attendance', 'edit time', 'check in time', 'clock'], 'Open <b>Attendance</b>. Each row has a status dropdown and an <b>Edit time</b> button. <b>Mark all present</b> sets everyone for today.', 'live'],
    [['export', 'excel', 'download', 'xlsx'], 'Employees, Attendance, Leave requests, Tickets and Reports each have an <b>Export to Excel</b> button that downloads a .xlsx file.', 'reports'],
    [['announcement', 'pin', 'notice', 'broadcast'], 'Open <b>Announcements</b> to post, pin or delete. Pinned ones show at the top of every employee dashboard. You can also tell me "post an announcement".', 'news'],
    [['ticket', 'assign work', 'assign task', 'task'], 'Open <b>Tickets</b> and click <b>New ticket</b> to assign work. The employee sees it in My tasks and gets a notification. You can also tell me "assign a ticket".', 'tickets'],
    [['report', 'analytics', 'chart', 'trend'], 'Open <b>Reports</b> for attendance, hours and department charts. Each can be exported to Excel.', 'reports'],
    [['notification', 'bell', 'alert'], 'The <b>bell</b> shows pending leave requests and what employees did (check-ins, ticket moves). Alert cards pop up in the bottom-left corner when something happens.', null],
    [['search'], 'Use the search box at the top. It finds employees, tickets, leave requests and announcements as you type.', null],
    [['dark mode', 'theme', 'night'], 'Click the moon button in the top bar to switch between light and dark mode.', null],
    [['sign out', 'logout', 'log out'], 'Use the red button at the bottom of the left menu.', null],
    [['profile', 'my details', 'change name'], 'Open <b>My profile</b> to edit your name, title, phone and location, and to change your password.', 'me'],
    [['message', 'chat with', 'react', 'emoji'], 'Employees chat with each other from <b>Messages</b> or the Directory, with Teams-style reactions and an emoji picker. You can message any employee from the <b>Messages</b> page, or tell me: "message Priya saying the meeting is at 4".', null],
    [['history', 'clear chat', 'previous chat'], 'Click <b>History</b> at the top of this chat to see saved chats grouped by day. <b>+ New</b> starts a fresh chat.', null],
    [['late', 'overtime', 'quota', 'rule', 'policy', 'definition'], 'Rules used here: <b>late</b> = check-in after 09:15. <b>Overtime</b> = more than 40 hours in the last 7 days. Yearly leave quota: <b>Annual 18, Casual 8, Sick 10</b> days.', null],
    [['employee site', 'what can employees', 'employee dashboard'], 'Employees can clock in/out, manage tasks and tickets, request or cancel leave, see the timesheet, browse the Directory, message colleagues and edit their contact details.', null],
    [['database', 'backend', 'where is data', 'stored'], 'Everything is stored in your PostgreSQL database <b>employee_tracker</b> through the Flask backend. The chat history of this assistant is kept in your browser.', null],
  ];

  const SCOPE = 'I can only help with this TrackIt dashboard: employees, attendance, leave, tickets, announcements, reports, and how to use the website.<br><span class="small muted">Try: "who is on leave this week?", "Priya\'s leave balance", "overdue tickets", "how do I export to Excel?"</span>';

  function globalSearch(q) {
    const s = S(), out = [], words = q.split(/[^a-z0-9-]+/).filter((w) => w.length > 2 && !STOP.has(w)); if (!words.length) return out;
    const m = (...t) => words.every((w) => t.join(' ').toLowerCase().includes(w));
    s.employees.forEach((e) => { if (m(e.name, e.role, e.dept, e.email, e.id)) out.push(person(e, STATUS_LABEL[e.status])); });
    s.tasks.forEach((t) => { if (m(t.title, code(t))) out.push(tkRow(t, true)); });
    s.leaves.forEach((l) => { if (m(l.reason, l.type)) out.push(leaveRow(l)); });
    s.announcements.forEach((a) => { if (m(a.title, a.body)) out.push(`<div class="arow"><div class="grow"><b>${esc(a.title)}</b><div class="small muted">Announcement &middot; ${esc(a.body)}</div></div></div>`); });
    return out;
  }

  function answer(text) {
    const s = S(), E = s.employees, q = lc(text).replace(/[?!]+/g, ' ').replace(/\s+/g, ' ').trim(), r = dateRange(q), dept = deptOf(q);
    if (!q) return 'Type a question and I will look it up.';
    let who = find(q);
    if (!who.length && /\b(he|she|his|her|him|their|them|that person|same)\b/.test(q) && lastPerson) who = [lastPerson];
    if (who.length) lastPerson = who[0];
    const pending = s.leaves.filter((l) => l.status === 'pending');

    /* --- small talk about the assistant itself --- */
    if (/^(hi|hello|hey|good (morning|afternoon|evening)|namaste)\b/.test(q) && q.length < 30) return 'Hello! Ask me anything about your team, attendance, leave or tickets, or tell me to do something.' + HELP;
    if (/^(thanks|thank you|thx|ok thanks|great|cool|nice)\b/.test(q)) return 'You are welcome! Anything else?';
    if (/^(bye|goodbye|see you)\b/.test(q)) return 'Goodbye! I will be here when you need me.';
    if (/\b(who are you|your name|what are you|what can you do|help|capabilit|what do you know)\b/.test(q)) return 'I am the TrackIt HR assistant. I know everything on this dashboard and can act on it.' + HELP;
    if (/\b(what('?s| is) the (date|day)|today'?s date|what day)\b/.test(q)) return 'Today is <b>' + new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) + '</b>.';
    if (/\b(what time|current time)\b/.test(q)) return 'It is <b>' + new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) + '</b>.';

    /* --- how do I...? (website guide) --- */
    if (/\b(how (do|can|to|would)|where (do|can|is)|steps|guide|explain|what is the rule|where)\b/.test(q) || !who.length && /\b(what is|define|rules?)\b/.test(q)) {
      const g = GUIDE.find((x) => x[0].some((k) => q.includes(k))); if (g) return g[1] + (g[2] ? link(g[2], 'Open it') : ''); }

    /* --- one or more specific employees --- */
    if (who.length) {
      const e = who[0], ls = s.leaves.filter((l) => l.empId === e.id), tk = s.tasks.filter((t) => t.empId === e.id), say = [];
      const ask = (...w) => w.some((x) => q.includes(x));
      if (ask('email', 'mail id', 'mail')) say.push(`<b>${esc(e.name)}</b>'s email: ${esc(e.email)}`);
      if (ask('phone', 'number', 'call', 'mobile', 'contact')) say.push(`<b>${esc(e.name)}</b>'s phone: ${esc(e.phone) || 'not added'}${e.emName ? `<br>Emergency contact: ${esc(e.emName)} ${esc(e.emPhone || '')}` : ''}`);
      if (ask('address', 'live', 'lives', 'location')) say.push(`<b>${esc(e.name)}</b>'s address: ${esc(e.address) || 'not added'}`);
      if (ask('emergency')) say.push(`Emergency contact for <b>${esc(e.name)}</b>: ${e.emName ? esc(e.emName) + ' ' + esc(e.emPhone || '') : 'not added'}`);
      if (ask('department', 'dept', 'team')) say.push(`<b>${esc(e.name)}</b> is in <b>${esc(e.dept)}</b>.`);
      if (ask('job title', 'designation', 'role', 'position', 'works as', 'what does')) say.push(`<b>${esc(e.name)}</b> is a <b>${esc(e.role)}</b> in ${esc(e.dept)}.`);
      if (ask('join', 'joined', 'since', 'tenure', 'experience', 'how long')) { const y = (Date.now() - new Date(e.joined)) / 3.15576e10; say.push(`<b>${esc(e.name)}</b> joined on <b>${fmtDate(e.joined)} ${new Date(e.joined).getFullYear()}</b> (${y.toFixed(1)} years ago).`); }
      if (ask('performance', 'perf', 'rating', 'score', 'how good')) say.push(`<b>${esc(e.name)}</b>'s performance score is <b>${e.perf}%</b>.`);
      if (ask('hours', 'worked', 'working time')) say.push(`<b>${esc(e.name)}</b> worked <b>${e.hours ?? 0}h</b> in the last 7 days${e.hours > 40 ? ' (overtime)' : ''}.`);
      if (ask('balance', 'quota', 'remaining', 'left', 'how many leaves', 'leave days')) say.push(`<b>Leave balance for ${esc(e.name)}</b>:<dl class="adl">${Object.keys(QUOTA).map((t) => `<dt>${t}</dt><dd>${QUOTA[t] - used(e.id, t)} left of ${QUOTA[t]}</dd>`).join('')}</dl>`);
      else if (ask('leave', 'leaves', 'absent', 'vacation', 'sick')) say.push(`<b>${esc(e.name)}</b> has ${ls.length} leave request${ls.length === 1 ? '' : 's'}:${ls.map((l) => leaveRow(l, false)).join('') || '<br><span class="muted">None.</span>'}`);
      if (ask('ticket', 'task', 'working on', 'assigned', 'workload', 'doing')) { const o = tk.filter((t) => t.col !== 'done'); say.push(`<b>${esc(e.name)}</b> has ${o.length} open ticket${o.length === 1 ? '' : 's'} (${tk.length - o.length} done):${o.map((t) => tkRow(t)).join('') || '<br><span class="muted">Nothing open.</span>'}`); }
      if (ask('status', 'present', 'absent', 'in office', 'checked in', 'check in', 'clock', 'come', 'came', 'late', 'where is', 'today', 'here')) say.push(`<b>${esc(e.name)}</b> is <b>${STATUS_LABEL[e.status]}</b> today${e.checkIn ? `, checked in at <b>${e.checkIn}</b>${e.checkIn > LATE_AFTER ? ' (late)' : ''}` : ''}${e.checkOut ? `, left at ${e.checkOut}` : ''}.`);
      if (say.length) return say.join('<br><br>') + (who.length > 1 ? `<br><span class="small muted">(Matched ${who.length} people; showing ${esc(e.name)}. Use the full name for others.)</span>` : '');
      return who.slice(0, 3).map((x) => `${person(x, STATUS_LABEL[x.status])}<dl class="adl"><dt>Employee ID</dt><dd>${x.id}</dd><dt>Email</dt><dd>${esc(x.email)}</dd><dt>Phone</dt><dd>${esc(x.phone) || '-'}</dd><dt>Joined</dt><dd>${x.joined ? fmtDate(x.joined) + ' ' + new Date(x.joined).getFullYear() : '-'}</dd><dt>Today</dt><dd>${x.checkIn ? 'In at ' + x.checkIn : STATUS_LABEL[x.status]}</dd><dt>Hours (7 days)</dt><dd>${x.hours ?? 0}h</dd><dt>Performance</dt><dd>${x.perf}%</dd><dt>Leave requests</dt><dd>${s.leaves.filter((l) => l.empId === x.id).length}</dd><dt>Open tickets</dt><dd>${s.tasks.filter((t) => t.empId === x.id && t.col !== 'done').length}</dd></dl>`).join('<hr class="ahr">') + link('people', 'Open Employees');
    }

    /* --- rankings --- */
    if (/\b(top|best|highest)\b.*\b(perform|rating|score)|\bbest performer|\btop performer/.test(q)) { const l = [...E].sort((a, b) => b.perf - a.perf).slice(0, 3); return 'Top performers:' + people(l, (e) => e.perf + '%'); }
    if (/\b(lowest|worst|weakest|bottom)\b.*\b(perform|rating|score)|\bunderperform/.test(q)) { const l = [...E].sort((a, b) => a.perf - b.perf).slice(0, 3); return 'Lowest performance scores:' + people(l, (e) => e.perf + '%'); }
    if (/\baverage\b.*\b(perform|score)/.test(q)) return `Average performance score: <b>${Math.round(E.reduce((a, e) => a + e.perf, 0) / (E.length || 1))}%</b>.`;
    if (/\b(most|highest|longest|max)\b.*\bhours|\bworks? the most|\bworking the most/.test(q)) { const l = [...E].sort((a, b) => (b.hours || 0) - (a.hours || 0)).slice(0, 3); return 'Most hours in the last 7 days:' + people(l, (e) => (e.hours || 0) + 'h'); }
    if (/\b(newest|latest|most recent|recently)\b.*\b(join|employee|hire)|\bjoin(ed)?\b.*\b(recent|latest|last)|\bnew(est)? (joiner|hire)/.test(q)) { const l = [...E].sort((a, b) => b.joined.localeCompare(a.joined)).slice(0, 3); return 'Newest employees:' + people(l, (e) => fmtDate(e.joined) + ' ' + new Date(e.joined).getFullYear()); }
    if (/\b(oldest|longest serving|senior(most)?|first)\b.*\b(join|employee|staff)|\blongest.*company/.test(q)) { const l = [...E].sort((a, b) => a.joined.localeCompare(b.joined)).slice(0, 3); return 'Longest serving:' + people(l, (e) => fmtDate(e.joined) + ' ' + new Date(e.joined).getFullYear()); }
    if (/\b(earliest|first)\b.*\b(check|come|arriv|in)|\bcame (in )?first/.test(q)) { const l = E.filter((e) => e.checkIn).sort((a, b) => a.checkIn.localeCompare(b.checkIn)).slice(0, 3); return l.length ? 'Earliest check-ins today:' + people(l, (e) => e.checkIn) : 'Nobody has checked in yet today.'; }
    if (/\b(latest|last)\b.*\b(check|come|arriv)|\bcame last/.test(q)) { const l = E.filter((e) => e.checkIn).sort((a, b) => b.checkIn.localeCompare(a.checkIn)).slice(0, 3); return l.length ? 'Latest check-ins today:' + people(l, (e) => e.checkIn) : 'Nobody has checked in yet today.'; }
    if (/\b(largest|biggest|smallest)\b.*\b(dept|department|team)|\b(dept|department|team)\b.*\b(largest|biggest|smallest)/.test(q)) { const c = DEPTS.map((d) => [d, E.filter((e) => e.dept === d).length]).sort((a, b) => (/smallest/.test(q) ? a[1] - b[1] : b[1] - a[1])); return `${/smallest/.test(q) ? 'Smallest' : 'Largest'} department: <b>${c[0][0]}</b> (${c[0][1]} people).`; }

    /* --- leave questions --- */
    if (/\b(balance|quota|remaining|left)\b/.test(q) && /\bleave/.test(q)) return 'Leave balance (days left per type, this year):' + `<table class="atbl"><tr><th>Employee</th><th>Annual</th><th>Casual</th><th>Sick</th></tr>${(dept ? E.filter((e) => e.dept === dept) : E).map((e) => `<tr><td>${esc(e.name)}</td>${Object.keys(QUOTA).map((t) => `<td>${QUOTA[t] - used(e.id, t)}</td>`).join('')}</tr>`).join('')}</table>`;
    if (/\b(pending|awaiting|waiting|unapproved|open)\b.*\bleave|\bleave\b.*\b(pending|awaiting|waiting|request)|\bleave requests?\b/.test(q) && !r) return pending.length ? `${pending.length} leave request${pending.length > 1 ? 's' : ''} waiting:` + pendingCards(pending) : 'No leave requests are waiting. You are all caught up.';
    if (/\brejected\b/.test(q) && /\bleave/.test(q)) { const l = s.leaves.filter((x) => x.status === 'rejected'); return l.length ? `${l.length} rejected:` + l.map((x) => leaveRow(x)).join('') : 'No leave requests have been rejected.'; }
    if (/\bapproved\b/.test(q) && /\bleave/.test(q)) { const l = s.leaves.filter((x) => x.status === 'approved'); return l.length ? `${l.length} approved:` + l.map((x) => leaveRow(x)).join('') : 'No approved leave yet.'; }
    if (/\b(upcoming|future|planned|coming)\b.*\bleave|\bleave\b.*\b(upcoming|coming)/.test(q)) { const l = s.leaves.filter((x) => x.to >= iso(new Date()) && x.status !== 'rejected'); return l.length ? 'Upcoming leave:' + l.map((x) => leaveRow(x)).join('') : 'No upcoming leave.'; }
    if (/\b(sick|casual|annual)\b/.test(q) && /\bleave|\bwho\b/.test(q)) { const t = /sick/.test(q) ? 'Sick' : /casual/.test(q) ? 'Casual' : 'Annual', l = s.leaves.filter((x) => x.type === t && x.status !== 'rejected'); return `${l.length} ${t} leave record${l.length === 1 ? '' : 's'}:` + (l.map((x) => leaveRow(x)).join('') || '<br>None.'); }
    if (/\bleave|\boff\b|\bvacation|\bholiday/.test(q) && (r || /\bwho\b/.test(q))) {
      const rr = r || { a: iso(new Date()), b: iso(new Date()), label: 'today' }, l = s.leaves.filter((x) => x.status === 'approved' && overlaps(x, rr) && (!dept || E.find((e) => e.id === x.empId)?.dept === dept));
      const extra = rr.label === 'today' ? E.filter((e) => e.status === 'leave' && !l.some((x) => x.empId === e.id)).length : 0;
      return l.length ? `${l.length} on approved leave ${rr.label}${dept ? ' in ' + dept : ''}:` + l.map((x) => leaveRow(x)).join('') : `Nobody is on approved leave ${rr.label}${dept ? ' in ' + dept : ''}.${extra ? ` (${extra} marked "on leave" in attendance.)` : ''}`; }

    /* --- tickets --- */
    if (/\bticket|\btkt-?\d|\bworkload|\bbacklog|\bsprint/.test(q) || /\b(overdue|unassigned)\b/.test(q)) {
      const tm = q.match(/tkt-?(\d+)/); if (tm) { const t = s.tasks.find((x) => x.id === +tm[1] - 1000); return t ? tkRow(t, true) + link('tickets', 'Open Tickets') : 'I could not find that ticket.'; }
      let l = s.tasks, label = 'tickets';
      if (/\boverdue|\blate\b|\bmissed\b/.test(q)) { l = l.filter((t) => t.col !== 'done' && t.due && t.due < iso(new Date())); label = 'overdue tickets'; }
      else if (/\b(done|completed|finished|closed|resolved)\b/.test(q)) { l = l.filter((t) => t.col === 'done'); label = 'completed tickets'; }
      else if (/\b(in progress|doing|ongoing|working)\b/.test(q)) { l = l.filter((t) => t.col === 'doing'); label = 'tickets in progress'; }
      else if (/\b(to ?do|not started|new|backlog)\b/.test(q)) { l = l.filter((t) => t.col === 'todo'); label = 'tickets not started'; }
      else if (/\b(open|pending|active)\b/.test(q)) { l = l.filter((t) => t.col !== 'done'); label = 'open tickets'; }
      if (/\b(high|urgent|critical)\b/.test(q)) { l = l.filter((t) => t.pri === 'high'); label = 'high-priority ' + label; } else if (/\blow priority|\blow\b/.test(q)) l = l.filter((t) => t.pri === 'low');
      if (dept) l = l.filter((t) => E.find((e) => e.id === t.empId)?.dept === dept);
      if (/\bhow many|\bcount|\bnumber of/.test(q)) return `There ${l.length === 1 ? 'is' : 'are'} <b>${l.length}</b> ${label}${dept ? ' in ' + dept : ''}.` + link('tickets', 'Open Tickets');
      if (/\bworkload|\bwho has the most|\bbusiest|\bmost tickets/.test(q) || (!/\b(overdue|done|completed|progress|high|todo|to do)\b/.test(q) && l === s.tasks)) {
        const open = s.tasks.filter((t) => t.col !== 'done'), by = {}; open.forEach((t) => { by[t.empId] = (by[t.empId] || 0) + 1; }); const ids = Object.keys(by).sort((a, b) => by[b] - by[a]);
        return `${open.length} open ticket${open.length === 1 ? '' : 's'} (${s.tasks.length - open.length} done):` + (ids.map((id) => `<div class="arow"><div class="grow"><b>${esc(nameOf(id))}</b></div><span class="small">${by[id]} open</span></div>`).join('') || '<br>Nothing is open.') + link('tickets', 'Open Tickets'); }
      return l.length ? `${l.length} ${label}:` + l.slice(0, 12).map((t) => tkRow(t, true)).join('') + (l.length > 12 ? `<div class="small muted">and ${l.length - 12} more...</div>` : '') + link('tickets', 'Open Tickets') : `No ${label}.`;
    }

    /* --- announcements --- */
    if (/\b(announce|pinned|notice|news|circular)/.test(q)) { let a = s.announcements; if (/\bpinned\b/.test(q)) a = a.filter((x) => x.pinned); a = a.slice(0, 5);
      return a.length ? `${a.length} announcement${a.length > 1 ? 's' : ''}:` + a.map((x) => `<div class="acard">${x.pinned ? '<span class="small muted">Pinned &middot; </span>' : ''}<span class="small muted">${fmtDate(x.date)}</span><br><b>${esc(x.title)}</b><div class="small muted">${esc(x.body)}</div></div>`).join('') + link('news', 'Manage announcements') : 'No announcements yet.' + link('news', 'Post one'); }

    /* --- attendance: lists, counts, rates --- */
    const pool = dept ? E.filter((e) => e.dept === dept) : E, at = dept ? ` in ${dept}` : '';
    const lists = [
      [/\b(late|lateness|after 9)\b/, (e) => isPresent(e) && e.checkIn > LATE_AFTER, 'late arrivals', (e) => 'In at ' + e.checkIn],
      [/\b(absent|not checked|not in\b|missing|yet to|didn'?t come|did not come|not come|no show|not arrived|unmarked)\b/, (e) => e.status === 'out', 'not checked in yet', null],
      [/\b(on leave|leave today|off today|away)\b/, (e) => e.status === 'leave', 'on leave today', null],
      [/\b(remote|wfh|work(ing)? from home|home)\b/, (e) => e.status === 'remote', 'working remotely', (e) => 'In at ' + e.checkIn],
      [/\b(overtime|extra hours|overwork|over 40)\b/, (e) => e.hours > 40, 'over 40 hours this week', (e) => e.hours + 'h'],
      [/\b(clocked out|checked out|left|went home|gone home)\b/, (e) => e.checkOut, 'already clocked out today', (e) => 'Out ' + e.checkOut],
      [/\b(not clocked out|still working|still in|still here)\b/, (e) => isPresent(e) && !e.checkOut, 'still clocked in', (e) => 'In at ' + e.checkIn],
      [/\b(in (the )?office|on ?site|office today)\b/, (e) => e.status === 'in', 'in the office', (e) => 'In at ' + e.checkIn],
      [/\b(present|checked in|clocked in|came|here|attending|attendance today|working)\b/, isPresent, 'present', (e) => 'In at ' + e.checkIn],
    ];
    const hit = lists.find((x) => x[0].test(q));
    if (hit && (!r || r.label === 'today' || /\b(present|absent|late)\b/.test(q))) {
      const l = pool.filter(hit[1]);
      if (/\bhow many|\bcount|\bnumber of|\btotal\b/.test(q)) return `<b>${l.length}</b> of ${pool.length}${at} ${l.length === 1 ? 'is' : 'are'} ${hit[2]}.` + (l.length ? people(l, hit[3]) : '');
      return `${l.length} ${hit[2]}${at}:${people(l, hit[3])}`;
    }
    if (/\b(attendance|present)\b.*\b(rate|percent|average|%)|\battendance %|\bavg attendance/.test(q) || /\b(rate|percent)\b.*attendance/.test(q)) { const t = s.trend || [], p = Math.round(pool.filter(isPresent).length / (pool.length || 1) * 100);
      return `Today's attendance${at}: <b>${p}%</b> (${pool.filter(isPresent).length} of ${pool.length}).` + (t.length ? '<br>This week: ' + t.map((x) => `${x.label} <b>${x.pct}%</b>`).join(', ') : '') + link('reports', 'Open Reports'); }
    if (/\b(trend|this week'?s attendance|attendance (this|last) week|weekly attendance|history)\b/.test(q)) { const t = s.trend || []; return t.length ? 'Attendance this week:<ul>' + t.map((x) => `<li>${x.label}: <b>${x.pct}%</b></li>`).join('') + '</ul>' + link('reports', 'Open Reports') : 'No attendance history yet.'; }

    /* --- headcount, department, lists of people --- */
    if (/\bhow many\b.*\b(employee|people|staff|member|headcount)|\bheadcount|\btotal (employees|staff)|\bteam size|\bhow big/.test(q) && !dept) return `There are <b>${E.length}</b> employees across <b>${DEPTS.filter((d) => E.some((e) => e.dept === d)).length}</b> departments.<ul>` + DEPTS.map((d) => `<li>${d}: <b>${E.filter((e) => e.dept === d).length}</b></li>`).join('') + '</ul>';
    const roleHit0 = E.filter((e) => lc(e.role).split(/\s+/).some((w) => w.length > 3 && !STOP.has(w) && new RegExp('\b' + w + 's?\b').test(q)));
    if (roleHit0.length && /\b(who|which|find)\b/.test(q)) return `${roleHit0.length} matching "${esc(roleHit0[0].role)}":${people(roleHit0, (e) => e.dept)}`;
    if (dept) return `<b>${dept}</b> has ${pool.length} ${pool.length === 1 ? 'person' : 'people'}:${people(pool, (e) => STATUS_LABEL[e.status])}`;
    if (/\b(departments?|teams)\b/.test(q)) return 'Departments:<ul>' + DEPTS.map((d) => `<li>${d}: <b>${E.filter((e) => e.dept === d).length}</b></li>`).join('') + '</ul>';
    if (!dept && (/\bnames?\b/.test(q) || /\bwho works here|\bemployee list|\beveryone\b/.test(q) || (/\b(employees?|staff|people|members|team|workers)\b/.test(q) && /\b(all|every|list|show|give|display|who|tell|total)\b/.test(q)))) {
      const sorted = [...E].sort((a, b) => a.name.localeCompare(b.name));
      return `All <b>${E.length}</b> employee${E.length === 1 ? '' : 's'}:` + people(sorted, (e) => STATUS_LABEL[e.status]) + link('people', 'Open Employees'); }
    const roleHit = E.filter((e) => lc(e.role).split(/\s+/).some((w) => w.length > 3 && !STOP.has(w) && new RegExp('\\b' + w + 's?\\b').test(q)));
    if (roleHit.length && /\b(who|list|show|any|find|which)\b/.test(q)) return `${roleHit.length} matching "${esc(roleHit[0].role)}":${people(roleHit, (e) => e.dept)}`;

    /* --- overview --- */
    if (/\b(summary|overview|status|dashboard|snapshot|brief|report|how (is|are) (everything|things|the team)|what'?s happening|update)\b/.test(q) || /^today$/.test(q)) {
      const late = E.filter((e) => isPresent(e) && e.checkIn > LATE_AFTER).length, open = s.tasks.filter((t) => t.col !== 'done').length;
      return `<div class="astats">${stat('Present', E.filter(isPresent).length + '/' + E.length)}${stat('On leave', E.filter((e) => e.status === 'leave').length)}${stat('Not in', E.filter((e) => e.status === 'out').length)}${stat('Late', late)}${stat('Pending leave', pending.length)}${stat('Open tickets', open)}</div>` + link('home', 'Open Dashboard'); }

    /* --- how-to keywords without "how" --- */
    const g = GUIDE.find((x) => x[0].some((k) => q.includes(k))); if (g && q.split(' ').length <= 4) return g[1] + (g[2] ? link(g[2], 'Open it') : '');

    /* --- last resort: search all website data --- */
    const found = globalSearch(q);
    if (found.length) return `Here is what I found for "${esc(text.trim())}":` + found.slice(0, 8).join('') + (found.length > 8 ? `<div class="small muted">and ${found.length - 8} more. Try the search box at the top.</div>` : '');
    return 'Sorry, I could not find anything about that on this website.<br>' + SCOPE;
  }

  /* ================= doing things (step-by-step) ================= */
  const titleCase = (t) => t.trim().replace(/\s+/g, ' ').replace(/\b[a-z]/g, (c) => c.toUpperCase());
  const chips = (list) => `<div class="achip-row">${list.map((c) => `<button data-q="${esc(c)}">${esc(c)}</button>`).join('')}</div>`;
  const yes = (t) => /^\s*(y|yes|yeah|yep|ok|okay|sure|confirm|remove|delete|approve|go ahead|do it)\b/i.test(t);
  const no = (t) => /^\s*(n|no|nope|cancel|stop|dont|don't|never mind)\b/i.test(t);
  const pickEmp = (t) => { const f = find(lc(t)); return f.length ? f[0].id : null; };
  const CANCEL = Symbol('cancel');
  const done = (title, body) => `<span class="aok">Successfully ${title}</span>${body || ''}`;
  const call = async (method, url, body) => { try { const r = await api(method, url, body); await load(); onSelfChange(); after(); return { ok: true, r }; } catch (e) { return { ok: false, error: e.message }; } };
  const fail = (m) => `<span class="abad">Could not do that</span><br>${esc(m)}`;

  const SLOT = {
    name: { q: () => "What is the new employee's full name?", parse: (t) => (/^[A-Za-z][A-Za-z .'-]{1,40}$/.test(t.trim()) ? titleCase(t) : null), bad: 'Please type the name using letters only, for example "Rohan Mehta".' },
    title: { q: () => 'What is their job title?', parse: (t) => (t.trim().length > 1 && t.trim().length <= 60 ? t.trim() : null), bad: 'Please type a job title, for example "QA Engineer".' },
    dept: { q: () => 'Which department are they joining?', chips: DEPTS, parse: (t) => DEPTS.find((d) => lc(t).includes(lc(d))) || (t.trim().length >= 2 ? DEPTS.find((d) => lc(d).startsWith(lc(t.trim()))) : null) || null, bad: 'Please pick one of these departments.' },
    target: { q: () => 'Which employee? Type their name.', parse: pickEmp, bad: 'I could not find an employee with that name. Try the full name.' },
    sure: { q: (d) => `Remove <b>${esc(nameOf(d.target))}</b>? This also deletes their login, attendance, leave, tickets and messages. This cannot be undone.${chips(['Yes, remove', 'Cancel'])}`, parse: (t) => (yes(t) ? true : CANCEL), bad: '' },
    tt: { q: () => 'What is the ticket title?', parse: (t) => (t.trim().length > 1 && t.trim().length <= 120 ? t.trim() : null), bad: 'Please type a short ticket title.' },
    who: { q: () => 'Who should work on it? Type their name.', parse: pickEmp, bad: 'I could not find that employee. Type their name.' },
    pri: { q: () => 'What priority?' + chips(['High', 'Medium', 'Low']), parse: (t) => (/high|urgent|critical/i.test(t) ? 'high' : /low/i.test(t) ? 'low' : /med|normal|skip|ok/i.test(t) ? 'med' : null), bad: 'Please choose High, Medium or Low.' },
    at: { q: () => 'What is the announcement title?', parse: (t) => (t.trim().length > 1 && t.trim().length <= 120 ? t.trim() : null), bad: 'Please type a title.' },
    ab: { q: () => 'What should the message say? (type "skip" for no details)', parse: (t) => (/^skip$/i.test(t.trim()) ? '' : t.trim().slice(0, 1000)), bad: '' },
    pin: { q: () => 'Pin it so it shows at the top of every employee dashboard?' + chips(['Yes, pin it', 'No']), parse: (t) => (yes(t) || /pin/i.test(t) ? true : no(t) ? false : null), bad: 'Please answer Yes or No.' },
    to: { q: () => 'Who should I message? Type their name.', parse: pickEmp, bad: 'I could not find that employee. Type their name.' },
    msg: { q: (d) => `What should the message to <b>${esc(nameOf(d.to))}</b> say?`, parse: (t) => (t.trim().length > 0 && t.trim().length <= 1000 ? t.trim() : null), bad: 'Please type the message (up to 1000 characters).' },
    bmsg: { q: () => 'What should the message to <b>all employees</b> say?', parse: (t) => (t.trim().length > 0 && t.trim().length <= 1000 ? t.trim() : null), bad: 'Please type the message (up to 1000 characters).' },
    bsure: { q: (d) => `Send this to all ${S().employees.length} employees?<div class="acard">${esc(d.bmsg)}</div>${chips(['Yes, send to all', 'Cancel'])}`, parse: (t) => (yes(t) || /send/i.test(t) ? true : CANCEL), bad: '' },
    all: { q: () => `Approve all ${S().leaves.filter((l) => l.status === 'pending').length} pending leave requests?` + chips(['Yes, approve all', 'Cancel']), parse: (t) => (yes(t) ? true : CANCEL), bad: '' },
  };
  const FLOWS = {
    addEmp: { intro: 'Sure, let us add a new employee.', slots: ['name', 'title', 'dept'], async run(d) {
      const r = await call('POST', '/api/employees', { name: d.name, role: d.title, dept: d.dept });
      if (!r.ok) return fail(r.error + (/exist|already/i.test(r.error) ? ' Try a middle initial, for example "Rohan K Mehta".' : ''));
      toast('Employee added: ' + d.name);
      return done('added <b>' + esc(d.name) + '</b>', `<dl class="adl"><dt>Job title</dt><dd>${esc(d.title)}</dd><dt>Department</dt><dd>${esc(d.dept)}</dd><dt>Sign in</dt><dd>${esc(location.origin)}/employee.html</dd><dt>Email</dt><dd><b>${esc(r.r.email)}</b></dd><dt>Password</dt><dd class="secret"><b>${esc(r.r.password)}</b></dd></dl>
        <div class="aacts"><button class="btn ghost sm" data-copy="Sign in: ${esc(location.origin)}/employee.html&#10;Email: ${esc(r.r.email)}&#10;Password: ${esc(r.r.password)}">Copy sign-in details</button></div>${link('people', 'Open Employees')}`); } },
    remove: { intro: '', slots: ['target', 'sure'], async run(d) {
      const n = nameOf(d.target), r = await call('DELETE', '/api/employees/' + d.target);
      if (!r.ok) return fail(r.error); toast('Employee removed: ' + n); return done('removed <b>' + esc(n) + '</b>'); } },
    ticket: { intro: 'Okay, let us assign a ticket.', slots: ['tt', 'who', 'pri'], async run(d) {
      const r = await call('POST', '/api/tickets', { title: d.tt, empId: d.who, pri: d.pri });
      if (!r.ok) return fail(r.error); const t = S().tasks.slice(-1)[0]; toast('Ticket assigned to ' + nameOf(d.who));
      return done(`assigned <b>TKT-${1000 + (t ? t.id : 0)}</b> to <b>${esc(nameOf(d.who))}</b>`, `<div class="small muted">${esc(d.tt)} &middot; ${{ high: 'High', med: 'Medium', low: 'Low' }[d.pri]} priority</div>${link('tickets', 'Open Tickets')}`); } },
    announce: { intro: "Let us post an announcement.", slots: ['at', 'ab', 'pin'], async run(d) {
      const r = await call('POST', '/api/announcements', { title: d.at, body: d.ab, pinned: d.pin });
      if (!r.ok) return fail(r.error); toast('Announcement posted'); return done('posted <b>' + esc(d.at) + '</b>' + (d.pin ? ' (pinned)' : ''), link('news', 'Open Announcements')); } },
    dm: { intro: '', slots: ['to', 'msg'], async run(d) {
      const r = await call('POST', '/api/admin/messages', { to: d.to, body: d.msg });
      if (!r.ok) return fail(r.error); toast('Message sent to ' + nameOf(d.to));
      return done('sent your message to <b>' + esc(nameOf(d.to)) + '</b>', `<div class="acard">${esc(d.msg)}</div>${link('msg', 'Open Messages')}`); } },
    broadcast: { intro: '', slots: ['bmsg', 'bsure'], async run(d) {
      const r = await call('POST', '/api/admin/messages', { to: 'ALL', body: d.bmsg });
      if (!r.ok) return fail(r.error); toast('Message sent to everyone');
      return done(`sent your message to <b>${r.r.sent}</b> employee${r.r.sent === 1 ? '' : 's'}`, link('msg', 'Open Messages')); } },
    approveAll: { intro: '', slots: ['all'], async run() {
      const p = S().leaves.filter((l) => l.status === 'pending'); let n = 0;
      for (const l of p) { if ((await call('POST', '/api/leaves/' + l.id + '/decide', { status: 'approved', comment: '' })).ok) n++; }
      toast(n + ' leave request(s) approved'); return done(`approved <b>${n}</b> leave request${n === 1 ? '' : 's'}`); } },
  };

  function parseAdd(t) {
    const out = {}, dr = new RegExp('\\b(' + DEPTS.join('|') + ')\\b', 'i'), dm = t.match(dr); if (dm) out.dept = DEPTS.find((d) => lc(d) === lc(dm[1]));
    let rest = t.replace(/^\s*(please\s+)?(can you\s+)?(add|create|hire|onboard|register)\s+(a\s+|an\s+)?(new\s+)?(employee|staff|member|person|joiner)?\s*(named|called|name is|with name|name)?\s*:?\s*/i, '').trim();
    const segs = rest.split(',').map((x) => x.trim()).filter(Boolean); let first = segs[0] || '';
    const as = first.match(/\s+as\s+(an?\s+)?(.+)$/i); if (as) { out.title = as[2]; first = first.slice(0, as.index); }
    first = first.replace(new RegExp('\\s+(in|to|for)\\s+(the\\s+)?(' + DEPTS.join('|') + ')(\\s+(dept|department|team))?\\s*$', 'i'), '').trim();
    if (/^[A-Za-z][A-Za-z .'-]{1,40}$/.test(first) && !/^(employee|someone|new|a|an|staff|member|person)$/i.test(first)) out.name = titleCase(first);
    if (segs[1] && !out.title && !DEPTS.some((d) => lc(d) === lc(segs[1]))) out.title = segs[1];
    if (out.title) out.title = out.title.replace(new RegExp('\\s+(in|to|for)\\s+(the\\s+)?(' + DEPTS.join('|') + ')(\\s+(dept|department|team))?\\s*$', 'i'), '').trim() || undefined;
    return out;
  }

  let flow = null;
  function nextStep(intro) {
    const f = FLOWS[flow.type], miss = f.slots.find((k) => flow.data[k] === undefined);
    if (!miss) { const cur = flow; flow = null; typing(); f.run(cur.data).then((h) => say(h)); return; }
    const sl = SLOT[miss]; say((intro ? intro + '<br>' : '') + sl.q(flow.data) + (sl.chips ? chips(sl.chips) : ''));
  }
  function begin(type, prefill, intro) { flow = { type, data: prefill || {} }; nextStep(intro === undefined ? FLOWS[type].intro : intro); }
  function inFlow(t) {
    const f = FLOWS[flow.type], miss = f.slots.find((k) => flow.data[k] === undefined), sl = SLOT[miss], v = sl.parse(t, flow.data);
    if (v === CANCEL) { flow = null; return say('Okay, I cancelled that. Nothing was changed.'); }
    if (v === null) return say(sl.bad + '<br>' + sl.q(flow.data) + (sl.chips ? chips(sl.chips) : ''));
    flow.data[miss] = v; nextStep('');
  }

  /* returns true if the message was a request to DO something */
  function tryAction(text) {
    const q = lc(text);
    /* send a message to an employee (or everyone) */
    if (!/\b(how|can i|where)\b/.test(q) && !/\b(announcement|notice|ticket)\b/.test(q) &&
        (/^\s*(please\s+)?(can you\s+|could you\s+)?(message|msg|massage|text|dm|ping|notify|inform|send|write)\b/i.test(text) || /\b(send|give|write|drop)\b.*\b(message|msg|massage|note)\b/.test(q) || /^\s*tell\s+(?!me\b)/i.test(text))) {
      let head = text, body;
      const qm = text.match(/["“'‘]([^"”'’]{1,1000})["”'’]/), sm = text.match(/\b(?:saying|says?|that)\b\s*(.+)$|:\s*(.+)$/i), tm = text.match(/^\s*tell\s+.+?\s+to\s+(.+)$/i);
      if (qm) { body = qm[1]; head = text.slice(0, qm.index); } else if (sm) { body = sm[1] || sm[2]; head = text.slice(0, sm.index); } else if (tm) { body = 'Please ' + tm[1]; head = text.slice(0, text.toLowerCase().lastIndexOf(' to ')); }
      if (body) body = body.trim().replace(/^./, (c) => c.toUpperCase());
      if (/\b(all|everyone|everybody|every employee|whole team|entire team)\b/.test(lc(head))) { begin('broadcast', body ? { bmsg: body } : {}, 'Okay, I will message all employees.'); return true; }
      const w = find(lc(head))[0], pre = {}; if (w) pre.to = w.id; if (body) pre.msg = body;
      begin('dm', pre, w ? '' : 'Okay, let us send a message.'); return true;
    }
    if (/\b(approve|reject|decline|deny)\b/.test(q) && !/\bhow\b/.test(q)) {
      const approve = /\bapprove\b/.test(q), pend = S().leaves.filter((l) => l.status === 'pending');
      if (!pend.length) { say('No leave requests are waiting. You are all caught up.'); return true; }
      if (/\ball\b/.test(q)) { if (!approve) { say('I only do bulk <b>approve</b>. For rejections please review each request:' + pendingCards(pend)); return true; } begin('approveAll', {}); return true; }
      const w = find(q)[0];
      if (w) { const mine = pend.filter((l) => l.empId === w.id);
        if (!mine.length) { say(`<b>${esc(w.name)}</b> has no pending leave request.`); return true; }
        if (mine.length === 1) { typing(); call('POST', '/api/leaves/' + mine[0].id + '/decide', { status: approve ? 'approved' : 'rejected', comment: '' }).then((r) => { if (r.ok) { toast(`Leave ${approve ? 'approved' : 'rejected'}: ${w.name}`); say(done(`${approve ? 'approved' : 'rejected'} <b>${esc(w.name)}</b>'s ${mine[0].type} leave`, `<div class="small muted">${fmtDate(mine[0].from)} to ${fmtDate(mine[0].to)}</div>`)); } else say(fail(r.error)); }); return true; }
        say(`<b>${esc(w.name)}</b> has ${mine.length} pending requests. Choose one:` + pendingCards(mine)); return true; }
      say('Which request? Use the buttons:' + pendingCards(pend)); return true;
    }
    if (/\b(remove|delete|terminate|offboard|fire|sack)\b/.test(q) && !/ticket|announcement|task/.test(q)) {
      const w = find(q); begin('remove', w.length ? { target: w[0].id } : {}, w.length ? '' : 'Okay, I can remove an employee.'); return true; }
    if (/\b(assign|create|raise|add|new|make)\b/.test(q) && /\b(ticket|task)\b/.test(q)) {
      const pre = {}, qm = text.match(/["“'‘]([^"”'’]{2,120})["”'’]/); if (qm) pre.tt = qm[1].trim();
      const w = find(q)[0]; if (w) pre.who = w.id; if (/\bhigh|urgent\b/.test(q)) pre.pri = 'high'; else if (/\blow\b/.test(q)) pre.pri = 'low';
      begin('ticket', pre); return true; }
    if (/\b(post|publish|create|add|make|send|new)\b/.test(q) && /\b(announcement|notice)\b/.test(q)) {
      const pre = {}, qm = text.match(/["“'‘]([^"”'’]{2,120})["”'’]/); if (qm) pre.at = qm[1].trim(); begin('announce', pre); return true; }
    if (/\b(add|create|hire|onboard|register)\b/.test(q) && /\b(employee|staff|member|person|someone|joiner|new)\b/.test(q)) { begin('addEmp', parseAdd(text)); return true; }
    return false;
  }

  /* ================= the chat panel ================= */
  const KEY = 'tracker_assistant_history';
  const clean = (h) => { const d = document.createElement('div'); d.innerHTML = h; d.querySelectorAll('.aacts,.achip-row,[data-dec]').forEach((x) => x.remove()); d.querySelectorAll('.secret').forEach((x) => (x.textContent = 'hidden after reload')); return d.innerHTML; };
  /* chats are saved as sessions; the History panel groups them by day (Today, Yesterday, 3 Dec ...) */
  const SKEY = 'tracker_assistant_sessions', dayKey = (d = new Date()) => d.toLocaleDateString('en-CA');
  let sessions = []; try { sessions = JSON.parse(localStorage.getItem(SKEY) || '[]'); } catch { sessions = []; }
  try { const old = JSON.parse(localStorage.getItem(KEY) || 'null'); if (old && old.length) { const first = old.find((m) => m.c === 'u'); sessions.push({ id: Date.now(), day: dayKey(), ts: Date.now(), title: first ? first.h.replace(/<[^>]*>/g, '').slice(0, 50) : 'Earlier conversation', msgs: old }); } localStorage.removeItem(KEY); } catch { /* ignore */ }
  const persist = () => localStorage.setItem(SKEY, JSON.stringify(sessions.sort((a, b) => b.ts - a.ts).slice(0, 60)));
  persist();
  let cur = null;
  const saveHist = (c, h) => {
    if (!cur) { cur = { id: Date.now(), day: dayKey(), ts: Date.now(), title: '', msgs: [] }; sessions.unshift(cur); }
    cur.msgs.push({ c, h: clean(h) }); cur.ts = Date.now();
    if (!cur.title && c === 'u') { const t = document.createElement('div'); t.innerHTML = h; cur.title = t.textContent.slice(0, 50); }
    persist();
  };

  const fab = document.createElement('button'); fab.className = 'afab'; fab.title = 'HR Assistant'; fab.innerHTML = icon('chat');
  const box = document.createElement('div'); box.className = 'apanel'; box.style.display = 'none';
  box.innerHTML = `<div class="ahd"><div class="alogo">${icon('chat')}</div><div class="grow"><b>HR Assistant</b><div class="small">Ask questions or tell me what to do</div></div><button class="ahbtn" id="anew" title="Start a new chat">+ New</button><button class="ahbtn" id="ahist" title="Chat history">History</button><button class="aclose" title="Close">&times;</button></div>
    <div class="amsgs" id="amsgs"></div><div class="ahistory" id="ahistory" style="display:none"></div>
    <div class="achips">${['Today summary', 'Who is absent?', 'Pending leave requests', 'Add employee', 'Assign a ticket', 'Post an announcement'].map((c) => `<button data-q="${c}">${c}</button>`).join('')}</div>
    <form class="ain"><input id="ainput" placeholder="Ask a question or give an instruction..." autocomplete="off"><button class="btn">Send</button></form>`;
  document.body.append(fab, box);
  const msgs = $('#amsgs', box);
  const put = (cls, html) => { const d = document.createElement('div'); d.className = 'am ' + cls; d.innerHTML = html; msgs.appendChild(d); msgs.scrollTop = msgs.scrollHeight; return d; };
  const welcome = () => put('b', 'Hello! I am your HR assistant. I can look things up and also do things for you.<br>' + HELP);
  const add = (cls, html) => { put(cls, html); saveHist(cls === 'u' ? 'u' : 'b', html); };
  let typingEl = null;
  function typing() { typingEl = put('b', '<span class="small muted">Working on it...</span>'); }
  function say(html) { if (typingEl) { typingEl.remove(); typingEl = null; } add('b', html); }
  const showSession = (ss) => { cur = ss; flow = null; msgs.innerHTML = '';
    if (ss.day !== dayKey()) put('b', `<span class="small muted">Conversation from ${dayLabel(ss.day)}. You can continue it.</span>`); ss.msgs.forEach((m) => put(m.c, m.h)); msgs.scrollTop = msgs.scrollHeight; };
  const newChat = () => { cur = null; flow = null; msgs.innerHTML = ''; welcome(); $('#ahistory', box).style.display = 'none'; };
  const dayLabel = (k) => { const t = dayKey(), y = dayKey(new Date(Date.now() - 864e5)); return k === t ? 'Today' : k === y ? 'Yesterday' : new Date(k + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }); };
  function drawHistory() {
    const h = $('#ahistory', box); sessions.sort((a, b) => b.ts - a.ts);
    const groups = []; sessions.forEach((ss) => { let g = groups.find((x) => x.day === ss.day); if (!g) groups.push((g = { day: ss.day, list: [] })); g.list.push(ss); });
    h.innerHTML = `<div class="hhd"><b>Chat history</b><button class="hx" id="hback">&times;</button></div><div class="hbody">` + (groups.map((g) => `<div class="hday">${dayLabel(g.day)}</div>` + g.list.map((ss) => `<div class="hitem ${cur === ss ? 'on' : ''}" data-id="${ss.id}"><div class="grow"><b>${esc(ss.title || 'New chat')}</b><div class="small muted">${new Date(ss.ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} &middot; ${ss.msgs.length} messages</div></div><button class="hdel" data-del="${ss.id}" title="Delete this chat">&times;</button></div>`).join('')).join('')
      || '<div class="empty">No saved chats yet.</div>') + `</div>` + (sessions.length ? '<div class="hfoot"><button class="alink" id="hall">Delete all history</button></div>' : '');
    $('#hback', h).onclick = () => (h.style.display = 'none');
    $$('.hitem', h).forEach((el) => (el.onclick = (e) => { if (e.target.closest('.hdel')) return; showSession(sessions.find((x) => String(x.id) === el.dataset.id)); h.style.display = 'none'; }));
    $$('.hdel', h).forEach((b) => (b.onclick = () => { const ss = sessions.find((x) => String(x.id) === b.dataset.del); sessions = sessions.filter((x) => x !== ss); persist(); if (cur === ss) newChat(); drawHistory(); }));
    if ($('#hall', h)) $('#hall', h).onclick = () => { if (!confirm('Delete ALL saved chats? This cannot be undone.')) return; sessions = []; persist(); newChat(); drawHistory(); };
  }
  const todays = sessions.find((x) => x.day === dayKey()); if (todays) showSession(todays); else welcome();

  function ask(t) {
    t = t.trim(); if (!t) return;
    $$('.achip-row', msgs).forEach((x) => x.remove()); /* old answer buttons no longer apply */
    add('u', esc(t));
    setTimeout(() => {
      if (flow && /^\s*(cancel|stop|never ?mind|forget it)\s*$/i.test(t)) { flow = null; return say('Okay, I cancelled that. Nothing was changed.'); }
      if (flow) return inFlow(t);
      if (/^\s*(cancel|stop)\s*$/i.test(t)) return say('There is nothing to cancel.');
      if (tryAction(t)) return;
      say(answer(t));
    }, 250);
  }
  const toggle = (open) => { box.style.display = open ? 'flex' : 'none'; fab.style.display = open ? 'none' : 'grid'; if (open) { msgs.scrollTop = msgs.scrollHeight; $('#ainput', box).focus(); } };
  fab.onclick = () => toggle(true); $('.aclose', box).onclick = () => toggle(false);
  $('#anew', box).onclick = newChat;
  $('#ahist', box).onclick = () => { const h = $('#ahistory', box); if (h.style.display === 'none') { drawHistory(); h.style.display = 'flex'; } else h.style.display = 'none'; };
  $('.ain', box).onsubmit = (e) => { e.preventDefault(); const i = $('#ainput', box); ask(i.value); i.value = ''; };
  box.addEventListener('click', async (e) => {
    const t = e.target.closest('button'); if (!t) return;
    if (t.dataset.q) ask(t.dataset.q);
    if (t.dataset.go) { go(t.dataset.go); if (innerWidth < 800) toggle(false); }
    if (t.dataset.copy) navigator.clipboard.writeText(t.dataset.copy).then(() => toast('Copied'), () => toast('Copy failed'));
    if (t.dataset.dec) { t.disabled = true; const card = t.closest('.acard'), nm = card.querySelector('b').textContent, st = t.dataset.dec;
      const r = await call('POST', '/api/leaves/' + t.dataset.id + '/decide', { status: st, comment: '' });
      card.querySelector('.aacts').innerHTML = r.ok ? `<span class="aok">${st === 'approved' ? 'Approved' : 'Rejected'}</span>` : `<span class="abad">${esc(r.error)}</span>`; if (r.ok) toast(`Leave ${st}: ${nm}`); }
  });
}
