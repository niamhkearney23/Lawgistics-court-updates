// Small progressive enhancements for the editorial workspace. Everything works without this file except image upload.
document.addEventListener('submit', (e) => {
  const submitter = e.submitter;
  const msg = (submitter && submitter.dataset.confirm) || e.target.dataset.confirm;
  if (msg && !window.confirm(msg)) e.preventDefault();
});

document.addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-copy]');
  if (!btn) return;
  const source = btn.closest('form, .draft').querySelector('[data-copy-source]');
  if (!source) return;
  try {
    await navigator.clipboard.writeText(source.value);
    btn.textContent = 'Copied';
  } catch {
    source.select();
    btn.textContent = 'Press Ctrl+C to copy';
  }
  setTimeout(() => (btn.textContent = 'Copy text'), 2000);
});

for (const input of document.querySelectorAll('[data-upload]')) {
  input.addEventListener('change', async () => {
    const file = input.files[0];
    const status = input.parentElement.querySelector('[data-upload-status]');
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      status.textContent = 'That image is larger than 5 MB.';
      return;
    }
    status.textContent = 'Uploading…';
    try {
      const res = await fetch(input.dataset.upload, { method: 'POST', headers: { 'Content-Type': file.type, 'X-CSRF': input.dataset.csrf }, body: file });
      if (!res.ok) throw new Error();
      status.textContent = 'Uploaded. Reloading…';
      window.location.reload();
    } catch {
      status.textContent = 'Upload failed. Use a JPEG, PNG or WebP under 5 MB.';
    }
  });
}

for (const field of document.querySelectorAll('[data-count]')) {
  const max = Number(field.dataset.count);
  const out = document.createElement('span');
  out.className = 'count';
  out.setAttribute('aria-live', 'polite');
  field.insertAdjacentElement('afterend', out);
  const update = () => {
    const n = field.value.length;
    out.textContent = `${n} / ${max}`;
    out.classList.toggle('is-over', n > max);
  };
  field.addEventListener('input', update);
  update();
}
