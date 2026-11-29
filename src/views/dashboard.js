import { balanceAt, monthlySeries, addMonths, daysBetween } from '../calc.js';
import { CLASS_GROUPS, CLASSES } from '../model.js';
import { evolutionChart } from '../charts.js';
import { esc, eur, pct, signed, dateFR, today } from '../ui.js';
import { lastSnapshotDate } from './common.js';
import { readFile } from '../store.js';

const GROUP_COLORS = { liquidites: '#5499C7', garantis: '#48C9B0', obligations: '#F4D03F', actions: '#2E86C1', immobilier: '#DC7633',
  dette_privee: '#AF7AC5', crypto: '#F39C12', tangibles: '#922B21', creances: '#58D68D', passif: '#C0392B' };

function delta(cur, ref) {
  if (ref == null) return '';
  const d = cur - ref;
  return signed(`${d >= 0 ? '+' : ''}${eur(d)} (${ref ? pct(d / Math.abs(ref)) : '—'})`, d);
}

export default {
  render(ctx) {
    const { ix } = ctx;
    if (!ix.snaps.length && !ctx.data.envelopes.length) {
      return `<section class="card hero"><h1>Bienvenue</h1>
        <p>Aucune donnée pour l’instant. Importe ton fichier (par exemple l’historique converti depuis l’Excel) ou commence par créer tes enveloppes.</p>
        <div class="actions"><label class="button">Importer un fichier .json<input type="file" accept=".json,application/json" id="imp" hidden></label>
        <a class="button ghost" href="#/enveloppes">Créer une enveloppe</a></div></section>`;
    }
    const now = today();
    const b = balanceAt(ix, now, ctx.who);
    const last = lastSnapshotDate(ctx);
    const prevSnap = ix.snaps.at(-2)?.date;
    const bPrev = prevSnap ? balanceAt(ix, prevSnap, ctx.who) : null;
    const y1 = addMonths(now.slice(0, 7) + '-01', -12);
    const b1y = ix.snaps[0] && ix.snaps[0].date <= y1 ? balanceAt(ix, y1, ctx.who, { interpolate: true }) : null;
    const age = last ? Math.round(daysBetween(last, now) / 30.4) : null;
    const groups = CLASS_GROUPS.map(g => ({ g, v: CLASSES.filter(c => c.group === g.id).reduce((s, c) => s + (b.byClass[c.id] || 0), 0) }))
      .filter(x => Math.abs(x.v) > 0.5);
    const mode = ctx.state.dashMode || 'total';
    return `
      <section class="grid4">
        <div class="card kpi"><span>Patrimoine net</span><strong>${eur(b.net)}</strong>
          <small>vs relevé précédent : ${bPrev ? delta(b.net, bPrev.net) : '—'}</small>
          <small>sur 12 mois : ${b1y ? delta(b.net, b1y.net) : '—'}</small></div>
        <div class="card kpi"><span>Actifs bruts</span><strong>${eur(b.brut)}</strong></div>
        <div class="card kpi"><span>Dettes</span><strong>${eur(b.passif)}</strong></div>
        <div class="card kpi"><span>Patrimoine financier</span><strong>${eur(b.financier)}</strong><small>hors résidence principale, objets et créances</small></div>
      </section>
      <section class="card">
        <div class="row between">
          <h2>Évolution</h2>
          <div class="seg">${[['total', 'Total'], ['classe', 'Par classe'], ['enveloppe', 'Par enveloppe']].map(([k, l]) => `<button data-mode="${k}" class="${mode === k ? 'on' : ''}">${l}</button>`).join('')}</div>
        </div>
        <div class="chart tall"><canvas id="evo"></canvas></div>
        <p class="legend-note"><span class="lg-solid"></span> relevé saisi (point) · <span class="lg-dash"></span> pas de relevé : valeur lissée jusqu’à la saisie suivante</p>
        <p class="muted">Dernier relevé : <strong>${dateFR(last)}</strong>${age != null ? ` (il y a ${age} mois)` : ''}. Valeurs du jour = dernières valeurs connues.
          <a class="button small" href="#/releves/nouveau">Faire un relevé</a></p>
      </section>
      <section class="card">
        <h2>Répartition aujourd’hui</h2>
        <table class="t"><thead><tr><th>Classe</th><th class="r">Montant</th><th class="r">Part des actifs</th></tr></thead><tbody>
        ${groups.map(x => `<tr><td><span class="dot" style="background:${GROUP_COLORS[x.g.id]}"></span>${esc(x.g.name)}</td><td class="r">${eur(x.v)}</td><td class="r">${x.v > 0 ? pct(x.v / b.brut) : ''}</td></tr>`).join('')}
        </tbody></table>
      </section>`;
  },
  bind(root, ctx) {
    const imp = root.querySelector('#imp');
    if (imp) imp.onchange = async () => {
      try { await ctx.replace(JSON.parse(await readFile(imp.files[0])), 'Données importées'); } catch (e) { alert('Import impossible : ' + e.message); }
    };
    root.querySelectorAll('[data-mode]').forEach(b => b.onclick = () => { ctx.state.dashMode = b.dataset.mode; ctx.render(); });
    const cv = root.querySelector('#evo');
    if (!cv) return;
    const series = monthlySeries(ctx.ix, ctx.who);
    const mode = ctx.state.dashMode || 'total';
    let stacks = null;
    if (mode === 'classe') {
      stacks = CLASS_GROUPS.map(g => ({
        label: g.name, color: GROUP_COLORS[g.id],
        data: series.points.map(p => CLASSES.filter(c => c.group === g.id).reduce((s, c) => s + (p.byClass[c.id] || 0), 0)),
      })).filter(s => s.data.some(v => Math.abs(v) > 0.5));
    } else if (mode === 'enveloppe') {
      const palette = ['#2E86C1', '#DC7633', '#48C9B0', '#AF7AC5', '#F39C12', '#5499C7', '#922B21', '#7B7D7D', '#58D68D', '#F4D03F', '#1F618D', '#CA6F1E'];
      const last = series.points.at(-1);
      const ids = Object.entries(last.byEnv).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).map(([id]) => id);
      const all = new Set(series.points.flatMap(p => Object.keys(p.byEnv)));
      const top = ids.slice(0, 10);
      stacks = top.map((id, i) => ({ label: ctx.ix.env.get(id)?.name || id, color: palette[i % palette.length], data: series.points.map(p => p.byEnv[id] || 0) }));
      const rest = [...all].filter(id => !top.includes(id));
      if (rest.length) stacks.push({ label: 'Autres (dont clôturées)', color: '#bfc5cc', data: series.points.map(p => rest.reduce((s, id) => s + (p.byEnv[id] || 0), 0)) });
    }
    evolutionChart(cv, series, { stacks });
  },
};
