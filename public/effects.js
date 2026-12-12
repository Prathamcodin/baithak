// Baithak small effects that are not tied to the app's data.
//
// Smooth caret: in one-line text fields the blinking cursor glides to its new place instead of jumping.
// Idea adapted from Skiper UI "Smooth caret input" (skiper106, skiper-ui.com), rebuilt here without React.
// The browser's own caret is hidden only while ours is shown; with a selection, reduced motion, or a field
// type we do not measure (password), the normal caret is left alone.
(function () {
  'use strict';
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const TYPES = new Set(['text', 'search', 'tel', 'number', 'email', 'url']);
  const caret = document.createElement('i');
  caret.className = 's-caret';
  caret.setAttribute('aria-hidden', 'true');
  const ctx = document.createElement('canvas').getContext('2d');
  let field = null;
  let frame = 0;

  const eligible = (el) => el && el.tagName === 'INPUT' && TYPES.has(el.type) && !el.readOnly && !el.disabled;
  const sel = (el, k) => { try { return el[k]; } catch (e) { return null; } }; // number fields throw or give null

  function place(jump) {
    frame = 0;
    if (!field || !field.isConnected || document.activeElement !== field) return hide();
    const start = sel(field, 'selectionStart');
    const end = sel(field, 'selectionEnd');
    if (start !== null && start !== end) { caret.classList.remove('on'); field.classList.remove('s-caret-field'); return; }
    field.classList.add('s-caret-field');
    const cs = getComputedStyle(field);
    ctx.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    const value = field.value;
    const pos = start === null ? value.length : start;
    const before = ctx.measureText(value.slice(0, pos)).width;
    const full = ctx.measureText(value).width;
    const padL = parseFloat(cs.paddingLeft) + parseFloat(cs.borderLeftWidth);
    const padR = parseFloat(cs.paddingRight) + parseFloat(cs.borderRightWidth);
    const r = field.getBoundingClientRect();
    const inner = r.width - padL - padR;
    let x = padL + before;
    if (cs.textAlign === 'center') x = padL + (inner - full) / 2 + before;
    else if (cs.textAlign === 'right' || cs.textAlign === 'end') x = r.width - padR - full + before;
    x = Math.min(Math.max(x - field.scrollLeft, padL), r.width - padR);
    const h = Math.round(parseFloat(cs.fontSize) * 1.3);
    // Inside a modal dialog (the top layer) the caret has to live in the dialog too, or it would sit behind it.
    const host = field.closest('dialog[open]') || document.body;
    if (caret.parentNode !== host) { host.appendChild(caret); jump = true; }
    let left = r.left + x;
    let top = r.top + (r.height - h) / 2;
    if (host !== document.body) {
      const hr = host.getBoundingClientRect();
      left += host.scrollLeft - hr.left - host.clientLeft;
      top += host.scrollTop - hr.top - host.clientTop;
      caret.style.position = 'absolute';
    } else caret.style.position = 'fixed';
    caret.style.height = h + 'px';
    caret.style.background = cs.color;
    caret.classList.toggle('jump', !!jump);
    caret.style.transform = `translate(${left - 1}px, ${top}px)`;
    // restart the blink so the caret stays solid while it moves
    caret.classList.remove('on');
    void caret.offsetWidth;
    caret.classList.add('on');
  }
  const schedule = () => { if (field && !frame) frame = requestAnimationFrame(() => place(false)); };
  function hide() {
    caret.classList.remove('on');
    if (field) field.classList.remove('s-caret-field');
    field = null;
  }

  document.addEventListener('focusin', (e) => {
    if (field && field !== e.target) hide();
    if (!eligible(e.target)) return;
    field = e.target;
    requestAnimationFrame(() => place(true)); // a new field: appear in place, do not fly across the screen
  });
  document.addEventListener('focusout', (e) => { if (e.target === field) hide(); });
  document.addEventListener('selectionchange', schedule);
  document.addEventListener('input', schedule, true);
  document.addEventListener('keyup', schedule, true);
  window.addEventListener('scroll', () => { if (field) place(true); }, true);
  window.addEventListener('resize', () => { if (field) place(true); });
})();
