import { ENVELOPE_TYPES, ENV_TYPE, CLASSES, CLASS } from '../model.js';
import { esc, eur, num, dateFR, today, parseNum, modal, confirmBox, opt, toast } from '../ui.js';
import { envValueEUR, ownersLabel, typeName, allocLabel, visibleEnvs } from './common.js';
import { uid } from '../store.js';
import { loanBalance } from '../calc.js';

function table(ctx, envs, title) {
  if (!envs.length) return '';
  const t = today();
  return `<h3>${title}</h3><table class="t"><thead><tr><th>Enveloppe</th><th>Type</th><th>Propriétaires</th><th>Répartition</th><th class="r">Valeur</th><th>Suivi perf.</th></tr></thead><tbody>
    ${envs.map(e => {
      const lines = ctx.ix.linesByEnv.get(e.id) || [];
      return `<tr class="click" data-edit="${e.id}"><td><strong>${esc(e.name)}</strong><br><small class="muted">${esc(e.institution || '')}${e.currency !== 'EUR' ? ' · ' + e.currency : ''}${e.mode === 'detail' ? ` · ${lines.length} lignes` : ''}</small></td>
      <td>${esc(typeName(e.type))}</td><td>${ownersLabel(ctx, e)}</td>
      <td class="alloc">${lines.length === 1 ? allocLabel(lines[0].alloc) : `<span class="muted">par ligne</span>`}</td>
      <td class="r">${e.closed ? `<small>clôturée le ${dateFR(e.closed)}</small>` : eur(envValueEUR(ctx, e, t))}</td>
      <td>${e.perf ? (e.perfStart ? 'depuis ' + dateFR(e.perfStart) : 'oui') : '<span class="muted">non (liquidités)</span>'}</td></tr>`;
    }).join('')}</tbody></table>`;
}

export default {
  render(ctx) {
    const envs = visibleEnvs(ctx);
    const open = envs.filter(e => !e.closed), closed = envs.filter(e => e.closed);
    return `<section class="card">
      <div class="row between"><h2>Enveloppes</h2><button id="new">Nouvelle enveloppe</button></div>
      <p class="muted">Une enveloppe est un contenant (compte, PEA, assurance-vie, bien immobilier, crédit…). Elle contient une ligne (mode macro) ou plusieurs (mode détaillé). Chaque ligne est répartie entre classes d’actifs.</p>
      ${table(ctx, open, 'Ouvertes')}${table(ctx, closed, 'Clôturées (historique conservé)')}
    </section>`;
  },
  bind(root, ctx) {
    root.querySelector('#new').onclick = () => edit(ctx, null);
    root.querySelectorAll('[data-edit]').forEach(tr => tr.onclick = () => edit(ctx, tr.dataset.edit));
  },
};

function allocRows(alloc) {
  const entries = Object.entries(alloc || {}).filter(([, p]) => Number(p) > 0);
  if (!entries.length) entries.push(['actions', 100]);
  return entries.map(([c, p]) => `<div class="arow"><select data-a="cls">${CLASSES.map(x => opt(x.id, x.name, c)).join('')}</select>
    <input class="num sm" data-a="pct" value="${num(p)}"> % <button type="button" class="icon" data-a="rm" title="Retirer">✕</button></div>`).join('');
}

function lineBlock(l, i, detail) {
  return `<div class="lineb" data-line="${esc(l.id || '')}">
    ${detail ? `<div class="row wrap"><label class="grow">Nom de la ligne<input data-l="name" value="${esc(l.name || '')}"></label>
      <label>ISIN / ticker<input data-l="isin" value="${esc(l.isin || '')}"></label>
      <button type="button" class="icon danger" data-l="rm" title="Supprimer la ligne">🗑</button></div>` : ''}
    <div class="alloc-ed"><span class="muted">Répartition par classe d’actifs</span>${allocRows(l.alloc)}
      <button type="button" class="ghost small" data-a="add">+ classe</button></div></div>`;
}

function edit(ctx, id) {
  const d = ctx.data;
  const e = id ? structuredClone(d.envelopes.find(x => x.id === id)) : {
    id: null, name: '', type: 'cto', institution: '', currency: 'EUR', owners: [{ person: ctx.who === 'foyer' ? 'moi' : ctx.who, share: 100 }],
    opened: today(), closed: null, perf: true, perfStart: today(), mode: 'macro', liquidation: { exitFeePct: 0, costBasis: null }, notes: '',
  };
  let lines = id ? structuredClone(d.lines.filter(l => l.envelope === id)) : [{ id: null, name: '', alloc: { ...ENV_TYPE.cto.alloc } }];
  const persons = d.persons;
  const share = pid => e.owners.find(o => o.person === pid)?.share;
  const html = `<form id="envf">
    <div class="row wrap">
      <label class="grow">Nom<input name="name" value="${esc(e.name)}" required></label>
      <label>Type<select name="type">${ENVELOPE_TYPES.map(t => opt(t.id, t.name, e.type)).join('')}</select></label>
      <label>Établissement<input name="institution" value="${esc(e.institution || '')}"></label>
      <label>Devise<input name="currency" value="${esc(e.currency)}" maxlength="3" class="sm"></label>
    </div>
    <fieldset><legend>Propriétaires</legend><div class="row wrap">
      ${persons.map(p => `<label class="inline"><input type="checkbox" name="own:${p.id}" ${share(p.id) != null ? 'checked' : ''}> ${esc(p.name)}
        <input class="num sm" name="share:${p.id}" value="${share(p.id) ?? ''}" placeholder="%"> %</label>`).join('')}
    </div><small class="muted">Deux propriétaires cochés : 50/50 par défaut, modifiable. Le total doit faire 100 %.</small></fieldset>
    <div class="row wrap">
      <label>Ouverture<input type="date" name="opened" value="${e.opened || ''}"></label>
      <label>Clôture<input type="date" name="closed" value="${e.closed || ''}"></label>
      <label>Mode<select name="mode">${opt('macro', 'Macro : une valeur pour l’enveloppe', e.mode)}${opt('detail', 'Détaillé : plusieurs lignes', e.mode)}</select></label>
    </div>
    <fieldset><legend>Performance</legend><div class="row wrap">
      <label class="inline"><input type="checkbox" name="perf" ${e.perf ? 'checked' : ''}> suivre le rendement</label>
      <label>à partir du<input type="date" name="perfStart" value="${e.perfStart || ''}"></label></div>
      <small class="muted">Sans suivi (comptes courants), toute variation est considérée comme de l’argent qui entre ou sort, avec un rendement nul. Avec suivi, saisis les apports et retraits pour que le calcul soit juste. Le rendement n’est calculé qu’à partir de la date de début du suivi.</small></fieldset>
    <fieldset class="credit" ${e.type === 'credit' ? '' : 'hidden'}><legend>Crédit amortissable (facultatif)</legend><div class="row wrap">
      <label>Capital emprunté<input class="num" name="lp" value="${num(e.loan?.principal)}"></label>
      <label>Taux annuel %<input class="num sm" name="lr" value="${num(e.loan?.ratePct, 3)}"></label>
      <label>Durée (mois)<input class="num sm" name="ln" value="${e.loan?.months ?? ''}"></label>
      <label>1re échéance<input type="date" name="ls" value="${e.loan?.start || ''}"></label></div>
      <small class="muted">Si renseigné, le capital restant dû est calculé automatiquement (${e.loan?.principal ? 'aujourd’hui : ' + eur(loanBalance(e.loan, today())) : 'tableau d’amortissement classique'}). Une valeur saisie dans un relevé reste prioritaire.</small></fieldset>
    <fieldset><legend>Valeur liquidative</legend><div class="row wrap">
      <label>Frais de sortie %<input class="num sm" name="fee" value="${num(e.liquidation?.exitFeePct)}"></label>
      <label>Prix de revient (total versé), si connu<input class="num" name="basis" value="${num(e.liquidation?.costBasis)}" placeholder="calculé si possible"></label>
      <label>Taux d’imposition forcé %<input class="num sm" name="tax" value="${num(e.liquidation?.taxRatePct)}" placeholder="auto"></label></div></fieldset>
    <fieldset><legend>Lignes</legend><div id="lines"></div><button type="button" class="ghost small" id="addLine" ${e.mode === 'detail' ? '' : 'hidden'}>+ ligne</button></fieldset>
    <label>Notes<textarea name="notes" rows="2">${esc(e.notes || '')}</textarea></label>
    <div class="actions">${id ? '<button type="button" class="danger ghost" id="delEnv">Supprimer</button>' : ''}<button type="submit">Enregistrer</button></div>
  </form>`;

  modal(id ? 'Modifier l’enveloppe' : 'Nouvelle enveloppe', html, (root, close) => {
    const f = root.querySelector('#envf');
    const linesEl = root.querySelector('#lines');
    const drawLines = () => {
      const detail = f.mode.value === 'detail';
      if (!detail && lines.length > 1) lines = lines.slice(0, 1);
      linesEl.innerHTML = lines.map((l, i) => lineBlock(l, i, detail)).join('');
      root.querySelector('#addLine').hidden = !detail;
    };
    const readLines = () => {
      lines = [...linesEl.querySelectorAll('.lineb')].map((el, i) => {
        const alloc = {};
        el.querySelectorAll('.arow').forEach(r => {
          const c = r.querySelector('[data-a=cls]').value, p = parseNum(r.querySelector('[data-a=pct]').value) || 0;
          if (p > 0) alloc[c] = (alloc[c] || 0) + p;
        });
        return { ...lines[i], name: el.querySelector('[data-l=name]')?.value ?? lines[i].name, isin: el.querySelector('[data-l=isin]')?.value ?? lines[i].isin, alloc };
      });
    };
    drawLines();
    linesEl.addEventListener('click', ev => {
      const a = ev.target.closest('[data-a],[data-l]');
      if (!a) return;
      readLines();
      const idx = [...linesEl.querySelectorAll('.lineb')].indexOf(a.closest('.lineb'));
      if (a.dataset.a === 'add') lines[idx].alloc = { ...lines[idx].alloc, [CLASSES.find(c => !(c.id in lines[idx].alloc))?.id || 'actions']: 0.0001 };
      if (a.dataset.a === 'rm') {
        const row = a.closest('.arow'); const c = row.querySelector('[data-a=cls]').value;
        const { [c]: _, ...rest } = lines[idx].alloc; lines[idx].alloc = rest;
      }
      if (a.dataset.l === 'rm') lines.splice(idx, 1);
      if (a.dataset.a || a.dataset.l === 'rm') drawLines();
    });
    root.querySelector('#addLine').onclick = () => { readLines(); lines.push({ id: null, name: 'Nouvelle ligne', alloc: { ...(ENV_TYPE[f.type.value]?.alloc || { actions: 100 }) } }); drawLines(); };
    f.mode.onchange = () => { readLines(); drawLines(); };
    f.type.onchange = () => {
      const t = ENV_TYPE[f.type.value];
      root.querySelector('.credit').hidden = f.type.value !== 'credit';
      f.perf.checked = t.perf;
      if (lines.length === 1) { lines[0].alloc = { ...t.alloc }; drawLines(); }
    };
    persons.forEach(p => {
      f[`own:${p.id}`].onchange = () => {
        const checked = persons.filter(x => f[`own:${x.id}`].checked);
        checked.forEach(x => { f[`share:${x.id}`].value = num(100 / checked.length); });
        persons.filter(x => !f[`own:${x.id}`].checked).forEach(x => { f[`share:${x.id}`].value = ''; });
      };
    });
    root.querySelector('#delEnv')?.addEventListener('click', async () => {
      if (!await confirmBox(`Supprimer « ${e.name} » avec tout son historique (valeurs et mouvements) ? Pour garder l’historique, renseigne plutôt une date de clôture.`)) return;
      close();
      await ctx.commit(d => {
        const lids = new Set(d.lines.filter(l => l.envelope === id).map(l => l.id));
        d.envelopes = d.envelopes.filter(x => x.id !== id);
        d.lines = d.lines.filter(l => !lids.has(l.id));
        d.flows = d.flows.filter(fl => !lids.has(fl.line));
        for (const s of d.snapshots) for (const k of Object.keys(s.values)) if (lids.has(k)) delete s.values[k];
      }, 'Enveloppe supprimée');
    });
    f.onsubmit = async ev => {
      ev.preventDefault();
      readLines();
      const owners = persons.filter(p => f[`own:${p.id}`].checked).map(p => ({ person: p.id, share: parseNum(f[`share:${p.id}`].value) || 0 }));
      const tot = owners.reduce((s, o) => s + o.share, 0);
      if (!owners.length || Math.abs(tot - 100) > 0.01) { toast('Les quotes-parts doivent totaliser 100 %.', 'err'); return; }
      for (const l of lines) {
        const s = Object.values(l.alloc).reduce((a, b) => a + b, 0);
        if (Math.abs(s - 100) > 0.5) { toast(`Répartition de « ${l.name || f.name.value} » : ${num(s)} % au lieu de 100 %.`, 'err'); return; }
      }
      if (!lines.length) { toast('Il faut au moins une ligne.', 'err'); return; }
      const eid = e.id || uid('e');
      const out = {
        ...e, id: eid, name: f.name.value.trim(), type: f.type.value, institution: f.institution.value.trim(),
        currency: (f.currency.value.trim() || 'EUR').toUpperCase(), owners, opened: f.opened.value || null, closed: f.closed.value || null,
        mode: f.mode.value, perf: f.perf.checked, perfStart: f.perf.checked ? (f.perfStart.value || f.opened.value || today()) : null,
        liquidation: { exitFeePct: parseNum(f.fee.value) || 0, costBasis: parseNum(f.basis.value), taxRatePct: parseNum(f.tax.value) },
        notes: f.notes.value,
      };
      if (out.type === 'credit' && parseNum(f.lp.value)) out.loan = { principal: parseNum(f.lp.value), ratePct: parseNum(f.lr.value) || 0, months: parseNum(f.ln.value), start: f.ls.value };
      else delete out.loan;
      close();
      await ctx.commit(d => {
        const i = d.envelopes.findIndex(x => x.id === eid);
        if (i >= 0) d.envelopes[i] = out; else d.envelopes.push(out);
        const keep = new Set();
        lines.forEach((l, k) => {
          const lid = l.id || `${eid}:${k === 0 && !d.lines.some(x => x.id === `${eid}:main`) ? 'main' : uid('l')}`;
          keep.add(lid);
          const nl = { id: lid, envelope: eid, name: out.mode === 'detail' ? (l.name || `Ligne ${k + 1}`) : out.name, isin: l.isin || null,
            alloc: Object.fromEntries(Object.entries(l.alloc).map(([c, p]) => [c, Math.round(p * 100) / 100])) };
          const j = d.lines.findIndex(x => x.id === lid);
          if (j >= 0) d.lines[j] = nl; else d.lines.push(nl);
        });
        const removed = new Set(d.lines.filter(l => l.envelope === eid && !keep.has(l.id)).map(l => l.id));
        d.lines = d.lines.filter(l => !removed.has(l.id));
        d.flows = d.flows.filter(fl => !removed.has(fl.line));
        for (const s of d.snapshots) for (const k of Object.keys(s.values)) if (removed.has(k)) delete s.values[k];
      }, 'Enveloppe enregistrée');
    };
  }, { wide: true });
}
