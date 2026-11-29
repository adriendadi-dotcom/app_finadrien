import { performance as perf, addMonths } from '../calc.js';
import { CLASSES } from '../model.js';
import { perfChart } from '../charts.js';
import { esc, eur, pct, signed, dateFR, today, opt } from '../ui.js';
import { visibleEnvs } from './common.js';

const PERIODS = [['all', 'Depuis le début'], ['ytd', 'Année en cours'], ['1y', '12 mois'], ['3y', '3 ans'], ['5y', '5 ans']];

function period(ctx) {
  const p = ctx.state.perfPeriod || 'all';
  const t = today();
  if (p === 'ytd') return { from: t.slice(0, 4) + '-01-01' };
  if (/^\d+y$/.test(p)) return { from: addMonths(t.slice(0, 7) + '-01', -12 * parseInt(p)) };
  if (/^\d{4}$/.test(p)) return { from: `${p}-01-01`, to: `${p}-12-31` };
  return {};
}

function options(ctx) {
  const sel = ctx.state.perfSel || 'global:';
  const envs = visibleEnvs(ctx);
  const detailLines = envs.filter(e => e.mode === 'detail').flatMap(e => (ctx.ix.linesByEnv.get(e.id) || []).map(l => ({ e, l })));
  return `<option value="global:"${sel === 'global:' ? ' selected' : ''}>Patrimoine global (actifs)</option>
    <optgroup label="Classes d’actifs">${CLASSES.filter(c => c.kind === 'asset').map(c => opt('class:' + c.id, c.name, sel)).join('')}</optgroup>
    <optgroup label="Enveloppes">${envs.filter(e => e.type !== 'credit').map(e => opt('envelope:' + e.id, e.name + (e.closed ? ' (clôturée)' : ''), sel)).join('')}</optgroup>
    ${detailLines.length ? `<optgroup label="Lignes">${detailLines.map(({ e, l }) => opt('line:' + l.id, `${e.name} / ${l.name}`, sel)).join('')}</optgroup>` : ''}`;
}

export default {
  render(ctx) {
    const raw = ctx.state.perfSel || 'global:';
    const cut = raw.indexOf(':');
    const sel = { level: raw.slice(0, cut), id: raw.slice(cut + 1) };
    const p = perf(ctx.ix, sel, { ...period(ctx), who: ctx.who });
    ctx.state._perf = p;
    const years = [...new Set(ctx.ix.snaps.map(s => s.date.slice(0, 4)))];
    const cur = ctx.state.perfPeriod || 'all';
    const estimated = ctx.data.flows.filter(f => f.estimated && p.dates.length && f.date >= p.dates[0] && f.date <= p.dates.at(-1)).length;
    const card = (label, v, sub = '') => `<div class="card kpi"><span>${label}</span><strong>${v}</strong>${sub ? `<small>${sub}</small>` : ''}</div>`;
    return `<section class="card">
      <div class="row wrap between"><h2>Performance</h2>
        <label>Périmètre <select id="psel">${options(ctx)}</select></label></div>
      <div class="seg">${PERIODS.map(([k, l]) => `<button data-p="${k}" class="${cur === k ? 'on' : ''}">${l}</button>`).join('')}
        ${years.map(y => `<button data-p="${y}" class="${cur === y ? 'on' : ''}">${y}</button>`).join('')}</div>
      ${p.dates.length < 2 ? '<p class="muted">Pas assez de relevés sur cette période.</p>' : `
      <p class="muted">Du ${dateFR(p.dates[0])} au ${dateFR(p.dates.at(-1))} · ${p.dates.length} relevés</p>
      </section>
      <section class="grid4">
        ${card('Rendement annualisé (TWR)', p.twrAnn != null ? signed(pct(p.twrAnn, 2), p.twrAnn) : signed(pct(p.twr, 2), p.twr), p.twrAnn != null ? `cumulé : ${pct(p.twr, 1)}` : 'cumulé (période < 1 an)')}
        ${card('TRI (rendement de ton argent)', p.irr != null ? signed(pct(p.irr, 2), p.irr) : '—', 'annualisé, tient compte des dates de versement')}
        ${card('Plus-value', signed(eur(p.gain), p.gain), `valeur finale ${eur(p.endValue)}`)}
        ${card('Apports nets', eur(p.netFlows), `valeur de départ ${eur(p.startValue)}`)}
      </section>
      ${p.untrackedShare > 0.005 || estimated ? `<section class="card warn">
        ${p.untrackedShare > 0.005 ? `<p><strong>${pct(p.untrackedShare, 0)}</strong> de la valeur finale n’a pas de suivi de performance (comptes courants, ou enveloppes dont le suivi démarre plus tard) : elle compte dans le capital avec un rendement nul, ce qui tire le rendement global vers le bas.</p>` : ''}
        ${estimated ? `<p><strong>${estimated} mouvement(s) estimé(s)</strong> sur la période (historique Excel ou apports nets saisis avec un relevé) : le résultat est une approximation.</p>` : ''}
      </section>` : ''}
      <section class="card"><div class="chart"><canvas id="pchart"></canvas></div></section>
      <section class="card"><h3>Par année</h3>
        <table class="t"><thead><tr><th>Année</th><th class="r">Rendement (TWR)</th><th class="r">Plus-value</th><th class="r">Apports nets</th></tr></thead><tbody>
        ${p.years.map(y => `<tr><td>${y.year}</td><td class="r">${signed(pct(y.twr, 2), y.twr)}</td><td class="r">${signed(eur(y.gain), y.gain)}</td><td class="r">${eur(y.flows)}</td></tr>`).join('')}
        </tbody></table>`}
      <details class="method"><summary>Méthode de calcul</summary>
        <p><strong>TWR (rendement pondéré par le temps)</strong> : mesure la performance des placements indépendamment du calendrier de tes versements. Entre deux relevés, le rendement est calculé par la méthode de Dietz modifiée (chaque flux pondéré par le temps passé investi), puis les périodes sont chaînées : (1+r₁)×(1+r₂)×… − 1. C’est la mesure qui sert à comparer des placements ou un gérant à un indice.</p>
        <p><strong>TRI / XIRR (rendement pondéré par les capitaux)</strong> : le taux annuel qui égalise la valeur de départ, chaque apport et retrait à sa date, et la valeur finale. Il mesure le rendement réellement obtenu par ton argent, timing des versements compris.</p>
        <p>Les relevés où une valeur a été recopiée malgré des versements sont fusionnés avec le relevé suivant, pour ne pas fausser le TWR. Une enveloppe qui s’ouvre ou se ferme dans une période n’y crée pas de rendement fictif. Au niveau global ou d’une classe, chaque ligne compte pour ta quote-part et sa répartition entre classes.</p>
      </details></section>`;
  },
  bind(root, ctx) {
    root.querySelector('#psel').onchange = e => { ctx.state.perfSel = e.target.value; ctx.render(); };
    root.querySelectorAll('[data-p]').forEach(b => b.onclick = () => { ctx.state.perfPeriod = b.dataset.p; ctx.render(); });
    const cv = root.querySelector('#pchart');
    if (cv) perfChart(cv, ctx.state._perf);
  },
};
