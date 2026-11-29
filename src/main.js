import './style.css';
import { index } from './calc.js';
import { emptyData } from './model.js';
import * as store from './store.js';
import { esc, toast } from './ui.js';
import * as S from './sync.js';
import dashboard from './views/dashboard.js';
import releves from './views/releves.js';
import enveloppes from './views/enveloppes.js';
import mouvements from './views/mouvements.js';
import performance from './views/performance.js';
import allocation from './views/allocation.js';
import dettes from './views/dettes.js';
import liquidation from './views/liquidation.js';
import parametres from './views/parametres.js';

const ROUTES = {
  tableau: { label: 'Tableau de bord', view: dashboard },
  releves: { label: 'Relevés', view: releves },
  enveloppes: { label: 'Enveloppes', view: enveloppes },
  mouvements: { label: 'Mouvements', view: mouvements },
  performance: { label: 'Performance', view: performance },
  allocation: { label: 'Allocation', view: allocation },
  dettes: { label: 'Dettes & créances', view: dettes },
  liquidation: { label: 'Valeur liquidative', view: liquidation },
  parametres: { label: 'Paramètres', view: parametres },
};

const ctx = {
  data: null, ix: null,
  who: localStorage.getItem('who') || 'foyer',
  state: {}, // état d'interface par vue (filtres…)
  setData(d) { this.data = d; this.ix = index(d); },
  async commit(mutate, msg) {
    mutate(this.data);
    this.ix = index(this.data);
    try { await store.save(this.data); if (msg) toast(msg); } catch (e) { toast('Échec de l’enregistrement : ' + e.message, 'err'); }
    S.onLocalChange();
    render();
  },
  async replace(d, msg) { this.setData(store.migrate(d)); await store.save(this.data); S.onLocalChange(); if (msg) toast(msg); render(); },
  // Données reçues de Drive : remplacent la copie locale sans relancer d'envoi.
  async applyRemote(d) {
    const keep = location.hash.includes('/releves/') ? null : true;
    this.setData(store.migrate(d)); await store.save(this.data);
    if (keep) render(); else this.renderStatus();
  },
  renderStatus() {
    const el = document.getElementById('sync');
    if (!el) return;
    const st = S.sync.status;
    const label = { off: 'Drive non connecté', login: 'Synchroniser', locked: 'Déverrouiller', syncing: S.sync.message || 'Synchronisation…',
      ok: S.sync.dirty ? 'Modifs en attente' : 'Drive à jour', error: 'Erreur Drive', conflict: 'Conflit Drive' }[st];
    el.className = 'sync ' + st;
    el.textContent = (st === 'ok' && !S.sync.dirty ? '✓ ' : '') + label;
    el.title = st === 'ok' && S.sync.lastSync ? 'Dernière synchronisation : ' + new Date(S.sync.lastSync).toLocaleString('fr-FR') : (S.sync.message || '');
    el.disabled = st === 'syncing';
  },
  go(route) { location.hash = '#/' + route; },
  personName(id) { return id === 'foyer' ? 'Foyer' : this.data.persons.find(p => p.id === id)?.name || id; },
  render: () => render(),
};

function route() {
  const [name, ...rest] = location.hash.replace(/^#\/?/, '').split('/');
  return { name: ROUTES[name] ? name : 'tableau', params: rest };
}

function render() {
  const app = document.getElementById('app');
  const { name, params } = route();
  const R = ROUTES[name];
  const persons = ctx.data.persons;
  app.innerHTML = `
    <header class="top">
      <div class="brand">Patrimoine</div>
      <div class="who" role="group" aria-label="Vue">
        ${[{ id: 'foyer', name: 'Foyer' }, ...persons].map(p => `<button data-who="${esc(p.id)}" class="${ctx.who === p.id ? 'on' : ''}">${esc(p.name)}</button>`).join('')}
      </div>
      <button class="sync" id="sync"></button>
    </header>
    <nav class="tabs">${Object.entries(ROUTES).map(([k, r]) => `<a href="#/${k}" class="${k === name ? 'on' : ''}">${r.label}</a>`).join('')}</nav>
    <main id="view"></main>`;
  app.querySelectorAll('[data-who]').forEach(b => b.onclick = () => { ctx.who = b.dataset.who; localStorage.setItem('who', ctx.who); render(); });
  app.querySelector('#sync').onclick = () => {
    const st = S.sync.status;
    if (st === 'off') return ctx.go('parametres');
    if (st === 'conflict') { S.sync.status = 'ok'; return S.pull(); }
    if (st === 'ok') return S.syncNow();
    return S.resume();
  };
  ctx.renderStatus();
  const root = app.querySelector('#view');
  try {
    root.innerHTML = R.view.render(ctx, params);
    R.view.bind?.(root, ctx, params);
  } catch (e) {
    console.error(e);
    root.innerHTML = `<div class="card err"><h3>Erreur d’affichage</h3><pre>${esc(e.stack || e.message)}</pre></div>`;
  }
}

window.addEventListener('hashchange', render);

(async () => {
  let d = null;
  try { d = await store.load(); } catch (e) { console.warn(e); }
  ctx.setData(d || emptyData());
  await S.init(ctx);
  window.__ctx = ctx; // débogage
  render();
})();
