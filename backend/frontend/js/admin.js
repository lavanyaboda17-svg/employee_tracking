function startAdmin() {
  const ADMIN = { name: DB.me.name || 'HR Admin', color: '#5a2f12' };
  const S = () => Store.get();
  const emp = (id, s = S()) => s.employees.find((e) => e.id === id) || { name: 'Unknown', color: '#999', dept: '' };
  const view = () => $('#view');
  let adminChat = null;
  const isPresent = (e) => e.status === 'in' || e.status === 'remote';
  const isLate = (e) => isPresent(e) && e.checkIn > LATE_AFTER;
  const isOvertime = (e) => e.hours > 40;

  const go = shell({
    role: 'admin', title: 'Dashboard', user: ADMIN, userLabel: 'Administrator', autoRefresh: ['home', 'msg'], onRefresh: () => checkChanges(),
    items: [['home', 'dash', 'Dashboard'], ['people', 'users', 'Employees'], ['live', 'live', 'Attendance'], ['leaves', 'cal', 'Leave requests'], ['tickets', 'task', 'Tickets'], ['msg', 'mail', 'Messages'], ['reports', 'report', 'Reports'], ['news', 'mega', 'Announcements'], ['me', 'user', 'My profile']],
    onNav: (v) => { clearInterval(V._t); (V[v] || V.home)(); badge(); },
  });
  function badge() { const n = S().leaves.filter((l) => l.status === 'pending').length, b = $('#b-leaves'); b.textContent = n; b.style.display = n ? '' : 'none';
    const u = S().messages.filter((m) => m.to === 'ADMIN' && !m.read).length, mb = $('#b-msg'); if (mb) { mb.textContent = u; mb.style.display = u ? '' : 'none'; } }
  $('#gsearch').placeholder = 'Search employees, leaves, tickets, announcements...';
  searchSetup((q) => { const s = S(), out = [], has = (...t) => t.join(' ').toLowerCase().includes(q);
    s.employees.forEach((e) => { if (has(e.name, e.role, e.dept, e.email, e.id, STATUS_LABEL[e.status])) out.push({ type: 'Employee', title: e.name, sub: `${e.role} · ${e.dept} · ${STATUS_LABEL[e.status]}`, go: () => { go('people'); setTimeout(() => V.profile(e.id), 350); } }); });
    s.tasks.forEach((t) => { const e = emp(t.empId); if (has('tkt-' + (1000 + t.id), t.title, e.name)) out.push({ type: 'Ticket', title: `TKT-${1000 + t.id} ${t.title}`, sub: `${e.name} · ${{ todo: 'To do', doing: 'In progress', done: 'Done' }[t.col]}`, go: () => go('tickets') }); });
    s.leaves.forEach((l) => { const e = emp(l.empId); if (has(e.name, l.type, l.status, l.reason)) out.push({ type: 'Leave', title: `${e.name} · ${l.type}`, sub: `${fmtDate(l.from)} to ${fmtDate(l.to)} · ${l.status}`, go: () => go('leaves') }); });
    s.announcements.forEach((a) => { if (has(a.title, a.body)) out.push({ type: 'News', title: a.title, sub: a.body, go: () => go('news') }); });
    return out; });
  /* bell: leave requests waiting for you + what employees have been doing (check-ins, ticket updates...) */
  const bellBadge = bellSetup(() => [...S().leaves.filter((l) => l.status === 'pending').map((l) => { const e = S().employees.find((x) => x.id === l.empId) || { name: 'An employee' };
    return { title: `${e.name} requested ${l.type} leave`, sub: `${fmtDate(l.from)} to ${fmtDate(l.to)}${l.reason ? ' · ' + l.reason : ''}`, go: () => go('leaves') }; }),
    ...Activity.list().map((a) => ({ title: a.text, sub: a.sub, old: a.seen, go: () => go(a.view) }))], () => Activity.markSeen());

  /* ---- live alerts: compare the data with the last time and announce what changed ---- */
  let snap = null;
  const take = () => ({ msgs: Object.fromEntries(S().messages.map((m) => [m.id, m])), leaves: Object.fromEntries(S().leaves.map((l) => [l.id, l])), tasks: Object.fromEntries(S().tasks.map((t) => [t.id, t])),
    emps: Object.fromEntries(S().employees.map((e) => [e.id, { status: e.status, checkIn: e.checkIn, checkOut: e.checkOut }])) });
  const COLN = { todo: 'To do', doing: 'In progress', done: 'Done' };
  function changes(a, b) {
    const ev = [], nm = (id) => (S().employees.find((e) => e.id === id) || { name: 'An employee' }).name;
    Object.keys(b.emps).forEach((id) => { if (!a.emps[id]) ev.push({ text: `${nm(id)} created an account`, sub: (S().employees.find((e) => e.id === id) || {}).role || '', view: 'people' }); });
    Object.values(b.msgs).forEach((m) => { if (!a.msgs[m.id] && m.to === 'ADMIN') ev.push({ text: `${nm(m.from)} sent you a message`, sub: m.body, view: 'msg' }); });
    Object.values(b.leaves).forEach((l) => { if (!a.leaves[l.id]) ev.push({ text: `${nm(l.empId)} requested ${l.type} leave`, sub: `${fmtDate(l.from)} to ${fmtDate(l.to)}`, view: 'leaves', keep: false }); });
    Object.values(a.leaves).forEach((l) => { if (!b.leaves[l.id]) ev.push({ text: `${nm(l.empId)} cancelled a leave request`, sub: '', view: 'leaves' }); });
    Object.keys(b.emps).forEach((id) => { const x = a.emps[id], y = b.emps[id]; if (!x) return;
      if (y.checkOut && !x.checkOut) ev.push({ text: `${nm(id)} clocked out`, sub: `at ${y.checkOut}`, view: 'live' });
      else if ((y.status === 'in' || y.status === 'remote') && !(x.status === 'in' || x.status === 'remote')) ev.push({ text: `${nm(id)} clocked in`, sub: `${y.checkIn ? 'at ' + y.checkIn + ' · ' : ''}${y.status === 'remote' ? 'Remote' : 'Office'}`, view: 'live' }); });
    Object.values(b.tasks).forEach((t) => { const o = a.tasks[t.id];
      if (!o && t.by !== 'manager') ev.push({ text: `${nm(t.empId)} added a ticket`, sub: t.title, view: 'tickets' });
      else if (o && o.col !== t.col) ev.push({ text: `${nm(t.empId)} moved TKT-${1000 + t.id} to ${COLN[t.col]}`, sub: t.title, view: 'tickets' }); });
    return ev;
  }
  function checkChanges() {
    const cur = take(); if (snap) { const ev = changes(snap, cur);
      ev.forEach((e) => { if (e.keep !== false) Activity.add(e.text, e.sub, e.view); });
      if (ev.length > 3) notify(`${ev.length} new updates`, 'Open the bell to see them', () => $('#bell').click()); else ev.forEach((e) => notify(e.text, e.sub, () => go(e.view))); }
    snap = cur; bellBadge(); badge();
  }
  onSelfChange = () => { snap = take(); };
  setInterval(bellBadge, 5000);
  startAssistant({ S, go, after: () => { (V[location.hash.slice(1)] || V.home)(); badge(); bellBadge(); } });
  window.addEventListener('themechange', () => (V[location.hash.slice(1)] || V.home)());
  const kpi = (label, val, sub, subCls = '') => `<div class="card kpi"><div class="lbl">${label}</div><b>${val}</b><div class="sub ${subCls}">${sub}</div></div>`;

  const V = {
    home() {
      const s = S(), E = s.employees, present = E.filter(isPresent).length, late = E.filter(isLate), ot = E.filter(isOvertime);
      const pend = s.leaves.filter((l) => l.status === 'pending');
      const byDept = DEPTS.map((d) => E.filter((e) => e.dept === d).length);
      view().innerHTML = `
      <div class="pagehead"><div><h1>Overview</h1><p class="muted">${new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</p></div>
        <button class="btn" id="addEmp">${icon('plus')} Add employee</button></div>
      <div class="grid g4">
        ${kpi('Total employees', E.length, DEPTS.length + ' departments')}
        ${kpi('Present today', Math.round(present / E.length * 100) + '%', `${present} of ${E.length} checked in`, 'up')}
        ${kpi('Late arrivals', late.length, `After ${LATE_AFTER} today`, late.length ? 'down' : '')}
        ${kpi('Pending approvals', pend.length, 'Leave requests', pend.length ? 'down' : '')}</div>
      <div class="grid g21">
        <div class="card"><div class="hd"><h2>Attendance this week</h2><span class="small muted">% of employees present</span></div><div class="chart">${Charts.area(s.trend.map((t) => t.label), s.trend.map((t) => t.pct), { unit: '%' })}</div></div>
        <div class="card"><div class="hd"><h2>Work mode today</h2></div><div class="chart">${Charts.donut([
          { label: 'Office', value: E.filter((e) => e.status === 'in').length, color: '#8a4b1e' }, { label: 'Remote', value: E.filter((e) => e.status === 'remote').length, color: '#4f8a7b' },
          { label: 'On leave', value: E.filter((e) => e.status === 'leave').length, color: '#d89614' }, { label: 'Not checked in', value: E.filter((e) => e.status === 'out').length, color: '#d8cbb8' }], { center: present + '/' + E.length })}</div>
          <div class="legend"><span><i style="background:#8a4b1e"></i>Office</span><span><i style="background:#4f8a7b"></i>Remote</span><span><i style="background:#d89614"></i>Leave</span><span><i style="background:#d8cbb8"></i>Absent</span></div></div></div>
      <div class="grid g2">
        <div class="card"><div class="hd"><h2>Headcount by department</h2></div><div class="chart">${Charts.bars(DEPTS.map((d) => d.slice(0, 6)), byDept, { color: '#8a4b1e' })}</div></div>
        <div class="card"><div class="hd"><h2>Attendance exceptions</h2><span class="small muted">Today / this week</span></div><div class="list">
          ${late.map((e) => `<div class="row">${avatar(e, 'sm')}<div class="grow"><b>${esc(e.name)}</b><div class="small muted">${e.dept}</div></div><span class="small">In at ${e.checkIn}</span>${pill('med', 'Late')}</div>`).join('')
          + ot.slice(0, 3).map((e) => `<div class="row">${avatar(e, 'sm')}<div class="grow"><b>${esc(e.name)}</b><div class="small muted">${e.dept}</div></div><span class="small">${e.hours}h this week</span>${pill('high', 'Overtime')}</div>`).join('')
          || '<div class="empty">No exceptions</div>'}</div></div></div>
      <div class="card"><div class="hd"><h2>Leave requests awaiting approval</h2><button class="btn ghost sm" id="goL">View all</button></div>
        ${pend.length ? `<div class="list">${pend.map((l) => { const e = emp(l.empId, s); return `<div class="row">${avatar(e, 'sm')}<div class="grow"><b>${esc(e.name)}</b><div class="small muted">${l.type} · ${fmtDate(l.from)} – ${fmtDate(l.to)}</div></div></div>`; }).join('')}</div>` : '<div class="empty">Nothing pending</div>'}</div>`;
      $('#addEmp').onclick = V.addEmployee; $('#goL').onclick = () => go('leaves');
    },

    people() {
      let dept = 'All';
      view().innerHTML = `<div class="pagehead"><h1>Employees</h1><div style="display:flex;gap:8px"><button class="btn ghost" id="exp">${icon('down')} Export to Excel</button><button class="btn" id="addEmp">${icon('plus')} Add employee</button></div></div>
      <div class="card"><div style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:14px"><input class="input" id="q" placeholder="Search by name or role" style="flex:1;min-width:200px">
        <div class="tabs" id="dtabs">${['All', ...DEPTS].map((d) => `<button class="chip ${d === 'All' ? 'on' : ''}">${d}</button>`).join('')}</div></div>
        <div class="tablewrap"><table><thead><tr><th>Employee</th><th>ID</th><th>Department</th><th>Status</th><th>Hours (wk)</th><th>Performance</th><th></th></tr></thead><tbody id="tb"></tbody></table></div></div>`;
      const draw = () => { const q = $('#q').value.toLowerCase();
        const rows = S().employees.filter((e) => (dept === 'All' || e.dept === dept) && (e.name + e.role).toLowerCase().includes(q));
        $('#tb').innerHTML = rows.map((e) => `<tr><td><div class="person">${avatar(e, 'sm')}<div><b>${esc(e.name)}</b><div class="small muted">${esc(e.role)}</div></div></div></td><td>${e.id}</td><td>${e.dept}</td>
          <td>${pill(e.status, STATUS_LABEL[e.status])}</td><td>${e.hours}h</td><td style="min-width:120px"><div style="display:flex;gap:8px;align-items:center"><div class="bar" style="flex:1"><i style="width:${e.perf}%"></i></div><span class="small">${e.perf}%</span></div></td>
          <td style="white-space:nowrap"><button class="btn ghost sm" data-view="${e.id}">View</button> <button class="btn bad sm" data-d="${e.id}">Remove</button></td></tr>`).join('') || `<tr><td colspan=7 class="empty">No employees found.</td></tr>`;
        $$('[data-view]').forEach((b) => (b.onclick = () => V.profile(b.dataset.view)));
        $$('[data-d]').forEach((b) => (b.onclick = async () => { if (confirm('Remove this employee and their login, attendance and leave records?') && await act('DELETE', '/api/employees/' + b.dataset.d, null, 'Employee removed')) draw(); })); };
      $('#q').oninput = draw; draw();
      $$('#dtabs .chip').forEach((c) => (c.onclick = () => { dept = c.textContent; $$('#dtabs .chip').forEach((x) => x.classList.toggle('on', x === c)); draw(); }));
      $('#addEmp').onclick = V.addEmployee; $('#exp').onclick = V.exportCsv;
    },

    profile(id) {
      const e = emp(id);
      modal(`<div class="person" style="margin-bottom:16px">${avatar(e, 'lg')}<div><h2>${esc(e.name)}</h2><div class="muted">${esc(e.role)}</div></div></div>
        <dl class="dl"><dt>Employee ID</dt><dd>${e.id}</dd><dt>Department</dt><dd>${e.dept}</dd><dt>Email</dt><dd>${esc(e.email)}</dd><dt>Phone</dt><dd>${e.phone || '—'}</dd>
        <dt>Joined</dt><dd>${e.joined}</dd><dt>Status</dt><dd>${pill(e.status, STATUS_LABEL[e.status])}</dd><dt>Hours this week</dt><dd>${e.hours}h</dd><dt>Performance</dt><dd>${e.perf}%</dd></dl>
        <div style="margin-top:18px;text-align:right"><button class="btn ghost" onclick="this.closest('.modal').remove()">Close</button></div>`);
    },

    addEmployee() {
      modal(`<h2 style="margin-bottom:16px">Add employee</h2><div class="field"><label>Full name</label><input id="n"></div><div class="field"><label>Job title</label><input id="r"></div>
        <div class="field"><label>Department</label><select id="d">${DEPTS.map((d) => `<option>${d}</option>`).join('')}</select></div>
        <div style="text-align:right"><button class="btn" id="ok">Save</button></div>`, (m) => ($('#ok', m).onclick = async () => {
        const n = $('#n', m).value.trim(), r = $('#r', m).value.trim(); if (!n || !r) return toast('Name and job title are required');
        const r2 = await act('POST', '/api/employees', { name: n, role: r, dept: $('#d', m).value }); if (!r2) return;
        m.remove(); (V[location.hash.slice(1)] || V.home)();
        modal(`<h2 style="margin-bottom:6px">Employee added</h2><p class="muted" style="margin-bottom:16px">Give ${esc(n)} these sign-in details. They should change the password after their first login (My profile, Security).</p>
          <dl class="dl"><dt>Sign-in page</dt><dd>${location.origin}/employee.html</dd><dt>Email</dt><dd><b>${esc(r2.email)}</b></dd><dt>Password</dt><dd><b>${esc(r2.password)}</b></dd></dl>
          <div style="margin-top:18px;display:flex;gap:8px;justify-content:flex-end"><button class="btn ghost" id="cp">Copy details</button><button class="btn" onclick="this.closest('.modal').remove()">Done</button></div>`,
          (m2) => ($('#cp', m2).onclick = () => { navigator.clipboard.writeText(`Sign in: ${location.origin}/employee.html
Email: ${r2.email}
Password: ${r2.password}`).then(() => toast('Copied'), () => toast('Copy failed')); })); }));
    },

    exportCsv() {
      const rows = [['ID', 'Name', 'Role', 'Department', 'Status', 'Check-in', 'Hours', 'Performance'], ...S().employees.map((e) => [e.id, e.name, e.role, e.dept, STATUS_LABEL[e.status], e.checkIn, e.hours, e.perf])];
      exportExcel('employees.xlsx', 'Employees', rows); toast('Report downloaded');
    },

    tickets() {
      let who = 'all', st = 'all', q = '';
      const COL = { todo: 'To do', doing: 'In progress', done: 'Done' }, COLCLS = { todo: 'plain', doing: 'remote', done: 'done' }, PRI = { high: 'High', med: 'Medium', low: 'Low' };
      const code = (t) => 'TKT-' + (1000 + t.id);
      const form = (t) => { const e = t || { empId: who !== 'all' ? who : S().employees[0].id, title: '', pri: 'med', col: 'todo', due: '' };
        modal(`<h2 style="margin-bottom:16px">${t ? 'Edit ' + code(t) : 'New ticket'}</h2><div class="field"><label>Title</label><input id="tt" value="${esc(e.title)}" maxlength="120"></div>
          <div class="field"><label>Assigned to</label><select id="tw">${S().employees.map((x) => `<option value="${x.id}" ${x.id === e.empId ? 'selected' : ''}>${esc(x.name)} (${esc(x.dept)})</option>`).join('')}</select></div>
          <div class="grid g2" style="gap:0 12px"><div class="field"><label>Priority</label><select id="tp">${Object.keys(PRI).map((k) => `<option value="${k}" ${k === e.pri ? 'selected' : ''}>${PRI[k]}</option>`).join('')}</select></div>
          <div class="field"><label>Status</label><select id="tc">${Object.keys(COL).map((k) => `<option value="${k}" ${k === e.col ? 'selected' : ''}>${COL[k]}</option>`).join('')}</select></div></div>
          <div class="field"><label>Due date</label><input id="td" type="date" value="${e.due || ''}"></div>
          <div style="display:flex;gap:8px;justify-content:flex-end">${t ? '<button class="btn bad" id="tdel" style="margin-right:auto">Delete</button>' : ''}<button class="btn ghost" id="tx">Cancel</button><button class="btn" id="tok">${t ? 'Save' : 'Assign ticket'}</button></div>`, (m) => {
          $('#tx', m).onclick = () => m.remove();
          if (t) $('#tdel', m).onclick = async () => { if (confirm('Delete this ticket?') && await act('DELETE', '/api/tickets/' + t.id, null, 'Ticket deleted')) { m.remove(); draw(); } };
          $('#tok', m).onclick = async () => { const body = { title: $('#tt', m).value, empId: $('#tw', m).value, pri: $('#tp', m).value, col: $('#tc', m).value, due: $('#td', m).value };
            if (await act(t ? 'PUT' : 'POST', '/api/tickets' + (t ? '/' + t.id : ''), body, t ? 'Ticket updated' : 'Ticket assigned to ' + emp(body.empId).name)) { m.remove(); draw(); } }; }); };
      view().innerHTML = `<div class="pagehead"><div><h1>Tickets</h1><p class="muted">Who is working on what</p></div><div style="display:flex;gap:8px"><button class="btn ghost" id="texp">${icon('down')} Export to Excel</button><button class="btn" id="tnew">${icon('plus')} New ticket</button></div></div>
        <div class="grid g21"><div class="card"><div style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:14px"><input class="input" id="tq" placeholder="Search tickets" style="flex:1;min-width:160px">
          <select class="input" id="tf"><option value="all">All employees</option>${S().employees.map((e) => `<option value="${e.id}">${esc(e.name)}</option>`).join('')}</select>
          <div class="tabs" id="ttabs">${[['all', 'All'], ...Object.entries(COL)].map(([k, l]) => `<button class="chip ${k === 'all' ? 'on' : ''}" data-k="${k}">${l}</button>`).join('')}</div></div>
          <div class="tablewrap"><table><thead><tr><th>Ticket</th><th>Assigned to</th><th>Priority</th><th>Status</th><th>Due</th><th></th></tr></thead><tbody id="ttb"></tbody></table></div></div>
          <div class="card"><div class="hd"><h2>Workload</h2><span class="small muted">open tickets</span></div><div id="wl" class="list"></div></div></div>`;
      const draw = () => { const T = S().tasks, od = today();
        const rows = T.filter((t) => (who === 'all' || t.empId === who) && (st === 'all' || t.col === st) && (code(t) + ' ' + t.title + ' ' + emp(t.empId).name).toLowerCase().includes(q)).sort((a, b) => (a.col === 'done') - (b.col === 'done') || b.id - a.id);
        $('#ttb').innerHTML = rows.map((t) => { const e = emp(t.empId);
          return `<tr><td><b>${code(t)}</b><div>${esc(t.title)}</div>${t.by === 'manager' ? '<div class="small muted">Assigned by manager</div>' : ''}</td><td><div class="person">${avatar(e, 'sm')}<div><b>${esc(e.name)}</b><div class="small muted">${esc(e.dept)}</div></div></div></td>
            <td>${pill(t.pri, PRI[t.pri])}</td><td>${pill(COLCLS[t.col], COL[t.col])}</td><td style="white-space:nowrap" class="${t.due && t.due < od && t.col !== 'done' ? 'down' : ''}">${t.due ? fmtDate(t.due) : '-'}</td><td><button class="btn ghost sm" data-e="${t.id}">Edit</button></td></tr>`; }).join('') || '<tr><td colspan=6 class="empty">No tickets found.</td></tr>';
        $$('[data-e]').forEach((b) => (b.onclick = () => form(T.find((t) => t.id === +b.dataset.e))));
        const load = S().employees.map((e) => ({ e, open: T.filter((t) => t.empId === e.id && t.col !== 'done').length, done: T.filter((t) => t.empId === e.id && t.col === 'done').length })).filter((x) => x.open || x.done).sort((a, b) => b.open - a.open), mx = Math.max(1, ...load.map((x) => x.open));
        $('#wl').innerHTML = load.map((x) => `<div class="row clickable" data-w="${x.e.id}">${avatar(x.e, 'sm')}<div class="grow"><b>${esc(x.e.name)}</b><div class="bar" style="margin-top:5px"><i style="width:${x.open / mx * 100}%"></i></div></div><span class="small">${x.open} open</span></div>`).join('') || '<div class="empty">No tickets yet.</div>';
        $$('[data-w]').forEach((r) => (r.onclick = () => { who = r.dataset.w; $('#tf').value = who; draw(); })); };
      $('#tq').oninput = (e) => { q = e.target.value.toLowerCase(); draw(); }; $('#tf').onchange = (e) => { who = e.target.value; draw(); };
      $$('#ttabs .chip').forEach((c) => (c.onclick = () => { st = c.dataset.k; $$('#ttabs .chip').forEach((x) => x.classList.toggle('on', x === c)); draw(); }));
      $('#tnew').onclick = () => form(null);
      $('#texp').onclick = () => { exportExcel('tickets-' + today() + '.xlsx', 'Tickets', [['Ticket', 'Title', 'Assigned to', 'Department', 'Priority', 'Status', 'Due date'], ...S().tasks.map((t) => [code(t), t.title, emp(t.empId).name, emp(t.empId).dept, PRI[t.pri], COL[t.col], t.due])]); toast('Tickets exported'); };
      draw();
    },

    msg() {
      const s = S(), typed = $('#mt') ? $('#mt').value : '', keep = $('.bubbles') ? $('.bubbles').scrollTop : null, convos = {};
      s.messages.forEach((m) => { const o = m.from === 'ADMIN' ? m.to : m.from; if (o !== 'ADMIN') (convos[o] = convos[o] || []).push(m); });
      if (adminChat && !convos[adminChat]) convos[adminChat] = [];
      const ids = Object.keys(convos).sort((a, b) => (convos[b].length ? convos[b][convos[b].length - 1].id : 1e12) - (convos[a].length ? convos[a][convos[a].length - 1].id : 1e12));
      const thread = adminChat ? convos[adminChat] : null, p = adminChat ? emp(adminChat) : null;
      view().innerHTML = `<div class="pagehead"><div><h1>Messages</h1><p class="muted">Chat with your employees</p></div><button class="btn" id="newm">${icon('plus')} New message</button></div>
        <div class="card chat"><div class="convos">${ids.map((id) => { const e = emp(id), l = convos[id][convos[id].length - 1], un = convos[id].filter((m) => m.to === 'ADMIN' && !m.read).length;
          return `<button class="convo ${id === adminChat ? 'on' : ''}" data-c="${id}">${avatar(e, 'sm')}<div class="grow"><b>${esc(e.name)}</b><div class="prev">${l ? (l.from === 'ADMIN' ? 'You: ' : '') + esc(l.body) : 'No messages yet'}</div></div>${un ? `<span class="unread">${un}</span>` : ''}</button>`; }).join('') || '<div class="empty">No conversations yet.<br>Use "New message" or ask the assistant.</div>'}</div>
          <div class="thread">${thread ? `<div class="th">${avatar(p, 'sm')}<div><b>${esc(p.name)}</b><div class="small muted">${esc(p.role)} · ${esc(p.dept)}</div><div class="small muted">${esc(p.email || '')}</div></div></div>
            <div class="bubbles">${thread.map((m) => `<div class="mw ${m.from === 'ADMIN' ? 'me' : ''}"><div class="bubble ${m.from === 'ADMIN' ? 'me' : ''}">${esc(m.body)}<small>${new Date(m.at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}, ${new Date(m.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</small></div></div>`).join('') || '<div class="empty">Say hello to ' + esc(p.name.split(' ')[0]) + '.</div>'}</div>
            <div class="reply"><textarea id="mt" rows="2" maxlength="1000" placeholder="Write a message (Enter to send, Shift+Enter for a new line)"></textarea><button class="btn" id="ms">Send</button></div>`
          : '<div class="empty" style="margin:auto">Select a conversation, or start a new message.</div>'}</div></div>`;
      if (thread) { const b = $('.bubbles'); b.scrollTop = keep === null ? b.scrollHeight : (typed ? keep : b.scrollHeight); $('#mt').value = typed;
        const send = async () => { const t = $('#mt').value.trim(); if (!t) return toast('Type a message first'); $('#ms').disabled = true;
          if (await act('POST', '/api/admin/messages', { to: adminChat, body: t })) { $('#mt').value = ''; V.msg(); } else $('#ms').disabled = false; };
        $('#ms').onclick = send; $('#mt').onkeydown = (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } };
        if (thread.some((m) => m.to === 'ADMIN' && !m.read)) act('POST', '/api/admin/messages/read', { with: adminChat }).then(() => { badge(); if (location.hash === '#msg') V.msg(); }); }
      $$('.convo').forEach((b) => (b.onclick = () => { adminChat = b.dataset.c; V.msg(); $('#mt') && $('#mt').focus(); }));
      $('#newm').onclick = () => modal(`<h2 style="margin-bottom:16px">New message</h2><div class="field"><label>To</label><select id="to">${s.employees.map((e) => `<option value="${e.id}">${esc(e.name)} · ${esc(e.dept)}</option>`).join('')}</select></div>
        <div class="field"><label>Message</label><textarea id="mb" rows="4" maxlength="1000"></textarea></div><div style="text-align:right"><button class="btn" id="mk">Send</button></div>`, (m) => {
        $('#mb', m).focus(); $('#mk', m).onclick = async () => { const body = $('#mb', m).value.trim(); if (!body) return toast('Type a message first');
          if (await act('POST', '/api/admin/messages', { to: $('#to', m).value, body }, 'Message sent')) { adminChat = $('#to', m).value; m.remove(); V.msg(); } }; });
    },

    live() {
      let f = 'all', dp = 'All', q = '';
      const mins = (t) => (t ? +t.slice(0, 2) * 60 + +t.slice(3, 5) : null);
      const worked = (e) => { if (!e.checkIn) return '—'; const n = new Date(), end = e.checkOut ? mins(e.checkOut) : n.getHours() * 60 + n.getMinutes(), m = Math.max(0, end - mins(e.checkIn)); return `${Math.floor(m / 60)}h ${pad(m % 60)}m`; };
      const OPTS = [['in', 'Present – Office'], ['remote', 'Present – Remote'], ['leave', 'On leave'], ['out', 'Absent']];
      const patch = (id, p) => act('PUT', '/api/attendance/' + id, p);
      const setStatus = (id, st) => patch(id, { status: st, checkIn: emp(id).checkIn, checkOut: '' });
      view().innerHTML = `<div class="pagehead"><div><h1>Attendance</h1><p class="muted">${new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</p></div>
        <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn ghost" id="mAll">Mark all absent as present</button><button class="btn ghost" id="exp">${icon('down')} Export to Excel</button></div></div>
        <div class="grid g4" id="ak"></div>
        <div class="card"><div style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:14px"><input class="input" id="q" placeholder="Search employee" style="flex:1;min-width:180px">
          <select class="input" id="dp"><option>All</option>${DEPTS.map((d) => `<option>${d}</option>`).join('')}</select>
          <div class="tabs" id="ft">${[['all', 'All'], ['in', 'Office'], ['remote', 'Remote'], ['leave', 'On leave'], ['out', 'Absent']].map((x) => `<button class="chip ${x[0] === 'all' ? 'on' : ''}" data-f="${x[0]}">${x[1]}</button>`).join('')}</div></div>
          <div class="tablewrap"><table><thead><tr><th>Employee</th><th>Department</th><th>Status</th><th>Check-in</th><th>Check-out</th><th>Worked</th><th>Actions</th></tr></thead><tbody id="tb"></tbody></table></div></div>`;
      const draw = () => { const E = S().employees, rows = E.filter((e) => (f === 'all' || e.status === f) && (dp === 'All' || e.dept === dp) && (e.name + e.role).toLowerCase().includes(q));
        $('#ak').innerHTML = kpi('Present', E.filter(isPresent).length, `${Math.round(E.filter(isPresent).length / E.length * 100)}% of staff`, 'up') + kpi('Working remotely', E.filter((e) => e.status === 'remote').length, 'Today')
          + kpi('On leave', E.filter((e) => e.status === 'leave').length, 'Approved leave') + kpi('Late / Absent', `${E.filter(isLate).length} / ${E.filter((e) => e.status === 'out').length}`, `Late = after ${LATE_AFTER}`);
        $('#tb').innerHTML = rows.map((e) => `<tr><td><div class="person">${avatar(e, 'sm')}<div><b>${esc(e.name)}</b><div class="small muted">${esc(e.role)}</div></div></div></td><td>${e.dept}</td>
          <td>${pill(e.status, e.status === 'out' ? 'Absent' : STATUS_LABEL[e.status])} ${isLate(e) ? pill('med', 'Late') : ''}</td><td>${e.checkIn || '—'}</td><td>${e.checkOut || (isPresent(e) ? '<span class="muted">Working</span>' : '—')}</td><td>${worked(e)}</td>
          <td style="white-space:nowrap"><select class="input" data-s="${e.id}" style="padding:4px 8px;font-size:12.5px">${OPTS.map((o) => `<option value="${o[0]}" ${o[0] === e.status ? 'selected' : ''}>${o[1]}</option>`).join('')}</select> <button class="btn ghost sm" data-e="${e.id}">Edit time</button></td></tr>`).join('') || '<tr><td colspan=7 class="empty">No records match.</td></tr>';
        $$('[data-s]').forEach((s) => (s.onchange = async () => { const nm = emp(s.dataset.s).name; if (await setStatus(s.dataset.s, s.value)) toast(nm + ' marked ' + OPTS.find((o) => o[0] === s.value)[1]); draw(); }));
        $$('[data-e]').forEach((b) => (b.onclick = () => { const e = emp(b.dataset.e);
          modal(`<h2 style="margin-bottom:4px">Edit attendance</h2><p class="muted" style="margin-bottom:16px">${esc(e.name)} · ${e.dept}</p>
            <div class="field"><label>Status</label><select id="st">${OPTS.map((o) => `<option value="${o[0]}" ${o[0] === e.status ? 'selected' : ''}>${o[1]}</option>`).join('')}</select></div>
            <div class="grid g2" style="gap:10px"><div class="field"><label>Check-in</label><input type="time" id="ci" value="${e.checkIn || ''}"></div><div class="field"><label>Check-out</label><input type="time" id="co" value="${e.checkOut || ''}"></div></div>
            <div style="text-align:right;display:flex;gap:8px;justify-content:flex-end"><button class="btn ghost" onclick="this.closest('.modal').remove()">Cancel</button><button class="btn" id="sv">Save</button></div>`, (m) => ($('#sv', m).onclick = async () => {
            const ci = $('#ci', m).value, co = $('#co', m).value; if (co && ci && co < ci) return toast('Check-out must be after check-in');
            if (!(await patch(e.id, { status: $('#st', m).value, checkIn: ci, checkOut: co }))) return; m.remove(); toast('Attendance updated'); draw(); })); })); };
      draw(); $('#q').oninput = (e) => { q = e.target.value.toLowerCase(); draw(); }; $('#dp').onchange = (e) => { dp = e.target.value; draw(); };
      $$('#ft .chip').forEach((c) => (c.onclick = () => { f = c.dataset.f; $$('#ft .chip').forEach((x) => x.classList.toggle('on', x === c)); draw(); }));
      $('#mAll').onclick = async () => { const n = S().employees.filter((e) => e.status === 'out').length; if (!n) return toast('No absent employees'); if (!confirm(`Mark ${n} absent employee(s) as present (Office)?`)) return;
        for (const e of S().employees.filter((x) => x.status === 'out')) await setStatus(e.id, 'in'); toast(n + ' employee(s) marked present'); draw(); };
      $('#exp').onclick = () => { const rows = [['ID', 'Name', 'Department', 'Status', 'Check-in', 'Check-out', 'Worked'], ...S().employees.map((e) => [e.id, e.name, e.dept, STATUS_LABEL[e.status], e.checkIn, e.checkOut || '', worked(e)])];
        exportExcel('attendance-' + today() + '.xlsx', 'Attendance', rows); toast('Attendance exported'); };
    },

    leaves() {
      let tab = 'pending', dp = 'All', q = '';
      const QUOTA = { Annual: 18, Casual: 8, Sick: 10 };
      const usedBy = (s, id, type) => s.leaves.filter((l) => l.empId === id && l.type === type && l.status === 'approved').reduce((a, l) => a + days(l.from, l.to), 0);
      const overlaps = (s, l) => s.leaves.filter((o) => o.id !== l.id && o.status !== 'rejected' && emp(o.empId, s).dept === emp(l.empId, s).dept && o.from <= l.to && o.to >= l.from);
      const decide = (id, status, comment) => act('POST', '/api/leaves/' + id + '/decide', { status, comment: comment || '' });
      view().innerHTML = `<div class="pagehead"><h1>Leave requests</h1><button class="btn ghost" id="exp">${icon('down')} Export to Excel</button></div><div class="grid g4" id="lk"></div>
        <div class="card"><div style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:14px"><input class="input" id="q" placeholder="Search employee or leave type" style="flex:1;min-width:180px">
          <select class="input" id="dp"><option>All</option>${DEPTS.map((d) => `<option>${d}</option>`).join('')}</select>
          <div class="tabs" id="lt">${[['pending', 'Pending'], ['approved', 'Approved'], ['rejected', 'Rejected'], ['all', 'All']].map((x) => `<button class="chip ${x[0] === tab ? 'on' : ''}" data-t="${x[0]}">${x[1]}</button>`).join('')}</div></div>
          <div class="tablewrap"><table><thead><tr><th>Employee</th><th>Type</th><th>Dates</th><th>Days</th><th>Reason</th><th>Status</th><th>Actions</th></tr></thead><tbody id="tb"></tbody></table></div></div>`;
      const detail = (id) => { const s = S(), l = s.leaves.find((x) => x.id == id), e = emp(l.empId, s), ov = overlaps(s, l), n = days(l.from, l.to), left = QUOTA[l.type] - usedBy(s, e.id, l.type);
        modal(`<div class="person" style="margin-bottom:16px">${avatar(e)}<div><h2>${esc(e.name)}</h2><div class="muted">${esc(e.role)} · ${e.dept}</div></div></div>
          <dl class="dl"><dt>Leave type</dt><dd>${l.type}</dd><dt>Dates</dt><dd>${fmtDate(l.from)} – ${fmtDate(l.to)} (${n} day${n > 1 ? 's' : ''})</dd><dt>Reason</dt><dd>${esc(l.reason)}</dd>
          <dt>${l.type} balance</dt><dd>${left} day(s) remaining of ${QUOTA[l.type]}</dd><dt>Team overlap</dt><dd>${ov.length ? ov.map((o) => esc(emp(o.empId, s).name) + ' (' + fmtDate(o.from) + '–' + fmtDate(o.to) + ')').join(', ') : 'None'}</dd>
          <dt>Status</dt><dd>${pill(l.status)}${l.decidedOn ? ` <span class="small muted">on ${fmtDate(l.decidedOn)}</span>` : ''}</dd></dl>
          ${l.status === 'pending' ? `<div class="field" style="margin-top:16px"><label>Comment to employee (optional)</label><textarea id="cm" rows="2"></textarea></div>
            <div style="display:flex;gap:8px;justify-content:flex-end"><button class="btn ghost" onclick="this.closest('.modal').remove()">Close</button><button class="btn bad" id="rj">Reject</button><button class="btn ok" id="ap">Approve</button></div>`
          : `${l.comment ? `<p style="margin-top:12px"><span class="muted">Comment:</span> ${esc(l.comment)}</p>` : ''}<div style="display:flex;gap:8px;justify-content:flex-end;margin-top:16px"><button class="btn ghost" onclick="this.closest('.modal').remove()">Close</button><button class="btn ghost" id="rv">Revert to pending</button></div>`}`, (m) => {
          const done = (st, msg) => { m.remove(); toast(msg); draw(); badge(); };
          if (l.status === 'pending') { $('#ap', m).onclick = async () => { await decide(id, 'approved', $('#cm', m).value.trim()); done(0, 'Leave approved'); };
            $('#rj', m).onclick = async () => { await decide(id, 'rejected', $('#cm', m).value.trim()); done(0, 'Leave rejected'); }; }
          else $('#rv', m).onclick = async () => { await decide(id, 'pending', ''); done(0, 'Request moved back to pending'); }; }); };
      const draw = () => { const s = S(), all = s.leaves, mo = today().slice(0, 7);
        $('#lk').innerHTML = kpi('Pending', all.filter((l) => l.status === 'pending').length, 'Awaiting decision', all.some((l) => l.status === 'pending') ? 'down' : '') + kpi('Approved this month', all.filter((l) => l.status === 'approved' && l.from.slice(0, 7) === mo).length, 'Requests')
          + kpi('Rejected', all.filter((l) => l.status === 'rejected').length, 'All time') + kpi('Off today', s.employees.filter((e) => e.status === 'leave').length, 'Employees');
        const rows = all.filter((l) => { const e = emp(l.empId, s); return (tab === 'all' || l.status === tab) && (dp === 'All' || e.dept === dp) && (e.name + l.type).toLowerCase().includes(q); }).sort((a, b) => b.id - a.id);
        $('#tb').innerHTML = rows.map((l) => { const e = emp(l.empId, s), c = overlaps(s, l).length; return `<tr><td><div class="person">${avatar(e, 'sm')}<div><b>${esc(e.name)}</b><div class="small muted">${e.dept}</div></div></div></td><td>${l.type}</td><td>${fmtDate(l.from)} – ${fmtDate(l.to)}</td><td>${days(l.from, l.to)}</td>
          <td>${esc(l.reason)}${c && l.status === 'pending' ? `<div class="small" style="color:var(--warn)">Overlaps with ${c} colleague(s)</div>` : ''}</td><td>${pill(l.status)}</td>
          <td style="white-space:nowrap">${l.status === 'pending' ? `<button class="btn ok sm" data-a="${l.id}">Approve</button> ` : ''}<button class="btn ghost sm" data-r="${l.id}">${l.status === 'pending' ? 'Review' : 'Details'}</button></td></tr>`; }).join('') || `<tr><td colspan=7 class="empty">No ${tab === 'all' ? '' : tab} requests.</td></tr>`;
        $$('[data-a]').forEach((b) => (b.onclick = async () => { await decide(b.dataset.a, 'approved'); toast('Leave approved'); draw(); badge(); }));
        $$('[data-r]').forEach((b) => (b.onclick = () => detail(b.dataset.r))); };
      draw(); $('#q').oninput = (e) => { q = e.target.value.toLowerCase(); draw(); }; $('#dp').onchange = (e) => { dp = e.target.value; draw(); };
      $$('#lt .chip').forEach((c) => (c.onclick = () => { tab = c.dataset.t; $$('#lt .chip').forEach((x) => x.classList.toggle('on', x === c)); draw(); }));
      $('#exp').onclick = () => { const s = S(), rows = [['Employee', 'Department', 'Type', 'From', 'To', 'Days', 'Status', 'Comment'], ...s.leaves.map((l) => [emp(l.empId, s).name, emp(l.empId, s).dept, l.type, l.from, l.to, days(l.from, l.to), l.status, l.comment || ''])];
        exportExcel('leaves.xlsx', 'Leaves', rows); toast('Leave report exported'); };
    },

    me() {
      const P = DB.me;
      const s = S(), decided = s.leaves.filter((l) => l.status !== 'pending').length;
      view().innerHTML = `<div class="pagehead"><h1>My profile</h1></div>
      <div class="grid g12"><div class="card" style="text-align:center">${avatar({ name: P.name, color: '#5a2f12' }, 'lg')}<h2 style="margin-top:12px">${esc(P.name)}</h2><p class="muted">${esc(P.title)}</p><p class="small muted">${esc(P.location)}</p>
        <hr style="border:0;border-top:1px solid var(--line);margin:16px 0"><dl class="dl" style="grid-template-columns:1fr auto;text-align:left"><dt>Employees managed</dt><dd>${s.employees.length}</dd><dt>Leave decisions</dt><dd>${decided}</dd><dt>Pending approvals</dt><dd>${s.leaves.length - decided}</dd></dl></div>
        <div style="display:flex;flex-direction:column;gap:18px"><div class="card"><div class="hd"><h2>Personal information</h2></div><div class="grid g2" style="gap:0 14px">
          <div class="field"><label>Full name</label><input id="pn" value="${esc(P.name)}"></div><div class="field"><label>Job title</label><input id="pt" value="${esc(P.title)}"></div>
          <div class="field"><label>Email</label><input id="pe" type="email" value="${esc(P.email)}" disabled></div><div class="field"><label>Phone</label><input id="pp" value="${esc(P.phone)}"></div>
          <div class="field"><label>Office location</label><input id="pl" value="${esc(P.location)}"></div></div><div style="text-align:right"><button class="btn" id="sv">Save changes</button></div></div>
        ${pwCard()}</div></div>`;
      $('#sv').onclick = async () => { const n = $('#pn').value.trim(); if (!n) return toast('Name is required');
        if (!(await act('PATCH', '/api/profile', { name: n, title: $('#pt').value, phone: $('#pp').value, location: $('#pl').value }, 'Profile saved'))) return;
        $('.userbox .name b').textContent = n; V.me(); };
      pwBind();
    },

    reports() {
      const s = S(), E = s.employees;
      view().innerHTML = `<div class="pagehead"><h1>Reports</h1><div style="display:flex;gap:8px"><button class="btn ghost" id="e1">${icon('down')} Employees (Excel)</button><button class="btn ghost" id="e2">${icon('down')} Leaves (Excel)</button></div></div>
      <div class="card"><div class="hd"><h2>Department summary</h2></div><div class="tablewrap"><table><thead><tr><th>Department</th><th>Headcount</th><th>Present</th><th>Late</th><th>Avg hours / wk</th><th>Avg performance</th></tr></thead><tbody>
      ${DEPTS.map((d) => { const g = E.filter((e) => e.dept === d), n = g.length || 1; return `<tr><td>${d}</td><td>${g.length}</td><td>${g.filter(isPresent).length}</td><td>${g.filter(isLate).length}</td><td>${(g.reduce((a, e) => a + e.hours, 0) / n).toFixed(1)}</td><td>${Math.round(g.reduce((a, e) => a + e.perf, 0) / n)}%</td></tr>`; }).join('')}</tbody></table></div></div>
      <div class="card"><div class="hd"><h2>Average weekly hours by department</h2></div><div class="chart">${Charts.bars(DEPTS.map((d) => d.slice(0, 6)), DEPTS.map((d) => { const g = E.filter((e) => e.dept === d); return +(g.reduce((a, e) => a + e.hours, 0) / (g.length || 1)).toFixed(1); }), { color: '#8a4b1e', unit: 'h' })}</div></div>`;
      $('#e1').onclick = V.exportCsv;
      $('#e2').onclick = () => { const rows = [['Employee', 'Type', 'From', 'To', 'Days', 'Status'], ...s.leaves.map((l) => [emp(l.empId, s).name, l.type, l.from, l.to, days(l.from, l.to), l.status])];
        exportExcel('leaves.xlsx', 'Leaves', rows); toast('Report downloaded'); };
    },

    news() {
      const draw = () => { const A = [...S().announcements].sort((a, b) => b.pinned - a.pinned || b.id - a.id);
        $('#al').innerHTML = A.map((a) => `<div class="row"><div class="grow"><b>${esc(a.title)}</b> ${a.pinned ? pill('plain', 'Pinned') : ''}<div class="muted small">${fmtDate(a.date)}</div><div>${esc(a.body)}</div></div><div style="display:flex;gap:6px"><button class="btn ghost sm" data-p="${a.id}">${a.pinned ? 'Unpin' : 'Pin'}</button><button class="btn bad sm" data-x="${a.id}">Delete</button></div></div>`).join('') || '<div class="empty">No announcements</div>';
        $$('[data-p]').forEach((b) => (b.onclick = async () => { const cur = S().announcements.find((x) => x.id == b.dataset.p).pinned; if (await act('PATCH', '/api/announcements/' + b.dataset.p, { pinned: !cur }, cur ? 'Announcement unpinned' : 'Announcement pinned')) draw(); }));
        $$('[data-x]').forEach((b) => (b.onclick = async () => { if (await act('DELETE', '/api/announcements/' + b.dataset.x, null, 'Announcement deleted')) draw(); })); };
      view().innerHTML = `<div class="pagehead"><h1>Announcements</h1></div><div class="grid g12"><div class="card"><div class="hd"><h2>New announcement</h2></div>
        <div class="field"><label>Title</label><input id="t"></div><div class="field"><label>Message</label><textarea id="b" rows="4"></textarea></div>
        <label class="small"><input type="checkbox" id="p"> Pin to top</label><br><br><button class="btn" id="pub">Publish</button></div>
        <div class="card"><div class="hd"><h2>Published</h2></div><div class="list" id="al"></div></div></div>`;
      draw(); $('#pub').onclick = async () => { const t = $('#t').value.trim(); if (!t) return toast('Enter a title');
        if (!(await act('POST', '/api/announcements', { title: t, body: $('#b').value, pinned: $('#p').checked }, 'Published to all employees'))) return;
        $('#t').value = $('#b').value = ''; draw(); };
    },
  };
  go(location.hash.slice(1) in V ? location.hash.slice(1) : 'home', true);
}
auth('admin', { title: 'Administrator sign in', hint: 'HR and management access', demo: 'admin@company.com / admin123' }, startAdmin);
