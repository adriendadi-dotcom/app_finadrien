import { liquidation, ownership } from '../calc.js';
import { esc, eur, dateFR, today } from '../ui.js';
import { visibleEnvs, typeName } from './common.js';

export default {
  render(ctx) {
    const t = today();
    const tax = ctx.data.settings.tax;
    const rows = visibleEnvs(ctx).filter(e => !e.closed && e.type !== 'credit')
      .map(e => ({ ...liquidation(ctx.ix, e, t, tax), w: ownership(e, ctx.who) })).filter(r => Math.abs(r.value) > 0.5);
    const sum = k => rows.reduce((s, r) => s + (r[k] ?? 0) * r.w, 0);
    const unknown = rows.filter(r => r.net == null);
    return `<section class="card"><h2>Valeur liquidative</h2>
      <p class="muted">Ce que tu récupérerais en vendant ou en rachetant tout aujourd’hui : valeur moins frais de sortie, moins l’impôt estimé sur la plus-value. Barème au ${dateFR(tax.asOf)} (paramétrable). Estimation indicative : abattements de durée sur l’immobilier, option pour le barème de l’IR et fiscalité déjà prélevée sur les fonds euros ne sont pas modélisés.</p>
      <table class="t"><thead><tr><th>Enveloppe</th><th>Règle fiscale</th><th class="r">Valeur</th><th class="r">Prix de revient</th><th class="r">Plus-value</th><th class="r">Frais</th><th class="r">Impôt estimé</th><th class="r">Net récupérable</th></tr></thead><tbody>
      ${rows.map(r => `<tr><td>${esc(r.env.name)}<br><small class="muted">${esc(typeName(r.env.type))}${r.w !== 1 ? ` · ta part ${Math.round(r.w * 100)} %` : ''}</small></td>
        <td><small>${esc(r.rule.label)}</small></td><td class="r">${eur(r.value * r.w)}</td>
        <td class="r">${r.basis.value != null ? eur(r.basis.value * r.w) + `<br><small class="muted">${r.basis.source}</small>` : '<small class="muted">inconnu</small>'}</td>
        <td class="r">${r.gain != null ? eur(r.gain * r.w) : '—'}</td><td class="r">${r.fees ? eur(r.fees * r.w) : ''}</td>
        <td class="r">${r.tax != null ? eur(r.tax * r.w) : '—'}</td><td class="r"><strong>${r.net != null ? eur(r.net * r.w) : '—'}</strong></td></tr>`).join('')}
      <tr class="total"><td colspan="2">Total</td><td class="r">${eur(sum('value'))}</td><td></td><td></td><td class="r">${eur(sum('fees'))}</td><td class="r">${eur(sum('tax'))}</td><td class="r">${eur(rows.reduce((s, r) => s + (r.net ?? r.value - r.fees) * r.w, 0))}${unknown.length ? '*' : ''}</td></tr>
      </tbody></table>
      ${unknown.length ? `<p class="muted">* Sans impôt pour ${unknown.length} enveloppe(s) dont le prix de revient est inconnu (${unknown.map(r => esc(r.env.name)).join(', ')}). Renseigne le total versé dans la fiche de l’enveloppe pour les inclure.</p>` : ''}
    </section>`;
  },
};
