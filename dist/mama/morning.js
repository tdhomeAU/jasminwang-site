const clock = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", hourCycle: "h23"
});

export function morningTime(date = new Date()) {
  const parts = Object.fromEntries(clock.formatToParts(date).map(({type, value}) => [type, value]));
  const hour = Number(parts.hour);
  return {day: [parts.year, parts.month, parts.day].join("-"), hour, open: hour >= 5 && hour < 12};
}

export function setupMorningMeditation({onCheckIn} = {}) {
  const card = document.getElementById("morning");
  const audio = document.getElementById("morningAudio");
  const button = document.getElementById("morningPlay");
  const status = document.getElementById("morningStatus");
  const tone = document.getElementById("morningTone");
  const progress = document.getElementById("morningProgress");
  const finishedKey = "mama_morning_finished";
  const checkInKey = "mama_morning_checked_in";
  const linkOptions = new URLSearchParams(location.hash.slice(1));
  const familyKey = linkOptions.get("listen");
  let loading = false, familyUnavailable = false, objectUrl = "";
  let finished = "", checkedIn = "", chatBusy = false, failure = "", checkInSaved = true;
  try {
    finished = localStorage.getItem(finishedKey) || "";
    checkedIn = localStorage.getItem(checkInKey) || "";
  } catch {}

  if (familyKey) {
    audio.removeAttribute("src");
    document.getElementById("morningLength").textContent = "7 分 20 秒";
    document.getElementById("morningIntro").textContent = "妈，坐舒服了，我陪你去海边走走。";
    document.getElementById("morningToneOption").hidden = true;
  }

  function render() {
    const {day, open} = morningTime();
    const playing = !audio.paused && !audio.ended;
    const doneToday = finished === day;
    const checkedInToday = checkedIn === day;
    card.dataset.playing = String(playing);
    tone.disabled = playing;
    button.disabled = !playing && (checkedInToday || (!doneToday && (loading || chatBusy || !open)));
    button.textContent = playing ? "暂停冥想" : checkedInToday ? "✓ 今天已打卡" :
      doneToday ? "今天打卡" : familyUnavailable ? "重新载入家庭版" :
      audio.currentTime > 0 && !audio.ended ? "继续听" : "听今天的冥想";

    let message = "北京时间每天早上 5 点到中午 12 点可以开始。";
    if (playing) message = "正在播放";
    else if (checkedInToday) message = checkInSaved ? "今天打卡成功。妈妈，明早见。" : "今天已打卡。浏览器未能保存，刷新后可能不显示。";
    else if (doneToday) message = "今天听完啦，点一下就能打卡。";
    else if (loading) message = "正在准备家庭版音频…";
    else if (failure) message = failure;
    else if (chatBusy) message = "结束聊天后可以听。";
    if (status.textContent !== message) status.textContent = message;
  }

  function showProgress() {
    const hasDuration = Number.isFinite(audio.duration) && audio.duration > 0;
    progress.hidden = !hasDuration || audio.currentTime === 0;
    progress.value = hasDuration ? audio.currentTime / audio.duration : 0;
  }

  function selectPublicTrack() {
    const position = audio.ended ? 0 : audio.currentTime;
    const variant = tone.checked ? "theta" : "silva";
    failure = "";
    audio.src = "./morning-" + variant + ".mp3";
    if (position > 0) audio.currentTime = position;
    render();
  }

  async function loadFamilyTrack() {
    failure = "";
    familyUnavailable = false;
    loading = true;
    render();
    try {
      if (!/^[0-9a-f]{64}$/i.test(familyKey)) throw new Error("Invalid family link");
      const bytes = Uint8Array.from(familyKey.match(/../g), hex => parseInt(hex, 16));
      const decryptKey = await crypto.subtle.importKey("raw", bytes, "AES-GCM", false, ["decrypt"]);
      const response = await fetch("./family-recording.bin", {referrerPolicy: "no-referrer"});
      if (!response.ok) throw new Error("Family recording unavailable");
      const data = new Uint8Array(await response.arrayBuffer());
      const track = await crypto.subtle.decrypt(
        {name: "AES-GCM", iv: data.slice(0, 12)}, decryptKey, data.slice(12)
      );
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      objectUrl = URL.createObjectURL(new Blob([track], {type: "audio/mpeg"}));
      audio.src = objectUrl;
    } catch {
      familyUnavailable = true;
      failure = "家庭版没有载入。请检查网络，并使用家人发来的完整链接。";
    } finally {
      loading = false;
      render();
    }
  }

  tone.addEventListener("change", selectPublicTrack);
  if (familyKey) loadFamilyTrack();
  if (linkOptions.get("section") === "morning") {
    requestAnimationFrame(() => card.scrollIntoView({block: "start"}));
  }
  button.addEventListener("click", async () => {
    const {day, open} = morningTime();
    if (audio.paused && finished === day) {
      if (checkedIn !== day) {
        checkedIn = day;
        checkInSaved = true;
        try { localStorage.setItem(checkInKey, day); } catch { checkInSaved = false; }
        onCheckIn?.(day);
      }
      render();
      return;
    }
    if (familyUnavailable) { await loadFamilyTrack(); return; }
    failure = "";
    if (!audio.paused) audio.pause();
    else if (!chatBusy && open && checkedIn !== day) {
      try { await audio.play(); }
      catch { failure = "声音没有播出来，请检查网络和媒体音量，再点一次。"; }
    }
    render();
  });
  audio.addEventListener("ended", () => {
    finished = morningTime().day;
    try { localStorage.setItem(finishedKey, finished); } catch {}
    render();
  });
  audio.addEventListener("error", () => {
    if (familyKey) familyUnavailable = true;
    failure = "音频加载失败，请检查网络后再试。";
    render();
  });
  for (const event of ["play", "pause"]) audio.addEventListener(event, render);
  for (const event of ["timeupdate", "loadedmetadata", "emptied"]) audio.addEventListener(event, showProgress);
  window.addEventListener("pagehide", () => audio.pause());
  window.addEventListener("pageshow", render);
  window.addEventListener("storage", event => {
    if (event.key === finishedKey) {
      finished = event.newValue || "";
      if (finished === morningTime().day) audio.pause();
    } else if (event.key === checkInKey) {
      checkedIn = event.newValue || "";
      checkInSaved = true;
    } else return;
    render();
  });
  window.setInterval(render, 15000);
  render();
  return {hasCheckIn(day) { return checkedIn === day; }, setChatBusy(value) {
    chatBusy = value;
    if (chatBusy) audio.pause();
    render();
  }};
}
