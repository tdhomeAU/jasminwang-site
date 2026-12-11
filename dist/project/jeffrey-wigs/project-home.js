const hash = location.hash.slice(1);
const oldChapters = ['chapters','overview','research','competitors','icp','acquisition-audit','growth','money','launch','salon-model'];
if (/^s0[1-8]$/.test(hash) || hash === 'brief-index') {
  location.replace(new URL('brief.html' + location.hash, document.baseURI));
} else if (/^p\d+$/.test(hash) || oldChapters.includes(hash)) {
  location.replace(new URL('detail.html' + location.search + location.hash, document.baseURI));
}
