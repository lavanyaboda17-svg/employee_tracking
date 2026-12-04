"""Run once:  python setup_db.py
Creates the tables and fills them with demo data (only if the database is empty).
Run  python setup_db.py --reset  to wipe everything and start again."""
import random
import sys
from datetime import date, datetime, time, timedelta

import psycopg2
from werkzeug.security import generate_password_hash

from db import DATABASE_URL, run

COLORS = ["#2f4ac0", "#0f766e", "#7c3aed", "#b45309", "#be123c", "#0369a1", "#4d7c0f", "#475569"]
# id, name, job title, department, today's status, check-in time
PEOPLE = [
    ("E101", "Priya Sharma", "Frontend Engineer", "Engineering", "out", None),
    ("E102", "Rahul Verma", "Backend Engineer", "Engineering", "remote", "09:30"),
    ("E103", "Ananya Rao", "UX Designer", "Design", "in", "09:02"),
    ("E104", "Vikram Singh", "Sales Lead", "Sales", "in", "09:41"),
    ("E105", "Meera Nair", "Support Executive", "Support", "leave", None),
    ("E106", "Arjun Patel", "DevOps Engineer", "Engineering", "remote", "08:45"),
    ("E107", "Sneha Iyer", "HR Manager", "HR", "in", "08:58"),
    ("E108", "Karan Malhotra", "Accountant", "Finance", "out", None),
    ("E109", "Divya Menon", "Product Designer", "Design", "in", "09:20"),
    ("E110", "Rohit Das", "Account Executive", "Sales", "remote", "09:05"),
    ("E111", "Isha Kapoor", "Support Lead", "Support", "in", "08:50"),
    ("E112", "Nikhil Joshi", "QA Engineer", "Engineering", "in", "09:12"),
    ("E113", "Pooja Reddy", "Recruiter", "HR", "in", "09:35"),
    ("E114", "Sameer Khan", "Finance Analyst", "Finance", "remote", "08:55"),
]
ADMIN_EMAIL, ADMIN_PASSWORD = "admin@company.com", "admin123"
EMPLOYEE_PASSWORD = "emp123"


def hash_pw(pw):
    return generate_password_hash(pw, method="pbkdf2:sha256:260000")


def create_tables():
    with open("schema.sql", encoding="utf-8") as f:
        run(f.read())


def seed():
    if run("SELECT COUNT(*) AS n FROM users", fetch="one")["n"]:
        print("Database already has data - nothing added. (Use --reset to start over.)")
        return
    random.seed(7)
    today = date.today()
    admin_pw, emp_pw = hash_pw(ADMIN_PASSWORD), hash_pw(EMPLOYEE_PASSWORD)

    run("INSERT INTO users (email, password_hash, role, name, title, phone, location) VALUES (%s,%s,'admin',%s,%s,%s,%s)",
        (ADMIN_EMAIL, admin_pw, "HR Admin", "HR Administrator", "+91 98000 00000", "Head Office"))

    for i, (eid, name, title, dept, status, cin) in enumerate(PEOPLE):
        email = name.lower().replace(" ", ".") + "@company.com"
        run("""INSERT INTO employees (id, name, job_title, dept, email, phone, joined, perf, color)
               VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s)""",
            (eid, name, title, dept, email, f"+91 98{10000000 + i * 1234567}"[:14],
             date(2020 + i % 5, 1 + i % 9, 10 + i % 9), 62 + (i * 13) % 36, COLORS[i % len(COLORS)]))
        run("INSERT INTO users (email, password_hash, role, employee_id) VALUES (%s,%s,'employee',%s)", (email, emp_pw, eid))

        # today's attendance
        if status != "out" or cin:
            run("INSERT INTO attendance (employee_id, day, status, check_in) VALUES (%s,%s,%s,%s)", (eid, today, status, cin))
        # last 6 days of history (weekdays only) so the timesheet and reports have data
        for back in range(1, 7):
            d = today - timedelta(days=back)
            if d.weekday() >= 5:
                continue
            h_in = time(8 + random.randint(0, 1), random.choice([0, 10, 25, 40, 55]))
            h_out = (datetime.combine(d, h_in) + timedelta(hours=random.choice([7, 8, 8, 9]), minutes=random.choice([0, 15, 30]))).time()
            run("INSERT INTO attendance (employee_id, day, status, check_in, check_out) VALUES (%s,%s,%s,%s,%s)",
                (eid, d, "remote" if i % 3 == 1 else "in", h_in, h_out))

    iso = lambda n: today + timedelta(days=n)
    for eid, typ, a, b, why, st in [
        ("E102", "Casual", iso(3), iso(4), "Family function", "pending"),
        ("E106", "Sick", iso(1), iso(1), "Medical appointment", "pending"),
        ("E105", "Annual", iso(0), iso(2), "Vacation", "approved"),
        ("E101", "Casual", iso(-20), iso(-19), "Personal work", "approved"),
    ]:
        run("INSERT INTO leaves (employee_id,type,from_date,to_date,reason,status,decided_on) VALUES (%s,%s,%s,%s,%s,%s,%s)",
            (eid, typ, a, b, why, st, today if st == "approved" else None))

    for eid in ("E101", "E102", "E103"):
        for title, pri, col, due in [
            ("Build dashboard charts", "high", "doing", iso(2)), ("Fix login validation bug", "med", "todo", iso(4)),
            ("Review design handoff", "low", "todo", iso(6)), ("Write unit tests for forms", "med", "done", iso(-1)),
        ]:
            run("INSERT INTO tasks (employee_id,title,priority,col,due) VALUES (%s,%s,%s,%s,%s)", (eid, title, pri, col, due))

    run("INSERT INTO announcements (title, body, posted_on, pinned) VALUES (%s,%s,%s,TRUE)",
        ("Quarterly town hall", "Friday 4:00 PM, main hall. Remote staff can join online.", iso(-1)))
    run("INSERT INTO announcements (title, body, posted_on, pinned) VALUES (%s,%s,%s,FALSE)",
        ("Updated health insurance policy", "Coverage now includes family members. Contact HR for details.", iso(-4)))
    print("Demo data added.")


if __name__ == "__main__":
    try:
        if "--reset" in sys.argv:
            run("DROP TABLE IF EXISTS message_reactions, messages, announcements, tasks, leaves, attendance, users, employees CASCADE")
            print("Old tables removed.")
        create_tables()
        seed()
    except psycopg2.OperationalError as e:
        print("\nCould not connect to PostgreSQL:\n", e)
        print("Check DATABASE_URL in backend/.env (user, password, database name) - see README.md step 3.")
        sys.exit(1)
    print(f"\nAdmin login:    {ADMIN_EMAIL} / {ADMIN_PASSWORD}")
    print(f"Employee login: priya.sharma@company.com / {EMPLOYEE_PASSWORD}   (every employee uses the same demo password)")
