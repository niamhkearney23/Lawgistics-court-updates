// Counts taps on the call button of the scam help page. It sends the action and the page language, and nothing
// about the reader. The call never depends on this file: the button is a plain telephone link.
document.addEventListener('click', (e) => {
  const link = e.target.closest('[data-count]');
  if (!link || !navigator.sendBeacon) return;
  const lang = document.documentElement.lang.slice(0, 2) === 'ms' ? 'ms' : 'en';
  navigator.sendBeacon('/scam-help/count', new URLSearchParams({ a: link.dataset.count, l: lang }));
});
