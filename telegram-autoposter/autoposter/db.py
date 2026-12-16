"""تخزين المنشورات والمجموعات والإعدادات في SQLite."""
from __future__ import annotations

import json
import sqlite3
from dataclasses import dataclass
from datetime import datetime, timezone

SCHEMA = """
CREATE TABLE IF NOT EXISTS posts (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    title       TEXT,
    targets     TEXT NOT NULL,          -- JSON list of target strings
    spec        TEXT NOT NULL,          -- JSON schedule spec
    src_msg     INTEGER,                -- message id in Saved Messages (copy/forward source)
    text        TEXT,                   -- plain text (when no source message)
    mode        TEXT NOT NULL DEFAULT 'copy',   -- copy | forward
    delete_old  INTEGER NOT NULL DEFAULT 0,
    pin         INTEGER NOT NULL DEFAULT 0,
    active      INTEGER NOT NULL DEFAULT 1,
    next_run    TEXT,                   -- ISO UTC
    last_run    TEXT,
    runs        INTEGER NOT NULL DEFAULT 0,
    fails       INTEGER NOT NULL DEFAULT 0,
    max_runs    INTEGER,
    created_at  TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS sent (
    post_id  INTEGER NOT NULL,
    target   TEXT NOT NULL,
    msg_id   INTEGER NOT NULL,
    sent_at  TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS sent_idx ON sent(post_id, target);
CREATE TABLE IF NOT EXISTS groups (
    name     TEXT PRIMARY KEY,
    targets  TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS settings (
    key    TEXT PRIMARY KEY,
    value  TEXT
);
CREATE TABLE IF NOT EXISTS log (
    id       INTEGER PRIMARY KEY AUTOINCREMENT,
    post_id  INTEGER,
    target   TEXT,
    ok       INTEGER,
    info     TEXT,
    at       TEXT NOT NULL
);
"""

DEFAULT_SETTINGS = {
    "gap": "8",          # ثوانٍ بين كل مجموعة وأخرى
    "jitter": "0",       # ثوانٍ عشوائية تضاف لكل موعد (0 = بلا)
    "quiet": "",         # ساعات هدوء لا ينشر فيها، مثل 01:00-08:00
    "notify": "1",       # إرسال تقرير الأخطاء إلى الرسائل المحفوظة
    "max_fails": "5",    # إيقاف المنشور تلقائياً بعد هذا العدد من الإخفاقات المتتالية
    "paused": "0",       # إيقاف كل النشر
}


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def iso(dt: datetime | None) -> str | None:
    return dt.astimezone(timezone.utc).isoformat() if dt else None


def from_iso(s: str | None) -> datetime | None:
    return datetime.fromisoformat(s) if s else None


@dataclass
class Post:
    id: int
    title: str | None
    targets: list[str]
    spec: dict
    src_msg: int | None
    text: str | None
    mode: str
    delete_old: bool
    pin: bool
    active: bool
    next_run: datetime | None
    last_run: datetime | None
    runs: int
    fails: int
    max_runs: int | None

    @classmethod
    def from_row(cls, r: sqlite3.Row) -> "Post":
        return cls(
            id=r["id"], title=r["title"], targets=json.loads(r["targets"]), spec=json.loads(r["spec"]),
            src_msg=r["src_msg"], text=r["text"], mode=r["mode"], delete_old=bool(r["delete_old"]),
            pin=bool(r["pin"]), active=bool(r["active"]), next_run=from_iso(r["next_run"]),
            last_run=from_iso(r["last_run"]), runs=r["runs"], fails=r["fails"], max_runs=r["max_runs"],
        )


class DB:
    def __init__(self, path: str):
        self.conn = sqlite3.connect(path)
        self.conn.row_factory = sqlite3.Row
        self.conn.executescript(SCHEMA)
        for k, v in DEFAULT_SETTINGS.items():
            self.conn.execute("INSERT OR IGNORE INTO settings(key, value) VALUES (?, ?)", (k, v))
        self.conn.commit()

    # ---- settings ----
    def get(self, key: str) -> str:
        r = self.conn.execute("SELECT value FROM settings WHERE key=?", (key,)).fetchone()
        return r["value"] if r else DEFAULT_SETTINGS.get(key, "")

    def set(self, key: str, value: str) -> None:
        self.conn.execute("INSERT OR REPLACE INTO settings(key, value) VALUES (?, ?)", (key, value))
        self.conn.commit()

    # ---- posts ----
    def add_post(self, *, targets, spec, src_msg, text, mode, delete_old, pin, next_run, title=None, max_runs=None) -> int:
        cur = self.conn.execute(
            "INSERT INTO posts(title, targets, spec, src_msg, text, mode, delete_old, pin, next_run, max_runs, created_at)"
            " VALUES (?,?,?,?,?,?,?,?,?,?,?)",
            (title, json.dumps(targets, ensure_ascii=False), json.dumps(spec), src_msg, text, mode,
             int(delete_old), int(pin), iso(next_run), max_runs, iso(utcnow())),
        )
        self.conn.commit()
        return cur.lastrowid

    def post(self, pid: int) -> Post | None:
        r = self.conn.execute("SELECT * FROM posts WHERE id=?", (pid,)).fetchone()
        return Post.from_row(r) if r else None

    def posts(self) -> list[Post]:
        return [Post.from_row(r) for r in self.conn.execute("SELECT * FROM posts ORDER BY id")]

    def due(self, now: datetime) -> list[Post]:
        rows = self.conn.execute(
            "SELECT * FROM posts WHERE active=1 AND next_run IS NOT NULL AND next_run <= ? ORDER BY next_run",
            (iso(now),),
        )
        return [Post.from_row(r) for r in rows]

    def update(self, pid: int, **fields) -> None:
        if not fields:
            return
        conv = {}
        for k, v in fields.items():
            if isinstance(v, datetime):
                v = iso(v)
            elif isinstance(v, (list, dict)):
                v = json.dumps(v, ensure_ascii=False)
            elif isinstance(v, bool):
                v = int(v)
            conv[k] = v
        cols = ", ".join(f"{k}=?" for k in conv)
        self.conn.execute(f"UPDATE posts SET {cols} WHERE id=?", (*conv.values(), pid))
        self.conn.commit()

    def delete_post(self, pid: int) -> bool:
        cur = self.conn.execute("DELETE FROM posts WHERE id=?", (pid,))
        self.conn.execute("DELETE FROM sent WHERE post_id=?", (pid,))
        self.conn.commit()
        return cur.rowcount > 0

    # ---- sent messages (for delete_old) ----
    def sent_ids(self, pid: int, target: str) -> list[int]:
        return [r["msg_id"] for r in self.conn.execute(
            "SELECT msg_id FROM sent WHERE post_id=? AND target=?", (pid, target))]

    def replace_sent(self, pid: int, target: str, msg_id: int) -> None:
        self.conn.execute("DELETE FROM sent WHERE post_id=? AND target=?", (pid, target))
        self.conn.execute("INSERT INTO sent(post_id, target, msg_id, sent_at) VALUES (?,?,?,?)",
                          (pid, target, msg_id, iso(utcnow())))
        self.conn.commit()

    # ---- groups ----
    def set_group(self, name: str, targets: list[str]) -> None:
        self.conn.execute("INSERT OR REPLACE INTO groups(name, targets) VALUES (?, ?)",
                          (name, json.dumps(targets, ensure_ascii=False)))
        self.conn.commit()

    def group(self, name: str) -> list[str] | None:
        r = self.conn.execute("SELECT targets FROM groups WHERE name=?", (name,)).fetchone()
        return json.loads(r["targets"]) if r else None

    def groups(self) -> dict[str, list[str]]:
        return {r["name"]: json.loads(r["targets"]) for r in self.conn.execute("SELECT * FROM groups ORDER BY name")}

    def delete_group(self, name: str) -> bool:
        cur = self.conn.execute("DELETE FROM groups WHERE name=?", (name,))
        self.conn.commit()
        return cur.rowcount > 0

    # ---- log ----
    def log(self, pid: int, target: str, ok: bool, info: str = "") -> None:
        self.conn.execute("INSERT INTO log(post_id, target, ok, info, at) VALUES (?,?,?,?,?)",
                          (pid, target, int(ok), info[:500], iso(utcnow())))
        self.conn.execute("DELETE FROM log WHERE id <= (SELECT MAX(id) - 2000 FROM log)")
        self.conn.commit()

    def recent_log(self, limit: int = 15) -> list[sqlite3.Row]:
        return list(self.conn.execute("SELECT * FROM log ORDER BY id DESC LIMIT ?", (limit,)))

    def stats_today(self, since: datetime) -> tuple[int, int]:
        r = self.conn.execute("SELECT SUM(ok), SUM(1-ok) FROM log WHERE at >= ?", (iso(since),)).fetchone()
        return (r[0] or 0, r[1] or 0)
