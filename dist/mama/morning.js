const clock = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", hourCycle: "h23"
});
export const habitSlots = {morning: "上午", evening: "晚上"};

export function morningTime(date = new Date()) {
  const parts = Object.fromEntries(clock.formatToParts(date).map(({type, value}) => [type, value]));
  const hour = Number(parts.hour);
  const slot = hour >= 18 ? "evening" : hour >= 5 && hour < 12 ? "morning" : null;
  return {day: [parts.year, parts.month, parts.day].join("-"), hour, slot, open: Boolean(slot)};
}

export function setupMorningMeditation({onCheckIn} = {}) {
  const audio = document.getElementById("morningAudio");
  const button = document.getElementById("morningPlay");
  const status = document.getElementById("morningStatus");
  const progress = document.getElementById("morningProgress");
  const checkInKey = slot => "mama_morning_checked_in" + (slot === "evening" ? "_evening" : "");
  const checkedIn = {};
  let cloudDay = "", cloudSlots = {}, playback = null;
  let waiting = false, failure = "";

  for (const slot of Object.keys(habitSlots)) {
    try { checkedIn[slot] = localStorage.getItem(checkInKey(slot)) || ""; } catch {}
  }

  function render() {
    button.textContent = audio.error || failure ? "再试一次" :
      !audio.paused && !audio.ended ? "暂停" :
      audio.ended ? "再听一次" : audio.currentTime > 0 ? "继续" : "开始冥想";
    const message = failure || (waiting ? "正在加载…" : "");
    if (status.textContent !== message) status.textContent = message;
    status.hidden = !message;
    progress.hidden = !Number.isFinite(audio.duration) || audio.currentTime === 0;
    progress.value = progress.hidden ? 0 : audio.currentTime / audio.duration;
  }

  button.addEventListener("click", async () => {
    if (!audio.paused && !audio.ended) {
      audio.pause();
      return;
    }
    if (audio.error) audio.load();
    if (audio.ended) audio.currentTime = 0;
    if (!playback) playback = morningTime();
    failure = "";
    waiting = true;
    try { await audio.play(); }
    catch (error) {
      waiting = false;
      if (error.name !== "AbortError") failure = "暂时播不了，请再试一次。";
    }
    render();
  });

  audio.addEventListener("playing", () => { waiting = false; failure = ""; render(); });
  audio.addEventListener("waiting", () => { if (!audio.paused) { waiting = true; render(); } });
  audio.addEventListener("pause", () => { waiting = false; render(); });
  audio.addEventListener("error", () => { waiting = false; failure = "暂时播不了，请再试一次。"; render(); });
  audio.addEventListener("ended", () => {
    const {day,slot} = playback || {};
    playback = null;
    waiting = false;
    if (slot && checkedIn[slot] !== day && !(cloudDay === day && cloudSlots[slot])) {
      checkedIn[slot] = day;
      try { localStorage.setItem(checkInKey(slot), day); } catch {}
      onCheckIn?.(day,slot);
    }
    render();
  });
  for (const event of ["loadedmetadata", "timeupdate"]) audio.addEventListener(event, render);
  window.addEventListener("pagehide", () => audio.pause());
  window.addEventListener("storage", event => {
    const slot=Object.keys(habitSlots).find(candidate=>event.key===checkInKey(candidate));
    if (slot) checkedIn[slot] = event.newValue || "";
  });
  const linkOptions = new URLSearchParams(location.hash.slice(1));
  if (linkOptions.get("section") === "morning")
    requestAnimationFrame(() => document.getElementById("morning").scrollIntoView({block:"start"}));
  button.disabled = false;
  render();
  return {
    hasCheckIn(day,slot) { return checkedIn[slot] === day; },
    setCloudCheckIns(day,entries) { cloudDay = day; cloudSlots = entries; },
    setChatBusy(value) { if (value) audio.pause(); }
  };
}
