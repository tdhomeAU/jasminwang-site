const clock = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", hourCycle: "h23"
});
export const habitSlots = {morning: "上午", evening: "晚上"};
const schedule = "北京时间早上 5 点到中午 12 点前、晚上 6 点到午夜前，每段可听一次。";

export function morningTime(date = new Date()) {
  const parts = Object.fromEntries(clock.formatToParts(date).map(({type, value}) => [type, value]));
  const hour = Number(parts.hour);
  const slot = hour >= 18 ? "evening" : hour >= 5 && hour < 12 ? "morning" : null;
  return {day: [parts.year, parts.month, parts.day].join("-"), hour, slot, open: Boolean(slot)};
}

function deviceRecordingKey(key) {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("mama-family-audio-device-v1", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("recording");
    request.onblocked = () => reject(new Error("Recording settings unavailable"));
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction("recording", key ? "readwrite" : "readonly");
      const store = tx.objectStore("recording");
      const result = key ? store.put(key, "family") : store.get("family");
      tx.oncomplete = () => { db.close(); resolve(result.result); };
      tx.onabort = () => { db.close(); reject(tx.error); };
    };
  });
}

export function setupMorningMeditation({onCheckIn} = {}) {
  const card = document.getElementById("morning");
  const audio = document.getElementById("morningAudio");
  const button = document.getElementById("morningPlay");
  const alternative = document.getElementById("morningAlternative");
  const status = document.getElementById("morningStatus");
  const tone = document.getElementById("morningTone");
  const progress = document.getElementById("morningProgress");
  const celebration = document.getElementById("morningCelebration");
  const celebrationAudio = document.getElementById("morningCelebrationAudio");
  const finishedKey = "mama_morning_finished";
  const checkInKey = "mama_morning_checked_in";
  const linkOptions = new URLSearchParams(location.hash.slice(1));
  const familyLinkKey = linkOptions.get("listen");
  const recording = "./family-recording.bin";
  const cacheName = "mama-family-audio-v1";
  let savedFamilyKey = null;
  let checkingDevice = !familyLinkKey;
  let familySelected = Boolean(familyLinkKey);
  const familyAvailable = () => Boolean(familyLinkKey || savedFamilyKey);
  let loading = false, familyUnavailable = false, objectUrl = "", familyRequest = null;
  let chatBusy = false, failure = "", checkInSaved = true, playback = null;
  let cloud = {day: "", entries: {}};
  const finished = {}, checkedIn = {};
  const slotKey = (key, slot) => slot === "morning" ? key : key + "_evening";
  for (const slot of Object.keys(habitSlots)) {
    try {
      finished[slot] = localStorage.getItem(slotKey(finishedKey,slot)) || "";
      checkedIn[slot] = localStorage.getItem(slotKey(checkInKey,slot)) || "";
    } catch {}
  }
  const isChecked = (day,slot) => checkedIn[slot] === day || (cloud.day === day && Boolean(cloud.entries[slot]));
  const bothChecked = day => isChecked(day,"morning") && isChecked(day,"evening");

  function selection() {
    const {day,slot} = morningTime();
    const pending = ["morning","evening"].find(period => finished[period] === day && !isChecked(day,period));
    const canResume = playback?.day === day && !audio.ended && !slot && !isChecked(day,playback.slot);
    return {day, slot: pending || slot || (canResume ? playback.slot : null)};
  }

  function showTrackChoice() {
    document.getElementById("morningToneOption").hidden = familySelected;
    document.getElementById("morningLength").textContent = familySelected ? "家人原声 · 7 分 20 秒" : "普通版 · 5 分钟";
    document.getElementById("morningIntro").textContent = familySelected
      ? "妈，坐舒服了，我陪你去海边走走。"
      : "妈妈，坐舒服了，我们一起去看看海。";
    if (familySelected) {
      if (objectUrl) audio.src = objectUrl;
      else audio.removeAttribute("src");
    } else {
      audio.src = "./morning-" + (tone.checked ? "theta" : "silva") + ".mp3";
    }
  }

  if (familyLinkKey) showTrackChoice();
  else {
    deviceRecordingKey().then(key => {
      if (key?.algorithm?.name === "AES-GCM" && key.type === "secret" && key.usages.includes("decrypt")) {
        savedFamilyKey = key;
        familySelected = true;
        showTrackChoice();
      }
    }).catch(() => {}).finally(() => { checkingDevice = false; render(); });
  }

  function render() {
    const {day, slot} = selection();
    const playing = !audio.paused && !audio.ended;
    const label = habitSlots[slot] || "";
    const done = Boolean(slot && finished[slot] === day);
    const checked = Boolean(slot && isChecked(day,slot));
    const complete = bothChecked(day);
    celebration.hidden = !complete;
    if(!complete)delete celebration.dataset.fresh;
    const resuming = playback?.day === day && playback?.slot === slot && audio.currentTime > 0 && !audio.ended;
    card.dataset.playing = String(playing);
    tone.disabled = playing;
    alternative.hidden = !familyAvailable();
    alternative.disabled = !audio.paused || chatBusy;
    alternative.textContent = familySelected ? "改用普通版" : "切换回家庭版";
    button.disabled = !playing && (checked || (!done && (checkingDevice || loading || chatBusy || !slot)));
    button.textContent = playing ? "暂停冥想" : checked ? "✓ "+label+"已打卡" :
      done ? label+"打卡" : loading ? "正在加载家庭版…" : familyUnavailable && slot ? "重试加载家庭版" :
      familySelected && !objectUrl && slot ? "听家人原声" :
      resuming ? "继续听" : label ? "听"+label+"的冥想" : complete ? "✓ 今天已打卡两次" : "听今天的冥想";

    let message = schedule;
    if (playing) message = "正在播放";
    else if (checked || complete) {
      if(!checkInSaved)message = "浏览器未能保存打卡，刷新后可能不显示。";
      else if(complete)message = "今天两次都打卡了。";
      else message = "已记下"+label+"的打卡。"+schedule;
    }
    else if (done) message = label+"这次听完啦，点一下就能打卡。";
    else if (loading) message = "首次加载家庭录音可能需要一点时间。也可以改用普通版。";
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
    const controller = new AbortController();
    familyRequest = controller;
    const timeout = setTimeout(() => controller.abort(), 18000);
    render();
    try {
      let decryptKey = savedFamilyKey;
      if (familyLinkKey) {
        if (!/^[0-9a-f]{64}$/i.test(familyLinkKey)) throw new Error("Invalid family link");
        const bytes = Uint8Array.from(familyLinkKey.match(/../g), hex => parseInt(hex, 16));
        decryptKey = await crypto.subtle.importKey("raw", bytes, "AES-GCM", false, ["decrypt"]);
      }
      if (!decryptKey) throw new Error("Family recording is not enabled");
      let cache;
      try { cache = await globalThis.caches?.open(cacheName); } catch {}
      const decrypt = async response => {
        const data = new Uint8Array(await response.arrayBuffer());
        return crypto.subtle.decrypt(
          {name: "AES-GCM", iv: data.slice(0, 12)}, decryptKey, data.slice(12)
        );
      };
      let track;
      const saved = await cache?.match(recording).catch(() => undefined);
      if (saved) {
        try { track = await decrypt(saved); }
        catch { await cache.delete(recording).catch(() => {}); }
      }
      if (!track) {
        const response = await fetch(recording, {referrerPolicy: "no-referrer", signal: controller.signal});
        if (!response.ok) throw new Error("Family recording unavailable");
        const encryptedCopy = cache ? response.clone() : null;
        track = await decrypt(response);
        if (encryptedCopy) cache.put(recording, encryptedCopy).catch(() => {});
      }
      if (familyRequest !== controller || !familySelected) return;
      if (controller.signal.aborted) throw new Error("Family recording timed out");
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      objectUrl = URL.createObjectURL(new Blob([track], {type: "audio/mpeg"}));
      audio.src = objectUrl;
      savedFamilyKey = decryptKey;
      if (familyLinkKey) deviceRecordingKey(decryptKey).catch(() => {});
      failure = "家人原声已就绪，点上面的按钮播放。";
    } catch {
      if (familyRequest !== controller) return;
      familyUnavailable = true;
      failure = controller.signal.aborted
        ? "这次加载超时。可以重试，或改用普通版。"
        : "家庭版未能加载。可以重试，或改用普通版。";
    } finally {
      clearTimeout(timeout);
      if (familyRequest === controller) {
        familyRequest = null;
        loading = false;
        render();
      }
    }
  }

  tone.addEventListener("change", selectPublicTrack);
  alternative.addEventListener("click", () => {
    audio.pause();
    familySelected = !familySelected;
    if (familyRequest) {
      familyRequest.abort();
      familyRequest = null;
    }
    loading = false;
    failure = "";
    familyUnavailable = false;
    playback = null;
    showTrackChoice();
    render();
  });
  if (linkOptions.get("section") === "morning") {
    requestAnimationFrame(() => card.scrollIntoView({block: "start"}));
  }
  button.addEventListener("click", async () => {
    const {day,slot} = selection();
    if (audio.paused && slot && finished[slot] === day) {
      if (!isChecked(day,slot)) {
        checkedIn[slot] = day;
        checkInSaved = true;
        try { localStorage.setItem(slotKey(checkInKey,slot), day); } catch { checkInSaved = false; }
        onCheckIn?.(day,slot);
        if(bothChecked(day)){
          celebration.dataset.fresh="true";
          if(!chatBusy)celebrationAudio.play().catch(()=>{ /* The written message is always shown. */ });
        }
      }
      render();
      return;
    }
    if (familySelected && (familyUnavailable || !objectUrl)) { await loadFamilyTrack(); return; }
    failure = "";
    if (!audio.paused) audio.pause();
    else if (!chatBusy && slot && !isChecked(day,slot)) {
      if(playback?.day!==day||playback?.slot!==slot||audio.ended)audio.currentTime=0;
      playback={day,slot};
      try { await audio.play(); }
      catch { failure = "声音没有播出来，请检查网络和媒体音量，再点一次。"; }
    }
    render();
  });
  audio.addEventListener("ended", () => {
    if (playback) {
      const {day,slot}=playback;
      finished[slot]=day;
      try { localStorage.setItem(slotKey(finishedKey,slot),day); } catch {}
      playback=null;
    }
    render();
  });
  audio.addEventListener("error", () => {
    if (familySelected) familyUnavailable = true;
    failure = "音频加载失败，请检查网络后再试。";
    render();
  });
  for (const event of ["play", "pause"]) audio.addEventListener(event, render);
  for (const event of ["timeupdate", "loadedmetadata", "emptied"]) audio.addEventListener(event, showProgress);
  window.addEventListener("pagehide", () => {
    audio.pause();
    celebrationAudio.pause();
  });
  window.addEventListener("pageshow", render);
  window.addEventListener("storage", event => {
    const slot=Object.keys(habitSlots).find(period => event.key===slotKey(finishedKey,period)||event.key===slotKey(checkInKey,period));
    if(!slot)return;
    if (event.key === slotKey(finishedKey,slot)) {
      finished[slot] = event.newValue || "";
      if (playback?.slot === slot && playback?.day === finished[slot]) audio.pause();
    } else {
      checkedIn[slot] = event.newValue || "";
      checkInSaved = true;
    }
    render();
  });
  window.setInterval(render, 15000);
  render();
  return {hasCheckIn(day,slot) { return checkedIn[slot] === day; },
   setCloudCheckIns(day,entries) {
    cloud={day,entries};
    if(playback?.day===day&&entries[playback.slot])audio.pause();
    render();
   }, setChatBusy(value) {
    chatBusy = value;
    if (chatBusy) {
      audio.pause();
      celebrationAudio.pause();
    }
    render();
  }};
}
