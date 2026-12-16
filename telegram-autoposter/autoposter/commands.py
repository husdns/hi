"""أوامر التحكم: تكتبها في «الرسائل المحفوظة» (Saved Messages) في حسابك."""
from __future__ import annotations

import html
import re
from datetime import datetime, timedelta

from telethon import TelegramClient, events
from telethon.tl.types import Channel, Chat

from .db import DB, Post, utcnow
from .poster import Poster, TargetError
from .schedule import ScheduleError, describe, parse_quiet, parse_schedule

HELP = """<b>🤖 بوت النشر التلقائي — الأوامر</b>
اكتب الأوامر هنا في <b>الرسائل المحفوظة</b> فقط.

<b>➕ إضافة منشور</b>
رُدّ (Reply) على أي رسالة هنا (نص، صورة، فيديو، ألبوم، ملف…) واكتب:
<code>.add @group1,@group2 | daily 09:00,21:00</code>
أو اكتب النص بعد السطر الأول بدون رد:
<code>.add #ads | every 2h
نص الإعلان هنا…</code>
خيارات إضافية بعد | ثالثة:
<code>.add #ads | every 3h | del pin max=10 name=عرض الشتاء</code>
• <code>del</code> حذف المنشور السابق قبل النشر الجديد (يبقى منشور واحد فقط)
• <code>fwd</code> تحويل (Forward) بدل النسخ
• <code>pin</code> تثبيت الرسالة · <code>max=10</code> عدد مرات ثم يتوقف · <code>name=…</code> اسم

<b>⏰ صيغ المواعيد</b>
<code>every 30m</code> · <code>every 2h</code> · <code>كل 45د</code> · <code>كل 3س</code>
<code>daily 08:00,14:30,22:00</code> · <code>يومي 09:00</code>
<code>days sat,mon,wed 10:00</code> · <code>ايام الجمعة 18:00</code>
<code>at 2026-12-31 23:59</code> · <code>مرة 2026-12-31 23:59</code>

<b>🎯 الوجهات</b>
<code>@username</code> · <code>t.me/name</code> · <code>-1001234567890</code> · <code>#اسم_مجموعة</code>
<code>.chats</code> عرض مجموعاتك وقنواتك مع المعرّفات · <code>.chats كلمة</code> بحث

<b>📋 الإدارة</b>
<code>.list</code> القائمة · <code>.info 3</code> التفاصيل · <code>.show 3</code> معاينة
<code>.now 3</code> نشر فوري · <code>.pause 3</code> / <code>.resume 3</code> (أو <code>all</code>)
<code>.del 3</code> حذف · <code>.time 3 | daily 10:00</code> تغيير الموعد
<code>.to 3 | @g1,#ads</code> تغيير الوجهات · <code>.msg 3</code> (رد على رسالة) تغيير المحتوى
<code>.opt 3 | del pin</code> تغيير الخيارات (<code>-del</code> لإلغاء خيار)

<b>👥 مجموعات الوجهات</b>
<code>.group ads @g1,@g2,-100123</code> · <code>.groups</code> · <code>.ungroup ads</code>

<b>⚙️ الإعدادات</b> <code>.settings</code>
<code>.set gap 10</code> ثوانٍ بين كل مجموعة (الأدنى 2، يُنصح 8+)
<code>.set jitter 300</code> تأخير عشوائي حتى 5 دقائق لكل موعد
<code>.set quiet 01:00-08:00</code> لا نشر في هذه الساعات · <code>.set quiet off</code>
<code>.set notify 0/1</code> تقارير الأخطاء · <code>.set max_fails 5</code>
<code>.stop</code> إيقاف كل النشر · <code>.start</code> استئنافه
<code>.status</code> الحالة · <code>.log</code> آخر العمليات
"""

ALIASES = {
    "help": "help", "مساعدة": "help", "اوامر": "help", "الاوامر": "help",
    "add": "add", "اضف": "add", "أضف": "add", "اضافة": "add",
    "list": "list", "قائمة": "list", "القائمة": "list",
    "info": "info", "تفاصيل": "info",
    "show": "show", "معاينة": "show",
    "now": "now", "انشر": "now", "الان": "now",
    "pause": "pause", "ايقاف": "pause", "إيقاف": "pause",
    "resume": "resume", "تشغيل": "resume", "استئناف": "resume",
    "del": "del", "delete": "del", "حذف": "del",
    "time": "time", "موعد": "time",
    "to": "to", "وجهات": "to",
    "msg": "msg", "رسالة": "msg",
    "opt": "opt", "خيارات": "opt",
    "chats": "chats", "مجموعاتي": "chats",
    "group": "group", "مجموعة": "group",
    "groups": "groups", "المجموعات": "groups",
    "ungroup": "ungroup",
    "set": "set", "اعداد": "set",
    "settings": "settings", "الاعدادات": "settings",
    "status": "status", "الحالة": "status",
    "log": "log", "السجل": "log",
    "stop": "stop", "start": "start",
}


def _esc(s) -> str:
    return html.escape(str(s))


def split_targets(text: str) -> list[str]:
    return [t.strip() for t in re.split(r"[,\s،]+", text) if t.strip()]


def parse_options(text: str) -> dict:
    opts: dict = {}
    for m in re.finditer(r"(name|اسم)=(.+)$|(-?)(\w+)(?:=(\S+))?", text.strip()):
        if m.group(1):
            opts["title"] = m.group(2).strip()
            break
        neg, key, val = m.group(3) == "-", m.group(4).lower(), m.group(5)
        if key in ("del", "حذف"):
            opts["delete_old"] = not neg
        elif key in ("fwd", "forward", "تحويل"):
            opts["mode"] = "copy" if neg else "forward"
        elif key in ("pin", "تثبيت"):
            opts["pin"] = not neg
        elif key in ("max", "مرات"):
            opts["max_runs"] = None if neg or not val else int(val)
        else:
            raise ValueError(f"خيار غير معروف: {key}")
    return opts


class Commands:
    def __init__(self, client: TelegramClient, db: DB, poster: Poster, me_id: int):
        self.client, self.db, self.poster, self.me_id = client, db, poster, me_id
        self.tz = poster.tz

    def register(self) -> None:
        self.client.add_event_handler(
            self.on_message,
            events.NewMessage(chats=[self.me_id], outgoing=True, pattern=r"^[.!/]\S"),
        )

    # ---------- helpers ----------
    def fmt_time(self, dt: datetime | None) -> str:
        if not dt:
            return "—"
        local = dt.astimezone(self.tz)
        today = utcnow().astimezone(self.tz).date()
        if local.date() == today:
            return "اليوم " + local.strftime("%H:%M")
        if local.date() == today + timedelta(days=1):
            return "غداً " + local.strftime("%H:%M")
        return local.strftime("%Y-%m-%d %H:%M")

    async def reply(self, event, text: str) -> None:
        chunks, cur = [], ""
        for line in text.split("\n"):
            if len(cur) + len(line) + 1 > 3900:
                chunks.append(cur)
                cur = ""
            cur += line + "\n"
        chunks.append(cur)
        for i, c in enumerate(chunks):
            if i == 0:
                await event.reply(c, parse_mode="html", link_preview=False)
            else:
                await self.client.send_message("me", c, parse_mode="html", link_preview=False)

    def get_post(self, arg: str) -> Post:
        m = re.match(r"\s*#?(\d+)", arg or "")
        if not m:
            raise ValueError("اكتب رقم المنشور، مثل: 3")
        post = self.db.post(int(m.group(1)))
        if not post:
            raise ValueError(f"لا يوجد منشور رقم {m.group(1)}")
        return post

    async def validate_targets(self, targets: list[str]) -> list[str]:
        if not targets:
            raise ValueError("حدد وجهة واحدة على الأقل")
        problems = []
        for t in self.poster.expand(targets):
            try:
                await self.poster.resolve(t)
            except TargetError as e:
                problems.append(str(e))
        return problems

    def summary(self, p: Post) -> str:
        state = "🟢" if p.active else "⏸"
        name = f" «{_esc(p.title)}»" if p.title else ""
        kind = "📎 رسالة محفوظة" if p.src_msg else "📝 نص"
        flags = " ".join(f for f, on in (("🗑حذف_السابق", p.delete_old), ("📌تثبيت", p.pin),
                                         ("↪️تحويل", p.mode == "forward")) if on)
        return (f"{state} <b>#{p.id}</b>{name} — {_esc(describe(p.spec))}\n"
                f"    🎯 {_esc(', '.join(p.targets))} · {kind} {flags}\n"
                f"    ⏭ القادم: {self.fmt_time(p.next_run) if p.active else 'متوقف'} · نُشر {p.runs} مرة")

    # ---------- dispatcher ----------
    async def on_message(self, event) -> None:
        raw = event.raw_text
        first, _, body = raw.partition("\n")
        cmd, _, args = first[1:].partition(" ")
        name = ALIASES.get(cmd.lower())
        if not name:
            return  # ليس أمراً للبوت
        try:
            await getattr(self, f"cmd_{name}")(event, args.strip(), body.strip())
        except (ValueError, ScheduleError, TargetError) as e:
            await self.reply(event, f"❌ {_esc(e)}")
        except Exception as e:  # noqa: BLE001
            await self.reply(event, f"❌ خطأ غير متوقع: {_esc(type(e).__name__)}: {_esc(e)}")
            raise

    # ---------- commands ----------
    async def cmd_help(self, event, args, body):
        await self.reply(event, HELP)

    async def cmd_add(self, event, args, body):
        parts = [p.strip() for p in args.split("|")]
        if len(parts) < 2:
            raise ValueError("الصيغة: .add الوجهات | الموعد   (اكتب .help للأمثلة)")
        targets = split_targets(parts[0])
        spec = parse_schedule(parts[1])
        opts = parse_options(parts[2]) if len(parts) > 2 and parts[2] else {}

        src_msg, text = None, None
        if event.is_reply:
            src_msg = event.reply_to_msg_id
        elif body:
            text = body
        else:
            raise ValueError("رُدّ على الرسالة المراد نشرها، أو اكتب النص في السطر التالي للأمر")

        problems = await self.validate_targets(targets)
        if len(problems) == len(self.poster.expand(targets)):
            raise ValueError("لا يمكن الوصول لأي وجهة:\n" + "\n".join(problems))

        nxt = self.poster.compute_next(spec, utcnow())
        if nxt is None:
            raise ValueError("هذا الموعد في الماضي")
        pid = self.db.add_post(
            targets=targets, spec=spec, src_msg=src_msg, text=text,
            mode=opts.get("mode", "copy"), delete_old=opts.get("delete_old", False),
            pin=opts.get("pin", False), next_run=nxt, title=opts.get("title"),
            max_runs=opts.get("max_runs"),
        )
        msg = f"✅ أُضيف المنشور <b>#{pid}</b>\n" + self.summary(self.db.post(pid))
        if problems:
            msg += "\n\n⚠️ وجهات لا يمكن الوصول إليها (ستُتخطى):\n" + "\n".join("• " + _esc(p) for p in problems)
        if src_msg:
            msg += "\n\nℹ️ لا تحذف الرسالة الأصلية من المحفوظة، فالبوت ينسخ منها."
        await self.reply(event, msg)

    async def cmd_list(self, event, args, body):
        posts = self.db.posts()
        if not posts:
            await self.reply(event, "لا توجد منشورات بعد. اكتب <code>.help</code>")
            return
        paused = "\n⛔ <b>النشر متوقف كلياً</b> (<code>.start</code> للاستئناف)" if self.db.get("paused") == "1" else ""
        await self.reply(event, f"<b>📋 المنشورات ({len(posts)})</b>{paused}\n\n" +
                         "\n\n".join(self.summary(p) for p in posts))

    async def cmd_info(self, event, args, body):
        p = self.get_post(args)
        try:
            expanded = self.poster.expand(p.targets)
        except TargetError as e:
            expanded = [str(e)]
        preview = (p.text or "")[:300]
        await self.reply(event, self.summary(p) +
                         f"\n\n<b>الوجهات الفعلية ({len(expanded)}):</b> {_esc(', '.join(expanded))}"
                         f"\n<b>آخر نشر:</b> {self.fmt_time(p.last_run)} · <b>إخفاقات متتالية:</b> {p.fails}"
                         f"\n<b>الحد الأقصى:</b> {p.max_runs or 'بلا حد'}" +
                         (f"\n<b>النص:</b>\n{_esc(preview)}" if preview else
                          f"\n<b>المصدر:</b> رسالة رقم {p.src_msg} في المحفوظة"))

    async def cmd_show(self, event, args, body):
        p = self.get_post(args)
        if p.src_msg:
            await self.client.send_message("me", f"👁 معاينة #{p.id} ↓", reply_to=p.src_msg)
        else:
            await self.client.send_message("me", p.text or "", parse_mode="md")

    async def cmd_now(self, event, args, body):
        p = self.get_post(args)
        await self.reply(event, f"⏳ جارٍ نشر #{p.id}…")
        ok, errs = await self.poster.run_post(p)
        text = f"✅ #{p.id}: نُشر في {ok} وجهة"
        if errs:
            text += f"، فشل {len(errs)}:\n" + "\n".join("• " + _esc(e) for e in errs)
        await self.reply(event, text)

    async def _set_active(self, event, args, active: bool):
        ids = [p.id for p in self.db.posts()] if args.strip() in ("all", "الكل") else [self.get_post(args).id]
        for pid in ids:
            p = self.db.post(pid)
            fields: dict = {"active": active}
            if active:
                fields["fails"] = 0
                nxt = self.poster.compute_next(p.spec, utcnow(), p.last_run if p.spec["type"] != "every" else None)
                if nxt is None:
                    continue
                fields["next_run"] = nxt
            self.db.update(pid, **fields)
        word = "تشغيل" if active else "إيقاف"
        await self.reply(event, f"{'▶️' if active else '⏸'} تم {word} {len(ids)} منشور")

    async def cmd_pause(self, event, args, body):
        await self._set_active(event, args, False)

    async def cmd_resume(self, event, args, body):
        await self._set_active(event, args, True)

    async def cmd_del(self, event, args, body):
        p = self.get_post(args)
        self.db.delete_post(p.id)
        await self.reply(event, f"🗑 حُذف المنشور #{p.id}")

    async def cmd_time(self, event, args, body):
        pid_part, _, sched = args.partition("|")
        p = self.get_post(pid_part)
        spec = parse_schedule(sched)
        nxt = self.poster.compute_next(spec, utcnow())
        if nxt is None:
            raise ValueError("هذا الموعد في الماضي")
        self.db.update(p.id, spec=spec, next_run=nxt, active=True, fails=0)
        await self.reply(event, "⏰ تم تغيير الموعد\n" + self.summary(self.db.post(p.id)))

    async def cmd_to(self, event, args, body):
        pid_part, _, tpart = args.partition("|")
        p = self.get_post(pid_part)
        targets = split_targets(tpart)
        problems = await self.validate_targets(targets)
        self.db.update(p.id, targets=targets)
        msg = "🎯 تم تغيير الوجهات\n" + self.summary(self.db.post(p.id))
        if problems:
            msg += "\n\n⚠️\n" + "\n".join("• " + _esc(x) for x in problems)
        await self.reply(event, msg)

    async def cmd_msg(self, event, args, body):
        p = self.get_post(args)
        if event.is_reply:
            self.db.update(p.id, src_msg=event.reply_to_msg_id, text=None)
        elif body:
            self.db.update(p.id, src_msg=None, text=body)
        else:
            raise ValueError("رُدّ على الرسالة الجديدة، أو اكتب النص في السطر التالي")
        await self.reply(event, f"📝 تم تغيير محتوى #{p.id}")

    async def cmd_opt(self, event, args, body):
        pid_part, _, opart = args.partition("|")
        p = self.get_post(pid_part)
        opts = parse_options(opart)
        self.db.update(p.id, **opts)
        await self.reply(event, "⚙️ تم\n" + self.summary(self.db.post(p.id)))

    async def cmd_chats(self, event, args, body):
        q = args.lower()
        lines = []
        async for d in self.client.iter_dialogs():
            ent = d.entity
            if isinstance(ent, Channel):
                if ent.broadcast and not (ent.creator or ent.admin_rights):
                    continue  # قناة لا يمكنك النشر فيها
                kind = "📢" if ent.broadcast else "👥"
            elif isinstance(ent, Chat):
                kind = "👥"
            else:
                continue
            if q and q not in (d.name or "").lower() and q not in (getattr(ent, "username", "") or "").lower():
                continue
            uname = f" @{ent.username}" if getattr(ent, "username", None) else ""
            lines.append(f"{kind} {_esc(d.name)}{_esc(uname)}\n    <code>{d.id}</code>")
        if not lines:
            await self.reply(event, "لم أجد مجموعات أو قنوات")
            return
        await self.reply(event, f"<b>مجموعاتك وقنواتك ({len(lines)})</b> — انسخ المعرّف:\n\n" + "\n".join(lines))

    async def cmd_group(self, event, args, body):
        name, _, rest = args.partition(" ")
        name = name.lstrip("#")
        targets = split_targets(rest + " " + body)
        if not name or not targets:
            raise ValueError("الصيغة: .group اسم @g1,@g2,-100123")
        if not re.fullmatch(r"\w+", name):
            raise ValueError("اسم المجموعة حروف وأرقام و _ فقط")
        problems = await self.validate_targets(targets)
        self.db.set_group(name, targets)
        msg = f"👥 المجموعة <code>#{_esc(name)}</code> فيها {len(targets)} وجهة"
        if problems:
            msg += "\n⚠️\n" + "\n".join("• " + _esc(x) for x in problems)
        await self.reply(event, msg)

    async def cmd_groups(self, event, args, body):
        gs = self.db.groups()
        if not gs:
            await self.reply(event, "لا توجد مجموعات. <code>.group ads @g1,@g2</code>")
            return
        await self.reply(event, "<b>👥 مجموعات الوجهات</b>\n" + "\n".join(
            f"<code>#{_esc(n)}</code> ({len(t)}): {_esc(', '.join(t))}" for n, t in gs.items()))

    async def cmd_ungroup(self, event, args, body):
        ok = self.db.delete_group(args.lstrip("#"))
        await self.reply(event, "🗑 حُذفت" if ok else "❌ غير موجودة")

    async def cmd_set(self, event, args, body):
        key, _, val = args.partition(" ")
        key, val = key.lower(), val.strip()
        if key in ("gap", "jitter", "max_fails"):
            if not val.isdigit():
                raise ValueError("القيمة يجب أن تكون رقماً")
            if key == "gap" and int(val) < 2:
                raise ValueError("الحد الأدنى 2 ثانية")
        elif key == "quiet":
            val = "" if val in ("off", "0", "", "الغاء") else parse_quiet(val)
        elif key == "notify":
            val = "0" if val in ("0", "off", "no") else "1"
        else:
            raise ValueError("الإعدادات: gap, jitter, quiet, notify, max_fails")
        self.db.set(key, val)
        await self.reply(event, f"⚙️ {key} = {_esc(val or 'off')}")

    async def cmd_settings(self, event, args, body):
        keys = ["gap", "jitter", "quiet", "notify", "max_fails", "paused"]
        await self.reply(event, "<b>⚙️ الإعدادات</b>\n" + "\n".join(
            f"<code>{k}</code> = {_esc(self.db.get(k) or 'off')}" for k in keys) + f"\nالمنطقة الزمنية: {self.tz.key}")

    async def cmd_stop(self, event, args, body):
        self.db.set("paused", "1")
        await self.reply(event, "⛔ توقف كل النشر. <code>.start</code> للاستئناف")

    async def cmd_start(self, event, args, body):
        self.db.set("paused", "0")
        await self.reply(event, "▶️ استُؤنف النشر")

    async def cmd_status(self, event, args, body):
        posts = self.db.posts()
        active = [p for p in posts if p.active]
        upcoming = sorted((p for p in active if p.next_run), key=lambda p: p.next_run)[:5]
        start = utcnow().astimezone(self.tz).replace(hour=0, minute=0, second=0, microsecond=0)
        ok, bad = self.db.stats_today(start)
        txt = (f"<b>📊 الحالة</b> {'⛔ متوقف' if self.db.get('paused') == '1' else '🟢 يعمل'}\n"
               f"المنشورات: {len(posts)} (نشطة {len(active)})\n"
               f"اليوم: ✅ {ok} نجاح · ❌ {bad} فشل\n"
               f"الآن: {utcnow().astimezone(self.tz).strftime('%Y-%m-%d %H:%M')} ({self.tz.key})\n")
        if upcoming:
            txt += "\n<b>القادم:</b>\n" + "\n".join(f"#{p.id} — {self.fmt_time(p.next_run)}" for p in upcoming)
        await self.reply(event, txt)

    async def cmd_log(self, event, args, body):
        rows = self.db.recent_log(20)
        if not rows:
            await self.reply(event, "السجل فارغ")
            return
        lines = []
        for r in rows:
            t = self.fmt_time(datetime.fromisoformat(r["at"]))
            info = f" — {_esc(r['info'])}" if r["info"] else ""
            lines.append(f"{'✅' if r['ok'] else '❌'} {t} #{r['post_id']} → {_esc(r['target'])}{info}")
        await self.reply(event, "<b>🧾 آخر العمليات</b>\n" + "\n".join(lines))
