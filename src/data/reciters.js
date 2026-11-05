// src/data/reciters.js
// القرّاء المعتمدون — مصدرٌ واحدٌ يشترك فيه «صفحة المقطع» و«المصحف الكامل» حتى لا تتفرّق
// القائمة بتعديلٍ في ملفٍّ وتُنسى في الآخر.
// معظمهم عبر EveryAyah CDN (ملفّ صوتيٍّ لكل آيةٍ — يدعم الاستماع لآيةٍ مفردةٍ وتكرارها).
// خالد المهنا استثناءٌ: غير متوفّرٍ على EveryAyah بتاتًا، فقط عبر mp3quran.net بملفّ سورةٍ
// كاملةٍ واحدٍ (لا تجزيءٍ لآياتٍ) — غير صالحٍ لتشغيل آيةٍ مفردةٍ.
export const RECITERS = [
  { id: "Abdurrahmaan_As-Sudais_192kbps", name: "عبدالرحمن السديس", source: "everyayah" },
  { id: "Saood_ash-Shuraym_128kbps", name: "سعود الشريم", source: "everyayah" },
  { id: "Ibrahim_Akhdar_64kbps", name: "إبراهيم الأخضر", source: "everyayah" },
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

export const DEFAULT_RECITER_ID = "Alafasy_128kbps"; // قارئٌ افتراضيٌّ آمنٌ لو تعذّر القراءة من التخزين
