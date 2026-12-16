import asyncio
from types import SimpleNamespace

from autoposter.commands import Commands
from tests.test_poster import FakeClient, make


class Ev:
    def __init__(self, text, reply_to=None):
        self.raw_text = text
        self.is_reply = reply_to is not None
        self.reply_to_msg_id = reply_to
        self.replies = []

    async def reply(self, text, **kw):
        self.replies.append(text)


def run(cmds, text, reply_to=None):
    ev = Ev(text, reply_to)
    asyncio.run(cmds.on_message(ev))
    return "\n".join(ev.replies)


def test_command_flow(tmp_path):
    db, client, poster = make(tmp_path)
    cmds = Commands(client, db, poster, me_id=1)
    assert "الأوامر" in run(cmds, ".help")
    assert "#ads" in run(cmds, ".group ads @g1,@g2")
    out = run(cmds, ".add #ads,@g3 | daily 09:00,21:00 | del name=عرض", reply_to=55)
    assert "أُضيف المنشور <b>#1</b>" in out and "عرض" in out
    p = db.post(1)
    assert p.src_msg == 55 and p.delete_old and p.spec["type"] == "daily"
    out = run(cmds, ".اضف @g4 | كل 3س\nنص الإعلان")
    assert "#2" in out and db.post(2).text == "نص الإعلان"
    assert "❌" in run(cmds, ".add @g1 | sometimes")
    assert "❌" in run(cmds, ".add missing | every 1h\nx")
    assert "#1" in run(cmds, ".list") and "#2" in run(cmds, ".list")
    run(cmds, ".pause 1")
    assert not db.post(1).active
    run(cmds, ".resume all")
    assert db.post(1).active
    run(cmds, ".time 2 | days fri 18:00")
    assert db.post(2).spec["type"] == "weekly"
    run(cmds, ".opt 1 | -del pin")
    assert not db.post(1).delete_old and db.post(1).pin
    run(cmds, ".set quiet 01:00-08:00")
    assert db.get("quiet") == "01:00-08:00"
    assert "نُشر في 1" in run(cmds, ".now 2")
    assert "الحالة" in run(cmds, ".status")
    assert "✅" in run(cmds, ".log")
    run(cmds, ".del 2")
    assert db.post(2) is None
    assert run(cmds, ".unknowncmd") == ""
