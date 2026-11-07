// src/data/tafsir.js
// التفسير الميسر (مجمع الملك فهد) — ملفٌّ لكل سورةٍ في public/data/tafsir/<n>.json:
//   { i: مقدّمة السورة (تسمية ومقاصد)، a: [تفسير الآية ١، ٢، …] }
// يُحمَّل عند أوّل طلبٍ لسورةٍ ويُخزَّن بالذاكرة؛ وعامل الخدمة يحفظه ليعمل بلا إنترنت بعدها.

const cache = new Map();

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
        .catch((e) => {
          cache.delete(n);
          throw e;
        }),
    );
  }
  return cache.get(n);
}
