"""Single source of truth for the edit: shots, dialogue lines and their timing (seconds)."""
FPS = 60
W, H = 1080, 1920
SR = 48000
DURATION = 81.0

# speaker, start time, Japanese, Arabic, TTS settings (speed, half_tone semitones)
MUZAN = dict(speed=0.86, half_tone=-4.0, name="موزان", color="&H006A6AFF")   # soft red (ASS BGR)
JINWOO = dict(speed=0.92, half_tone=-2.0, name="جين وو", color="&H00FFC870")  # light blue (ASS BGR)

DIALOGUE = [
    ("m01", "muzan",  11.6, "…この気配。何かが来る。",        "…هذا الحضور. شيءٌ ما يقترب."),
    ("m02", "muzan",  20.6, "お前は何者だ？",                "من أنت؟"),
    ("j01", "jinwoo", 22.9, "お前の死神だ。",                "أنا حاصد أرواحك."),
    ("m03", "muzan",  25.4, "面白い。ここで消してやる。",      "مثير للاهتمام… سأمحوك هنا."),
    ("j02", "jinwoo", 34.2, "遅い。",                       "بطيء."),
    ("m04", "muzan",  39.4, "人間ごときが…！",               "مجرد بشري… يجرؤ!"),
    ("j03", "jinwoo", 46.2, "影の軍団よ、出てこい。",          "يا جيش الظلال… اخرجوا!"),
    ("j04", "jinwoo", 50.2, "起きろ。",                      "انهضوا."),
    ("m05", "muzan",  57.0, "私は永遠だ！誰にも殺せん！",      "أنا خالد! لا أحد يستطيع قتلي!"),
    ("j05", "jinwoo", 60.4, "なら、永遠に影の中で眠れ。",      "إذن… نَمْ في الظلال إلى الأبد."),
    ("m06", "muzan",  73.6, "…次は、こうはいかんぞ。",         "…في المرة القادمة، لن ينتهي الأمر هكذا."),
    ("j06", "jinwoo", 77.0, "待っている。",                   "سأكون بانتظارك."),
]

# effort vocalisations (no subtitles)
GRUNTS = [
    ("g01", "jinwoo", 31.3, "ハッ！"),
    ("g02", "muzan",  36.8, "フンッ！"),
    ("g03", "jinwoo", 41.2, "フッ！"),
    ("g04", "muzan",  43.4, "ウオオオオ…！"),
    ("g05", "jinwoo", 56.0, "ハアッ！"),
    ("g06", "muzan",  63.4, "オオオオオッ！"),
    ("g07", "jinwoo", 64.0, "ハアアアッ！"),
    ("g08", "muzan",  67.2, "グッ…！"),
]
