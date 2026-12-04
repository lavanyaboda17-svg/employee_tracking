function startEmployee() {
  const S = () => Store.get();
  const ME_ID = DB.me.empId;
  const ME = S().employees.find((e) => e.id === ME_ID) || S().employees[0];
  const view = () => $('#view');
  const go = shell({
    role: 'employee', title: 'Dashboard', user: ME, userLabel: ME.role, autoRefresh: ['day', 'msg'], onRefresh: () => onRefresh(),
    items: [['day', 'dash', 'Dashboard'], ['tasks', 'task', 'My tasks'], ['time', 'clock', 'Timesheet'], ['leave', 'cal', 'Leave'], ['team', 'users', 'Directory'], ['msg', 'mail', 'Messages'], ['me', 'user', 'My profile']],
    onNav: (v) => { clearInterval(V._t); (V[v] || V.day)(); },
  });
  $('#gsearch').placeholder = 'Search tasks, colleagues, announcements...';
  searchSetup((q) => { const s = S(), out = [], has = (...t) => t.join(' ').toLowerCase().includes(q);
    s.tasks.forEach((t) => { if (has(t.title)) out.push({ type: 'Task', title: t.title, sub: { todo: 'To do', doing: 'In progress', done: 'Done' }[t.col], go: () => go('tasks') }); });
    s.employees.forEach((e) => { if (has(e.name, e.role, e.dept, e.email)) out.push({ type: 'Colleague', title: e.name, sub: `${e.role} · ${e.dept}`, go: () => profile(e.id) }); });
    s.announcements.forEach((a) => { if (has(a.title, a.body)) out.push({ type: 'News', title: a.title, sub: a.body, go: () => go('day') }); });
    return out; });
  /* clicking "Messages" in the menu starts with no chat open (the Directory's Message button still opens that person) */
  $('.nav button[data-v="msg"]').addEventListener('click', () => { chatWith = null; });
  /* bell: unread messages (one line per person) + saved notifications from the server (new ticket, leave decision, announcement) */
  const bellItems = () => { const out = [], by = {};
    S().messages.filter((m) => m.to === ME_ID && !m.read).forEach((m) => { (by[m.from] = by[m.from] || []).push(m); });
    Object.keys(by).forEach((id) => { const last = by[id][by[id].length - 1], e = id === 'ADMIN' ? adminUser() : S().employees.find((x) => x.id === id) || { name: 'A colleague' };
      out.push({ title: `${e.name} sent you ${by[id].length > 1 ? by[id].length + ' messages' : 'a message'}`, sub: last.body, go: () => { chatWith = id; go('msg'); } }); });
    (S().notifs || []).forEach((n) => out.push({ title: n.text, sub: n.sub, old: n.read, go: () => go(n.view) }));
    return out; };
  const bellBadge = bellSetup(bellItems, () => { if ((S().notifs || []).some((n) => !n.read)) api('POST', '/api/notifications/read').then(load).catch(() => {}); });
  /* alerts: on page load tell about anything unread that arrived while you were away, then announce new ones as they arrive */
  let known = null;
  function checkChanges() {
    const ns = S().notifs || [];
    if (!known) { known = new Set(ns.map((n) => n.id)); const u = ns.filter((n) => !n.read);
      if (u.length) notify(u.length === 1 ? u[0].text : `You have ${u.length} new notifications`, u.length === 1 ? u[0].sub : 'Open the bell to see them', () => $('#bell').click()); }
    else ns.filter((n) => !known.has(n.id)).reverse().forEach((n) => { known.add(n.id); notify(n.text, n.sub, () => go(n.view)); });
  }
  window.addEventListener('themechange', () => (V[location.hash.slice(1)] || V.day)());

  const QUOTA = { Annual: 18, Casual: 8, Sick: 10 };
  const used = (type) => S().leaves.filter((l) => l.empId === ME_ID && l.type === type && l.status !== 'rejected').reduce((a, l) => a + days(l.from, l.to), 0);
  const weekHours = () => { const c = S().clock, out = [];
    for (let i = 6; i >= 0; i--) { const d = addDays(-i), done = c.log.filter((x) => x.date === d).reduce((a, x) => a + (x.outAt - x.inAt) / 36e5, 0), live = i === 0 && c.inAt ? (Date.now() - c.inAt) / 36e5 : 0; out.push({ d, h: +(done + live).toFixed(1) }); } return out; };
  const kpi = (label, val, sub) => `<div class="card kpi"><div class="lbl">${label}</div><b>${val}</b><div class="sub">${sub}</div></div>`;
  const hhmm = (t) => new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  /* ---- messages ---- */
  let chatWith = null, lastUnread = null;
  /* the manager (admin) as a chat partner: shows the manager's real name */
  const adminUser = () => { const m = S().manager || {}; return { id: 'ADMIN', name: m.name || 'HR Admin', role: m.title || 'Manager', dept: '', color: '#5a2f12', status: 'in', email: '' }; };
  const REACTS = ['\u{1F44D}', '\u2764\uFE0F', '\u{1F602}', '\u{1F62E}', '\u{1F622}', '\u{1F64F}'];
  const EMOJIS = ['\u{1F600}', '\u{1F603}', '\u{1F604}', '\u{1F601}', '\u{1F605}', '\u{1F602}', '\u{1F642}', '\u{1F609}', '\u{1F60A}', '\u{1F60D}', '\u{1F618}', '\u{1F60E}', '\u{1F914}', '\u{1F644}', '\u{1F62E}', '\u{1F622}', '\u{1F62D}', '\u{1F621}', '\u{1F44D}', '\u{1F44E}', '\u{1F44F}', '\u{1F64C}', '\u{1F64F}', '\u{1F4AA}', '\u{1F44B}', '\u2764\uFE0F', '\u{1F525}', '\u{1F389}', '\u2705', '\u2B50', '\u{1F4A1}', '\u{1F680}'];
  const unread = () => S().messages.filter((m) => m.to === ME_ID && !m.read).length;
  const fmtAt = (iso) => { const d = new Date(iso); return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) + ', ' + d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }); };
  function onRefresh() { // runs after every data load: update the sidebar badge, tell the user about new messages
    checkChanges(); bellBadge(); const n = unread(), b = $('#b-msg'); if (b) { b.textContent = n; b.style.display = n ? '' : 'none'; }
    if (lastUnread !== null && n > lastUnread && location.hash !== '#msg') { const m = S().messages.filter((x) => x.to === ME_ID && !x.read).slice(-1)[0];
      if (m) notify('New message from ' + (m.from === 'ADMIN' ? adminUser() : S().employees.find((e) => e.id === m.from) || { name: 'a colleague' }).name, m.body, () => { chatWith = m.from; go('msg'); }); }
    lastUnread = n;
  }
  /* a colleague's profile (work details only: private details stay with HR) */
  function profile(id) {
    const e = S().employees.find((x) => x.id === id); if (!e) return;
    modal(`<div style="text-align:center;margin-bottom:14px;display:flex;flex-direction:column;align-items:center">${avatar(e, 'lg')}<h2 style="margin-top:10px">${esc(e.name)}</h2><p class="muted">${esc(e.role)}</p><div style="margin-top:6px">${pill(e.status, STATUS_LABEL[e.status])}</div></div>
      <dl class="dl"><dt>Email</dt><dd><a href="mailto:${esc(e.email)}" style="color:var(--brand)">${esc(e.email)}</a></dd><dt>Phone</dt><dd>${esc(e.phone) || '-'}</dd><dt>Department</dt><dd>${esc(e.dept)}</dd>
      <dt>Job title</dt><dd>${esc(e.role)}</dd><dt>Employee ID</dt><dd>${esc(e.id)}</dd><dt>Joined</dt><dd>${e.joined ? fmtDate(e.joined) + ' ' + new Date(e.joined).getFullYear() : '-'}</dd>
      <dt>Today</dt><dd>${e.checkIn ? 'Checked in at ' + e.checkIn : STATUS_LABEL[e.status]}</dd></dl>
      <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:16px">${e.id === ME_ID ? '<button class="btn" id="pgo">Open my profile</button>' : '<button class="btn" id="pmsg">Message</button>'}<button class="btn ghost" id="pcl">Close</button></div>`, (m) => {
      $('#pcl', m).onclick = () => m.remove();
      if ($('#pmsg', m)) $('#pmsg', m).onclick = () => { m.remove(); chatWith = id; go('msg'); };
      if ($('#pgo', m)) $('#pgo', m).onclick = () => { m.remove(); go('me'); }; });
  }
  function compose(toId) {
    const mates = [adminUser(), ...S().employees.filter((e) => e.id !== ME_ID)];
    modal(`<h2 style="margin-bottom:16px">New message</h2><div class="field"><label>To</label><select id="to">${mates.map((e) => `<option value="${e.id}" ${e.id === toId ? 'selected' : ''}>${esc(e.name)}${e.dept ? ' · ' + esc(e.dept) : ' · Manager'}</option>`).join('')}</select></div>
      <div class="field"><label>Message</label><textarea id="mb" rows="4" maxlength="1000"></textarea></div><div style="text-align:right"><button class="btn" id="mk">Send</button></div>`, (m) => {
      $('#mb', m).focus();
      $('#mk', m).onclick = async () => { const body = $('#mb', m).value.trim(); if (!body) return toast('Type a message first');
        if (await act('POST', '/api/messages', { to: $('#to', m).value, body }, 'Message sent')) { chatWith = $('#to', m).value; m.remove(); go('msg'); } }; });
  }

  const V = {
    day() {
      const s = S(), c = s.clock, on = !!c.inAt, open = s.tasks.filter((t) => t.col !== 'done'), wk = weekHours().reduce((a, x) => a + x.h, 0);
      view().innerHTML = `
      <div class="pagehead"><div><h1>Welcome back, ${ME.name.split(' ')[0]}</h1><p class="muted">${new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</p></div></div>
      ${s.announcements.filter((a) => a.pinned).map((a) => `<div class="card" style="border-left:4px solid var(--brand);display:flex;gap:12px;align-items:flex-start"><div class="grow"><div class="small muted" style="margin-bottom:2px">Pinned announcement · ${fmtDate(a.date)}</div><b>${esc(a.title)}</b><div>${esc(a.body)}</div></div></div>`).join('')}
      <div class="hero"><div><div class="small muted">${on ? 'Working since ' + hhmm(c.inAt) : 'You are not clocked in'}</div><div class="clock" id="clk">${on ? hms(Date.now() - c.inAt) : '00:00:00'}</div>
        <div class="seg" id="loc"><button data-l="Office" class="${c.loc === 'Office' ? 'on' : ''}">Office</button><button data-l="Remote" class="${c.loc === 'Remote' ? 'on' : ''}">Remote</button></div></div>
        <button class="btn ${on ? 'stop' : ''}" id="ci" style="font-size:15px;padding:12px 26px">${icon(on ? 'stop' : 'play')} ${on ? 'Clock out' : 'Clock in'}</button></div>
      <div class="grid g4">
        ${kpi('Hours this week', wk.toFixed(1) + 'h', 'Target 40h')}${kpi('Open tasks', open.length, `${s.tasks.length - open.length} completed`)}
        ${kpi('Leave balance', Object.keys(QUOTA).reduce((a, k) => a + QUOTA[k] - used(k), 0) + ' days', 'Across all types')}${kpi('Pending requests', s.leaves.filter((l) => l.empId === ME_ID && l.status === 'pending').length, 'Leave')}</div>
      <div class="grid g21"><div class="card"><div class="hd"><h2>Upcoming tasks</h2><button class="btn ghost sm" id="all">View all</button></div><div class="list">
        ${open.slice(0, 4).map((t) => `<div class="row"><div class="grow"><b>${esc(t.title)}</b><div class="small muted">Due ${fmtDate(t.due)}</div></div>${pill(t.pri, { high: 'High', med: 'Medium', low: 'Low' }[t.pri])}</div>`).join('') || '<div class="empty">No open tasks</div>'}</div></div>
        <div class="card"><div class="hd"><h2>Announcements</h2></div><div class="list">${[...s.announcements].sort((a, b) => b.pinned - a.pinned || b.id - a.id).map((a) => `<div class="row"><div class="grow"><b>${esc(a.title)}</b> ${a.pinned ? pill('plain', 'Pinned') : ''}<div class="small muted">${fmtDate(a.date)} · ${esc(a.body)}</div></div></div>`).join('') || '<div class="empty">No announcements</div>'}</div></div></div>`;
      $('#all').onclick = () => go('tasks');
      $$('#loc button').forEach((b) => (b.onclick = async () => { DB.clock.loc = b.dataset.l; if (on) await act('POST', '/api/clock/location', { loc: b.dataset.l }); $$('#loc button').forEach((x) => x.classList.toggle('on', x === b)); }));
      $('#ci').onclick = async () => {
        if (on) { const inAt = c.inAt; if (await act('POST', '/api/clock/out')) toast('Clocked out. Total ' + hms(Date.now() - inAt)); }
        else if (await act('POST', '/api/clock/in', { loc: DB.clock.loc })) toast('Clocked in');
        V.day(); };
      clearInterval(V._t);
      if (on) V._t = setInterval(() => { const el = $('#clk'); if (el) el.textContent = hms(Date.now() - c.inAt); }, 1000);
    },

    tasks() {
      const cols = [['todo', 'To do'], ['doing', 'In progress'], ['done', 'Done']];
      const draw = () => { const q = ($('#gsearch').value || '').toLowerCase(), T = S().tasks.filter((t) => t.title.toLowerCase().includes(q));
        $('#kb').innerHTML = cols.map(([k, n], ci) => `<div class="col"><h3>${n}<span class="muted">${T.filter((t) => t.col === k).length}</span></h3>
          ${T.filter((t) => t.col === k).map((t) => `<div class="task"><b>${esc(t.title)}</b>${t.by === 'manager' ? '<div class="small muted">Assigned by your manager</div>' : ''}<div class="acts"><span class="small muted">Due ${fmtDate(t.due)}</span>${pill(t.pri, { high: 'High', med: 'Medium', low: 'Low' }[t.pri])}</div>
          <div class="acts"><span>${ci > 0 ? `<button class="btn ghost sm" data-m="${t.id}" data-d="-1">Back</button>` : ''} ${ci < 2 ? `<button class="btn ghost sm" data-m="${t.id}" data-d="1">${ci ? 'Complete' : 'Start'}</button>` : ''}</span>
          <button class="btn bad sm" data-x="${t.id}">Delete</button></div></div>`).join('') || '<div class="empty small">No tasks</div>'}</div>`).join('');
        $$('[data-m]').forEach((b) => (b.onclick = async () => { const t = S().tasks.find((x) => x.id == b.dataset.m); await act('PATCH', '/api/tasks/' + t.id, { col: cols[cols.findIndex((c) => c[0] === t.col) + +b.dataset.d][0] }); draw(); }));
        $$('[data-x]').forEach((b) => (b.onclick = async () => { await act('DELETE', '/api/tasks/' + b.dataset.x); draw(); })); };
      view().innerHTML = `<div class="pagehead"><h1>My tasks</h1><button class="btn" id="add">${icon('plus')} New task</button></div><div class="kanban" id="kb"></div>`;
      draw(); $('#gsearch').oninput = draw;
      $('#add').onclick = () => modal(`<h2 style="margin-bottom:16px">New task</h2><div class="field"><label>Title</label><input id="t"></div>
        <div class="field"><label>Priority</label><select id="p"><option value="high">High</option><option value="med" selected>Medium</option><option value="low">Low</option></select></div>
        <div class="field"><label>Due date</label><input type="date" id="d" value="${addDays(3)}"></div><div style="text-align:right"><button class="btn" id="ok">Add task</button></div>`, (m) => ($('#ok', m).onclick = async () => {
        const t = $('#t', m).value.trim(); if (!t) return toast('Enter a title');
        if (!(await act('POST', '/api/tasks', { title: t, pri: $('#p', m).value, due: $('#d', m).value }))) return; m.remove(); draw(); }));
    },

    time() {
      const W = weekHours(), tot = W.reduce((a, x) => a + x.h, 0), log = S().clock.log.slice(-8).reverse();
      view().innerHTML = `<div class="pagehead"><h1>Timesheet</h1></div>
      <div class="grid g21"><div class="card"><div class="hd"><h2>Hours, last 7 days</h2></div><div class="chart">${Charts.bars(W.map((x) => new Date(x.d).toLocaleDateString(undefined, { weekday: 'short' })), W.map((x) => x.h), { unit: 'h' })}</div></div>
        <div class="card"><div class="hd"><h2>Weekly target</h2></div><div class="ring" style="--p:${Math.min(100, tot / 40 * 100)}"><div>${Math.round(tot / 40 * 100)}%<small>of 40h</small></div></div>
        <p class="muted small" style="text-align:center;margin-top:12px">${tot.toFixed(1)}h logged · ${tot >= 40 ? 'target reached' + (tot > 45 ? ', overtime ' + (tot - 40).toFixed(1) + 'h' : '') : (40 - tot).toFixed(1) + 'h remaining'}</p></div></div>
      <div class="card"><div class="hd"><h2>Clock entries</h2></div>${log.length ? `<div class="tablewrap"><table><thead><tr><th>Date</th><th>Clock in</th><th>Clock out</th><th>Location</th><th>Duration</th></tr></thead><tbody>${log.map((x) => `<tr><td>${fmtDate(x.date)}</td><td>${hhmm(x.inAt)}</td><td>${hhmm(x.outAt)}</td><td>${x.loc}</td><td>${hms(x.outAt - x.inAt)}</td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">No entries yet. Clock in from the dashboard.</div>'}</div>`;
    },

    leave() {
      const mine = S().leaves.filter((l) => l.empId === ME_ID).reverse();
      view().innerHTML = `<div class="pagehead"><h1>Leave</h1><button class="btn" id="apply">${icon('plus')} Apply for leave</button></div>
      <div class="grid g3">${Object.entries(QUOTA).map(([k, q]) => `<div class="card"><div class="ring" style="--p:${used(k) / q * 100}"><div>${q - used(k)}<small>days left</small></div></div><p style="text-align:center;margin-top:10px"><b>${k}</b><span class="muted small"> · ${used(k)} of ${q} used</span></p></div>`).join('')}</div>
      <div class="card"><div class="hd"><h2>My requests</h2></div>${mine.length ? `<div class="tablewrap"><table><thead><tr><th>Type</th><th>Dates</th><th>Days</th><th>Reason</th><th>Status</th><th>HR comment</th><th></th></tr></thead><tbody>${mine.map((l) => `<tr><td>${l.type}</td><td>${fmtDate(l.from)} – ${fmtDate(l.to)}</td><td>${days(l.from, l.to)}</td><td>${esc(l.reason)}</td><td>${pill(l.status)}</td><td>${esc(l.comment || '—')}</td><td>${l.status === 'pending' ? `<button class="btn bad sm" data-c="${l.id}">Cancel</button>` : ''}</td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">No leave requests.</div>'}</div>`;
      $$('[data-c]').forEach((b) => (b.onclick = async () => { if (confirm('Cancel this leave request?') && await act('DELETE', '/api/leaves/' + b.dataset.c, null, 'Request cancelled')) V.leave(); }));
      $('#apply').onclick = () => modal(`<h2 style="margin-bottom:16px">Apply for leave</h2>
        <div class="field"><label>Leave type</label><select id="ty">${Object.keys(QUOTA).map((k) => `<option>${k}</option>`).join('')}</select></div>
        <div class="grid g2" style="gap:10px"><div class="field"><label>From</label><input type="date" id="f" value="${addDays(1)}"></div><div class="field"><label>To</label><input type="date" id="t" value="${addDays(1)}"></div></div>
        <div class="field"><label>Reason</label><textarea id="r" rows="3"></textarea></div><p class="small muted" id="info" style="margin-bottom:12px"></p><div style="text-align:right"><button class="btn" id="ok">Submit request</button></div>`, (m) => {
        const info = () => { const n = days($('#f', m).value, $('#t', m).value), ty = $('#ty', m).value; $('#info', m).textContent = n > 0 ? `${n} day(s). Balance after approval: ${QUOTA[ty] - used(ty) - n} day(s)` : 'End date must not be before start date'; return [n, ty]; };
        ['#f', '#t', '#ty'].forEach((i) => ($(i, m).onchange = info)); info();
        $('#ok', m).onclick = async () => { const [n, ty] = info(); if (n < 1) return toast('Check your dates'); if (n > QUOTA[ty] - used(ty)) return toast('Insufficient ' + ty + ' leave balance');
          if (!(await act('POST', '/api/leaves', { type: ty, from: $('#f', m).value, to: $('#t', m).value, reason: $('#r', m).value }, 'Request submitted'))) return; m.remove(); V.leave(); }; });
    },

    team() {
      const E = S().employees;
      view().innerHTML = `<div class="pagehead"><h1>Directory</h1><input class="input" id="q" placeholder="Search by name, role or department" style="min-width:260px"></div><div class="card"><div class="tablewrap"><table><thead><tr><th>Name</th><th>Department</th><th>Email</th><th>Today</th><th></th></tr></thead><tbody id="tb"></tbody></table></div></div>`;
      const draw = () => { const q = $('#q').value.toLowerCase();
        $('#tb').innerHTML = E.filter((e) => (e.name + e.role + e.dept).toLowerCase().includes(q)).map((e) => `<tr><td><div class="person clickable" data-prof="${e.id}">${avatar(e, 'sm')}<div><b>${esc(e.name)}</b><div class="small muted">${esc(e.role)}</div></div></div></td><td>${e.dept}</td><td>${esc(e.email)}</td><td>${pill(e.status, STATUS_LABEL[e.status])}</td><td style="text-align:right">${e.id === ME_ID ? '' : `<button class="btn ghost sm" data-msg="${e.id}">Message</button>`}</td></tr>`).join('') || '<tr><td colspan=5 class="empty">No results</td></tr>';
        $$('[data-msg]').forEach((b) => (b.onclick = () => compose(b.dataset.msg)));
        $$('[data-prof]').forEach((b) => (b.onclick = () => profile(b.dataset.prof))); };
      $('#q').oninput = draw; draw();
    },

    msg() {
      const s = S(), typed = $('#mt') ? $('#mt').value : '', keepScroll = $('.bubbles') ? $('.bubbles').scrollTop : null;
      const convos = {};
      s.messages.forEach((m) => { const o = m.from === ME_ID ? m.to : m.from; (convos[o] = convos[o] || []).push(m); });
      if (chatWith && !convos[chatWith]) convos[chatWith] = [];
      const ids = Object.keys(convos).sort((a, b) => (convos[b].length ? convos[b][convos[b].length - 1].id : 1e12) - (convos[a].length ? convos[a][convos[a].length - 1].id : 1e12));
      const who = (id) => (id === 'ADMIN' ? adminUser() : s.employees.find((e) => e.id === id) || { name: 'Former employee', role: '', color: '#94a3b8', status: 'out' });
      const thread = chatWith ? convos[chatWith] : null, p = chatWith ? who(chatWith) : null;
      view().innerHTML = `<div class="pagehead"><h1>Messages</h1><button class="btn" id="newm">${icon('plus')} New message</button></div>
        <div class="card chat"><div class="convos">${ids.map((id) => { const e = who(id), l = convos[id][convos[id].length - 1], un = convos[id].filter((m) => m.to === ME_ID && !m.read).length;
          return `<button class="convo ${id === chatWith ? 'on' : ''}" data-c="${id}">${avatar(e, 'sm')}<div class="grow"><b>${esc(e.name)}</b><div class="prev">${l ? (l.from === ME_ID ? 'You: ' : '') + esc(l.body) : 'No messages yet'}</div></div>${un ? `<span class="unread">${un}</span>` : ''}</button>`; }).join('') || '<div class="empty">No conversations yet.<br>Use "New message" or the Directory.</div>'}</div>
          <div class="thread">${thread ? `<div class="th clickable" data-prof="${chatWith}">${avatar(p, 'sm')}<div><b>${esc(p.name)}</b><div class="small muted">${esc(p.role)}${p.dept ? ' · ' + p.dept : ''}</div>${p.email ? `<div class="small muted">${esc(p.email)}</div>` : ''}</div></div>
            <div class="bubbles">${thread.map((m) => { const g = {}; (m.reacts || []).forEach((r) => { (g[r.e] = g[r.e] || []).push(r.by); });
            return `<div class="mw ${m.from === ME_ID ? 'me' : ''}" data-m="${m.id}"><div class="bubble ${m.from === ME_ID ? 'me' : ''}">${esc(m.body)}<small>${fmtAt(m.at)}</small></div>
              ${Object.keys(g).length ? `<div class="reacts">${Object.keys(g).map((e) => `<button class="${g[e].includes(ME_ID) ? 'mine' : ''}" data-r="${e}" title="${g[e].map((id) => (who(id).name)).join(', ')}">${e} ${g[e].length}</button>`).join('')}</div>` : ''}
              <div class="rbar">${REACTS.map((e) => `<button type="button" title="React">${e}</button>`).join('')}</div></div>`; }).join('') || '<div class="empty">Say hello to ' + esc(p.name.split(' ')[0]) + '.</div>'}</div>
            <div class="reply"><button type="button" class="iconbtn" id="emo" title="Emoji">${icon('smile')}</button><textarea id="mt" rows="2" maxlength="1000" placeholder="Write a message (Enter to send, Shift+Enter for a new line)"></textarea><button class="btn" id="ms">Send</button></div>`
          : '<div class="empty" style="margin:auto">Select a conversation, or start a new message.</div>'}</div></div>`;
      if (thread) { const b = $('.bubbles'); b.scrollTop = keepScroll === null ? b.scrollHeight : (typed ? keepScroll : b.scrollHeight); $('#mt').value = typed;
        const send = async () => { const t = $('#mt').value.trim(); if (!t) return toast('Type a message first'); $('#ms').disabled = true;
          if (await act('POST', '/api/messages', { to: chatWith, body: t })) { $('#mt').value = ''; V.msg(); } else $('#ms').disabled = false; };
        $('#ms').onclick = send; $('#mt').onkeydown = (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } };
        if (thread.some((m) => m.to === ME_ID && !m.read)) act('POST', '/api/messages/read', { with: chatWith }).then(() => { onRefresh(); if (location.hash === '#msg') V.msg(); }); }
      $$('[data-prof]', $('.thread')).forEach((b) => (b.onclick = () => profile(b.dataset.prof)));
      const react = async (id, e) => { await act('POST', `/api/messages/${id}/react`, { emoji: e }); if (location.hash === '#msg') V.msg(); };
      $$('.mw .reacts button').forEach((b) => (b.onclick = () => react(b.closest('.mw').dataset.m, b.dataset.r)));
      /* Teams-style: the reaction bar appears when you point at a message; tap a message on a phone */
      $$('.rbar button').forEach((b) => (b.onclick = (ev) => { ev.stopPropagation(); react(b.closest('.mw').dataset.m, b.textContent); }));
      $$('.mw').forEach((w) => w.addEventListener('click', (ev) => { if (!ev.target.closest('button')) { const on = w.classList.contains('tap'); $$('.mw.tap').forEach((x) => x.classList.remove('tap')); if (!on) w.classList.add('tap'); } }));
      const emojiBtn = $('#emo');
      if (emojiBtn) emojiBtn.onclick = (ev) => { ev.stopPropagation(); const old = $('.epick'); if (old) return old.remove(); const pk = document.createElement('div'); pk.className = 'epick';
        pk.innerHTML = EMOJIS.map((e) => `<button type="button">${e}</button>`).join(''); $('.reply').appendChild(pk);
        $$('button', pk).forEach((x) => (x.onclick = (e2) => { e2.stopPropagation(); const t = $('#mt'), i = t.selectionStart ?? t.value.length; t.value = t.value.slice(0, i) + x.textContent + t.value.slice(t.selectionEnd ?? i); t.focus(); t.selectionStart = t.selectionEnd = i + x.textContent.length; })); };
      document.addEventListener('click', (ev) => { const pk = $('.epick'); if (pk && !ev.target.closest('.epick')) pk.remove(); });
      $$('.convo').forEach((b) => (b.onclick = () => { chatWith = b.dataset.c; V.msg(); $('#mt') && $('#mt').focus(); }));
      $('#newm').onclick = () => compose();
    },

    me() {
      const s = S(), e = s.employees.find((x) => x.id === ME_ID), mine = s.leaves.filter((l) => l.empId === ME_ID);
      const tenure = (() => { const m = Math.max(0, Math.round((Date.now() - new Date(e.joined)) / 2.63e9)); return m >= 12 ? `${Math.floor(m / 12)} yr ${m % 12} mo` : `${m} mo`; })();
      view().innerHTML = `<div class="pagehead"><h1>My profile</h1></div>
      <div class="grid g12"><div style="display:flex;flex-direction:column;gap:18px"><div class="card" style="text-align:center">${avatar(e, 'lg')}<h2 style="margin-top:12px">${esc(e.name)}</h2><p class="muted">${esc(e.role)}</p><p class="small muted">${e.dept} · ${e.id}</p>
          <div style="margin-top:10px">${pill(e.status, STATUS_LABEL[e.status])}</div></div>
        <div class="card"><div class="hd"><h2>Summary</h2></div><dl class="dl" style="grid-template-columns:1fr auto"><dt>Joined</dt><dd>${fmtDate(e.joined)} ${e.joined.slice(0, 4)}</dd><dt>Tenure</dt><dd>${tenure}</dd>
          <dt>Leave taken</dt><dd>${Object.keys(QUOTA).reduce((a, k) => a + used(k), 0)} days</dd><dt>Pending requests</dt><dd>${mine.filter((l) => l.status === 'pending').length}</dd><dt>Performance</dt><dd>${e.perf}%</dd></dl></div></div>
        <div style="display:flex;flex-direction:column;gap:18px">
          <div class="card"><div class="hd"><h2>Contact information</h2></div><div class="grid g2" style="gap:0 14px">
            <div class="field"><label>Full name</label><input value="${esc(e.name)}" disabled></div><div class="field"><label>Work email</label><input value="${esc(e.email)}" disabled></div>
            <div class="field"><label>Phone</label><input id="ph" value="${esc(e.phone || '')}"></div><div class="field"><label>Address</label><input id="ad" value="${esc(e.address || '')}"></div>
            <div class="field"><label>Emergency contact name</label><input id="en" value="${esc(e.emName || '')}"></div><div class="field"><label>Emergency contact phone</label><input id="ep" value="${esc(e.emPhone || '')}"></div></div>
            <div style="display:flex;justify-content:space-between;align-items:center"><span class="small muted">Name, email and role are managed by HR.</span><button class="btn" id="sv">Save changes</button></div></div>
          ${pwCard()}</div></div>`;
      $('#sv').onclick = async () => { const ph = $('#ph').value.trim(); if (ph && !/^[+\d][\d\s-]{6,}$/.test(ph)) return toast('Enter a valid phone number');
        await act('PATCH', '/api/profile', { phone: ph, address: $('#ad').value, emName: $('#en').value, emPhone: $('#ep').value }, 'Profile saved'); };
      pwBind();
    },
  };
  go(location.hash.slice(1) in V ? location.hash.slice(1) : 'day', true);
}
auth('employee', { signup: true, title: 'Employee sign in', hint: 'Access your workspace', demo: 'priya.sharma@company.com / emp123' }, startEmployee);
