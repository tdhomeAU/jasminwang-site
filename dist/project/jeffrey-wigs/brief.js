const pages = [...document.querySelectorAll('.slide')];
const controls = document.querySelector('#controls');
const prev = document.querySelector('#prev');
const next = document.querySelector('#next');
const pageNumber = document.querySelector('#page-number');
const index = document.querySelector('#brief-index');
const indexReturn = document.querySelector('#close-index');
const pageHash = id => '#' + id;
const oldAliases = ['chapters','overview','research','competitors','icp','acquisition-audit','growth','money','launch','salon-model'];
let current = 0;
const legacy = location.hash.slice(1);
if (/^p\d+$/.test(legacy) || oldAliases.includes(legacy)) {
  location.replace(new URL('detail.html' + location.hash, document.baseURI));
} else {
  function render() {
    const hash = location.hash.slice(1);
    if (hash === 'brief-index') {
      indexReturn.href = pageHash(pages[current].id);
      index.classList.add('is-open');
      return;
    }
    index.classList.remove('is-open');
    const chosen = pages.findIndex(page => page.id === hash);
    current = chosen < 0 ? 0 : chosen;
    pages.forEach((page, i) => { page.hidden = i !== current; });
    pageNumber.textContent = String(current + 1).padStart(2, '0') + ' / ' + String(pages.length).padStart(2, '0');
    prev.href = pageHash(pages[Math.max(0, current - 1)].id);
    prev.hidden = current === 0;
    next.href = current === pages.length - 1 ? 'detail.html#p02' : pageHash(pages[current + 1].id);
    next.textContent = current === pages.length - 1 ? '看完整研究 →' : '下一页 →';
    window.scrollTo(0, 0);
  }
  controls.hidden = false;
  window.addEventListener('hashchange', render);
  window.addEventListener('keydown', event => {
    if (event.altKey || event.metaKey || event.ctrlKey || event.target.closest?.('input,textarea,select,[contenteditable]')) return;
    if (event.key === 'Escape' && location.hash === '#brief-index') {
      location.hash = pages[current].id;
    } else if (location.hash !== '#brief-index' && ['ArrowRight', 'ArrowLeft'].includes(event.key)) {
      const target = current + (event.key === 'ArrowRight' ? 1 : -1);
      if (pages[target]) {
        event.preventDefault();
        location.hash = pages[target].id;
      }
    }
  });
  let start;
  document.querySelector('#brief').addEventListener('touchstart', event => {
    start = event.touches.length === 1 && !event.target.closest('a') ? event.touches[0] : undefined;
  }, {passive:true});
  document.querySelector('#brief').addEventListener('touchend', event => {
    if (!start) return;
    const end = event.changedTouches[0];
    const dx = end.clientX - start.clientX;
    const dy = end.clientY - start.clientY;
    start = undefined;
    if (Math.abs(dx) > 70 && Math.abs(dx) > 2 * Math.abs(dy)) {
      const destination = pages[current - Math.sign(dx)];
      if (destination) location.hash = destination.id;
    }
  }, {passive:true});
  render();
}
