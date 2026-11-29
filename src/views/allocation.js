import { allocation, balanceAt } from '../calc.js';
import { CLASSES, CLASS } from '../model.js';
import { allocChart } from '../charts.js';
import { esc, eur, pct, num, today, parseNum } from '../ui.js';

const STATUS = { ok: '<span class="tag ok">dans la cible</span>', sur: '<span class="tag sur">surpondéré</span>', sous: '<span class="tag sous">sous-pondéré</span>', na: '' };

export default {
  render(ctx) {
    const a = allocation(ctx.ix, today(), ctx.who, ctx.data.targets);
    ctx.state._alloc = a;
    const view = ctx.state.allocView || 'classe';
    const b = a.balance;
    let other = '';
    if (view !== 'classe') {
      const key = view === 'enveloppe' ? (e => e.name) : (e => e.institution || '—');
      const m = {};
      for (const [eid, v] of Object.entries(b.byEnv)) {
        const e = ctx.ix.env.get(eid);
        const lines = ctx.ix.linesByEnv.get(eid) || [];
        const share = lines.length ? lines.reduce((s, l) => s + Object.entries(l.alloc || {}).filter(([c]) => CLASS[c]?.inAlloc).reduce((x, [, p]) => x + p, 0) / 100, 0) / lines.length : 0;
        if (v * share > 0.5) m[key(e)] = (m[key(e)] || 0) + v * share;
      }
      const rows = Object.entries(m).sort((x, y) => y[1] - x[1]);
      other = `<table class="t"><thead><tr><th>${view === 'enveloppe' ? 'Enveloppe' : 'Établissement'}</th><th class="r">Montant</th><th class="r">Part</th></tr></thead><tbody>
        ${rows.map(([k, v]) => `<tr><td>${esc(k)}</td><td class="r">${eur(v)}</td><td class="r">${pct(v / a.total)}</td></tr>`).join('')}</tbody></table>`;
    }
    return `<section class="card">
      <div class="row between wrap"><h2>Allocation réelle vs cible</h2>
        <div class="seg">${[['classe', 'Par classe'], ['enveloppe', 'Par enveloppe'], ['etab', 'Par établissement']].map(([k, l]) => `<button data-v="${k}" class="${view === k ? 'on' : ''}">${l}</button>`).join('')}</div></div>
      <p class="muted">Base : ${eur(a.total)} d’actifs, hors résidence principale, créances et dettes. Chaque ligne est ventilée selon sa répartition par classe (modifiable dans Enveloppes).</p>
      ${view === 'classe' ? `
      <div class="chart"><canvas id="ac"></canvas></div>
      <form id="tg"><table class="t"><thead><tr><th>Classe</th><th class="r">Réel</th><th class="r">Réel %</th><th class="r">Cible %</th><th class="r">Tolérance ±</th><th class="r">Écart</th><th class="r">Pour être à la cible</th><th></th></tr></thead><tbody>
      ${a.rows.map(r => `<tr><td><span class="dot" style="background:${r.cls.color}"></span>${esc(r.cls.name)}</td><td class="r">${eur(r.value)}</td><td class="r">${num(r.pct, 1)} %</td>
        <td class="r"><input class="num xs" name="t:${r.cls.id}" value="${r.target ? num(r.target) : ''}"></td>
        <td class="r"><input class="num xs" name="o:${r.cls.id}" value="${num(r.tol)}"></td>
        <td class="r">${r.target || r.value ? (r.gapPts >= 0 ? '+' : '') + num(r.gapPts, 1) + ' pt' : ''}</td>
        <td class="r">${r.target || r.value ? (r.gapEUR > 0 ? 'alléger ' : 'renforcer ') + eur(Math.abs(r.gapEUR)) : ''}</td><td>${STATUS[r.status]}</td></tr>`).join('')}
      <tr class="total"><td>Total</td><td class="r">${eur(a.total)}</td><td class="r">100 %</td><td class="r ${Math.abs(a.targetSum - 100) > 0.01 ? 'neg' : ''}">${num(a.targetSum, 1)} %</td><td colspan="4">${Math.abs(a.targetSum - 100) > 0.01 ? 'La cible ne fait pas 100 %.' : ''}</td></tr>
      </tbody></table><div class="actions"><button type="submit">Enregistrer la cible</button></div></form>` : other}
    </section>`;
  },
  bind(root, ctx) {
    root.querySelectorAll('[data-v]').forEach(b => b.onclick = () => { ctx.state.allocView = b.dataset.v; ctx.render(); });
    const cv = root.querySelector('#ac');
    if (cv) {
      const rows = ctx.state._alloc.rows.filter(r => r.value > 0.5 || r.target).map(r => ({ label: r.cls.name, pct: r.pct, target: r.target, color: r.cls.color }));
      cv.parentElement.style.height = Math.max(220, rows.length * 38) + 'px';
      allocChart(cv, rows);
    }
    const f = root.querySelector('#tg');
    if (f) f.onsubmit = async e => {
      e.preventDefault();
      const t = {};
      for (const c of CLASSES.filter(c => c.inAlloc)) {
        const p = parseNum(f[`t:${c.id}`].value), o = parseNum(f[`o:${c.id}`].value);
        if (p) t[c.id] = { pct: p, tol: o ?? 2.5 };
      }
      await ctx.commit(d => { d.targets = t; }, 'Allocation cible enregistrée');
    };
  },
};
