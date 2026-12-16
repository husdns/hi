"""نقطة التشغيل: يسجّل الدخول إلى حسابك ويبدأ الجدولة."""
from __future__ import annotations

import asyncio
import logging
import os
import sys
from logging.handlers import RotatingFileHandler
from zoneinfo import ZoneInfo

from dotenv import load_dotenv
from telethon import TelegramClient

from . import __version__
from .commands import Commands
from .db import DB
from .poster import Poster


def setup_logging() -> None:
    os.makedirs("logs", exist_ok=True)
    fmt = logging.Formatter("%(asctime)s %(levelname)s %(name)s: %(message)s")
    file = RotatingFileHandler("logs/autoposter.log", maxBytes=2_000_000, backupCount=3, encoding="utf-8")
    file.setFormatter(fmt)
    console = logging.StreamHandler(sys.stdout)
    console.setFormatter(fmt)
    logging.basicConfig(level=logging.INFO, handlers=[file, console])
    logging.getLogger("telethon").setLevel(logging.WARNING)


async def amain() -> None:
    load_dotenv()
    api_id, api_hash = os.getenv("API_ID"), os.getenv("API_HASH")
    if not api_id or not api_hash:
        sys.exit("ضع API_ID و API_HASH في ملف .env (انسخ .env.example). احصل عليهما من https://my.telegram.org")
    tz = ZoneInfo(os.getenv("TZ", "Asia/Baghdad"))
    db = DB(os.getenv("DB_PATH", "autoposter.db"))

    client = TelegramClient(
        os.getenv("SESSION_NAME", "my_account"), int(api_id), api_hash,
        device_model="AutoPoster", app_version=__version__, flood_sleep_threshold=60,
    )
    await client.start()  # أول مرة: يطلب رقم الهاتف والكود وكلمة التحقق بخطوتين
    me = await client.get_me()
    await client.get_dialogs()  # لتعبئة ذاكرة المعرّفات الرقمية للمجموعات

    poster = Poster(client, db, tz)
    Commands(client, db, poster, me.id).register()
    logging.getLogger("autoposter").info("logged in as %s (%s)", me.first_name, me.id)

    active = sum(1 for p in db.posts() if p.active)
    await client.send_message(
        "me",
        f"✅ <b>بوت النشر التلقائي يعمل</b> (v{__version__})\nمنشورات نشطة: {active}\nاكتب <code>.help</code> لعرض الأوامر",
        parse_mode="html",
    )
    loop_task = asyncio.create_task(poster.loop())
    try:
        await client.run_until_disconnected()
    finally:
        loop_task.cancel()


def run() -> None:
    setup_logging()
    try:
        asyncio.run(amain())
    except KeyboardInterrupt:
        print("\nتم الإيقاف.")


if __name__ == "__main__":
    run()
