-- Database tables for the Employee Tracker.
-- Run by setup_db.py (safe to run again: it only creates what is missing).

CREATE TABLE IF NOT EXISTS employees (
    id              TEXT PRIMARY KEY,              -- e.g. E101
    name            TEXT NOT NULL,
    job_title       TEXT NOT NULL,
    dept            TEXT NOT NULL,
    email           TEXT UNIQUE NOT NULL,
    phone           TEXT DEFAULT '',
    address         TEXT DEFAULT '',
    emergency_name  TEXT DEFAULT '',
    emergency_phone TEXT DEFAULT '',
    joined          DATE NOT NULL DEFAULT CURRENT_DATE,
    perf            INTEGER NOT NULL DEFAULT 60,   -- performance score 0-100
    color           TEXT NOT NULL DEFAULT '#2f4ac0'
);

-- Login accounts. role is 'admin' or 'employee'. Admins have no employee row.
CREATE TABLE IF NOT EXISTS users (
    id            SERIAL PRIMARY KEY,
    email         TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    role          TEXT NOT NULL CHECK (role IN ('admin', 'employee')),
    employee_id   TEXT REFERENCES employees(id) ON DELETE CASCADE,
    name          TEXT DEFAULT '',                 -- used for admin profile
    title         TEXT DEFAULT '',
    phone         TEXT DEFAULT '',
    location      TEXT DEFAULT ''
);

-- One row per employee per day.
-- status: in = office, remote, leave, out = absent / not checked in
CREATE TABLE IF NOT EXISTS attendance (
    id          SERIAL PRIMARY KEY,
    employee_id TEXT NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
    day         DATE NOT NULL,
    status      TEXT NOT NULL CHECK (status IN ('in', 'remote', 'leave', 'out')),
    check_in    TIME,
    check_out   TIME,
    UNIQUE (employee_id, day)
);

CREATE TABLE IF NOT EXISTS leaves (
    id          SERIAL PRIMARY KEY,
    employee_id TEXT NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
    type        TEXT NOT NULL,                     -- Annual / Casual / Sick
    from_date   DATE NOT NULL,
    to_date     DATE NOT NULL,
    reason      TEXT DEFAULT '',
    status      TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
    comment     TEXT DEFAULT '',
    decided_on  DATE
);

CREATE TABLE IF NOT EXISTS tasks (
    id          SERIAL PRIMARY KEY,
    employee_id TEXT NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
    title       TEXT NOT NULL,
    priority    TEXT NOT NULL DEFAULT 'med' CHECK (priority IN ('high', 'med', 'low')),
    col         TEXT NOT NULL DEFAULT 'todo' CHECK (col IN ('todo', 'doing', 'done')),
    due         DATE
);

CREATE TABLE IF NOT EXISTS announcements (
    id        SERIAL PRIMARY KEY,
    title     TEXT NOT NULL,
    body      TEXT DEFAULT '',
    posted_on DATE NOT NULL DEFAULT CURRENT_DATE,
    pinned    BOOLEAN NOT NULL DEFAULT FALSE
);

-- Direct messages between employees.
CREATE TABLE IF NOT EXISTS messages (
    id           SERIAL PRIMARY KEY,
    sender_id    TEXT NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
    recipient_id TEXT NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
    body         TEXT NOT NULL,
    sent_at      TIMESTAMP NOT NULL DEFAULT NOW(),
    is_read      BOOLEAN NOT NULL DEFAULT FALSE
);

-- Reactions on messages: one row per person per message (a person can react once to a message).
CREATE TABLE IF NOT EXISTS message_reactions (
    message_id  INTEGER NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
    employee_id TEXT NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
    emoji       TEXT NOT NULL,
    PRIMARY KEY (message_id, employee_id)
);

-- Tickets = tasks. created_by is 'self' (employee added it) or 'manager' (assigned by admin).
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS created_by TEXT NOT NULL DEFAULT 'self';

-- Notifications shown in an employee's bell (saved, so they are there even if the employee was offline).
CREATE TABLE IF NOT EXISTS notifications (
    id          SERIAL PRIMARY KEY,
    employee_id TEXT NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
    text        TEXT NOT NULL,
    sub         TEXT DEFAULT '',
    view        TEXT DEFAULT 'day',                -- which page to open when clicked
    created_at  TIMESTAMP NOT NULL DEFAULT NOW(),
    is_read     BOOLEAN NOT NULL DEFAULT FALSE
);

-- Messages to / from the admin: sender_id is NULL when the admin sent it, recipient_id is NULL when it was sent to the admin.
ALTER TABLE messages ALTER COLUMN sender_id DROP NOT NULL;
ALTER TABLE messages ALTER COLUMN recipient_id DROP NOT NULL;
