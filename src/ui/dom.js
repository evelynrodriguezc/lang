// Tiny DOM helpers: h() builds elements, focusHeading() moves VoiceOver focus.

export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k === 'style') el.style.cssText = v;
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'html') el.innerHTML = v;
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, v);
  }
  append(el, children);
  return el;
}

/** Like el.replaceChildren(), but skips null/false like h() does. */
export function setChildren(el, ...children) {
  el.replaceChildren();
  append(el, children);
}

function append(el, children) {
  for (const c of children.flat(Infinity)) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
}

/** Replace the app view and move focus to its first heading (after iOS settles). */
export function mount(root, view) {
  root.replaceChildren(view);
  window.scrollTo(0, 0);
  focusHeading(view);
}

export function focusHeading(scope) {
  const target = scope.querySelector('[data-focus]') || scope.querySelector('h1, h2');
  if (!target) return;
  if (!target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1');
  setTimeout(() => target.focus({ preventScroll: true }), 100);
}

export function announce(text) {
  const live = document.getElementById('live');
  if (!live) return;
  live.textContent = '';
  setTimeout(() => { live.textContent = text; }, 50);
}

/** Hand-drawn red ellipse around a value (the "teacher's mark"). */
export function circled(text) {
  const span = h('span', { class: 'circled' }, String(text));
  span.insertAdjacentHTML('beforeend',
    '<svg viewBox="0 0 100 50" preserveAspectRatio="none" aria-hidden="true"><path d="M8 28 C 6 10, 40 3, 62 5 C 88 7, 97 20, 92 33 C 86 46, 40 49, 20 42 C 6 37, 4 25, 14 15"/></svg>');
  return span;
}

export function plural(n, one, many) {
  return `${n} ${n === 1 ? one : many}`;
}
