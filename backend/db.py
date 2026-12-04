"""Tiny database helper.
Opening a new PostgreSQL connection is slow (about 150 ms on Windows), so we keep a small pool of
connections open and reuse them. Every run() call borrows one, runs one SQL statement, and gives it back."""
import os

import psycopg2
from dotenv import load_dotenv
from psycopg2.extras import RealDictCursor
from psycopg2.pool import ThreadedConnectionPool

load_dotenv()  # reads backend/.env
DATABASE_URL = os.getenv("DATABASE_URL", "postgresql://postgres:postgres@localhost:5432/employee_tracker")

_pool = None


def _get_pool():
    global _pool
    if _pool is None:
        _pool = ThreadedConnectionPool(1, 10, DATABASE_URL)
    return _pool


def run(sql, args=(), fetch=None):
    """fetch=None -> just run (INSERT/UPDATE/DELETE)
    fetch='all' -> list of rows (dicts)   fetch='one' -> one row or None"""
    for attempt in (1, 2):
        pool = _get_pool()
        conn = pool.getconn()
        try:
            with conn:  # commits on success, rolls back on error
                with conn.cursor(cursor_factory=RealDictCursor) as cur:
                    cur.execute(sql, args)
                    result = cur.fetchall() if fetch == "all" else cur.fetchone() if fetch == "one" else None
            pool.putconn(conn)
            return result
        except (psycopg2.OperationalError, psycopg2.InterfaceError):
            pool.putconn(conn, close=True)  # connection went stale (e.g. database restarted): drop it, retry once
            if attempt == 2:
                raise
        except Exception:
            pool.putconn(conn)
            raise
