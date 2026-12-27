// src/data/reciters.js
// القرّاء المعتمدون — مصدرٌ واحدٌ يشترك فيه «صفحة المقطع» و«المصحف الكامل» حتى لا تتفرّق
// القائمة بتعديلٍ في ملفٍّ وتُنسى في الآخر.
// كلّهم عبر EveryAyah CDN: ملفّ صوتيٌّ لكل آيةٍ (يدعم الآية المفردة وتكرارها والبدء من أيّ آية).
export const RECITERS = [
  { id: "Abdurrahmaan_As-Sudais_192kbps", name: "عبدالرحمن السديس" },
  { id: "Saood_ash-Shuraym_128kbps", name: "سعود الشريم" },
  { id: "Ibrahim_Akhdar_32kbps", name: "إبراهيم الأخضر" },
  { id: "Minshawy_Murattal_128kbps", name: "محمد صديق المنشاوي" },
  { id: "MaherAlMuaiqly128kbps", name: "ماهر المعيقلي" },
  { id: "Ghamadi_40kbps", name: "سعد الغامدي" },
  { id: "Yasser_Ad-Dussary_128kbps", name: "ياسر الدوسري" },
];

// القارئ الافتراضيّ — يجب أن يكون من القائمة أعلاه.
export const DEFAULT_RECITER_ID = RECITERS[0].id;

// معرّفاتٌ قديمةٌ محفوظةٌ عند المستخدمين ← الحاليّة (ملفّات الأخضر 64kbps غير موجودةٍ على EveryAyah).
const LEGACY_IDS = { Ibrahim_Akhdar_64kbps: "Ibrahim_Akhdar_32kbps" };
const migrate = (id) => LEGACY_IDS[id] ?? id;

/** قارئٌ صالحٌ من القائمة: المحفوظ إن كان معروفاً، وإلّا الافتراضيّ (كمن اختار قارئاً أُزيل). */
export function resolveReciterId(savedId) {
  savedId = migrate(savedId);
  return RECITERS.some((r) => r.id === savedId) ? savedId : DEFAULT_RECITER_ID;
}
