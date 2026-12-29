// src/data/tafsir.js
// التفسير الميسر (مجمع الملك فهد) — ملفٌّ لكل سورةٍ في public/data/tafsir/<n>.json:
//   { i: مقدّمة السورة (تسمية ومقاصد)، a: [تفسير الآية ١، ٢، …] }
// يُحمَّل عند أوّل طلبٍ لسورةٍ ويُخزَّن بالذاكرة؛ وعامل الخدمة يحفظه ليعمل بلا إنترنت بعدها.

const cache = new Map();

const MARKER = '\n\n[التفسير]\n\n';

/**
 * تنقية العرض من زوائد المصدر، بمطابقةٍ حرفيّةٍ تامّة. المعالجة هنا لا في الملفّات، حتى تشمل
 * النسخ المخزَّنة في الأجهزة:
 *  - في ١٣٥ آيةً يسبق التفسيرَ نصُّ مقدّمة السورة كاملاً (وهو نفسه الحقل i) ثم سطر «[التفسير]».
 *  - في ٥:٦٠ سطر «[التفسير]» وحده وسط التفسير: يُحذف السطر ويبقى ما قبله وما بعده.
 */
export function cleanTafsir(data) {
  const prefix = data.i ? data.i + MARKER : null;
  return {
    ...data,
    a: data.a.map((t) =>
      (prefix && t.startsWith(prefix) ? t.slice(prefix.length) : t).replace(MARKER, '\n\n'),
    ),
  };
}

export function loadTafsir(surah) {
  const n = Number(surah);
  if (!cache.has(n)) {
    cache.set(
      n,
      fetch(`./data/tafsir/${n}.json`)
        .then((r) => {
          if (!r.ok) throw new Error(`HTTP ${r.status}`);
          return r.json();
        })
        .then(cleanTafsir)
        .catch((e) => {
          cache.delete(n);
          throw e;
        }),
    );
  }
  return cache.get(n);
}
