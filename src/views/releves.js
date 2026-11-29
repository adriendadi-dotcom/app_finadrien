import { balanceAt, addMonths, daysBetween, fromTime, toTime } from '../calc.js';
import { esc, eur, num, dateFR, today, parseNum, confirmBox, toast } from '../ui.js';
import { isOpenAt, lastActual, typeName } from './common.js';
import { uid } from '../store.js';
import { ENVELOPE_TYPES } from '../model.js';
const TYPE_ORDER = Object.fromEntries(ENVELOPE_TYPES.map((t, i) => [t.id, i]));

function defaultDate(ctx) {
  const t = today();
  const first = t.slice(0, 7) + '-01';
  const day = String(ctx.data.settings.snapshotDay || 1).padStart(2, '0');
  const target = first.slice(0, 8) + day;
  return ctx.ix.snaps.some(s => s.date === target) ? t : (target <= t ? target : addMonths(first, -1).slice(0, 8) + day);
}

function list(ctx) {
  const snaps = [...ctx.ix.snaps].reverse();
  return `<section class="card">
    <div class="row between"><h2>Relevés (${snaps.length})</h2><a class="button" href="#/releves/nouveau">Nouveau relevé</a></div>
    <p class="muted">Un relevé = la photo de tes enveloppes à une date. Fais-le quand tu veux, idéalement le ${ctx.data.settings.snapshotDay || 1}er du mois pour comparer à dépenses mensuelles égales. Une enveloppe non saisie garde sa dernière valeur.</p>
    <table class="t"><thead><tr><th>Date</th><th class="r">Patrimoine net</th><th class="r">Valeurs saisies</th><th>Commentaire</th><th></th></tr></thead><tbody>
    ${snaps.map(s => `<tr><td>${dateFR(s.date)}</td><td class="r">${eur(balanceAt(ctx.ix, s.date, ctx.who).net)}</td>
      <td class="r">${Object.keys(s.values).length}</td><td class="cm">${esc(s.comment)}</td>
      <td class="r nowrap"><a class="button small ghost" href="#/releves/${s.id}">Modifier</a></td></tr>`).join('')}
    </tbody></table></section>`;
}

function editor(ctx, id) {
  const isNew = id === 'nouveau';
  const s = isNew ? { id: null, date: defaultDate(ctx), comment: '', values: {} } : ctx.data.snapshots.find(x => x.id === id);
  if (!s) return `<p>Relevé introuvable.</p>`;
  const date = ctx.state.editDate && ctx.state.editFor === id ? ctx.state.editDate : s.date;
  const showAll = !!ctx.state.showClosed;
  const envs = ctx.data.envelopes.filter(e => showAll || isOpenAt(e, date) || Object.keys(s.values).some(k => k.startsWith(e.id + ':')))
    .sort((a, b) => (a.closed ? 1 : 0) - (b.closed ? 1 : 0) || (TYPE_ORDER[a.type] ?? 99) - (TYPE_ORDER[b.type] ?? 99) || a.name.localeCompare(b.name));
  const prevSnap = [...ctx.ix.snaps].reverse().find(x => x.date < date);
  const rows = envs.map(e => {
    const lines = ctx.ix.linesByEnv.get(e.id) || [];
    const flow = ctx.data.flows.find(f => f.snapshot === s.id && f.envelopeFlow === e.id);
    return `<tbody class="env" data-env="${e.id}">
      <tr class="envh"><th colspan="5">${esc(e.name)} <small class="muted">${esc(typeName(e.type))} · ${e.currency}${e.closed ? ' · clôturée' : ''}</small></th></tr>
      ${lines.map(l => {
        const prev = lastActual(ctx, l.id, date);
        const cur = s.values[l.id];
        return `<tr><td class="ind">${lines.length > 1 ? esc(l.name) : '<span class="muted">Valeur</span>'}</td>
          <td class="r muted">${prev ? `${num(prev.v)} ${e.currency}<br><small>${dateFR(prev.date)}</small>` : '—'}</td>
          <td><input class="num" inputmode="decimal" name="v:${l.id}" value="${cur ? num(cur.v) : ''}" placeholder="${prev ? 'inchangé' : ''}" autocomplete="off"></td>
          <td>${e.mode === 'detail' ? `<input class="num sm" inputmode="decimal" name="q:${l.id}" value="${cur?.q != null ? num(cur.q, 6) : ''}" placeholder="quantité">` : ''}</td>
          <td>${e.perf && e.mode !== 'detail' && l === lines[0] ? `<input class="num sm" inputmode="decimal" name="f:${e.id}" value="${flow ? num(flow.amount * (flow.type === 'retrait' ? -1 : 1)) : ''}" placeholder="apport net" title="Apport net (versements − retraits) depuis le relevé précédent. Négatif = retrait.">` : ''}</td></tr>`;
      }).join('')}
    </tbody>`;
  }).join('');
  return `<section class="card">
    <div class="row between"><h2>${isNew ? 'Nouveau relevé' : 'Relevé du ' + dateFR(s.date)}</h2><a href="#/releves" class="button ghost small">← Retour</a></div>
    <form id="snap">
      <div class="row wrap">
        <label>Date du relevé <input type="date" name="date" value="${date}" required></label>
        <label class="grow">Commentaire (explique une hausse ou une baisse : don, baisse de salaire…)<input name="comment" value="${esc(s.comment)}"></label>
      </div>
      <p class="muted">Laisse vide une valeur inchangée ou inconnue : la dernière valeur sera reportée et la courbe lissée. Tu peux saisir un calcul (ex. 981434+1607). « Apport net » : sommes versées moins retirées depuis le relevé précédent${prevSnap ? ` (${dateFR(prevSnap.date)})` : ''}, pour un rendement juste.</p>
      <label class="inline"><input type="checkbox" id="showClosed" ${showAll ? 'checked' : ''}> afficher les enveloppes clôturées ou pas encore ouvertes</label>
      <table class="t entry"><thead><tr><th></th><th class="r">Dernière valeur</th><th>Nouvelle valeur</th><th></th><th>Apport net</th></tr></thead>${rows}</table>
      <div class="actions sticky">
        ${isNew ? '' : '<button type="button" class="danger ghost" id="del">Supprimer ce relevé</button>'}
        <button type="submit">Enregistrer le relevé</button>
      </div>
    </form></section>`;
}

export default {
  render(ctx, params) { return params[0] ? editor(ctx, params[0]) : list(ctx); },
  bind(root, ctx, params) {
    const id = params[0];
    if (!id) return;
    const form = root.querySelector('#snap');
    if (!form) return;
    form.date.onchange = () => { ctx.state.editDate = form.date.value; ctx.state.editFor = id; keepInputs(form, ctx); ctx.render(); };
    root.querySelector('#showClosed').onchange = e => { ctx.state.showClosed = e.target.checked; keepInputs(form, ctx); ctx.render(); };
    restoreInputs(form, ctx);
    root.querySelector('#del')?.addEventListener('click', async () => {
      if (!await confirmBox('Supprimer ce relevé et les apports saisis avec lui ?')) return;
      await ctx.commit(d => {
        d.snapshots = d.snapshots.filter(s => s.id !== id);
        d.flows = d.flows.filter(f => f.snapshot !== id);
      }, 'Relevé supprimé');
      ctx.go('releves');
    });
    form.onsubmit = async ev => {
      ev.preventDefault();
      const date = form.date.value;
      if (!date) return;
      const clash = ctx.data.snapshots.find(s => s.date === date && s.id !== (id === 'nouveau' ? null : id));
      if (clash) { toast('Un relevé existe déjà à cette date : modifie-le plutôt.', 'err'); return; }
      const values = {};
      const flows = [];
      for (const el of form.querySelectorAll('input[name^="v:"]')) {
        const lid = el.name.slice(2);
        const v = parseNum(el.value);
        if (el.value.trim() !== '' && v == null) { toast(`Valeur illisible : « ${el.value} »`, 'err'); el.focus(); return; }
        if (v == null) continue;
        const q = form.querySelector(`[name="q:${CSS.escape(lid)}"]`);
        values[lid] = { v: Math.round(v * 100) / 100, ...(q && parseNum(q.value) != null ? { q: parseNum(q.value) } : {}) };
      }
      const prev = [...ctx.ix.snaps].reverse().find(x => x.date < date);
      const mid = prev ? fromTime((toTime(prev.date) + toTime(date)) / 2) : date;
      for (const el of form.querySelectorAll('input[name^="f:"]')) {
        const eid = el.name.slice(2);
        const v = parseNum(el.value);
        if (!v) continue;
        flows.push({ eid, v });
      }
      const sid = id === 'nouveau' ? uid('s') : id;
      await ctx.commit(d => {
        let s = d.snapshots.find(x => x.id === sid);
        if (!s) { s = { id: sid, date, comment: '', values: {} }; d.snapshots.push(s); }
        s.date = date; s.comment = form.comment.value.trim(); s.values = values;
        d.flows = d.flows.filter(f => f.snapshot !== sid);
        for (const { eid, v } of flows) {
          const line = d.lines.find(l => l.envelope === eid);
          d.flows.push({ id: uid('f'), date: mid, line: line.id, type: v >= 0 ? 'apport' : 'retrait', amount: Math.abs(v),
            note: 'Apport net saisi avec le relevé (daté au milieu de la période)', estimated: true, snapshot: sid, envelopeFlow: eid });
        }
      }, 'Relevé enregistré');
      ctx.state.editDate = null; ctx.state.inputs = null;
      ctx.go('releves');
    };
  },
};

function keepInputs(form, ctx) {
  ctx.state.inputs = Object.fromEntries([...form.querySelectorAll('input[name]')].filter(i => i.type !== 'date').map(i => [i.name, i.value]));
}
function restoreInputs(form, ctx) {
  if (!ctx.state.inputs) return;
  for (const [k, v] of Object.entries(ctx.state.inputs)) { const el = form.querySelector(`[name="${CSS.escape(k)}"]`); if (el && v) el.value = v; }
  ctx.state.inputs = null;
}
