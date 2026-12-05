// The scam help page works without this file: the call button is a plain telephone link and the question is a plain form.

// After a reader answers "Did this page help?", the address ends in ?thanks=...#feedback. Take that off again, so
// that a reader who copies the address to send to someone shares the page itself, opening at the top.
if (new URLSearchParams(location.search).has('thanks') && history.replaceState) {
  history.replaceState(null, '', location.pathname);
}

// Count taps on the call button. It sends the action and the page language, and nothing about the reader.
document.addEventListener('click', (e) => {
  const link = e.target.closest('[data-count]');
  if (!link || !navigator.sendBeacon) return;
  const lang = document.documentElement.lang.slice(0, 2) === 'ms' ? 'ms' : 'en';
  navigator.sendBeacon('/scam-help/count', new URLSearchParams({ a: link.dataset.count, l: lang }));
});
