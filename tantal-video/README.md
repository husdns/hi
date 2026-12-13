# الطنطل.. رعب بساتين البصرة — مشروع الفيديو

فيديو كرتوني قصصي عمودي (1080×1920، 30fps، MP4) مبني بـ **Remotion** و**FFmpeg**.
القصة كلها في ملف واحد: `story/story.json`؛ ومنه يُولَّد الرسم والصوت والترجمة والتوقيت.
السيناريو المقروء: [`SCRIPT.md`](SCRIPT.md) (يُولَّد بـ `npm run script`).

## خط الإنتاج

| الخطوة | الأمر | الخدمة | الناتج |
|---|---|---|---|
| 1. تصاميم الشخصيات | `npm run gen:characters` | OpenAI Images | `public/generated/characters/*.png` |
| 2. رسم المشاهد (مع مراجع الشخصيات لثبات التصميم) | `npm run gen:scenes` | OpenAI Images | `public/generated/scenes/sNN.png` |
| 3. التعليق والحوار + توقيت كل حرف | `npm run gen:voice` | ElevenLabs TTS | `public/generated/voice/*.mp3/.json` |
| 4. المؤثرات والأجواء والموسيقى | `npm run gen:sfx` | ElevenLabs Sound + Music | `public/generated/sfx/*.mp3` |
| 5. الخط الزمني (مشاهد، ترجمة كلمة بكلمة، مؤثرات) | `npm run timeline` | — | `public/generated/timeline.json` |
| 6. التصدير + الفحص | `npm run render` | Remotion | `out/tantal.mp4` |

- `npm run assets` يشغّل الخطوات 1–4 بالترتيب. كل سكربت يتخطى ما تم توليده سابقاً (cache)؛ أضف `-- --force` لإعادة التوليد أو `-- --only s05,s06` لمشاهد محددة.
- `npm run render -- --draft` معاينة سريعة بنصف الدقة.
- `npm run studio` لفتح Remotion Studio ومراجعة كل مشهد.
- قبل توفر الرسوم/الصوت يعمل كل شيء بوضع **مسودة**: لوحات مؤقتة مكتوب عليها «بانتظار الرسم» وتوقيت تقديري، وفحص التصدير يرفض المسودة كنسخة نهائية.

## المفاتيح المطلوبة

المفاتيح لا تُكتب في الكود؛ في بيئة Claude السحابية يحقنها البروكسي تلقائياً. محلياً: `OPENAI_API_KEY` و`ELEVENLABS_API_KEY`.

- **ElevenLabs:** صلاحيات `text_to_speech` و`sound_generation` و`voices_read` (وخدمة Music لموسيقى الخلفية).
- **OpenAI:** رصيد فعّال لـ Images API (`gpt-image-1`).

## الأصوات

`config/voices.json`: النموذج `eleven_v3` (يدعم نبرات مثل `[whispers]`)، وسرعة 1.08، وصوت لكل شخصية.
الأصوات الافتراضية مؤقتة؛ اختر صوت راوٍ عراقي عميق من مكتبة ElevenLabs (`npm run gen:voice -- --list`) وضع معرّفه.

## المؤثرات البصرية (src/components)

كاميرا سينمائية (تقريب/تحريك/اهتزاز)، ضباب متحرك بطبقات، وهج فوانيس يرتجف، سعف نخيل أمامي يتمايل، يراعات وغبار وجمر، عيون الطنطل تظهر تدريجياً وترمش، نبض ظلام، تدرّج لوني لكل مشهد (ليل/داخلي دافئ/ذكرى بنية/فجر/غروب)، حبيبات فيلم، وانتقالات ذوبان بين المشاهد.
إذا وُضع مقطع متحرك `public/generated/clips/sNN.mp4` (مثلاً من Kling أو Runway لتحريك الوجوه واليدين) فسيُستخدم بدل الصورة الثابتة تلقائياً.
