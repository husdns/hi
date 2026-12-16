"""محرك النشر: يقرأ المنشورات المستحقة ويرسلها من حسابك مع حماية من الحظر (FloodWait)."""
from __future__ import annotations

import asyncio
import html
import logging
import random
import re
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

from telethon import TelegramClient, errors

from .db import DB, Post, utcnow
from .schedule import describe, in_quiet, next_run

log = logging.getLogger("autoposter")


class TargetError(Exception):
    pass


class Poster:
    def __init__(self, client: TelegramClient, db: DB, tz: ZoneInfo):
        self.client = client
        self.db = db
        self.tz = tz
        self.send_lock = asyncio.Lock()
        self._entity_cache: dict[str, object] = {}

    # ---------- targets ----------
    def expand(self, targets: list[str]) -> list[str]:
        out: list[str] = []
        for t in targets:
            if t.startswith("#"):
                members = self.db.group(t[1:])
                if members is None:
                    raise TargetError(f"المجموعة {t} غير موجودة (أنشئها بـ .group)")
                out.extend(m for m in self.expand(members))
            else:
                out.append(t)
        seen, uniq = set(), []
        for t in out:
            if t not in seen:
                seen.add(t)
                uniq.append(t)
        return uniq

    async def resolve(self, target: str):
        if target in self._entity_cache:
            return self._entity_cache[target]
        key: object = target
        m = re.fullmatch(r"(?:https?://)?t\.me/(?:s/)?([A-Za-z0-9_]{4,})/?", target)
        if m:
            key = m.group(1)
        elif re.fullmatch(r"-?\d+", target):
            key = int(target)
        try:
            ent = await self.client.get_entity(key)
        except (ValueError, errors.RPCError) as e:
            raise TargetError(f"لا يمكن الوصول إلى {target}: {e}") from None
        self._entity_cache[target] = ent
        return ent

    # ---------- sending ----------
    async def _load_source(self, post: Post):
        if not post.src_msg:
            return None, None
        src = await self.client.get_messages("me", ids=post.src_msg)
        if src is None:
            raise TargetError("رسالة المصدر حُذفت من الرسائل المحفوظة — أعد ضبطها بـ .msg")
        album = None
        if src.grouped_id:
            around = await self.client.get_messages("me", ids=list(range(src.id - 10, src.id + 11)))
            album = sorted((m for m in around if m and m.grouped_id == src.grouped_id), key=lambda m: m.id)
        return src, album

    async def _send_one(self, ent, post: Post, src, album):
        if post.mode == "forward" and src is not None:
            ids = [m.id for m in album] if album else src.id
            res = await self.client.forward_messages(ent, ids, "me")
            return res[0] if isinstance(res, list) else res
        if album:
            res = await self.client.send_file(
                ent, [m.media for m in album], caption=[m.message or "" for m in album],
                formatting_entities=None,
            )
            return res[0] if isinstance(res, list) else res
        if src is not None:
            return await self.client.send_message(ent, src)
        return await self.client.send_message(ent, post.text or "", parse_mode="md", link_preview=True)

    async def _deliver(self, ent, target: str, post: Post, src, album):
        if post.delete_old:
            old = self.db.sent_ids(post.id, target)
            if old:
                try:
                    await self.client.delete_messages(ent, old)
                except errors.RPCError as e:
                    log.info("delete old failed in %s: %s", target, e)
        for attempt in range(3):
            try:
                msg = await self._send_one(ent, post, src, album)
                break
            except errors.FloodWaitError as e:
                if e.seconds > 900 or attempt == 2:
                    raise
                log.warning("FloodWait %ss in %s — waiting", e.seconds, target)
                await asyncio.sleep(e.seconds + 2)
            except errors.SlowModeWaitError as e:
                raise TargetError(f"الوضع البطيء مفعّل في {target}: انتظر {e.seconds} ثانية") from None
        self.db.replace_sent(post.id, target, msg.id)
        if post.pin:
            try:
                await self.client.pin_message(ent, msg, notify=False)
            except errors.RPCError as e:
                log.info("pin failed in %s: %s", target, e)
        return msg

    async def run_post(self, post: Post) -> tuple[int, list[str]]:
        """ينشر المنشور في كل وجهاته. يرجع (عدد النجاح، قائمة الأخطاء)."""
        async with self.send_lock:
            ok, errs = 0, []
            try:
                targets = self.expand(post.targets)
                src, album = await self._load_source(post)
            except (TargetError, errors.RPCError) as e:
                self.db.log(post.id, "*", False, str(e))
                return 0, [str(e)]
            gap = max(2.0, float(self.db.get("gap") or 8))
            for i, target in enumerate(targets):
                if i:
                    await asyncio.sleep(gap + random.uniform(0, gap / 2))
                try:
                    ent = await self.resolve(target)
                    await self._deliver(ent, target, post, src, album)
                    ok += 1
                    self.db.log(post.id, target, True)
                except (errors.ChatWriteForbiddenError, errors.ChatAdminRequiredError,
                        errors.UserBannedInChannelError, errors.ChannelPrivateError) as e:
                    errs.append(f"{target}: لا تملك صلاحية النشر ({type(e).__name__})")
                    self.db.log(post.id, target, False, type(e).__name__)
                except errors.FloodWaitError as e:
                    errs.append(f"{target}: تيليجرام طلب الانتظار {e.seconds} ثانية — توقف النشر لهذه الدورة")
                    self.db.log(post.id, target, False, f"FloodWait {e.seconds}")
                    break
                except (TargetError, errors.RPCError, ValueError) as e:
                    errs.append(f"{target}: {e}")
                    self.db.log(post.id, target, False, str(e))
            return ok, errs

    # ---------- scheduling ----------
    def compute_next(self, spec: dict, now: datetime, last_run: datetime | None = None) -> datetime | None:
        """الموعد القادم مع الإضافة العشوائية وتخطي ساعات الهدوء. last_run=None ⇒ جدولة جديدة."""
        nxt = next_run(spec, now, self.tz, last_run=last_run)
        if nxt is None:
            return None
        jitter = int(self.db.get("jitter") or 0)
        if jitter > 0 and spec["type"] != "once":
            nxt += timedelta(seconds=random.randint(0, jitter))
        quiet_end = in_quiet(nxt, self.db.get("quiet"), self.tz)
        if quiet_end:
            nxt = quiet_end + timedelta(seconds=random.randint(0, 120))
        return nxt

    async def notify(self, text: str) -> None:
        if self.db.get("notify") != "1":
            return
        try:
            await self.client.send_message("me", text, parse_mode="html")
        except errors.RPCError:
            log.exception("notify failed")

    async def tick(self) -> None:
        if self.db.get("paused") == "1":
            return
        now = utcnow()
        for post in self.db.due(now):
            quiet_end = in_quiet(now, self.db.get("quiet"), self.tz)
            if quiet_end:
                self.db.update(post.id, next_run=quiet_end + timedelta(seconds=random.randint(0, 120)))
                continue
            log.info("posting #%s", post.id)
            ok, errs = await self.run_post(post)
            done_at = utcnow()
            runs = post.runs + 1
            fails = 0 if ok else post.fails + 1
            fields: dict = {"runs": runs, "fails": fails, "last_run": done_at}
            nxt = self.compute_next(post.spec, done_at, last_run=post.next_run or done_at)
            fields["next_run"] = nxt
            reason = None
            if nxt is None:
                fields["active"] = False
                reason = "انتهت مواعيده"
            elif post.max_runs and runs >= post.max_runs:
                fields["active"] = False
                fields["next_run"] = None
                reason = f"وصل إلى الحد الأقصى ({post.max_runs} مرة)"
            elif fails >= int(self.db.get("max_fails") or 5):
                fields["active"] = False
                reason = f"أوقف تلقائياً بعد {fails} إخفاقات متتالية"
            self.db.update(post.id, **fields)
            if errs:
                lines = "\n".join("• " + html.escape(e) for e in errs[:15])
                await self.notify(f"⚠️ <b>المنشور #{post.id}</b>: نجح {ok}، فشل {len(errs)}\n{lines}")
            if reason:
                await self.notify(f"⏹ <b>المنشور #{post.id}</b> ({html.escape(describe(post.spec))}) توقف: {reason}")

    async def loop(self, interval: float = 10.0) -> None:
        while True:
            try:
                await self.tick()
            except Exception:  # لا نسمح لأي خطأ بإيقاف الجدولة
                log.exception("tick failed")
            await asyncio.sleep(interval)
