/**
 * components/primitives.js
 * Clean, unslopped UI controls: Buttons, Dialogs, Toasts, Empty states, Spinners.
 */
import { el } from '../lib/dom.js';

export function Button({
  label,
  variant = 'primary',
  size = 'md',
  block = false,
  disabled = false,
  loading = false,
  icon = null,
  onClick,
  ...rest
} = {}) {
  const mapVariant = {
    primary: 'primary',
    dark: 'ink',
    ink: 'ink',
    soft: 'secondary',
    secondary: 'secondary',
    ghost: 'ghost',
    danger: 'danger',
    coral: 'danger',
  };
  const v = mapVariant[variant] || 'primary';
  const classes = ['btn', `btn--${v}`];
  if (size !== 'md') classes.push(`btn--${size}`);
  if (block) classes.push('btn--block');

  const content = [];
  if (loading) content.push(el('span', { class: 'spinner', style: { width: '16px', height: '16px' } }));
  else if (icon) content.push(el('span', { class: 'row', 'aria-hidden': 'true' }, icon));
  content.push(el('span', {}, label));

  return el('button', {
    class: classes,
    disabled: disabled || loading,
    type: 'button',
    onClick,
    ...rest,
  }, ...content);
}

export function Spinner() {
  return el('div', { style: { display: 'flex', justifyContent: 'center', padding: '24px' } },
    el('div', { class: 'spinner' }),
  );
}

export function EmptyState({ title, text }) {
  return el('div', { class: 'empty' },
    el('div', { class: 'empty__title' }, title),
    text ? el('div', { class: 'empty__text' }, text) : null,
  );
}

export function openSheet({ content, dismissible = true, onClose } = {}) {
  const panel = el('div', { class: 'dialog' }, content);
  const overlay = el('div', { class: 'overlay' }, panel);

  const close = () => {
    overlay.remove();
    document.removeEventListener('keydown', onKey);
    onClose?.();
  };

  const onKey = (e) => {
    if (e.key === 'Escape' && dismissible) close();
  };

  if (dismissible) {
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) close();
    });
    document.addEventListener('keydown', onKey);
  }

  document.body.appendChild(overlay);
  return { close, overlay, panel };
}

export function showDialog({ title, body, actions = [], dismissible = true, onClose }) {
  const content = el('div', {},
    title ? el('h2', { class: 't-section-title', style: { marginBottom: '8px', fontSize: '18px' } }, title) : null,
    typeof body === 'string' ? el('p', { class: 't-body' }, body) : body,
    actions.length ? el('div', { class: 'dialog__actions' }, ...actions) : null,
  );
  return openSheet({ content, dismissible, onClose });
}

export function confirmDialog({ title, body, confirmLabel = 'Ya', cancelLabel = 'Batal', danger = false }) {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (val, handle) => {
      if (settled) return;
      settled = true;
      handle.close();
      resolve(val);
    };

    const handle = showDialog({
      title,
      body,
      dismissible: true,
      onClose: () => {
        if (!settled) { settled = true; resolve(false); }
      },
      actions: [
        Button({
          label: cancelLabel,
          variant: 'ghost',
          block: true,
          onClick: () => finish(false, handle),
        }),
        Button({
          label: confirmLabel,
          variant: danger ? 'danger' : 'primary',
          block: true,
          onClick: () => finish(true, handle),
        }),
      ],
    });
  });
}

let toastHost = null;

function ensureToastHost() {
  if (!toastHost || !document.body.contains(toastHost)) {
    toastHost = el('div', { class: 'toast-host' });
    document.body.appendChild(toastHost);
  }
  return toastHost;
}

export function toast(message, tone = 'info', duration = 2400) {
  const host = ensureToastHost();
  const node = el('div', { class: `toast${tone !== 'info' ? ` toast--${tone}` : ''}` }, message);
  host.appendChild(node);

  setTimeout(() => {
    node.style.transition = 'opacity 200ms ease, transform 200ms ease';
    node.style.opacity = '0';
    node.style.transform = 'translateY(-6px)';
    setTimeout(() => node.remove(), 220);
  }, duration);
}
