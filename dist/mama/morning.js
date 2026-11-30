const clock = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", hourCycle: "h23"
});

export function morningTime(date = new Date()) {
  const parts = Object.fromEntries(clock.formatToParts(date).map(({type, value}) => [type, value]));
  return {day: [parts.year, parts.month, parts.day].join("-"), open: +parts.hour >= 5 && +parts.hour < 12};
}

export function setupMorningMeditation() {
  const audio = document.getElementById("morningAudio");
  const button = document.getElementById("morningPlay");
  const status = document.getElementById("morningStatus");
  const tone = document.getElementById("morningTone");
  const key = "mama_morning_finished";
  let finished = "", chatBusy = false, failure = "";
  try { finished = localStorage.getItem(key) || ""; } catch {}

  function render() {
    const {day, open} = morningTime();
    const playing = !audio.paused && !audio.ended;
    tone.disabled = playing;
    button.disabled = !playing && (chatBusy || !open || finished === day);
    button.textContent = playing ? "暂停冥想" : finished === day ? "今天已听完" :
      audio.currentTime > 0 && !audio.ended ? "继续听" : "听今天的冥想";
    status.textContent = failure || (chatBusy ? "结束聊天后可以听。" :
      finished === day ? "妈妈，明早见。" : "北京时间每天早上 5 点到中午 12 点可以开始。");
  }
  tone.addEventListener("change", () => {
    const position = audio.ended ? 0 : audio.currentTime;
    audio.src = tone.checked ? "./morning-theta.mp3" : "./morning-silva.mp3";
    if (position > 0) audio.currentTime = position;
    failure = "";
    render();
  });
  button.addEventListener("click", async () => {
    failure = "";
    if (!audio.paused) audio.pause();
    else {
      const {day, open} = morningTime();
      if (!chatBusy && open && finished !== day) {
        try { await audio.play(); }
        catch { failure = "声音没有播出来，请检查网络和媒体音量，再点一次。"; }
      }
    }
    render();
  });
  audio.addEventListener("ended", () => {
    finished = morningTime().day;
    try { localStorage.setItem(key, finished); } catch {}
    render();
  });
  audio.addEventListener("error", () => {
    failure = "音频加载失败，请检查网络后再试。";
    render();
  });
  for (const event of ["play", "pause"]) audio.addEventListener(event, render);
  window.addEventListener("pagehide", () => audio.pause());
  window.addEventListener("pageshow", render);
  window.addEventListener("storage", event => {
    if (event.key !== key) return;
    finished = event.newValue || "";
    if (finished === morningTime().day) audio.pause();
    render();
  });
  window.setInterval(render, 15000);
  render();
  return {setChatBusy(value) {
    chatBusy = value;
    if (chatBusy) audio.pause();
    render();
  }};
}
