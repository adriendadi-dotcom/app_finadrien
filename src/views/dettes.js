import { debtOutstanding } from '../calc.js';
import { esc, eur, num, dateFR, today, parseNum, modal, confirmBox, opt, toast } from '../ui.js';
import { uid } from '../store.js';

export default {
  render(ctx) {
    const t = today();
    const list = (ctx.data.debts || []).filter(d => ctx.who === 'foyer' || d.owner === ctx.who)
      .map(d => ({ d, o: debtOutstanding(d, t) })).sort((a, b) => (b.o > 0) - (a.o > 0) || b.d.date.localeCompare(a.d.date));
    const cre = list.filter(x => x.d.direction !== 'dette').reduce((s, x) => s + x.o, 0);
    const det = list.filter(x => x.d.direction === 'dette').reduce((s, x) => s + x.o, 0);
    const showClosed = !!ctx.state.debtsClosed;
    const rows = list.filter(x => showClosed || x.o > 0.005);
    return `<section class="grid4">
        <div class="card kpi"><span>On me doit</span><strong class="pos">${eur(cre, 2)}</strong></div>
        <div class="card kpi"><span>Je dois</span><strong class="neg">${eur(det, 2)}</strong></div>
        <div class="card kpi"><span>Solde</span><strong>${eur(cre - det, 2)}</strong></div></section>
      <section class="card"><div class="row between"><h2>Dettes & créances personnelles</h2><button id="add">Ajouter</button></div>
      <p class="muted">Avances, notes de frais à rembourser, cautions, prêts entre proches… Le solde restant entre dans le patrimoine net. Les crédits bancaires se gèrent comme des enveloppes de type « Crédit ».</p>
      <label class="inline"><input type="checkbox" id="sc" ${showClosed ? 'checked' : ''}> afficher les opérations soldées (${list.length - list.filter(x => x.o > 0.005).length})</label>
      <table class="t"><thead><tr><th>Date</th><th>Sens</th><th>Tiers</th><th>Description</th><th>Échéance</th><th class="r">Montant</th><th class="r">Reste dû</th></tr></thead><tbody>
      ${rows.map(({ d, o }) => `<tr class="click ${o > 0.005 ? '' : 'muted'}" data-edit="${d.id}"><td>${dateFR(d.date)}</td><td>${d.direction === 'dette' ? 'Je dois' : 'On me doit'}</td>
        <td>${esc(d.counterparty)}</td><td class="cm">${esc(d.description)}</td><td>${dateFR(d.due)}</td><td class="r">${eur(d.amount, 2)}</td><td class="r">${eur(o, 2)}</td></tr>`).join('')}
      </tbody></table></section>`;
  },
  bind(root, ctx) {
    root.querySelector('#sc').onchange = e => { ctx.state.debtsClosed = e.target.checked; ctx.render(); };
    root.querySelector('#add').onclick = () => edit(ctx, null);
    root.querySelectorAll('[data-edit]').forEach(tr => tr.onclick = () => edit(ctx, tr.dataset.edit));
  },
};

function edit(ctx, id) {
  const d = id ? structuredClone(ctx.data.debts.find(x => x.id === id)) :
    { direction: 'creance', counterparty: '', description: '', date: today(), due: null, amount: '', owner: ctx.who === 'foyer' ? 'moi' : ctx.who, repayments: [] };
  const repRows = () => d.repayments.map((r, i) => `<div class="arow"><input type="date" data-r="date" value="${r.date}"><input class="num" data-r="amount" value="${num(r.amount)}"> €<button type="button" class="icon" data-rm="${i}">✕</button></div>`).join('');
  modal(id ? 'Modifier' : 'Nouvelle dette ou créance', `<form id="df">
    <div class="row wrap"><label>Sens<select name="direction">${opt('creance', 'On me doit (créance)', d.direction)}${opt('dette', 'Je dois (dette)', d.direction)}</select></label>
      <label>Concerne<select name="owner">${ctx.data.persons.map(p => opt(p.id, p.name, d.owner)).join('')}</select></label>
      <label class="grow">Tiers<input name="counterparty" value="${esc(d.counterparty)}" required></label></div>
    <label>Description<input name="description" value="${esc(d.description)}"></label>
    <div class="row wrap"><label>Date<input type="date" name="date" value="${d.date}" required></label>
      <label>Échéance prévue<input type="date" name="due" value="${d.due || ''}"></label>
      <label>Montant<input class="num" name="amount" value="${num(d.amount)}" required></label></div>
    <fieldset><legend>Remboursements</legend><div id="reps">${repRows()}</div>
      <button type="button" class="ghost small" id="addRep">+ remboursement</button> <button type="button" class="ghost small" id="full">Soldé aujourd’hui</button></fieldset>
    <div class="actions">${id ? '<button type="button" class="danger ghost" id="del">Supprimer</button>' : ''}<button type="submit">Enregistrer</button></div></form>`,
  (root, close) => {
    const f = root.querySelector('#df'), reps = root.querySelector('#reps');
    const read = () => { d.repayments = [...reps.querySelectorAll('.arow')].map(r => ({ date: r.querySelector('[data-r=date]').value, amount: parseNum(r.querySelector('[data-r=amount]').value) || 0 })); };
    reps.onclick = e => { const b = e.target.closest('[data-rm]'); if (!b) return; read(); d.repayments.splice(+b.dataset.rm, 1); reps.innerHTML = repRows(); };
    root.querySelector('#addRep').onclick = () => { read(); d.repayments.push({ date: today(), amount: 0 }); reps.innerHTML = repRows(); };
    root.querySelector('#full').onclick = () => { read(); const amt = parseNum(f.amount.value) || 0; const left = amt - d.repayments.reduce((s, r) => s + r.amount, 0); if (left > 0) d.repayments.push({ date: today(), amount: Math.round(left * 100) / 100 }); reps.innerHTML = repRows(); };
    root.querySelector('#del')?.addEventListener('click', async () => {
      if (!await confirmBox('Supprimer cette ligne ?')) return;
      close(); await ctx.commit(x => { x.debts = x.debts.filter(y => y.id !== id); }, 'Supprimé');
    });
    f.onsubmit = async e => {
      e.preventDefault(); read();
      const amount = parseNum(f.amount.value);
      if (amount == null) { toast('Montant illisible', 'err'); return; }
      const out = { ...d, id: id || uid('d'), direction: f.direction.value, owner: f.owner.value, counterparty: f.counterparty.value.trim(),
        description: f.description.value, date: f.date.value, due: f.due.value || null, amount: Math.abs(amount), repayments: d.repayments.filter(r => r.amount) };
      close();
      await ctx.commit(x => { const i = x.debts.findIndex(y => y.id === out.id); if (i >= 0) x.debts[i] = out; else x.debts.push(out); }, 'Enregistré');
    };
  });
}
