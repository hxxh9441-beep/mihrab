// src/data/rakaPlayer.js
// مشغّل ركعةٍ بلا فواصل بين الآيات (Web Audio API).
//
// لماذا ليس <audio> متتابعاً؟ كل آيةٍ ملفٌّ مستقلٌّ (EveryAyah): الانتقال بـonended ثمّ play()
// يضيف زمن تحميل الملفّ التالي (١٢٠–١٢٠٠ مل‌ث على الشبكة) + كمون بدء التشغيل، والتحميل
// المسبق عبر preload="auto" تتجاهله متصفّحات الجوال غالباً — فيسمع المستخدم «تقطيعاً» بين الآيات.
//
// هنا: الآية التالية (والتي بعدها) تُجلب وتُفكّ ترميزها مسبقاً، وتُجدول على ساعة الصوت
// (AudioContext.currentTime) لتبدأ في اللحظة التي تنتهي فيها السابقة بالضبط. لا يُجدول إلّا
// آيةٌ واحدةٌ قادمةٌ في كلّ مرّةٍ، فيبقى تبديل «التكرار» والتقديم/التأخير فوريّاً.
//
// ملفّات القرّاء شبه خاليةٍ من الصمت (< ٠٫٠٥ ث) فلا حاجة لقصّها بعد قصّ الصمت الأوّليّ البسيط.

const SILENCE_THRESHOLD = 0.01; // سعةٌ تحتها = صمت
const LEAD_MARGIN = 0.01;
const TAIL_MARGIN = 0.03;
const TICK_MS = 80;
const RETRY_MS = 1500; // مهلة إعادة محاولة الآية القادمة أثناء انقطاع الشبكة

// ملفٌّ صامتٌ قصيرٌ يُدار بالتوازي: يجعل iOS يعامل الصفحة كتشغيل وسائط (لا يكتمها مفتاح
// الرنين) ويُبقي الجلسة نشطةً مع قفل الشاشة. WAV أحاديّ ٨ كيلوهرتز، ٠٫١ ث.
const SILENT_WAV =
  'data:audio/wav;base64,UklGRkQDAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YSADAACAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgA==';

// onStall(idx): تعذّر جلب الآية idx ولم يبقَ صوتٌ يُسمع — المشغّل موقوفٌ عندها، وresume() يعيد المحاولة.
// onInterrupted: أوقف النظام الصوت (مكالمة/قفل شاشة) وتعذّر استئنافه تلقائياً — resume() يستأنف.
export function createRakaPlayer({ onAyah, onEnd, onStall, onInterrupted }) {
  let ctx = null;
  let silent = null;
  let session = 0;
  let urls = [];
  let entries = []; // مجدولةٌ: { idx, start, end, src }
  let cache = new Map(); // url → Promise<{ buf, offset, length }>
  let repeat = false;
  let paused = false;
  let timer = null;
  let loading = false;
  let reported = -1;
  let finished = false;
  let nextIdx = 0;
  let retryAt = 0;

  const getCtx = () => {
    if (!ctx) {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      ctx.addEventListener('statechange', recover);
      document.addEventListener('visibilitychange', recover);
    }
    return ctx;
  };

  /** النظام قد يعلّق ساعة الصوت (مكالمة، قفل الشاشة) ونحن «نُشغّل»: نستأنف عند العودة، وإلّا نُعلن الإيقاف. */
  function recover() {
    const stuck = () => timer && !paused && ctx.state !== 'running' && document.visibilityState === 'visible';
    if (!stuck()) return;
    const mine = session;
    ctx.resume().catch(() => {});
    startSilentKeepAlive();
    setTimeout(() => {
      if (mine !== session || !stuck()) return;
      pause();
      onInterrupted?.();
    }, 1000);
  }

  const trim = (buf) => {
    const ch = buf.getChannelData(0);
    const sr = buf.sampleRate;
    let first = 0;
    while (first < ch.length && Math.abs(ch[first]) < SILENCE_THRESHOLD) first++;
    let last = ch.length - 1;
    while (last > first && Math.abs(ch[last]) < SILENCE_THRESHOLD) last--;
    const offset = Math.max(0, first / sr - LEAD_MARGIN);
    const end = Math.min(buf.duration, last / sr + TAIL_MARGIN);
    return { buf, offset, length: Math.max(0.05, end - offset) };
  };

  const load = (url) => {
    if (!cache.has(url)) {
      const p = fetch(url, { mode: 'cors', credentials: 'omit' })
        .then((r) => {
          if (!r.ok) throw new Error(`HTTP ${r.status}`);
          return r.arrayBuffer();
        })
        .then((ab) => getCtx().decodeAudioData(ab))
        .then(trim)
        .catch((e) => {
          cache.delete(url);
          throw e;
        });
      cache.set(url, p);
    }
    return cache.get(url);
  };

  /** تحميل الآيتين القادمتين مسبقاً، وإفلات ما سبق من الذاكرة (الآيات الطويلة ثقيلةٌ بعد الفكّ). */
  const prefetchAndEvict = (currentIdx) => {
    const keep = new Set();
    for (let i = currentIdx - 1; i <= currentIdx + 2; i++) if (urls[i]) keep.add(urls[i]);
    for (const u of [...cache.keys()]) if (!keep.has(u)) cache.delete(u);
    for (let i = currentIdx + 1; i <= currentIdx + 2; i++) if (urls[i]) load(urls[i]).catch(() => {});
  };

  const cancelPending = () => {
    const now = ctx ? ctx.currentTime : 0;
    entries = entries.filter((e) => {
      if (e.start > now) {
        try {
          e.src.stop();
        } catch {
          /* لم يبدأ بعد */
        }
        return false;
      }
      return true;
    });
  };

  async function scheduleNext() {
    if (nextIdx >= urls.length) {
      finished = true;
      return;
    }
    loading = true;
    const mine = session;
    const idx = nextIdx;
    try {
      const { buf, offset, length } = await load(urls[idx]);
      if (mine !== session) return;
      // تغيّر المطلوب أثناء التحميل (بُدِّل «التكرار») أو أُوقف مؤقّتاً — الدورة القادمة تجدول الصحيح.
      if (idx !== nextIdx || paused) return;
      const c = getCtx();
      const last = entries[entries.length - 1];
      const startAt = Math.max(c.currentTime + 0.02, last ? last.end : 0);
      const src = c.createBufferSource();
      src.buffer = buf;
      src.connect(c.destination);
      src.start(startAt, offset, length);
      entries.push({ idx, start: startAt, end: startAt + length, src });
      nextIdx = repeat ? idx : idx + 1;
      prefetchAndEvict(idx);
    } catch (e) {
      if (mine !== session || paused) return;
      const c = getCtx();
      if (entries.some((x) => x.end > c.currentTime)) {
        // الآية الجارية ما زالت تُسمع: لا نقطعها، ونعيد المحاولة ريثما تنتهي.
        retryAt = performance.now() + RETRY_MS;
        return;
      }
      pause();
      onStall?.(idx, e);
    } finally {
      if (mine === session) loading = false;
    }
  }

  function tick() {
    if (!ctx) return;
    const now = ctx.currentTime;
    const cur = entries.find((e) => e.start <= now && now < e.end);
    if (cur && cur.idx !== reported) {
      reported = cur.idx;
      onAyah?.(cur.idx);
    }
    entries = entries.filter((e) => e.end > now - 0.1);
    const pending = entries.some((e) => e.start > now);
    if (!pending && !loading && !finished && !paused && performance.now() >= retryAt) scheduleNext();
    if (finished && !entries.some((e) => e.end > now)) {
      stop();
      onEnd?.();
    }
  }

  function startSilentKeepAlive() {
    try {
      if (navigator.audioSession) navigator.audioSession.type = 'playback';
      if (!silent) {
        silent = new Audio(SILENT_WAV);
        silent.loop = true;
      }
      silent.play().catch(() => {});
    } catch {
      /* اختياريّ */
    }
  }

  function pause() {
    paused = true;
    if (ctx) ctx.suspend().catch(() => {});
    if (silent) silent.pause();
  }

  function stop() {
    session++;
    entries.forEach((e) => {
      try {
        e.src.stop();
      } catch {
        /* انتهى */
      }
    });
    entries = [];
    cache = new Map();
    loading = false;
    paused = false;
    retryAt = 0;
    if (timer) clearInterval(timer);
    timer = null;
    if (silent) silent.pause();
    if (ctx && ctx.state === 'running') ctx.suspend().catch(() => {});
  }

  /** startPaused: يُجهَّز عند الآية دون تشغيل (تبديل القارئ والمشغّل موقوف) — وresume() يبدأ. */
  function play(newUrls, startIdx = 0, startPaused = false) {
    stop();
    urls = newUrls;
    nextIdx = startIdx;
    finished = false;
    reported = -1;
    const c = getCtx();
    timer = setInterval(tick, TICK_MS);
    if (startPaused) {
      pause();
      return;
    }
    c.resume().catch(() => {});
    startSilentKeepAlive();
    tick();
  }

  return {
    play,
    stop,
    pause,
    resume() {
      paused = false;
      retryAt = 0;
      if (ctx) ctx.resume().catch(() => {});
      startSilentKeepAlive();
    },
    /** الانتقال لآيةٍ (فهرسها داخل القائمة) فوراً، ويستأنف لو كان موقوفاً. */
    jump(idx) {
      if (!urls[idx]) return;
      entries.forEach((e) => {
        try {
          e.src.stop();
        } catch {
          /* انتهى */
        }
      });
      entries = [];
      nextIdx = idx;
      finished = false;
      reported = -1;
      loading = false;
      session++; // يُبطل أيّ تحميلٍ جارٍ للآية السابقة
      paused = false;
      retryAt = 0;
      if (ctx) ctx.resume().catch(() => {});
      startSilentKeepAlive();
      if (!timer) timer = setInterval(tick, TICK_MS);
      tick();
    },
    /** تكرار الآية الجارية: يُلغى المجدول القادم ويُعاد حسابه بالعلم الجديد. */
    setRepeat(value) {
      repeat = !!value;
      const now = ctx ? ctx.currentTime : 0;
      const canceled = entries.filter((e) => e.start > now).map((e) => e.idx);
      cancelPending();
      const current = entries[entries.length - 1];
      if (!current && canceled.length) {
        // أُلغيت الآية الأولى قبل أن تبدأ — أعد جدولتها هي لا التي بعدها.
        nextIdx = Math.min(...canceled);
        finished = false;
      } else if (current) {
        nextIdx = repeat ? current.idx : current.idx + 1;
        finished = nextIdx >= urls.length;
      }
    },
  };
}
