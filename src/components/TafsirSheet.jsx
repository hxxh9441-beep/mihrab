// src/components/TafsirSheet.jsx
// ورقة «التفسير الميسر»: الآية من صفحة المصحف المطبوعة، تفسيرها، تنقّلٌ بين آيات السورة،
// ومقدّمة السورة عند الطلب.
import React, { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Info } from 'lucide-react';
import AyahFromPage from './AyahFromPage';
import Sheet from './Sheet';
import { loadTafsir } from '../data/tafsir';
import AYAH_PAGE_INDEX from '../data/ayah-page-index.json';
import { loadMushaf, mushafData, pageOfAyah, surahNameByNumber, toArabicDigits } from '../data/mushafData';

/** نصّ الآية العثمانيّ من بيانات المصحف المحمَّلة (أو null). */
function ayahText(surah, ayah) {
  const page = pageOfAyah(surah, ayah);
  if (!page) return null;
  return mushafData()?.pages[page - 1]?.a.find((x) => x.s === surah && x.n === ayah)?.t ?? null;
}

export default function TafsirSheet({ surah, ayah: startAyah, onClose }) {
  const s = Number(surah);
  const [ayah, setAyah] = useState(Number(startAyah));
  const [state, setState] = useState({ status: 'loading', data: null });
  const [showIntro, setShowIntro] = useState(false);
  // نصّ الآية واسم السورة من بيانات المصحف — قد لا تكون محمَّلةً بعد إن فُتح التفسير من شاشة المراجعة.
  const [, setMushafReady] = useState(() => !!mushafData());
  useEffect(() => {
    let alive = true;
    loadMushaf()
      .then(() => alive && setMushafReady(true))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    let alive = true;
    setState({ status: 'loading', data: null });
    loadTafsir(s)
      .then((data) => alive && setState({ status: 'ok', data }))
      .catch(() => alive && setState({ status: 'error', data: null }));
    return () => {
      alive = false;
    };
  }, [s]);

  const total = state.data?.a.length ?? 0;
  const text = state.data?.a[ayah - 1];
  const verse = ayahText(s, ayah);
  const versePage = AYAH_PAGE_INDEX[s]?.[ayah - 1] ?? null;
  // البديل إن تعذّر تحميل صفحة المصحف.
  const verseText = verse && (
    <p
      dir="rtl"
      style={{
        // Amiri Quran أوّلاً: ترميز التنوين في بيانات المصحف لا يدعمه خطّ KFGQPC (يظهر دائرةً سوداء).
        fontFamily: "'Amiri Quran', 'KFGQPC Uthmanic Script HAFS', serif",
        fontSize: '1.45rem',
        lineHeight: 2.2,
      }}
    >
      {verse}
    </p>
  );
  const verseCard = 'card mb-4 px-2 py-4 text-center';
  const navBtn =
    'icon-btn disabled:opacity-30';

  return (
    <Sheet title="التفسير الميسر" onClose={onClose}>
      <div className="select-text pb-2">
        <div className="mb-3 flex items-center justify-between gap-2">
          <button
            type="button"
            aria-label="الآية السابقة"
            className={navBtn}
            disabled={ayah <= 1}
            onClick={() => setAyah((a) => a - 1)}
          >
            <ChevronRight className="h-5 w-5" strokeWidth={2.2} />
          </button>
          <div className="text-center">
            <p className="text-[15px] font-bold">{surahNameByNumber(s) ?? `سورة ${toArabicDigits(s)}`}</p>
            <p className="label2 text-[12.5px] font-semibold tabular-nums">
              الآية {toArabicDigits(ayah)}
              {total ? ` من ${toArabicDigits(total)}` : ''}
            </p>
          </div>
          <button
            type="button"
            aria-label="الآية التالية"
            className={navBtn}
            disabled={!total || ayah >= total}
            onClick={() => setAyah((a) => a + 1)}
          >
            <ChevronLeft className="h-5 w-5" strokeWidth={2.2} />
          </button>
        </div>

        {versePage ? (
          <AyahFromPage
            key={`${s}:${ayah}`}
            surah={s}
            ayah={ayah}
            page={versePage}
            label={verse ?? undefined}
            className={verseCard}
            fallback={verseText}
          />
        ) : (
          verseText && <div className={verseCard}>{verseText}</div>
        )}

        {state.status === 'loading' && <p className="label2 animate-pulse py-6 text-center">جارٍ تحميل التفسير…</p>}
        {state.status === 'error' && (
          <div className="card px-4 py-6 text-center">
            <p className="font-bold">تعذّر تحميل التفسير</p>
            <p className="label2 mt-1 text-[13px]">
              تأكّد من الاتصال بالإنترنت عند أوّل فتحٍ لهذه السورة، وبعدها تعمل بلا اتصال.
            </p>
          </div>
        )}
        {state.status === 'ok' && (
          <p
            dir="rtl"
            className="text-[17px]"
            style={{ fontFamily: "'Noto Naskh Arabic', var(--ui-font)", lineHeight: 2.15 }}
          >
            {text}
          </p>
        )}

        {state.status === 'ok' && state.data.i && (
          <div className="mt-5">
            <button
              type="button"
              onClick={() => setShowIntro((v) => !v)}
              aria-expanded={showIntro}
              className="chip pressable !h-9 !px-3.5 !text-[13px] !text-[var(--accent)]"
            >
              <Info className="h-4 w-4" />
              {showIntro ? 'إخفاء مقدّمة السورة' : 'مقدّمة السورة'}
            </button>
            {showIntro && (
              <div
                dir="rtl"
                className="card rise-in mt-3 p-4 text-[15px]"
                style={{ fontFamily: "'Noto Naskh Arabic', var(--ui-font)", lineHeight: 2 }}
              >
                {state.data.i.split(/\n{2,}/).map((para, i) => {
                  // «تسمية السورة» و«من مقاصد السورة» عنوانان؛ والباقي نقاطٌ وفقرات.
                  const heading = /^(تسمية السورة|من مقاصد السورة)$/.test(para.trim());
                  return (
                    <p key={i} className={heading ? 'mb-1 mt-2 text-[16px] font-bold text-[var(--accent)] first:mt-0' : 'mb-2'}>
                      {para.trim()}
                    </p>
                  );
                })}
              </div>
            )}
          </div>
        )}

        <p className="label2 mt-5 text-center text-[11.5px]">التفسير الميسر — مجمع الملك فهد لطباعة المصحف الشريف</p>
      </div>
    </Sheet>
  );
}
