// Petits utilitaires d'interface.
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const nf0 = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 });
const nf2 = new Intl.NumberFormat('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const eur = (v, dec = 0) => v == null || isNaN(v) ? '—' : (dec ? nf2 : nf0).format(Math.abs(v) < 0.5 * 10 ** -dec ? 0 : v) + ' €';
export const num = (v, dec = 2) => v == null || isNaN(v) ? '' : new Intl.NumberFormat('fr-FR', { maximumFractionDigits: dec }).format(v);
export const pct = (v, dec = 1) => v == null || isNaN(v) ? '—' : (Math.abs(v * 100) < 0.5 * 10 ** -dec ? 0 : v * 100).toLocaleString('fr-FR', { minimumFractionDigits: dec, maximumFractionDigits: dec }) + ' %';
export const signed = (s, v) => `<span class="${v > 1e-6 ? 'pos' : v < -1e-6 ? 'neg' : ''}">${s}</span>`;
export const dateFR = d => d ? new Date(d + 'T00:00:00').toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' }) : '—';
export const monthFR = d => new Date(d + 'T00:00:00').toLocaleDateString('fr-FR', { month: 'short', year: 'numeric' });
export const today = () => new Date().toISOString().slice(0, 10);

// Saisie décimale tolérante ("1 234,56" → 1234.56). Chaîne vide → null.
export function parseNum(s) {
  if (s == null) return null;
  const t = String(s).replace(/\s| /g, '').replace(',', '.');
  if (t === '') return null;
  // expression simple autorisée (ex. "981434+1607") comme dans l'Excel
  if (/^[-+*/().\d]+$/.test(t)) {
    try { const v = Function(`"use strict";return (${t})`)(); return isFinite(v) ? v : null; } catch { return null; }
  }
  return null;
}

export function toast(msg, kind = 'ok') {
  const el = document.createElement('div');
  el.className = `toast ${kind}`; el.textContent = msg;
  document.body.appendChild(el);
  setTimeout(() => el.classList.add('show'), 10);
  setTimeout(() => { el.classList.remove('show'); setTimeout(() => el.remove(), 300); }, 2600);
}

// Fenêtre modale : content (HTML), onMount(root, close)
export function modal(title, content, onMount, { wide = false } = {}) {
  const wrap = document.createElement('div');
  wrap.className = 'modal-wrap';
  wrap.innerHTML = `<div class="modal ${wide ? 'wide' : ''}" role="dialog" aria-modal="true">
    <header><h2>${esc(title)}</h2><button class="icon close" aria-label="Fermer">✕</button></header>
    <div class="modal-body">${content}</div></div>`;
  const close = () => wrap.remove();
  wrap.addEventListener('click', e => { if (e.target === wrap) close(); });
  wrap.querySelector('.close').onclick = close;
  document.body.appendChild(wrap);
  onMount?.(wrap.querySelector('.modal-body'), close);
  return close;
}

export function confirmBox(message) {
  return new Promise(res => {
    modal('Confirmer', `<p>${esc(message)}</p><div class="actions"><button class="ghost" data-no>Annuler</button><button class="danger" data-yes>Confirmer</button></div>`,
      (root, close) => {
        root.querySelector('[data-no]').onclick = () => { close(); res(false); };
        root.querySelector('[data-yes]').onclick = () => { close(); res(true); };
      });
  });
}

export const opt = (value, label, sel) => `<option value="${esc(value)}"${String(value) === String(sel) ? ' selected' : ''}>${esc(label)}</option>`;
