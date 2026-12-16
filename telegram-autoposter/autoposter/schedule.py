"""تحليل صيغ المواعيد وحساب موعد النشر القادم.

الصيغ المدعومة (عربي أو إنجليزي):
    every 30m | كل 30د          ← كل 30 دقيقة
    every 2h  | كل 2س           ← كل ساعتين
    every 1d  | كل 1ي           ← كل يوم من لحظة الإضافة
    daily 09:00,21:30 | يومي 09:00,21:30
    days sat,mon 10:00 | ايام السبت,الاثنين 10:00
    at 2026-12-20 18:00 | مرة 2026-12-20 18:00
"""
from __future__ import annotations

import re
from datetime import datetime, time, timedelta
from zoneinfo import ZoneInfo


class ScheduleError(ValueError):
    pass


WEEKDAYS = {
    "mon": 0, "monday": 0, "الاثنين": 0, "الإثنين": 0, "اثنين": 0,
    "tue": 1, "tuesday": 1, "الثلاثاء": 1, "ثلاثاء": 1,
    "wed": 2, "wednesday": 2, "الاربعاء": 2, "الأربعاء": 2, "اربعاء": 2,
    "thu": 3, "thursday": 3, "الخميس": 3, "خميس": 3,
    "fri": 4, "friday": 4, "الجمعة": 4, "الجمعه": 4, "جمعة": 4,
    "sat": 5, "saturday": 5, "السبت": 5, "سبت": 5,
    "sun": 6, "sunday": 6, "الاحد": 6, "الأحد": 6, "احد": 6,
}
DAY_NAMES_AR = ["الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت", "الأحد"]

UNIT_SECONDS = {
    "s": 1, "sec": 1, "ث": 1,
    "m": 60, "min": 60, "د": 60,
    "h": 3600, "hr": 3600, "س": 3600,
    "d": 86400, "day": 86400, "ي": 86400,
}

_KEYWORDS = {
    "every": "every", "كل": "every",
    "daily": "daily", "يومي": "daily", "يوميا": "daily", "يومياً": "daily",
    "days": "weekly", "weekly": "weekly", "ايام": "weekly", "أيام": "weekly",
    "at": "once", "once": "once", "مرة": "once", "مره": "once",
}

_ARABIC_DIGITS = str.maketrans("٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹", "01234567890123456789")


def _norm(text: str) -> str:
    return text.translate(_ARABIC_DIGITS).replace("،", ",").strip()


def _parse_time(tok: str) -> str:
    m = re.fullmatch(r"(\d{1,2})(?::(\d{2}))?", tok.strip())
    if not m:
        raise ScheduleError(f"وقت غير صالح: {tok!r} (استخدم HH:MM مثل 09:30)")
    h, mi = int(m.group(1)), int(m.group(2) or 0)
    if not (0 <= h < 24 and 0 <= mi < 60):
        raise ScheduleError(f"وقت خارج المدى: {tok!r}")
    return f"{h:02d}:{mi:02d}"


def _parse_times(text: str) -> list[str]:
    toks = [t for t in re.split(r"[,\s]+", text) if t]
    if not toks:
        raise ScheduleError("لم تحدد أي وقت")
    return sorted(set(_parse_time(t) for t in toks))


def parse_schedule(text: str) -> dict:
    text = _norm(text)
    if not text:
        raise ScheduleError("الموعد فارغ")
    head, _, rest = text.partition(" ")
    kind = _KEYWORDS.get(head.lower())
    rest = rest.strip()

    if kind == "every":
        m = re.fullmatch(r"(\d+)\s*([a-zA-Zء-ي]+)", rest)
        if not m or m.group(2).lower() not in UNIT_SECONDS:
            raise ScheduleError("صيغة التكرار: every 30m / every 2h / كل 30د / كل 2س")
        seconds = int(m.group(1)) * UNIT_SECONDS[m.group(2).lower()]
        if seconds < 60:
            raise ScheduleError("أقل فترة تكرار هي دقيقة واحدة")
        return {"type": "every", "seconds": seconds}

    if kind == "daily":
        return {"type": "daily", "times": _parse_times(rest)}

    if kind == "weekly":
        days_part, _, times_part = rest.partition(" ")
        days = []
        for d in re.split(r"[,]+", days_part):
            d = d.strip().lower()
            if not d:
                continue
            if d not in WEEKDAYS:
                raise ScheduleError(f"يوم غير معروف: {d!r}")
            days.append(WEEKDAYS[d])
        if not days:
            raise ScheduleError("حدد الأيام، مثل: days sat,mon 10:00")
        return {"type": "weekly", "days": sorted(set(days)), "times": _parse_times(times_part)}

    if kind == "once":
        m = re.fullmatch(r"(\d{4})-(\d{1,2})-(\d{1,2})[ T](\d{1,2}(?::\d{2})?)", rest)
        if not m:
            raise ScheduleError("صيغة المرة الواحدة: at 2026-12-20 18:00")
        y, mo, d = int(m.group(1)), int(m.group(2)), int(m.group(3))
        hh = _parse_time(m.group(4))
        try:
            datetime(y, mo, d)
        except ValueError as e:
            raise ScheduleError(f"تاريخ غير صالح: {e}") from None
        return {"type": "once", "at": f"{y:04d}-{mo:02d}-{d:02d}T{hh}"}

    raise ScheduleError(
        "صيغة غير معروفة. أمثلة: every 30m · daily 09:00,21:00 · days sat,mon 10:00 · at 2026-12-20 18:00"
    )


def _at(day: datetime, hhmm: str, tz: ZoneInfo) -> datetime:
    h, m = map(int, hhmm.split(":"))
    return datetime.combine(day.date(), time(h, m), tzinfo=tz)


def next_run(spec: dict, after: datetime, tz: ZoneInfo, last_run: datetime | None = None) -> datetime | None:
    """أول موعد بعد `after` تماماً (aware datetime). None = لا مواعيد أخرى."""
    local = after.astimezone(tz)
    t = spec["type"]

    if t == "every":
        step = timedelta(seconds=spec["seconds"])
        if last_run is None:
            return after  # أول نشر فوراً
        nxt = last_run + step
        while nxt <= after:  # تخطّي ما فات (مثلاً بعد إطفاء الجهاز) دون نشر متكرر
            nxt += step
        return nxt

    if t in ("daily", "weekly"):
        for offset in range(0, 8):
            day = local + timedelta(days=offset)
            if t == "weekly" and day.weekday() not in spec["days"]:
                continue
            for hhmm in spec["times"]:
                cand = _at(day, hhmm, tz)
                if cand > local:
                    return cand
        return None

    if t == "once":
        at = datetime.fromisoformat(spec["at"]).replace(tzinfo=tz)
        if last_run is not None:
            return None
        return at if at > local - timedelta(minutes=5) else None

    raise ScheduleError(f"نوع غير معروف: {t}")


def describe(spec: dict) -> str:
    t = spec["type"]
    if t == "every":
        s = spec["seconds"]
        if s % 86400 == 0:
            return f"كل {s // 86400} يوم"
        if s % 3600 == 0:
            return f"كل {s // 3600} ساعة"
        return f"كل {s // 60} دقيقة"
    if t == "daily":
        return "يومياً " + "، ".join(spec["times"])
    if t == "weekly":
        return "أيام " + "، ".join(DAY_NAMES_AR[d] for d in spec["days"]) + " — " + "، ".join(spec["times"])
    if t == "once":
        return "مرة واحدة " + spec["at"].replace("T", " ")
    return str(spec)


def in_quiet(now: datetime, quiet: str | None, tz: ZoneInfo) -> datetime | None:
    """إذا كان الوقت داخل ساعات الهدوء (مثل 00:00-08:00) يرجع نهايتها، وإلا None."""
    if not quiet:
        return None
    start_s, end_s = quiet.split("-")
    local = now.astimezone(tz)
    start, end = _at(local, start_s, tz), _at(local, end_s, tz)
    if start <= end:
        return end if start <= local < end else None
    # نافذة تعبر منتصف الليل مثل 23:00-07:00
    if local >= start:
        return end + timedelta(days=1)
    if local < end:
        return end
    return None


def parse_quiet(text: str) -> str:
    text = _norm(text)
    m = re.fullmatch(r"(\S+)\s*-\s*(\S+)", text)
    if not m:
        raise ScheduleError("الصيغة: 00:00-08:00")
    return f"{_parse_time(m.group(1))}-{_parse_time(m.group(2))}"
