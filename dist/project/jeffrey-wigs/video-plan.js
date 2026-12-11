'use strict';

const angles = [
  {
    name: '保留发型，头顶更饱满',
    person: '头顶容易贴、喜欢自己日常发型的本地顾客。',
    discovery: '整体变化够不够清楚，能不能让还没主动搜顶片的人产生兴趣。',
    hooks: ['Same hairstyle. A little more volume.', 'See what a little crown volume can do.'],
    shots: ['0–3 秒，同角度戴前／戴后，先让人认出是同一个发型。', '3–10 秒，Jeffrey 夹上后梳顺，用中景留住原本的长度。', '10–15 秒，正面和侧面自然转头，再接 CTA。'],
    caption: 'A little extra volume, blended into her everyday style. See how a private fitting works in Camberwell.',
    sample: 'Lusta · 29 秒 · 约 31.5 万播放',
    url: 'https://www.tiktok.com/@lustahair/video/7648614127753055509',
    evidence: 'https://seedreel.app/ideas/hair-extensions-tiktok-ideas'
  },
  {
    name: '只补一小块',
    person: '分缝或头顶有一小块想补，担心整头变化太大的顾客。',
    discovery: '「只做局部」这个理由是否比讲总发量更能带来本地预约。',
    hooks: ['A small topper for a little lift at the crown.', 'See how much this small piece covers.'],
    shots: ['0–3 秒，头顶俯拍要补的位置。', '3–9 秒，手掌展示实际大小，放到相同位置并扣夹。', '9–14 秒，同机位看覆盖范围，再接 CTA。'],
    caption: 'A small topper can add volume exactly where it is wanted. This fitting shows how it sits in real hair.',
    sample: '1 Hair Stop · 13 秒 · 约 66.6 万播放',
    url: 'https://www.tiktok.com/@1hairstop/video/7407059556439690503',
    evidence: 'https://ttanon.com/@1hairstop/video/7407059556439690503'
  },
  {
    name: '分缝靠近了看',
    person: '已经搜过或试过顶片，怕发缝、边缘露痕的人。',
    discovery: '给她看具体融合动作，会不会让她比看完妆效果更愿意试。',
    hooks: ['Here’s how the part blends, up close.', 'Watch where the topper meets her own hair.'],
    shots: ['0–3 秒，近拍自然分缝和顶片边缘。', '3–12 秒，沿模特原本的分线摆正、扣夹，梳出少量原发。', '12–19 秒，窗边低头再抬起，从正面与侧面各看一次，再接 CTA。'],
    caption: 'A close look at how a real topper blends with the existing part, filmed in daylight at our Camberwell salon.',
    sample: 'Lacie Rodriguez · 81 秒 · 公开索引约 31.5 万播放',
    url: 'https://www.tiktok.com/@lacie.rodriguez/video/7701735426435960078',
    evidence: 'https://ttanon.com/@lacie.rodriguez/video/7701735426435960078'
  },
  {
    name: '自己的自然灰发可以保留',
    person: '已留灰发或停止补染，想增加发量且有色号能配的顾客。',
    discovery: '「保留发色」是否能招来更明确的配色咨询。先与同一灰发模特的日常发量版本相比。',
    hooks: ['Keep the silver. Add a little volume.', 'See a grey topper colour-match in daylight.'],
    shots: ['0–3 秒，窗边拍自然灰发，手持两束真实色样。', '3–10 秒，展示灰白比例和发根，切到实际夹上顶片。', '10–17 秒，同光线并排看发根和正侧面，再接 CTA。'],
    caption: 'Keeping her natural silver, with a little extra fullness at the crown. Come compare shades in daylight.',
    sample: 'The Lauren Ashtyn Collection · 11 秒 · 约 16.7 万播放 · 原案是发根配色，灰发为本地试法',
    url: 'https://www.tiktok.com/@laurenashtyncollection/video/7715921534572924174',
    evidence: 'https://ttanon.com/@laurenashtyncollection/video/7715921534572924174'
  },
  {
    name: '明天早上自己能不能戴',
    person: '想经常戴，担心日常打理太麻烦的顾客。',
    discovery: '看见模特自己装回去，能不能带来更愿意到店的咨询。',
    hooks: ['Could you put it on yourself tomorrow?', 'Watch her take it off and put it back on.'],
    shots: ['0–3 秒，模特自己拿下顶片并展示夹子。', '3–12 秒，在镜前对分缝、扣夹、梳顺。Jeffrey 只口头提示。', '12–20 秒，看同一人实际戴好的结果，再接 CTA。'],
    caption: 'See what putting a topper on yourself looks like. You can practise at the fitting and decide whether it works for your routine.',
    sample: 'Deidra Oleigh · 日常打理痛点 · 9 秒 · 公开索引约 23.6 万播放',
    url: 'https://www.tiktok.com/@deidraoleigh/video/7715838421687733535',
    evidence: 'https://ttanon.com/@deidraoleigh/video/7715838421687733535'
  }
];

const platformNames = ['Instagram Reels', 'Facebook Reels', 'TikTok'];
const ranking = [0, 2];
const comparisons = [
  { name: '前后揭晓', original: 'Lusta · 前后对比', url: angles[0].url,
    control: 'Before and after a lace topper.',
    treatment: 'The hairstyle you already love, a little fuller.',
    captionA: 'See a lace topper before and after fitting.',
    captionB: 'Keep the shape and length you like. See how a little crown volume works with it.' },
  { name: '小片补局部', original: '1 Hair Stop · 小顶片', url: angles[1].url,
    control: 'See what a small topper covers.',
    treatment: 'An everyday style you can do yourself.',
    captionA: 'A small topper fitted over one area of the crown.',
    captionB: 'See how one small change can fit into your normal morning routine.' },
  { name: '分缝融合演示', original: 'Lusta · 分缝融合', url: 'https://www.youtube.com/shorts/Z6dehGPZhqQ',
    control: 'See how a topper blends at the part.',
    treatment: 'See the blend before deciding.',
    captionA: 'Watch how the existing part and the topper come together.',
    captionB: 'See the actual join in daylight before deciding whether it suits your style.' },
  { name: '窗边发根配色', original: 'Lauren Ashtyn · 发根对比', url: angles[3].url,
    control: 'See a topper colour match up close.',
    treatment: 'Still your colour. Still your style.',
    captionA: 'A close look at the roots before and after fitting.',
    captionB: 'See what a little extra fullness looks like with the colour you already like.' },
  { name: '出门情景揭晓', original: 'UniWigs · 戴帽与出门', url: 'https://www.youtube.com/shorts/8_jsj4x2Xis',
    control: 'See her everyday hair before and after.',
    treatment: 'Hair that feels like you at work.',
    captionA: 'An everyday styling change, shown from the same spot.',
    captionB: 'See a familiar hairstyle ready for the usual day of seeing people.' }
];
const articleList = document.querySelector('#angle-cards');
articleList.innerHTML = angles.map((angle, index) => `
  <article class="angle" id="angle-${index + 1}">
    <h3>${angle.name}</h3>
    <p><strong>找讯号的人群</strong>　${angle.person}</p>
    <p><strong>要验证</strong>　${angle.discovery}</p>
    <dl lang="en"><div><dt>Hook A</dt><dd>${angle.hooks[0]}</dd></div><div><dt>Hook B</dt><dd>${angle.hooks[1]}</dd></div></dl>
    <ol class="flow">${angle.shots.map((shot) => '<li>' + shot + '</li>').join('')}</ol>
    <p><strong>发布文案</strong>　<span lang="en">${angle.caption}</span></p>
    <p><a href="${angle.url}">${angle.sample}</a> · <a href="${angle.evidence}">播放量记录</a></p>
  </article>`).join('');

const controls = document.querySelector('#controls');
const selects = ranking.map((selected, rank) => {
  const label = document.createElement('label');
  label.textContent = 'C 批复测顺位 ' + (rank + 1);
  const select = document.createElement('select');
  comparisons.forEach((item, index) => {
    const option = new Option(item.name, String(index), index === selected, index === selected);
    select.add(option);
  });
  label.append(select);
  controls.append(label);
  select.addEventListener('change', () => {
    const next = Number(select.value);
    const conflict = ranking.indexOf(next);
    if (conflict >= 0) ranking[conflict] = ranking[rank];
    ranking[rank] = next;
    selects.forEach((input, index) => { input.value = String(ranking[index]); });
    render();
  });
  return select;
});

function makePhases() {
  const firstComparison = [];
  for (let shoot = 1; shoot <= 8; shoot++) {
    for (let pass = 0; pass < 2; pass++) {
      const treatment = (shoot + pass) % 2 === 0;
      for (let step = 0; step < comparisons.length; step++) {
        const format = (step + shoot - 1) % comparisons.length;
        firstComparison.push({ format, shoot, treatment, stage: 1 });
      }
    }
  }
  const retest = [];
  for (let shoot = 1; shoot <= 5; shoot++) {
    for (let pass = 0; pass < 2; pass++) {
      const treatment = (shoot + pass) % 2 === 0;
      for (let position = 0; position < 2; position++) {
        const format = ranking[(position + shoot + pass) % 2];
        retest.push({ format, shoot, treatment, stage: 2 });
      }
    }
  }
  return [
    { date: Date.UTC(2026, 11, 13), length: 27, clips: firstComparison, name: 'A / B 成对筛选', shortDay: 26 },
    { date: Date.UTC(2027, 0, 9), length: 7, clips: retest, name: 'C 新素材复测', shortDay: 6 }
  ];
}

function render() {
  const calendar = document.querySelector('#days');
  const formatDate = new Intl.DateTimeFormat('zh-CN', { month: 'long', day: 'numeric', timeZone: 'UTC' });
  let total = 0;
  const rows = [];
  for (const phase of makePhases()) {
    let phaseIndex = 0;
    for (let day = 0; day < phase.length; day++) {
      const count = day === phase.shortDay ? 2 : 3;
      const date = formatDate.format(phase.date + day * 86400000);
      const clips = phase.clips.slice(phaseIndex, phaseIndex + count);
      phaseIndex += count;
      const entries = clips.map((clip) => {
        const id = String(++total).padStart(3, '0');
        const format = comparisons[clip.format];
        const platform = platformNames[(clip.format + clip.shoot + clip.stage) % platformNames.length];
        const variant = (clip.stage === 2 ? 'C-' : '') + (clip.treatment ? 'B' : 'A');
        const hook = clip.treatment ? format.treatment : format.control;
        const caption = clip.treatment ? format.captionB : format.captionA;
        const pair = (clip.stage === 2 ? 'R' : 'P') + (clip.format + 1) + '-' + clip.shoot;
        return `<li><span class="pill">V${id} · ${variant} · 配对 ${pair}</span><br>${format.name} · ${platform} 主记录 · <a href="${format.url}">${format.original}</a><br><span lang="en"><strong>${hook}</strong><br>${caption}</span></li>`;
      }).join('');
      rows.push(`<details class="day"${day === 0 ? ' open' : ''}><summary>${date} · ${phase.name} · ${clips.length} 条</summary><ol>${entries}</ol></details>`);
    }
  }
  calendar.innerHTML = rows.join('');
  document.querySelector('#calendar-note').textContent = `排期共有 ${rows.length} 天、${total} 条。相同配对编号用同一原素材和主记录平台。先按各平台内部结果判断，其他平台作为重复验证。统一引向 Camberwell 试戴页。`;
}

render();
