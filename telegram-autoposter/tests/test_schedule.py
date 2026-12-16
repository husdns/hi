from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

import pytest

from autoposter.commands import parse_options, split_targets
from autoposter.schedule import ScheduleError, describe, in_quiet, next_run, parse_quiet, parse_schedule

TZ = ZoneInfo("Asia/Baghdad")


def at(y, mo, d, h, mi=0):
    return datetime(y, mo, d, h, mi, tzinfo=TZ)


@pytest.mark.parametrize("text,spec", [
    ("every 30m", {"type": "every", "seconds": 1800}),
    ("كل 2س", {"type": "every", "seconds": 7200}),
    ("كل ٤٥د", {"type": "every", "seconds": 2700}),
    ("daily 21:00,9", {"type": "daily", "times": ["09:00", "21:00"]}),
    ("يومي 09:00، 14:30", {"type": "daily", "times": ["09:00", "14:30"]}),
    ("days sat,mon 10:00", {"type": "weekly", "days": [0, 5], "times": ["10:00"]}),
    ("ايام الجمعة 18:00", {"type": "weekly", "days": [4], "times": ["18:00"]}),
    ("at 2026-12-31 23:59", {"type": "once", "at": "2026-12-31T23:59"}),
])
def test_parse(text, spec):
    assert parse_schedule(text) == spec


@pytest.mark.parametrize("text", ["", "every 10s", "daily 25:00", "days xyz 10:00", "at 2026-13-01 10:00", "hello"])
def test_parse_errors(text):
    with pytest.raises(ScheduleError):
        parse_schedule(text)


def test_daily_next():
    spec = parse_schedule("daily 09:00,21:00")
    assert next_run(spec, at(2026, 12, 16, 8), TZ) == at(2026, 12, 16, 9)
    assert next_run(spec, at(2026, 12, 16, 9), TZ) == at(2026, 12, 16, 21)
    assert next_run(spec, at(2026, 12, 16, 22), TZ) == at(2026, 12, 17, 9)


def test_weekly_next():
    spec = parse_schedule("days sat 10:00")  # 2026-12-16 is Wednesday
    assert next_run(spec, at(2026, 12, 16, 12), TZ) == at(2026, 12, 19, 10)
    assert next_run(spec, at(2026, 12, 19, 10), TZ) == at(2026, 12, 26, 10)


def test_every_no_burst_after_downtime():
    spec = parse_schedule("every 1h")
    now = at(2026, 12, 16, 12)
    assert next_run(spec, now, TZ) == now  # first post immediately
    last = at(2026, 12, 16, 7)  # bot was off for 5 hours
    nxt = next_run(spec, now, TZ, last_run=last)
    assert now < nxt <= now + timedelta(hours=1)


def test_once():
    spec = parse_schedule("at 2026-12-20 18:00")
    assert next_run(spec, at(2026, 12, 16, 12), TZ) == at(2026, 12, 20, 18)
    assert next_run(spec, at(2026, 12, 21, 12), TZ) is None
    assert next_run(spec, at(2026, 12, 16, 12), TZ, last_run=at(2026, 12, 16, 11)) is None


def test_quiet():
    q = parse_quiet("23:00-07:00")
    assert in_quiet(at(2026, 12, 16, 23, 30), q, TZ) == at(2026, 12, 17, 7)
    assert in_quiet(at(2026, 12, 16, 3), q, TZ) == at(2026, 12, 16, 7)
    assert in_quiet(at(2026, 12, 16, 12), q, TZ) is None
    q2 = parse_quiet("01:00-08:00")
    assert in_quiet(at(2026, 12, 16, 2).astimezone(timezone.utc), q2, TZ) == at(2026, 12, 16, 8)


def test_options_and_targets():
    assert parse_options("del pin max=10 name=عرض الشتاء") == {
        "delete_old": True, "pin": True, "max_runs": 10, "title": "عرض الشتاء"}
    assert parse_options("-del fwd") == {"delete_old": False, "mode": "forward"}
    assert split_targets("@a, @b،-100123 #ads") == ["@a", "@b", "-100123", "#ads"]
    assert describe(parse_schedule("every 90m")) == "كل 90 دقيقة"
