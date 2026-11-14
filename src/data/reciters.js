// src/data/reciters.js
// القرّاء المعتمدون — مصدرٌ واحدٌ يشترك فيه «صفحة المقطع» و«المصحف الكامل» حتى لا تتفرّق
// القائمة بتعديلٍ في ملفٍّ وتُنسى في الآخر.
// معظمهم عبر EveryAyah CDN (ملفّ صوتيٍّ لكل آيةٍ — يدعم الاستماع لآيةٍ مفردةٍ وتكرارها).
// خالد المهنا استثناءٌ: غير متوفّرٍ على EveryAyah بتاتًا، فقط عبر mp3quran.net بملفّ سورةٍ
// كاملةٍ واحدٍ (لا تجزيءٍ لآياتٍ) — غير صالحٍ لتشغيل آيةٍ مفردةٍ.
export const RECITERS = [
  { id: "Abdurrahmaan_As-Sudais_192kbps", name: "عبدالرحمن السديس", source: "everyayah" },
  { id: "Saood_ash-Shuraym_128kbps", name: "سعود الشريم", source: "everyayah" },
  { id: "Ibrahim_Akhdar_32kbps", name: "إبراهيم الأخضر", source: "everyayah" },
  { id: "Minshawy_Murattal_128kbps", name: "محمد صديق المنشاوي", source: "everyayah" },
  { id: "MaherAlMuaiqly128kbps", name: "ماهر المعيقلي", source: "everyayah" },
  { id: "Ghamadi_40kbps", name: "سعد الغامدي", source: "everyayah" },
  {
    id: "khalid-mohanna",
    name: "خالد المهنا",
    source: "mp3quran",
    surahBaseUrl: "https://cdn.mp3quran.net/audio/khalid-mohanna/r1/",
  },
  { id: "Yasser_Ad-Dussary_128kbps", name: "ياسر الدوسري", source: "everyayah" },
];

/** قرّاءٌ يدعمون تشغيل آيةٍ مفردةٍ (كل المصحف الكامل يعتمد على هذا) — يستثني خالد المهنا. */
export const AYAH_RECITERS = RECITERS.filter((r) => r.source === "everyayah");

// القارئ الافتراضيّ — يجب أن يكون من القائمة أعلاه (وممّن يدعمون الآية المفردة).
export const DEFAULT_RECITER_ID = AYAH_RECITERS[0].id;

// معرّفاتٌ قديمةٌ محفوظةٌ عند المستخدمين ← الحاليّة (ملفّات الأخضر 64kbps غير موجودةٍ على EveryAyah).
const LEGACY_IDS = { Ibrahim_Akhdar_64kbps: "Ibrahim_Akhdar_32kbps" };
const migrate = (id) => LEGACY_IDS[id] ?? id;

/** قارئٌ صالحٌ من القائمة: المحفوظ إن كان معروفاً، وإلّا الافتراضيّ. */
export function resolveReciterId(savedId) {
  savedId = migrate(savedId);
  return RECITERS.some((r) => r.id === savedId) ? savedId : DEFAULT_RECITER_ID;
}

/** مثل resolveReciterId لكن لمن يدعم تشغيل آيةٍ مفردةٍ فقط (المصحف الكامل). */
export function resolveAyahReciterId(savedId) {
  savedId = migrate(savedId);
  return AYAH_RECITERS.some((r) => r.id === savedId) ? savedId : DEFAULT_RECITER_ID;
}
