import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {buildReview,shift,renderReview,reviewNarration,reviewSplit} from '../dist/mama/pressure-review.js';

const end='2022-01-02';
const bp=(offset,time,sys,dia=70)=>({type:'bp',date:shift(end,-offset),time,sys:String(sys),dia:String(dia)});
const dose=(offset,time,state='已服')=>({type:'med',drug:'沙库巴曲缬沙坦钠片',date:shift(end,-offset),time,state,dose:'剂量待核对'});
test('two-week report separates dates across new year and weights each day equally',()=>{
 const m=buildReview([bp(14,'03:00',199),bp(13,'03:30',120),bp(9,'03:00',150),bp(8,'02:30',140),bp(8,'03:30',100),bp(8,'03:31',170),bp(0,'03:00',140),bp(-1,'03:00',180)],end,shift(end,-8));
 assert.equal(m.start,'2021-12-20');
 assert.equal(m.slots[0].earlier.value.sys,135);
 assert.equal(m.slots[0].later.value.sys,130);
 assert.equal(m.slots[0].later.count,3);
 assert.equal(m.recent.count,1);
});
test('same-day comparisons use only dates with both slots, and describe the observed maxima',()=>{
 const m=buildReview([bp(2,'05:00',130),bp(2,'06:59',150),bp(2,'07:00',199),bp(2,'14:59',110,59),bp(1,'05:30',100),bp(0,'18:20',151),bp(0,'21:00',172),bp(0,'20:59',156)],end);
 assert.equal(m.matched,1);assert.equal(m.gap,30);assert.equal(m.peak.sys,199);assert.equal(m.low.length,1);
 assert.equal(m.highEvenings[0].evening.sys,156);assert.equal(m.highEvenings[0].peak.sys,172);
});
test('missing, legacy, unrelated and unconfirmed medication entries are never counted as doses',()=>{
 const m=buildReview([dose(1,'07:00'),dose(0,'17:00','未服'),{...dose(1,'15:00'),drug:'其他药'}, {...bp(1,'16:00',170),legacy:true},bp(2,'99:00',120)],end);
 assert.equal(m.meds.length,1);assert.equal(m.recent.value,null);assert.equal(m.slots[0].later.days,0);
});
test('report loads in the main care view, empty and partially available reports render without stale claims',()=>{
 const html=readFileSync(new URL('../dist/mama/care.html',import.meta.url),'utf8');
 new Function(html.split('<script>')[1].split('</script>')[0]);
 for(const id of ['openReview','readSummary','reviewPane','reviewContent','reviewRecall','reviewPrint','reviewClose','reviewRead','reviewSpeechStatus'])assert.equal(html.split('id="'+id+'"').length,2);
 class El{
  constructor(){this.children=[]} append(...children){this.children.push(...children)} replaceChildren(){this.children=[]}
  plain(){return (this.textContent||'')+this.children.map(x=>typeof x==='string'?x:x.plain()).join('')}
 }
 globalThis.document={createElement:()=>new El(),createTextNode:s=>s};
 const target=new El();
 try{
  renderReview(target,buildReview([bp(0,'05:00',160),bp(0,'13:00',110,55),bp(1,'03:00',150),bp(9,'02:30',160),dose(0,'12:00')],end));
  assert.match(target.plain(),/血压与用药评估报告/);assert.match(target.plain(),/110\/55/);assert.match(target.plain(),/血钾/);
  renderReview(target,buildReview([bp(1,'18:00',123)],end),true);
  assert.match(target.plain(),/暂时未能读取/);assert.doesNotMatch(target.plain(),/110\/55|前段/);
  renderReview(target,buildReview([],end));assert.match(target.plain(),/没有带准确测量时间/);assert.doesNotMatch(target.plain(),/123\/70/);
 }finally{delete globalThis.document}
});

test('narration uses the same model, dates and sections as the visual report, with cautious comparison',()=>{
 const rows=[bp(12,'03:00',152),bp(10,'20:00',167),bp(5,'03:00',143),bp(4,'05:00',155),bp(4,'13:00',120,58),bp(0,'05:30',150),bp(0,'12:00',130),bp(0,'20:00',147),{...dose(0,'16:00'),dose:'DO_NOT_READ',note:'PRIVATE_NOTE'}];
 const m=buildReview(rows,end,reviewSplit(end));
 const text=reviewNarration(m);
 assert.match(text,/1月2日/);
 assert.match(text,/清晨平均比中午高28/);
 assert.match(text,/平均高压分别是152和143/);
 assert.match(text,/晚间测到的最高高压，前段是167，后段是147/);
 assert.match(text,/低于60，最低是58/);
 assert.match(text,/逐日对照/);
 assert.match(text,/不能确认换药或加量的效果/);
 assert.doesNotMatch(text,/DO_NOT_READ|PRIVATE_NOTE/);
 assert.equal(reviewSplit('2027-01-01'),'2026-12-24');
 const partial=reviewNarration(buildReview(rows.filter(r=>r.date>=m.week),end),true);
 assert.match(partial,/只看最近七天/);
 assert.doesNotMatch(partial,/前后两段|前段是|相同时段血压对比/);
 assert.match(reviewNarration(buildReview([],end)),/没有准确的血压测量记录/);
});
