(() => {
  const project = new URL('./', window.location.href);
  const route = path => path.split('/').pop().replace(/\.html$/i, '');
  const here = route(location.pathname);
  const isBrief = here === '' || here === 'index';
  const isDetail = here === 'detail';
  const input = new URLSearchParams(location.search);
  const pageId = (value, prefix, max) => {
    if (!new RegExp('^' + prefix + '\\d{2}$').test(value ?? '')) return null;
    const number = Number(value.slice(1));
    return number >= 1 && number <= max ? value : null;
  };
  const briefOrigin = pageId(input.get('from'), 's', 8);
  const detailOrigin = pageId(input.get('read'), 'p', 52);
  const pageLabel = value => Number(value.slice(1));
  const originalHref = new WeakMap();
  const legacyIndexes = ['chapters','overview','research','competitors','icp','acquisition-audit','growth','money','launch','salon-model'];

  function makeReturn() {
    if (isBrief || (!briefOrigin && !detailOrigin)) return;
    const nav = document.createElement('nav');
    nav.className = 'reading-return';
    nav.setAttribute('aria-label','返回原阅读页');
    const add = (url, label) => {
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.textContent = label;
      nav.append(anchor);
    };
    if (!isDetail && detailOrigin) {
      const detail = new URL('detail.html', project);
      if (briefOrigin) detail.searchParams.set('from', briefOrigin);
      detail.hash = detailOrigin;
      add(detail.href, '← 返回研究第 ' + pageLabel(detailOrigin) + ' 页');
    }
    if (briefOrigin) {
      const brief = new URL(project);
      brief.hash = briefOrigin;
      add(brief.href, '← 返回简报第 ' + pageLabel(briefOrigin) + ' 页');
    }
    document.body.prepend(nav);
  }

  function attachContext() {
    const hash = location.hash.slice(1);
    const from = isBrief ? pageId(hash,'s',8) ?? 's01' : briefOrigin;
    const read = isDetail ? pageId(hash,'p',52) ?? 'p01' : detailOrigin;
    if (!from && !read) return;
    for (const anchor of document.querySelectorAll('a[href]')) {
      if (anchor.closest('.reading-return')) continue;
      const isChangingNext = isBrief && anchor.id === 'next';
      const href = (isChangingNext ? null : originalHref.get(anchor)) ?? anchor.getAttribute('href');
      if (!href || href.startsWith('#')) continue;
      const url = new URL(href, document.baseURI);
      if (url.origin !== project.origin || !url.pathname.startsWith(project.pathname)) continue;
      const destination = route(url.pathname);
      if (destination === '' || destination === 'index') {
        if (legacyIndexes.includes(url.hash.slice(1))) {
          url.pathname = project.pathname + 'detail.html';
        } else {
          continue;
        }
      }
      if (!isChangingNext) originalHref.set(anchor, href);
      if (from) url.searchParams.set('from', from);
      if (read && route(url.pathname) !== 'detail') url.searchParams.set('read', read);
      if (anchor.href !== url.href) anchor.href = url.href;
    }
  }

  makeReturn();
  attachContext();
  const dynamic = document.getElementById(isBrief ? 'brief' : 'reader');
  if (isDetail && dynamic) new MutationObserver(attachContext).observe(dynamic, {childList:true,subtree:true});
  window.addEventListener('hashchange', () => requestAnimationFrame(attachContext));
  // The bottom next link changes from a page anchor to the research link on the last slide.
  document.addEventListener('click', attachContext, {capture:true});
})();
