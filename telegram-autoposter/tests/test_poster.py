"""محاكاة كاملة للنشر بعميل تيليجرام وهمي (بدون حساب حقيقي)."""
import asyncio
from datetime import timedelta
from types import SimpleNamespace
from zoneinfo import ZoneInfo

from telethon import errors

from autoposter.db import DB, utcnow
from autoposter.poster import Poster
from autoposter.schedule import parse_schedule


class FakeClient:
    def __init__(self):
        self.sent, self.deleted, self.pinned, self.notes = [], [], [], []
        self.n = 100
        self.forbidden = set()

    async def get_entity(self, key):
        if key == "missing":
            raise ValueError("No user has \"missing\" as username")
        return SimpleNamespace(id=key)

    async def send_message(self, ent, msg, **kw):
        if ent == "me":
            self.notes.append(msg)
            return SimpleNamespace(id=0)
        if ent.id in self.forbidden:
            raise errors.ChatWriteForbiddenError(request=None)
        self.n += 1
        self.sent.append((ent.id, msg))
        return SimpleNamespace(id=self.n)

    async def delete_messages(self, ent, ids):
        self.deleted.append((ent.id, list(ids)))

    async def pin_message(self, ent, msg, notify=False):
        self.pinned.append((ent.id, msg.id))


def make(tmp_path):
    db = DB(str(tmp_path / "t.db"))
    db.set("gap", "2")
    client = FakeClient()
    poster = Poster(client, db, ZoneInfo("Asia/Baghdad"))
    return db, client, poster


def test_tick_posts_and_reschedules(tmp_path, monkeypatch):
    monkeypatch.setattr(asyncio, "sleep", _nosleep)
    db, client, poster = make(tmp_path)
    db.set_group("ads", ["@g1", "@g2"])
    spec = parse_schedule("every 2h")
    pid = db.add_post(targets=["#ads", "@g3", "@g1"], spec=spec, src_msg=None, text="hello", mode="copy",
                      delete_old=True, pin=True, next_run=utcnow() - timedelta(seconds=1))
    asyncio.run(poster.tick())
    assert [s[0] for s in client.sent] == ["@g1", "@g2", "@g3"]  # duplicates removed
    assert len(client.pinned) == 3
    p = db.post(pid)
    assert p.runs == 1 and p.fails == 0
    assert utcnow() + timedelta(minutes=110) < p.next_run <= utcnow() + timedelta(hours=2)

    # second run deletes previous messages first
    db.update(pid, next_run=utcnow() - timedelta(seconds=1))
    asyncio.run(poster.tick())
    assert ("@g1", [101]) in client.deleted
    assert db.post(pid).runs == 2


def test_failures_reported_and_auto_disable(tmp_path, monkeypatch):
    monkeypatch.setattr(asyncio, "sleep", _nosleep)
    db, client, poster = make(tmp_path)
    db.set("max_fails", "2")
    client.forbidden.add("@bad")
    pid = db.add_post(targets=["@bad", "missing"], spec=parse_schedule("every 1h"), src_msg=None, text="x",
                      mode="copy", delete_old=False, pin=False, next_run=utcnow())
    for _ in range(2):
        db.update(pid, next_run=utcnow() - timedelta(seconds=1))
        asyncio.run(poster.tick())
    p = db.post(pid)
    assert not p.active and p.fails == 2
    assert any("لا تملك صلاحية" in n for n in client.notes)
    assert any("توقف" in n for n in client.notes)


def test_once_and_max_runs(tmp_path, monkeypatch):
    monkeypatch.setattr(asyncio, "sleep", _nosleep)
    db, client, poster = make(tmp_path)
    pid = db.add_post(targets=["@g"], spec={"type": "once", "at": "2020-01-01T00:00"}, src_msg=None, text="x",
                      mode="copy", delete_old=False, pin=False, next_run=utcnow() - timedelta(seconds=1))
    asyncio.run(poster.tick())
    assert not db.post(pid).active and len(client.sent) == 1

    pid2 = db.add_post(targets=["@g"], spec=parse_schedule("every 1m"), src_msg=None, text="y", mode="copy",
                       delete_old=False, pin=False, next_run=utcnow() - timedelta(seconds=1), max_runs=1)
    asyncio.run(poster.tick())
    assert not db.post(pid2).active


def test_quiet_hours_postpone(tmp_path, monkeypatch):
    monkeypatch.setattr(asyncio, "sleep", _nosleep)
    db, client, poster = make(tmp_path)
    db.set("quiet", "00:00-23:59")
    pid = db.add_post(targets=["@g"], spec=parse_schedule("every 1h"), src_msg=None, text="x", mode="copy",
                      delete_old=False, pin=False, next_run=utcnow() - timedelta(seconds=1))
    asyncio.run(poster.tick())
    assert client.sent == [] and db.post(pid).next_run > utcnow()


_real_sleep = asyncio.sleep


async def _nosleep(*a, **k):
    await _real_sleep(0)
