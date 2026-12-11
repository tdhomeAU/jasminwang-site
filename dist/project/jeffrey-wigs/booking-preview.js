'use strict';

const form = document.querySelector('#quiz form');
const result = document.querySelector('#result');
const area = {
  crown: 'a little lift at the crown',
  part: 'a fuller-looking part',
  both: 'the crown and part, starting with a light fit'
};
const keep = {
  cut: 'keeping your usual hairstyle',
  colour: 'keeping your current colour',
  grey: 'keeping your natural silver or grey'
};
const check = {
  colour: 'Compare the root colour with two available shades in daylight.',
  side: 'Check how the finished shape looks from the front and side.',
  wear: 'Ask to practise taking the piece off and putting it back on yourself.'
};

form.addEventListener('submit', (event) => {
  event.preventDefault();
  const answers = new FormData(form);
  const next = document.createElement('a');
  next.href = '#fitting';
  next.textContent = 'See fitting details';
  const text = document.createElement('p');
  text.textContent = 'At the fitting, start with ' + area[answers.get('area')] + ' while ' +
    keep[answers.get('keep')] + '. ' + check[answers.get('check')];
  result.replaceChildren(text, next);
  result.hidden = false;
});
