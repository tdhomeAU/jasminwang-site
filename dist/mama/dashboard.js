import {habitSlots, morningTime} from "./morning.js";

const $ = id => document.getElementById(id);
const waterTarget = 2000;
const dayMs = 86400000;
const feelings = {1:"不太舒服", 2:"还可以", 3:"挺舒服"};
const trendMetrics = [
  {key:"meditation", title:"冥想", color:"#9e4166", min:0, max:2, format:n=>n+" 次"},
  {key:"water", title:"喝水", color:"#326b80", min:0, max:waterTarget, format:n=>n+" 毫升"},
  {key:"medication", title:"服药", color:"#76608c", min:0, max:2,
    format:(n,entry)=>[n&&"自述已服 "+n+" 次",entry.missed&&"未服 "+entry.missed+" 次"].filter(Boolean).join(" · ")},
  {key:"feeling", title:"身体感受", color:"#9b5238", min:1, max:3, format:n=>feelings[n]}
];
const shortDay = day => day.slice(5).replace("-", "/");

function drawChart(canvas, metric, days, values) {
  const width = canvas.clientWidth;
  if (!width) return;
  const height = 155, ratio = window.devicePixelRatio || 1;
  canvas.width = width * ratio;
  canvas.height = height * ratio;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.scale(ratio, ratio);
  const left = 40, right = width - 10, top = 20, bottom = 122;
  const max = Math.max(metric.max, ...values.filter(value=>value != null));
  const x = index => left + (right-left) * (index+.5) / days.length;
  const y = value => bottom - (bottom-top) * (value-metric.min) / (max-metric.min);
  ctx.font = "12px system-ui";
  ctx.fillStyle = "#634b54";
  ctx.textAlign = "right";
  ctx.fillText(metric.key === "feeling" ? "舒服" : String(max), left-5, top+4);
  ctx.fillText(metric.key === "feeling" ? "不适" : "0", left-5, bottom+4);
  ctx.strokeStyle = "#ead8df";
  ctx.beginPath(); ctx.moveTo(left,bottom); ctx.lineTo(right,bottom); ctx.stroke();
  if (metric.key === "feeling") {
    ctx.strokeStyle=metric.color; ctx.lineWidth=2.5; ctx.beginPath();
    values.forEach((value,i)=>{if(value==null)return;if(values[i-1]==null)ctx.moveTo(x(i),y(value));else ctx.lineTo(x(i),y(value));});
    ctx.stroke();
    values.forEach((value,i)=>{if(value==null)return;ctx.fillStyle=metric.color;ctx.beginPath();ctx.arc(x(i),y(value),4,0,Math.PI*2);ctx.fill();});
  } else {
    const barWidth=Math.max(3,Math.min(24,(right-left)/days.length*.65));
    ctx.fillStyle=metric.color;
    values.forEach((value,i)=>{if(value==null)return;const barHeight=Math.max(3,bottom-y(value));ctx.fillRect(x(i)-barWidth/2,bottom-barHeight,barWidth,barHeight);});
  }
  ctx.fillStyle="#634b54";ctx.textAlign="center";
  const indices=days.length===7?[0,1,2,3,4,5,6]:[0,7,14,21,29];
  for(const i of indices)ctx.fillText(shortDay(days[i]),x(i),height-8);
}

export function setupDashboard({api, meditation, isMember, onRecord}) {
  const tabs = [...document.querySelectorAll('[role="tablist"] [role="tab"]')];
  function openTab(tab) {
    for (const item of tabs) {
      item.setAttribute("aria-selected", String(item === tab));
      item.tabIndex = item === tab ? 0 : -1;
      $(item.getAttribute("aria-controls")).hidden = item !== tab;
    }
  }
  tabs.forEach((tab, index) => {
    tab.addEventListener("click", () => openTab(tab));
    tab.addEventListener("keydown", event => {
      const targets = {ArrowLeft:(index+tabs.length-1)%tabs.length, ArrowRight:(index+1)%tabs.length, Home:0, End:tabs.length-1};
      if (!Object.hasOwn(targets,event.key)) return;
      event.preventDefault();
      const next = tabs[targets[event.key]];
      openTab(next);
      next.focus();
    });
  });

  let range = 7;
  const rangeStatus = $("trendStatus");
  const retry = $("retryMeditationCheckIn");
  const deviceKey = "mama_local_habits_v2";
  let device = {};
  try { device = JSON.parse(localStorage.getItem(deviceKey) || "{}") || {}; } catch {}
  let cloud = new Map(), cloudDay = "", meditationSlots = {};
  let renderedDay = "", days = [], requestVersion = 0, syncing = false;
  const slots = Object.keys(habitSlots);
  const attempts = new WeakMap();
  const cards = trendMetrics.map(metric => {
    const card = document.createElement("article");
    card.className = "trend-card";
    const h = document.createElement("h3");
    h.textContent = metric.title;
    const value = document.createElement("p");
    const canvas = document.createElement("canvas");
    canvas.setAttribute("aria-hidden","true");
    card.append(h, value, canvas);
    $("trendCharts").append(card);
    return {metric, value, canvas};
  });

  function row(day) {
    const saved = isMember() ? cloud.get(day) || {} : device[day] || {};
    const checked = slots.filter(slot => (cloudDay === day && meditationSlots[slot]) || meditation.hasCheckIn(day,slot)).length;
    return {...saved, meditation: Math.max(saved.meditation || 0, checked) || null};
  }
  function render() {
    const now = new Date(), {day} = morningTime(now);
    if (renderedDay !== day) {
      renderedDay = day;
      days = Array.from({length:30}, (_,i)=>morningTime(new Date(+now-(29-i)*dayMs)).day);
    }
    const week = days.map(row);
    const today = week.at(-1);
    $("dailyMeditation").textContent = (today.meditation || 0)+" / 2 次";
    $("dailyWater").textContent = today.water == null ? "待记录" : today.water+" 毫升";
    $("waterTotal").textContent = today.water == null ? "还没记录" : today.water+" 毫升";
    $("waterProgress").value = today.water || 0;
    $("dailyMedication").textContent = today.medication == null ? "待记录" : today.medication === 0 ? "记了未服" : "已服 "+today.medication+" 次";
    const visibleDays=days.slice(-range);
    const visible=week.slice(-range);
    $("trendPeriod").textContent=shortDay(visibleDays[0])+" — "+shortDay(day)+"（北京时间）";
    for (const {metric, value, canvas} of cards) {
      const values=visible.map(entry=>entry[metric.key]);
      const count=values.filter(point=>point!=null).length;
      value.textContent=count ? "已记录 "+count+" 天" : "这段时间还没有记录";
      canvas.hidden=!count;
      if(!canvas.hidden)drawChart(canvas,metric,visibleDays,values);
    }
  }

  function remember(day, changes) {
    device[day] = {...device[day], ...changes};
    device = Object.fromEntries(Object.entries(device).filter(([date])=>date>=days[0]));
    try {
      localStorage.setItem(deviceKey, JSON.stringify(device));
      return true;
    } catch { return false; }
  }
  async function refresh() {
    render();
    if (!isMember()) return;
    const version = ++requestVersion;
    try {
      const data = await api("records?view=trends");
      if (version !== requestVersion) return;
      cloud = new Map(data.days.map(entry=>[entry.day,entry]));
      rangeStatus.hidden = true;
    } catch {
      if (version !== requestVersion) return;
      rangeStatus.textContent = "暂时读不到更新后的记录，稍后再打开查看。";
      rangeStatus.hidden = false;
    }
    render();
  }
  async function syncMeditation() {
    if (!isMember() || syncing) return;
    const {day} = morningTime();
    syncing = true;
    retry.disabled = true;
    try {
      const {habits} = await api("records?view=today");
      cloudDay = day;
      meditationSlots = habits.meditation;
      for (const slot of slots) {
        if (!meditationSlots[slot] && meditation.hasCheckIn(day,slot)) {
          await api("records","POST",{kind:"meditation",confirmed:true,day,slot});
          meditationSlots[slot] = true;
        }
      }
      meditation.setCloudCheckIns(day,meditationSlots);
      retry.hidden = true;
    } catch {
      retry.hidden = !slots.some(slot=>meditation.hasCheckIn(day,slot));
    } finally {
      syncing = false;
      retry.disabled = false;
      await refresh();
    }
  }
  function checkIn(day) {
    render();
    if (!isMember()) {
      remember(day,{meditation:row(day).meditation});
      return;
    }
    syncMeditation();
  }
  function connectForm(id, statusId, getPayload, success, onSuccess = () => {}) {
    const form = $(id), message = $(statusId), button = form.querySelector("button[type=submit]");
    form.addEventListener("submit", async event => {
      event.preventDefault();
      if (button.disabled) return;
      const payload = getPayload();
      if (!payload) return;
      if (!isMember()) {
        if (payload.kind !== "water") return;
        const {day} = morningTime();
        const total = (device[day]?.water || 0) + payload.millilitres;
        const saved = remember(day,{water:total});
        message.textContent = saved ? "已记在这部手机上。" : "已记下。浏览器暂时无法保留这条记录。";
        form.reset();
        render();
        return;
      }
      const key = JSON.stringify(payload);
      const previous = attempts.get(form);
      const requestId = previous?.key === key ? previous.requestId : crypto.randomUUID();
      attempts.set(form,{key,requestId});
      button.disabled = true;
      try {
        await api("records","POST",{...payload,confirmed:true,requestId});
        message.textContent = success;
        form.reset();
        attempts.delete(form);
        onSuccess();
        onRecord();
        await refresh();
      } catch (error) { message.textContent = "暂时没有存好，可以再试一次。"+error.message; }
      finally { button.disabled = false; }
    });
  }
  connectForm("waterForm","waterStatus",()=>{
    const millilitres = $("waterAmount").valueAsNumber;
    if (Number.isInteger(millilitres) && millilitres >= 1 && millilitres <= 5000) return {kind:"water",millilitres};
  },"这次的喝水量记下了。");
  connectForm("medicationForm","medicationStatus",()=>{
    const kind = $("medicationState").value;
    const details = $("medicationDetails").value.trim();
    const label = kind === "medication_taken" ? "本人报告这次已服药。" : "本人报告这次未服药。";
    return {kind,text:label+(details ? " "+details : "")};
  },"这次的服药情况记下了。");
  connectForm("feelingForm","feelingStatus",()=>{
    const rating = Number($("feelingScore").value);
    if (Object.hasOwn(feelings,rating)) return {kind:"feeling",rating,text:feelings[rating]};
  },"今天的感受记下了。");

  retry.addEventListener("click",syncMeditation);
  for(const [id,number] of [["trendWeek",7],["trendMonth",30]]) {
    $(id).addEventListener("click",()=>{
      range=number;
      $("trendWeek").setAttribute("aria-pressed",String(range===7));
      $("trendMonth").setAttribute("aria-pressed",String(range===30));
      render();
    });
  }
  window.addEventListener("resize",render);
  return {
    checkIn, refresh, render, syncMeditation,
    enableFamily(){
      $("medicationAccess").hidden=true;
      $("medicationForm").hidden=false;
      $("feelingForm").hidden=false;
      syncMeditation();
    }
  };
}
