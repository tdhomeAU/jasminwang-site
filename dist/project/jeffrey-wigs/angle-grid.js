'use strict';

const awareness = ['未意识到', '意识到困扰', '了解解决办法', '已看过顶片', '准备选择'];
const priority = ['C2', 'S2', 'F3', 'W4', 'F5'];
const omitted = {
  H: '这是外观造型服务，缺少与健康或延寿相关的真实购买动机。',
  E: '吃喝本身与选择这项服务没有直接关系。',
  K: '当前是为自己选造型的场景，缺少照顾他人这一购买动机的证据。'
};

// Within a cell, each idea is [English hook, English support line, shoot direction].
const motiveRows = [
  ['H', '生存与健康'],
  ['E', '享受饮食'],
  ['F', '减少担忧', [
    ['The mirror before you leave', [
      ['One last look in the mirror', 'That moment can be part of a calmer routine.', '模特拿钥匙前回头看一眼镜子。'],
      ['The view from above', 'See what a little crown volume can change.', '从自然视角切到头顶俯拍。'],
      ['One less thing on your mind', 'See how a familiar style can feel easier to wear.', '看发缝，再转身拿包出门。']
    ]],
    ['不想一直检查分缝', [
      ['Ready to leave the mirror?', 'See a same-angle crown fitting in daylight.', '前后在同一面镜子看头顶。'],
      ['From the back, in daylight', 'See the part from the angle others see.', '先拍背面，再做对应的戴后镜头。'],
      ['When the camera turns around', 'Look at the crown from more than one angle.', '固定机位拍模特完整转身。']
    ]],
    ['这次试清楚再选', [
      ['See the blend before deciding', 'Compare your roots and the topper in daylight.', '两束色样放到同一发根旁。'],
      ['Keep your own part', 'A fitting can start with how you already wear your hair.', 'Jeffrey 顺着原分缝试配。'],
      ['Want to see it up close?', 'Check the join from above and from the side.', '近景梳出原发，再拍侧面发根。']
    ]],
    ['把颜色和贴合看明白', [
      ['A side-by-side colour check', 'See two plausible matches on the same person.', '窗边 A/B 比两顶合适候选。'],
      ['Look where the hair meets', 'See the join before making a decision.', '在戴前戴后都对焦同一位置。'],
      ['See how the piece sits', 'Check it with your usual part and styling.', '低头看边缘，再做真实梳理。']
    ]],
    ['可预期的第一次到店', [
      ['Know what happens at your fitting', 'See who helps, what you try and how to book.', 'Jeffrey 带看试戴位置。'],
      ['Try it before you decide', 'Compare colour and coverage in a private fitting.', '手放色卡、镜前比较、给预约。'],
      ['See the price before booking', 'Check the planned range and fitting details online.', '报价页录屏接真人门店。']
    ]]
  ]],
  ['R', '喜欢打扮与亲密社交', [
    ['想好好打扮一次', [
      ['Getting ready for dinner', 'See one way to finish an everyday hairstyle.', '模特戴耳环前拍自然发型。'],
      ['A little lift for tonight', 'Watch the same outfit with a fuller crown.', '同一衣服，镜前戴前戴后。'],
      ['One change before heading out', 'See what the hair adds to a familiar look.', '取外套前给一个侧面变化。']
    ]],
    ['想把发型配上喜欢的衣服', [
      ['When the outfit is already right', 'Try a little more shape at the crown.', '用同一造型侧面做对比。'],
      ['Dress up your usual hair', 'Keep the style you already like.', '日常半扎，给轻量增加后的效果。'],
      ['A softer finish for dinner', 'See how the piece moves with your own hair.', '暖环境实拍，保留原色并转头。']
    ]],
    ['一件造型配件应付特别场合', [
      ['A hair piece for special evenings', 'Watch how it blends into an existing cut.', '同人镜前夹片再戴耳饰。'],
      ['See the side profile in motion', 'A real turn shows how the layers sit.', '轻转两次，头发自然落回。'],
      ['From your usual look to dinner', 'Try adding volume while keeping your colour.', '发色不变，只换外套并拍实际效果。']
    ]],
    ['挑对造型而非只看尺寸', [
      ['Try it with your dinner hairstyle', 'Ask the stylist to start with how you wear your hair.', '模特出示自己的常用造型，再现场梳。'],
      ['How will it look with waves?', 'See how the topper sits in a softly waved style.', '同一模特先直后轻卷，解释造型区别。'],
      ['See it move with your hair', 'Compare the effect from the front and the side.', '两机位拍转头和放下。']
    ]],
    ['为具体场合安排试戴', [
      ['Bring one photo of your look', 'Start the fitting with your own style in mind.', '桌面放参考照片，Jeffrey 指重点。'],
      ['Try a look for your next event', 'See if it feels like something you would wear.', '流程卡加真实试戴。'],
      ['Plan your fitting before the occasion', 'Check available sessions in Camberwell.', '门店镜头和可约时段。']
    ]]
  ]],
  ['C', '日常舒适与省心', [
    ['普通早上的小麻烦', [
      ['An ordinary Tuesday morning', 'See a simple way to finish the same hairstyle.', '手机、钥匙、镜子三个日常镜头。'],
      ['How does the crown usually sit?', 'Watch what changes with a little volume.', '早晨镜前只给侧面。'],
      ['Put your usual hairstyle back in', 'See what a small addition can look like.', '整理常用分线，切戴后自然光。']
    ]],
    ['明早自己就能弄好', [
      ['Ready for an ordinary Tuesday?', 'See the model put it on herself.', '同一个模特镜前自己做完整动作。'],
      ['An everyday style you can do yourself', 'Watch her remove it and put it back on.', '连续拍摘下、分缝对齐和扣夹。'],
      ['How would this fit your morning?', 'See the steps before you decide to try.', '一镜到底记录真实用时，画面不快进。']
    ]],
    ['少一个造型步骤', [
      ['A small piece for everyday styling', 'See the actual piece and where it sits.', '手掌展示尺寸，再切使用位置。'],
      ['Try a simple clip-in demonstration', 'Watch the model place it in her usual part.', '机位拍模特自己定位与扣夹。'],
      ['See it off and on again', 'See the routine from start to finish.', '完整摘戴，保留原音或自然字幕。']
    ]],
    ['戴好以后自己复现', [
      ['Wear it again at home', 'Practise placing it yourself at the fitting.', 'Jeffrey 示范一遍，模特复做。'],
      ['Can you remember the three steps?', 'Follow placement, clipping and a light blend.', '三段分镜标清动作。'],
      ['Feel how it sits in person', 'Compare where the clips rest as you move.', '模特低头、转头并说明个人体验。']
    ]],
    ['试戴就练一次日常操作', [
      ['Practise your routine in the chair', 'Try the steps before deciding whether it suits.', '试戴后拉第二把椅子请模特复做。'],
      ['Bring your usual styling questions', 'Check fitting and day-to-day care in person.', '梳子、发卡和常用造型照片入镜。'],
      ['Try it on an ordinary appointment', 'Choose a time that fits your week.', '拍门店空位和预约页。']
    ]]
  ]],
  ['W', '做好自己的形象与日常表现', [
    ['出镜前想整理一下', [
      ['Ready for the next call?', 'See how crown volume reads on a normal camera.', '手机会议机位，演示侧上方真实光线。'],
      ['A polished look from every angle', 'See the same hairstyle turn in daylight.', '一镜转身给头发轮廓。'],
      ['A little lift for a workday', 'See a simple addition to an everyday cut.', '轻夹顶片，接穿日常外套。']
    ]],
    ['想保住自己喜欢的造型', [
      ['Still your usual cut', 'See a fitting built around a familiar hairstyle.', '用原发两边勾出平时剪裁。'],
      ['Your look, a little fuller', 'Watch the crown through a same-angle comparison.', '原发侧面和戴后侧面连切。'],
      ['Keep the silver you like', 'See a matched grey piece in daylight.', '只用配得上的灰发样品拍两色。']
    ]],
    ['让造型师配进现有风格', [
      ['Start with the haircut you love', 'See how a stylist blends into an existing shape.', 'Jeffrey 在镜中画出原发轮廓。'],
      ['Keep the length that feels right', 'See a small piece sit against the current cut.', '量原发长度，再给配好侧面。'],
      ['Crown volume for your regular look', 'See the finish with your own part and texture.', '原发分线、配片、梳理三镜头。']
    ]],
    ['把自己的发型和颜色留下', [
      ['The hairstyle you already love', 'See the same length with a little more fullness.', '同人同发色前后，裁出上半身。'],
      ['Still your colour. Still your style.', 'Compare the roots before and after in daylight.', '自然光发根特写和侧面。'],
      ['Keep the silver. Add some volume.', 'See how a grey match looks with the current cut.', '灰白发根色卡加同机位戴好图。']
    ]],
    ['带着明确的造型目标到店', [
      ['Show us your everyday hair', 'Bring a photo to a private Camberwell fitting.', 'Jeffrey 对照照片看现在的分界线。'],
      ['Try a little extra volume first', 'Compare a subtle fit and a fuller option if available.', '展示可试的真实样品与轮廓差。'],
      ['See the look you came for', 'Confirm the colour, the coverage and the scope.', '画面列出试戴步骤和联系人。']
    ]]
  ]],
  ['K', '照顾与保护亲友'],
  ['S', '见人时自然自在', [
    ['跟人见面的普通一天', [
      ['A good hair day for coffee', 'See the same hairstyle with a little more lift.', '约咖啡场景，拍自然侧脸。'],
      ['Ready to walk into the room?', 'See how her hair looks in ordinary daylight.', '走到门口回头一眼，不用讲产品。'],
      ['What you see across the table', 'Look at the result from a normal distance.', '镜头放到对话距离呈现戴后效果。']
    ]],
    ['工作见人，把注意力放回谈话', [
      ['Ready to walk into the room', 'See a familiar hairstyle with a little more volume.', '模特整理衣服、抬头，切真实造型正面。'],
      ['Hair that feels like you at work', 'See how it sits from a normal conversation distance.', '办公座位的自然视角，接店内前后对比。'],
      ['Back to the conversation', 'See the part and side in the same daylight.', '先是对话视角，再补分缝证据。']
    ]],
    ['日常光线下看真实效果', [
      ['See how it looks in daylight', 'Watch the same result from normal eye level.', '窗边拍正常距离和俯视各一次。'],
      ['Watch her go from chair to doorway', 'See the style in more than one setting.', '同一造型从试戴椅走到门口。'],
      ['See how the hair moves', 'A relaxed head turn is part of the demonstration.', '停住再转头，同一机位。']
    ]],
    ['熟悉的人看见的是发型', [
      ['A change that fits your look', 'Compare the finished style with her usual hairstyle.', '拍模特试戴前后的生活正面。'],
      ['See the result at talking distance', 'Check the fuller shape without zooming in.', '先正常取景，慢切细节做证据。'],
      ['A fuller look for everyday plans', 'See the same fit from the front and back.', '把上班、见朋友的装束作为实拍背景。']
    ]],
    ['用自己的生活场景验收', [
      ['Try it the way you wear it', 'Bring your usual part and style to a private fitting.', '让模特在镜前自己做平时的动作。'],
      ['Check the look in normal light', 'See it before booking your next step.', '店内和临窗拍同一人。'],
      ['Ready to see it on yourself?', 'Pick a fitting time with Jeffrey in Camberwell.', '门店标识加真实可约入口。']
    ]]
  ]]
];

const matrix = document.querySelector('#motive-grid');
matrix.innerHTML = '<thead><tr><th scope="col">购买动机</th>' +
  awareness.map((stage) => '<th scope="col">' + stage + '</th>').join('') + '</tr></thead><tbody>' +
  motiveRows.map(([key, name, cells]) => '<tr><th scope="row">' + name + '</th>' +
    (cells ? cells.map(([title], index) => {
      const code = key + (index + 1);
      const selected = priority.includes(code);
      return '<td' + (selected ? ' class="priority"' : '') + '><a data-angle-cell href="#motive-' + code + '">' +
        title + (selected ? ' · 首测' : '') + '</a></td>';
    }).join('') : '<td colspan="5">略过这五格。' + omitted[key] + '</td>') + '</tr>').join('') + '</tbody>';

const gallery = document.querySelector('#grid-creatives');
gallery.innerHTML = motiveRows.flatMap(([key, name, cells]) =>
  (cells ?? []).map(([title, ideas], index) => {
    const code = key + (index + 1);
    return '<article id="motive-' + code + '"><h3>' + title + '</h3><small>' + name + ' · ' + awareness[index] +
      '</small><ol>' + ideas.map(([hook, support, shot]) => '<li><strong lang="en">' + hook +
      '</strong><br><span lang="en">' + support + '</span><br>' + shot + '</li>').join('') + '</ol></article>';
  })).join('');

function openCreativeIfLinked() {
  if (location.hash.startsWith('#motive-') && document.getElementById(location.hash.slice(1))) {
    gallery.closest('details').open = true;
    document.getElementById(location.hash.slice(1)).scrollIntoView();
  }
}

matrix.addEventListener('click', (event) => {
  if (event.target.closest('[data-angle-cell]')) gallery.closest('details').open = true;
});
window.addEventListener('hashchange', openCreativeIfLinked);
openCreativeIfLinked();
