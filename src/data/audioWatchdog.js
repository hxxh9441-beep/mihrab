// src/data/audioWatchdog.js
// يكشف التشغيل الذي «يبدأ» ولا يتقدّم (لا خطأ ولا صوت): بعد مهلةٍ إن لم يتحرّك currentTime
// يُستدعى onStall بوصفٍ لحالة العنصر، فلا يبقى المستخدم أمام شريطٍ «يعمل» بصمتٍ تامّ.
const STALL_MS = 8000;

export function watchAudioStart(audio, onStall) {
  let done = false;
  const finish = () => {
    done = true;
    clearTimeout(timer);
    audio.removeEventListener('timeupdate', onTime);
    audio.removeEventListener('pause', finish);
  };
  const onTime = () => {
    if (audio.currentTime > 0) finish();
  };
  const timer = setTimeout(() => {
    if (done) return;
    finish();
    if (!audio.paused && audio.currentTime === 0) {
      onStall(`readyState=${audio.readyState} networkState=${audio.networkState}`);
    }
  }, STALL_MS);
  audio.addEventListener('timeupdate', onTime);
  audio.addEventListener('pause', finish);
  return finish;
}
