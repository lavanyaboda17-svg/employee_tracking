"""Employee Tracker backend (Flask + PostgreSQL).
Run:  python app.py      then open http://localhost:5000/employee.html  or  /admin.html
"""
import os
import re
from datetime import date, datetime, timedelta
from functools import wraps

from flask import Flask, g, jsonify, redirect, request
from itsdangerous import BadSignature, URLSafeTimedSerializer
from werkzeug.security import check_password_hash, generate_password_hash

from db import run

FRONTEND = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "frontend")
app = Flask(__name__, static_folder=FRONTEND, static_url_path="")
app.secret_key = os.getenv("SECRET_KEY", "change-me-in-backend-.env")
app.config.update(SESSION_COOKIE_HTTPONLY=True, SESSION_COOKIE_SAMESITE="Lax", PERMANENT_SESSION_LIFETIME=timedelta(hours=12))

LEAVE_QUOTA = {"Annual": 18, "Casual": 8, "Sick": 10}
LATE_AFTER = "09:15"
DEPTS = ["Engineering", "Design", "Sales", "Support", "HR", "Finance"]
COLORS = ["#2f4ac0", "#0f766e", "#7c3aed", "#b45309", "#be123c", "#0369a1", "#4d7c0f", "#475569"]
NEW_EMPLOYEE_PASSWORD = "welcome123"


# ---------------------------------------------------------------- helpers
HASH_METHOD = "pbkdf2:sha256:260000"  # secure, but fast enough that sign-in does not feel slow


def hash_pw(pw):
    return generate_password_hash(pw, method=HASH_METHOD)


def fail(message, code=400):
    return jsonify(error=message), code


TOKEN_HOURS = 12
tokens = URLSafeTimedSerializer(app.secret_key, salt="login")


def site_login():
    """Each browser TAB keeps its own sign-in token (in sessionStorage) and sends it as 'Authorization: Bearer ...'.
    So you can be signed in as two different employees in two tabs, and as admin in a third, without mixing them up.
    The X-Role header says which site (admin.html / employee.html) is asking."""
    site = request.headers.get("X-Role")
    auth = request.headers.get("Authorization", "")
    if site not in ("admin", "employee") or not auth.startswith("Bearer "):
        return site, None
    try:
        data = tokens.loads(auth[7:], max_age=TOKEN_HOURS * 3600)
    except BadSignature:
        return site, None
    return site, (data if data.get("role") == site else None)


def login_required(role=None):
    """Protect a route. role='admin' or 'employee' limits who may call it."""
    def wrap(fn):
        @wraps(fn)
        def inner(*a, **kw):
            site, login = site_login()
            if not login:
                return fail("Please sign in.", 401)
            if role and site != role:
                return fail("You do not have permission to do this.", 403)
            if not run("SELECT 1 FROM users WHERE id=%s", (login["user_id"],), fetch="one"):  # account was removed
                return fail("Please sign in.", 401)
            g.user_id, g.role, g.emp_id = login["user_id"], site, login.get("emp_id")
            return fn(*a, **kw)
        return inner
    return wrap


def notify_employee(emp_id, text, sub="", view="day"):
    """Save a notification for one employee (they see it in the bell next time the page loads, even if they were offline)."""
    run("INSERT INTO notifications (employee_id, text, sub, view) VALUES (%s,%s,%s,%s)", (emp_id, text, sub, view))


def notify_everyone(text, sub="", view="day"):
    run("INSERT INTO notifications (employee_id, text, sub, view) SELECT id, %s, %s, %s FROM employees", (text, sub, view))


def hhmm(t):
    return t.strftime("%H:%M") if t else ""


def parse_day(s):
    try:
        return datetime.strptime(s, "%Y-%m-%d").date()
    except (TypeError, ValueError):
        return None


def parse_time(s):
    if not s:
        return None
    try:
        return datetime.strptime(s[:5], "%H:%M").time()
    except ValueError:
        return None


def leave_days(a, b):
    return (b - a).days + 1


def leave_used(emp_id, leave_type):
    rows = run("SELECT from_date, to_date FROM leaves WHERE employee_id=%s AND type=%s AND status <> 'rejected'", (emp_id, leave_type), fetch="all")
    return sum(leave_days(r["from_date"], r["to_date"]) for r in rows)


# ---------------------------------------------------------------- pages
@app.route("/")
def home():
    return redirect("/employee.html")


@app.route("/admin")
def admin_page():
    return redirect("/admin.html")


@app.route("/employee")
def employee_page():
    return redirect("/employee.html")


# ---------------------------------------------------------------- login
@app.post("/api/login")
def login():
    data = request.get_json(silent=True) or {}
    role, email, password = data.get("role"), (data.get("email") or "").strip().lower(), data.get("password") or ""
    user = run("SELECT * FROM users WHERE email=%s", (email,), fetch="one")
    if not user or user["role"] != role or not check_password_hash(user["password_hash"], password):
        return fail("Incorrect email or password.", 401)
    if not user["password_hash"].startswith(HASH_METHOD + "$"):  # upgrade older, slower hashes
        run("UPDATE users SET password_hash=%s WHERE id=%s", (hash_pw(password), user["id"]))
    token = tokens.dumps({"role": role, "user_id": user["id"], "emp_id": user["employee_id"]})
    return jsonify(ok=True, token=token)


SIGNUP_CODE = os.getenv("SIGNUP_CODE", "").strip()  # optional: set in .env so only people who know the code can create an account


@app.get("/api/signup-info")
def signup_info():
    return jsonify(codeRequired=bool(SIGNUP_CODE), departments=DEPTS)


@app.post("/api/signup")
def signup():
    """An employee creates their own account (employee site only). It appears in the admin's Employees list straight away."""
    d = request.get_json(silent=True) or {}
    name, title, dept = re.sub(r"\s+", " ", (d.get("name") or "").strip()), (d.get("role") or "").strip(), d.get("dept")
    email, password = (d.get("email") or "").strip().lower(), d.get("password") or ""
    if SIGNUP_CODE and (d.get("code") or "").strip() != SIGNUP_CODE:
        return fail("The access code is not correct. Ask your manager for it.", 403)
    if not re.fullmatch(r"[A-Za-z][A-Za-z .'-]{1,59}", name):
        return fail("Enter your full name using letters only.")
    if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", email):
        return fail("Enter a valid email address.")
    if not title or len(title) > 60:
        return fail("Enter your job title.")
    if dept not in DEPTS:
        return fail("Choose your department.")
    if len(password) < 6:
        return fail("Password must be at least 6 characters.")
    if run("SELECT 1 FROM users WHERE email=%s", (email,), fetch="one") or run("SELECT 1 FROM employees WHERE email=%s", (email,), fetch="one"):
        return fail("An account with this email already exists. Try signing in.")
    n = run("SELECT COALESCE(MAX(SUBSTRING(id FROM 2)::int), 100) + 1 AS n FROM employees", fetch="one")["n"]
    emp_id = f"E{n}"
    count = run("SELECT COUNT(*) AS c FROM employees", fetch="one")["c"]
    run("INSERT INTO employees (id, name, job_title, dept, email, color) VALUES (%s,%s,%s,%s,%s,%s)", (emp_id, name, title, dept, email, COLORS[count % len(COLORS)]))
    user = run("INSERT INTO users (email, password_hash, role, employee_id) VALUES (%s,%s,'employee',%s) RETURNING id", (email, hash_pw(password), emp_id), fetch="one")
    token = tokens.dumps({"role": "employee", "user_id": user["id"], "emp_id": emp_id})
    return jsonify(ok=True, token=token, id=emp_id)


@app.post("/api/logout")
def logout():
    return jsonify(ok=True)  # the browser tab simply forgets its token


@app.get("/api/me")
def me():
    site, login = site_login()
    if login and not run("SELECT 1 FROM users WHERE id=%s", (login["user_id"],), fetch="one"):
        login = None
    return jsonify(role=site if login else None)


@app.post("/api/password")
@login_required()
def change_password():
    data = request.get_json(silent=True) or {}
    user = run("SELECT * FROM users WHERE id=%s", (g.user_id,), fetch="one")
    if not check_password_hash(user["password_hash"], data.get("current") or ""):
        return fail("Current password is incorrect.")
    new = data.get("new") or ""
    if len(new) < 6:
        return fail("New password must be at least 6 characters.")
    run("UPDATE users SET password_hash=%s WHERE id=%s", (hash_pw(new), user["id"]))
    return jsonify(ok=True)


# ---------------------------------------------------------------- bootstrap: everything the page needs in one call
@app.get("/api/bootstrap")
@login_required()
def bootstrap():
    role, my_id = g.role, g.emp_id
    today = date.today()
    now = datetime.now()

    employees = run("SELECT * FROM employees ORDER BY id", fetch="all")
    att_today = {r["employee_id"]: r for r in run("SELECT * FROM attendance WHERE day=%s", (today,), fetch="all")}
    on_leave_today = {r["employee_id"] for r in run(
        "SELECT employee_id FROM leaves WHERE status='approved' AND %s BETWEEN from_date AND to_date", (today,), fetch="all")}

    hours = {}  # worked hours in the last 7 days
    for r in run("SELECT * FROM attendance WHERE day > %s AND check_in IS NOT NULL", (today - timedelta(days=7),), fetch="all"):
        start = datetime.combine(r["day"], r["check_in"])
        end = datetime.combine(r["day"], r["check_out"]) if r["check_out"] else (now if r["day"] == today else start)
        hours[r["employee_id"]] = hours.get(r["employee_id"], 0) + max(0, (end - start).total_seconds() / 3600)

    out_emps = []
    for e in employees:
        a = att_today.get(e["id"])
        status = a["status"] if a else ("leave" if e["id"] in on_leave_today else "out")
        item = {"id": e["id"], "name": e["name"], "role": e["job_title"], "dept": e["dept"], "email": e["email"], "color": e["color"],
                "status": status, "checkIn": hhmm(a["check_in"]) if a else "", "checkOut": hhmm(a["check_out"]) if a else ""}
        # Work contact details are visible to everyone; private details only to admins and the person themselves.
        item.update(phone=e["phone"], joined=e["joined"].isoformat())
        if role == "admin" or e["id"] == my_id:
            item.update(address=e["address"], emName=e["emergency_name"], emPhone=e["emergency_phone"],
                        perf=e["perf"], hours=round(hours.get(e["id"], 0), 1))
        out_emps.append(item)

    leave_sql = "SELECT * FROM leaves" + ("" if role == "admin" else " WHERE employee_id=%s") + " ORDER BY id"
    leaves = [{"id": l["id"], "empId": l["employee_id"], "type": l["type"], "from": l["from_date"].isoformat(), "to": l["to_date"].isoformat(),
               "reason": l["reason"], "status": l["status"], "comment": l["comment"] or "",
               "decidedOn": l["decided_on"].isoformat() if l["decided_on"] else ""}
              for l in run(leave_sql, () if role == "admin" else (my_id,), fetch="all")]

    announcements = [{"id": a["id"], "title": a["title"], "body": a["body"], "date": a["posted_on"].isoformat(), "pinned": a["pinned"]}
                     for a in run("SELECT * FROM announcements ORDER BY pinned DESC, id DESC", fetch="all")]

    result = dict(employees=out_emps, leaves=leaves, announcements=announcements, tasks=[], messages=[], clock={"inAt": None, "loc": "Office", "log": []})

    def task_json(t):
        return {"id": t["id"], "empId": t["employee_id"], "title": t["title"], "pri": t["priority"], "col": t["col"],
                "due": t["due"].isoformat() if t["due"] else "", "by": t["created_by"]}

    if role == "admin":  # managers see every ticket and who is working on it
        result["tasks"] = [task_json(t) for t in run("SELECT * FROM tasks ORDER BY id", fetch="all")]

    if role == "employee":
        result["tasks"] = [task_json(t) for t in run("SELECT * FROM tasks WHERE employee_id=%s ORDER BY id", (my_id,), fetch="all")]
        log = []
        for r in run("SELECT * FROM attendance WHERE employee_id=%s AND day >= %s AND check_in IS NOT NULL ORDER BY day", (my_id, today - timedelta(days=14)), fetch="all"):
            if r["check_out"]:
                log.append({"date": r["day"].isoformat(), "inAt": int(datetime.combine(r["day"], r["check_in"]).timestamp() * 1000),
                            "outAt": int(datetime.combine(r["day"], r["check_out"]).timestamp() * 1000), "loc": "Remote" if r["status"] == "remote" else "Office"})
        mine = att_today.get(my_id)
        in_at = int(datetime.combine(today, mine["check_in"]).timestamp() * 1000) if mine and mine["check_in"] and not mine["check_out"] else None
        result["clock"] = {"inAt": in_at, "loc": "Remote" if mine and mine["status"] == "remote" else "Office", "log": log}
        msgs = run("SELECT * FROM messages WHERE sender_id=%s OR recipient_id=%s ORDER BY id DESC LIMIT 300", (my_id, my_id), fetch="all")[::-1]
        reacts = {}
        if msgs:
            for r in run("SELECT * FROM message_reactions WHERE message_id = ANY(%s)", ([m["id"] for m in msgs],), fetch="all"):
                reacts.setdefault(r["message_id"], []).append({"by": r["employee_id"], "e": r["emoji"]})
        result["messages"] = [{"id": m["id"], "from": m["sender_id"] or "ADMIN", "to": m["recipient_id"] or "ADMIN", "body": m["body"],
                               "at": m["sent_at"].isoformat(timespec="seconds"), "read": m["is_read"], "reacts": reacts.get(m["id"], [])}
                              for m in msgs]
        boss = run("SELECT name, title FROM users WHERE role='admin' ORDER BY id LIMIT 1", fetch="one") or {}
        result["manager"] = {"name": boss.get("name") or "HR Admin", "title": boss.get("title") or "Manager"}
        result["notifs"] = [{"id": n["id"], "text": n["text"], "sub": n["sub"], "view": n["view"], "read": n["is_read"]}
                            for n in run("SELECT * FROM notifications WHERE employee_id=%s ORDER BY id DESC LIMIT 30", (my_id,), fetch="all")]
        result["me"] = {"role": "employee", "empId": my_id}
    else:
        result["messages"] = [{"id": m["id"], "from": m["sender_id"] or "ADMIN", "to": m["recipient_id"] or "ADMIN", "body": m["body"],
                               "at": m["sent_at"].isoformat(timespec="seconds"), "read": m["is_read"], "reacts": []}
                              for m in run("SELECT * FROM messages WHERE sender_id IS NULL OR recipient_id IS NULL ORDER BY id DESC LIMIT 500", fetch="all")][::-1]
        u = run("SELECT * FROM users WHERE id=%s", (g.user_id,), fetch="one")
        # attendance % for the last 5 working days (for the dashboard chart)
        days_list, d = [], today
        while len(days_list) < 5:
            if d.weekday() < 5:
                days_list.append(d)
            d -= timedelta(days=1)
        days_list.reverse()
        counts = {r["day"]: r["n"] for r in run(
            "SELECT day, COUNT(*) AS n FROM attendance WHERE status IN ('in','remote') AND day >= %s GROUP BY day", (days_list[0],), fetch="all")}
        total = len(employees) or 1
        result["trend"] = [{"label": x.strftime("%a"), "pct": round(counts.get(x, 0) * 100 / total)} for x in days_list]
        result["me"] = {"role": "admin", "name": u["name"], "title": u["title"], "email": u["email"], "phone": u["phone"], "location": u["location"]}
    return jsonify(result)


# ---------------------------------------------------------------- profile (own details)
@app.patch("/api/profile")
@login_required()
def update_profile():
    d = request.get_json(silent=True) or {}
    phone = (d.get("phone") or "").strip()
    if phone and not re.match(r"^[+\d][\d\s-]{6,}$", phone):
        return fail("Enter a valid phone number.")
    if g.role == "employee":
        run("UPDATE employees SET phone=%s, address=%s, emergency_name=%s, emergency_phone=%s WHERE id=%s",
            (phone, (d.get("address") or "").strip(), (d.get("emName") or "").strip(), (d.get("emPhone") or "").strip(), g.emp_id))
    else:
        name = (d.get("name") or "").strip()
        if not name:
            return fail("Name is required.")
        run("UPDATE users SET name=%s, title=%s, phone=%s, location=%s WHERE id=%s",
            (name, (d.get("title") or "").strip(), phone, (d.get("location") or "").strip(), g.user_id))
    return jsonify(ok=True)


# ---------------------------------------------------------------- employee: clock in / out
@app.post("/api/clock/in")
@login_required("employee")
def clock_in():
    loc = "remote" if (request.get_json(silent=True) or {}).get("loc") == "Remote" else "in"
    now = datetime.now().time().replace(microsecond=0)
    run("""INSERT INTO attendance (employee_id, day, status, check_in) VALUES (%s,%s,%s,%s)
           ON CONFLICT (employee_id, day) DO UPDATE
           SET status=EXCLUDED.status, check_out=NULL, check_in=COALESCE(attendance.check_in, EXCLUDED.check_in)""",
        (g.emp_id, date.today(), loc, now))
    return jsonify(ok=True)


@app.post("/api/clock/out")
@login_required("employee")
def clock_out():
    n = run("UPDATE attendance SET check_out=%s WHERE employee_id=%s AND day=%s AND check_in IS NOT NULL RETURNING id",
            (datetime.now().time().replace(microsecond=0), g.emp_id, date.today()), fetch="one")
    return jsonify(ok=True) if n else fail("You have not clocked in today.")


@app.post("/api/clock/location")
@login_required("employee")
def clock_location():
    """Switch Office/Remote while already clocked in."""
    loc = "remote" if (request.get_json(silent=True) or {}).get("loc") == "Remote" else "in"
    run("UPDATE attendance SET status=%s WHERE employee_id=%s AND day=%s", (loc, g.emp_id, date.today()))
    return jsonify(ok=True)


# ---------------------------------------------------------------- leave
@app.post("/api/leaves")
@login_required("employee")
def create_leave():
    d = request.get_json(silent=True) or {}
    typ, a, b = d.get("type"), parse_day(d.get("from")), parse_day(d.get("to"))
    if typ not in LEAVE_QUOTA:
        return fail("Choose a valid leave type.")
    if not a or not b or b < a:
        return fail("Check your dates.")
    left = LEAVE_QUOTA[typ] - leave_used(g.emp_id, typ)
    if leave_days(a, b) > left:
        return fail(f"Insufficient {typ} leave balance ({left} day(s) left).")
    run("INSERT INTO leaves (employee_id, type, from_date, to_date, reason) VALUES (%s,%s,%s,%s,%s)",
        (g.emp_id, typ, a, b, (d.get("reason") or "").strip() or "-"))
    return jsonify(ok=True)


@app.delete("/api/leaves/<int:leave_id>")
@login_required("employee")
def cancel_leave(leave_id):
    n = run("DELETE FROM leaves WHERE id=%s AND employee_id=%s AND status='pending' RETURNING id", (leave_id, g.emp_id), fetch="one")
    return jsonify(ok=True) if n else fail("Only your own pending requests can be cancelled.", 404)


def sync_leave_attendance(emp_id):
    """Keep today's attendance row in step with approved leave."""
    today = date.today()
    on_leave = run("SELECT 1 FROM leaves WHERE employee_id=%s AND status='approved' AND %s BETWEEN from_date AND to_date", (emp_id, today), fetch="one")
    if on_leave:
        run("""INSERT INTO attendance (employee_id, day, status) VALUES (%s,%s,'leave')
               ON CONFLICT (employee_id, day) DO UPDATE SET status='leave', check_in=NULL, check_out=NULL""", (emp_id, today))
    else:
        run("DELETE FROM attendance WHERE employee_id=%s AND day=%s AND status='leave'", (emp_id, today))


@app.post("/api/leaves/<int:leave_id>/decide")
@login_required("admin")
def decide_leave(leave_id):
    d = request.get_json(silent=True) or {}
    status = d.get("status")
    if status not in ("approved", "rejected", "pending"):
        return fail("Invalid status.")
    row = run("UPDATE leaves SET status=%s, comment=%s, decided_on=%s WHERE id=%s RETURNING employee_id",
              (status, (d.get("comment") or "").strip(), None if status == "pending" else date.today(), leave_id), fetch="one")
    if not row:
        return fail("Leave request not found.", 404)
    sync_leave_attendance(row["employee_id"])
    if status != "pending":
        lv = run("SELECT type, from_date, comment FROM leaves WHERE id=%s", (leave_id,), fetch="one")
        notify_employee(row["employee_id"], f"Your {lv['type']} leave was {status}", lv["comment"] or lv["from_date"].strftime("%d %b"), "leave")
    return jsonify(ok=True)


# ---------------------------------------------------------------- tasks (employee's own)
@app.post("/api/tasks")
@login_required("employee")
def create_task():
    d = request.get_json(silent=True) or {}
    title = (d.get("title") or "").strip()
    if not title:
        return fail("Enter a title.")
    run("INSERT INTO tasks (employee_id, title, priority, col, due) VALUES (%s,%s,%s,'todo',%s)",
        (g.emp_id, title, d.get("pri") if d.get("pri") in ("high", "med", "low") else "med", parse_day(d.get("due"))))
    return jsonify(ok=True)


@app.patch("/api/tasks/<int:task_id>")
@login_required("employee")
def move_task(task_id):
    col = (request.get_json(silent=True) or {}).get("col")
    if col not in ("todo", "doing", "done"):
        return fail("Invalid column.")
    n = run("UPDATE tasks SET col=%s WHERE id=%s AND employee_id=%s RETURNING id", (col, task_id, g.emp_id), fetch="one")
    return jsonify(ok=True) if n else fail("Task not found.", 404)


@app.delete("/api/tasks/<int:task_id>")
@login_required("employee")
def delete_task(task_id):
    run("DELETE FROM tasks WHERE id=%s AND employee_id=%s", (task_id, g.emp_id))
    return jsonify(ok=True)


# ---------------------------------------------------------------- admin: tickets (assign work to employees)
def ticket_fields(d):
    """Read and check the fields of a ticket. Returns (values, error)."""
    title, emp = (d.get("title") or "").strip(), d.get("empId")
    if not title:
        return None, "Enter a ticket title."
    if not run("SELECT 1 FROM employees WHERE id=%s", (emp,), fetch="one"):
        return None, "Choose who is working on it."
    pri = d.get("pri") if d.get("pri") in ("high", "med", "low") else "med"
    col = d.get("col") if d.get("col") in ("todo", "doing", "done") else "todo"
    return (emp, title, pri, col, parse_day(d.get("due"))), None


@app.post("/api/tickets")
@login_required("admin")
def create_ticket():
    v, err = ticket_fields(request.get_json(silent=True) or {})
    if err:
        return fail(err)
    run("INSERT INTO tasks (employee_id, title, priority, col, due, created_by) VALUES (%s,%s,%s,%s,%s,'manager')", v)
    notify_employee(v[0], "New ticket assigned to you", v[1], "tasks")
    return jsonify(ok=True)


@app.put("/api/tickets/<int:tid>")
@login_required("admin")
def update_ticket(tid):
    v, err = ticket_fields(request.get_json(silent=True) or {})
    if err:
        return fail(err)
    before = run("SELECT employee_id FROM tasks WHERE id=%s", (tid,), fetch="one")
    n = run("UPDATE tasks SET employee_id=%s, title=%s, priority=%s, col=%s, due=%s WHERE id=%s RETURNING id", v + (tid,), fetch="one")
    if n and before and before["employee_id"] != v[0]:  # handed to someone else
        notify_employee(v[0], "A ticket was assigned to you", v[1], "tasks")
    return jsonify(ok=True) if n else fail("Ticket not found.", 404)


@app.delete("/api/tickets/<int:tid>")
@login_required("admin")
def delete_ticket(tid):
    run("DELETE FROM tasks WHERE id=%s", (tid,))
    return jsonify(ok=True)


# ---------------------------------------------------------------- messages between employees
@app.post("/api/messages")
@login_required("employee")
def send_message():
    d = request.get_json(silent=True) or {}
    to, body = d.get("to"), (d.get("body") or "").strip()
    if not body:
        return fail("Type a message first.")
    if len(body) > 1000:
        return fail("Message is too long (max 1000 characters).")
    if to == g.emp_id:
        return fail("You cannot message yourself.")
    if to == "ADMIN":
        to = None  # a message to the HR admin
    elif not run("SELECT 1 FROM employees WHERE id=%s", (to,), fetch="one"):
        return fail("Recipient not found.", 404)
    run("INSERT INTO messages (sender_id, recipient_id, body, sent_at) VALUES (%s,%s,%s,%s)", (g.emp_id, to, body, datetime.now()))
    return jsonify(ok=True)


@app.post("/api/admin/messages")
@login_required("admin")
def admin_send_message():
    """The admin (manager) sends a message to one employee, or to everyone with {"to": "ALL"}."""
    d = request.get_json(silent=True) or {}
    to, body = d.get("to"), (d.get("body") or "").strip()
    if not body:
        return fail("Type a message first.")
    if len(body) > 1000:
        return fail("Message is too long (max 1000 characters).")
    if to == "ALL":
        ids = [r["id"] for r in run("SELECT id FROM employees", fetch="all")]
    elif run("SELECT 1 FROM employees WHERE id=%s", (to,), fetch="one"):
        ids = [to]
    else:
        return fail("Employee not found.", 404)
    now = datetime.now()
    for i in ids:
        run("INSERT INTO messages (sender_id, recipient_id, body, sent_at) VALUES (NULL,%s,%s,%s)", (i, body, now))
    return jsonify(ok=True, sent=len(ids))


@app.post("/api/admin/messages/read")
@login_required("admin")
def admin_mark_read():
    other = (request.get_json(silent=True) or {}).get("with")
    run("UPDATE messages SET is_read=TRUE WHERE recipient_id IS NULL AND NOT is_read" + (" AND sender_id=%s" if other else ""), (other,) if other else ())
    return jsonify(ok=True)


REACTIONS = ["👍", "❤️", "😂", "😮", "😢", "🙏"]  # like, love, laugh, surprised, sad, thanks (same as Teams)


@app.post("/api/messages/<int:mid>/react")
@login_required("employee")
def react(mid):
    """Add, change or remove (send the same one again) your reaction on a message you sent or received."""
    emoji = (request.get_json(silent=True) or {}).get("emoji")
    if emoji not in REACTIONS:
        return fail("Choose one of the reactions.")
    if not run("SELECT 1 FROM messages WHERE id=%s AND (sender_id=%s OR recipient_id=%s)", (mid, g.emp_id, g.emp_id), fetch="one"):
        return fail("Message not found.", 404)
    cur = run("SELECT emoji FROM message_reactions WHERE message_id=%s AND employee_id=%s", (mid, g.emp_id), fetch="one")
    if cur and cur["emoji"] == emoji:
        run("DELETE FROM message_reactions WHERE message_id=%s AND employee_id=%s", (mid, g.emp_id))
    else:
        run("INSERT INTO message_reactions (message_id, employee_id, emoji) VALUES (%s,%s,%s) ON CONFLICT (message_id, employee_id) DO UPDATE SET emoji=EXCLUDED.emoji", (mid, g.emp_id, emoji))
    return jsonify(ok=True)


@app.post("/api/notifications/read")
@login_required("employee")
def read_notifications():
    run("UPDATE notifications SET is_read=TRUE WHERE employee_id=%s AND NOT is_read", (g.emp_id,))
    return jsonify(ok=True)


@app.post("/api/messages/read")
@login_required("employee")
def mark_read():
    """Mark messages from one person (or everyone) as read."""
    other = (request.get_json(silent=True) or {}).get("with")
    if other == "ADMIN":
        run("UPDATE messages SET is_read=TRUE WHERE recipient_id=%s AND sender_id IS NULL AND NOT is_read", (g.emp_id,))
    elif other:
        run("UPDATE messages SET is_read=TRUE WHERE recipient_id=%s AND sender_id=%s AND NOT is_read", (g.emp_id, other))
    else:
        run("UPDATE messages SET is_read=TRUE WHERE recipient_id=%s AND NOT is_read", (g.emp_id,))
    return jsonify(ok=True)


# ---------------------------------------------------------------- admin: employees
@app.post("/api/employees")
@login_required("admin")
def add_employee():
    d = request.get_json(silent=True) or {}
    name, title, dept = (d.get("name") or "").strip(), (d.get("role") or "").strip(), d.get("dept")
    if not name or not title:
        return fail("Name and job title are required.")
    if dept not in DEPTS:
        return fail("Choose a department.")
    email = re.sub(r"\s+", ".", name.lower()) + "@company.com"
    if run("SELECT 1 FROM users WHERE email=%s", (email,), fetch="one"):
        return fail("An employee with this name/email already exists.")
    n = run("SELECT COALESCE(MAX(SUBSTRING(id FROM 2)::int), 100) + 1 AS n FROM employees", fetch="one")["n"]
    emp_id = f"E{n}"
    count = run("SELECT COUNT(*) AS c FROM employees", fetch="one")["c"]
    run("INSERT INTO employees (id, name, job_title, dept, email, color) VALUES (%s,%s,%s,%s,%s,%s)", (emp_id, name, title, dept, email, COLORS[count % len(COLORS)]))
    run("INSERT INTO users (email, password_hash, role, employee_id) VALUES (%s,%s,'employee',%s)", (email, hash_pw(NEW_EMPLOYEE_PASSWORD), emp_id))
    return jsonify(ok=True, id=emp_id, email=email, password=NEW_EMPLOYEE_PASSWORD)


@app.delete("/api/employees/<emp_id>")
@login_required("admin")
def delete_employee(emp_id):
    run("DELETE FROM employees WHERE id=%s", (emp_id,))  # users, attendance, leaves, tasks are removed automatically
    return jsonify(ok=True)


# ---------------------------------------------------------------- admin: attendance
@app.put("/api/attendance/<emp_id>")
@login_required("admin")
def set_attendance(emp_id):
    d = request.get_json(silent=True) or {}
    status = d.get("status")
    if status not in ("in", "remote", "leave", "out"):
        return fail("Invalid status.")
    cin, cout = parse_time(d.get("checkIn")), parse_time(d.get("checkOut"))
    if cin and cout and cout < cin:
        return fail("Check-out must be after check-in.")
    if status in ("leave", "out"):
        cin = cout = None
    elif status in ("in", "remote") and not cin:
        cin = datetime.strptime("09:00", "%H:%M").time()
    if not run("SELECT 1 FROM employees WHERE id=%s", (emp_id,), fetch="one"):
        return fail("Employee not found.", 404)
    run("""INSERT INTO attendance (employee_id, day, status, check_in, check_out) VALUES (%s,%s,%s,%s,%s)
           ON CONFLICT (employee_id, day) DO UPDATE SET status=EXCLUDED.status, check_in=EXCLUDED.check_in, check_out=EXCLUDED.check_out""",
        (emp_id, date.today(), status, cin, cout))
    return jsonify(ok=True)


# ---------------------------------------------------------------- admin: announcements
@app.post("/api/announcements")
@login_required("admin")
def add_announcement():
    d = request.get_json(silent=True) or {}
    title = (d.get("title") or "").strip()
    if not title:
        return fail("Enter a title.")
    run("INSERT INTO announcements (title, body, pinned) VALUES (%s,%s,%s)", (title, d.get("body") or "", bool(d.get("pinned"))))
    notify_everyone("New announcement", title, "day")
    return jsonify(ok=True)


@app.patch("/api/announcements/<int:ann_id>")
@login_required("admin")
def pin_announcement(ann_id):
    pinned = bool((request.get_json(silent=True) or {}).get("pinned"))
    row = run("UPDATE announcements SET pinned=%s WHERE id=%s RETURNING title", (pinned, ann_id), fetch="one")
    if row and pinned:
        notify_everyone("Announcement pinned", row["title"], "day")
    return jsonify(ok=True)


@app.delete("/api/announcements/<int:ann_id>")
@login_required("admin")
def delete_announcement(ann_id):
    run("DELETE FROM announcements WHERE id=%s", (ann_id,))
    return jsonify(ok=True)


@app.errorhandler(Exception)
def unexpected(err):
    """Return JSON instead of an HTML error page, and print the real error in the terminal."""
    from werkzeug.exceptions import HTTPException
    if isinstance(err, HTTPException):
        return err
    app.logger.exception(err)
    return fail("Server error. Check the terminal running the backend.", 500)


def ensure_tables():
    """Create any missing tables (so new features work without re-running setup_db.py)."""
    try:
        with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "schema.sql"), encoding="utf-8") as f:
            run(f.read())
    except Exception as e:  # database not reachable yet: the first request will show the real error
        print("Could not check tables:", e)


ensure_tables()

if __name__ == "__main__":
    app.run(debug=True, port=5000)
