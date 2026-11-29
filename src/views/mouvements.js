import { FLOW_TYPES, FLOW_TYPE } from '../model.js';
import { esc, eur, num, dateFR, today, parseNum, modal, confirmBox, opt, toast } from '../ui.js';
import { uid, readFile } from '../store.js';
import { visibleEnvs } from './common.js';

const TEMPLATE_FLOWS = 'date;enveloppe;ligne;type;montant;devise;note\n2026-01-15;Degiro;;apport;1000;EUR;Virement mensuel\n2026-02-03;PEA Fortuneo;FR0011550185;achat;500;EUR;\n';
const TEMPLATE_VALUES = 'date;enveloppe;ligne;valeur;quantite\n2026-02-01;PEA Fortuneo;FR0011550185;5230,50;210\n';

function download(name, text) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
  a.download = name; a.click();
}

function parseCSV(text) {
  const rows = text.replace(/^﻿/, '').split(/\r?\n/).filter(r => r.trim());
  const sep = (rows[0].match(/;/g) || []).length >= (rows[0].match(/,/g) || []).length ? ';' : ',';
  const split = r => { const out = []; let cur = '', q = false;
    for (const ch of r) { if (ch === '"') q = !q; else if (ch === sep && !q) { out.push(cur); cur = ''; } else cur += ch; }
    out.push(cur); return out.map(s => s.trim()); };
  const head = split(rows[0]).map(h => h.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''));
  return rows.slice(1).map(r => Object.fromEntries(split(r).map((v, i) => [head[i], v])));
}
function normDate(s) {
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})/);
  return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : null;
}

function resolveLine(ctx, envName, lineName) {
  const e = ctx.data.envelopes.find(x => x.id === envName || x.name.toLowerCase() === String(envName).toLowerCase());
  if (!e) return { err: `enveloppe inconnue « ${envName} »` };
  const lines = ctx.data.lines.filter(l => l.envelope === e.id);
  if (!lineName) return { e, l: lines[0] };
  const l = lines.find(l => l.id === lineName || (l.isin && l.isin.toLowerCase() === lineName.toLowerCase()) || l.name.toLowerCase() === lineName.toLowerCase());
  return l ? { e, l } : { e, newLine: lineName };
}

export default {
  render(ctx) {
    const envs = visibleEnvs(ctx);
    const envIds = new Set(envs.map(e => e.id));
    const filter = ctx.state.flowEnv || '';
    const flows = ctx.data.flows.filter(f => { const l = ctx.ix.line.get(f.line); return l && envIds.has(l.envelope) && (!filter || l.envelope === filter); })
      .sort((a, b) => b.date.localeCompare(a.date));
    return `<section class="card">
      <div class="row between"><h2>Mouvements</h2><div class="row"><button id="add">Ajouter</button>
        <label class="button ghost">Importer des mouvements (CSV)<input type="file" accept=".csv,text/csv" id="impF" hidden></label>
        <label class="button ghost">Importer des valeurs détaillées (CSV)<input type="file" accept=".csv,text/csv" id="impV" hidden></label></div></div>
      <p class="muted">Apports, retraits, achats, ventes et revenus versés hors de l’enveloppe : ils servent au calcul du rendement. Modèles CSV : <a href="#" id="tplF">mouvements</a> · <a href="#" id="tplV">valeurs par ligne</a> (séparateur « ; », dates AAAA-MM-JJ ou JJ/MM/AAAA). Une ligne inconnue (nom ou ISIN) est créée automatiquement dans l’enveloppe, qui passe en mode détaillé.</p>
      <label>Enveloppe <select id="fenv"><option value="">Toutes</option>${envs.map(e => opt(e.id, e.name, filter)).join('')}</select></label>
      <table class="t"><thead><tr><th>Date</th><th>Enveloppe / ligne</th><th>Type</th><th class="r">Montant</th><th>Note</th></tr></thead><tbody>
      ${flows.map(f => { const l = ctx.ix.line.get(f.line), e = ctx.ix.env.get(l.envelope);
        return `<tr class="click" data-edit="${f.id}"><td>${dateFR(f.date)}</td><td>${esc(e.name)}${e.mode === 'detail' ? ' / ' + esc(l.name) : ''}</td>
        <td>${esc(FLOW_TYPE[f.type]?.name.split(' (')[0] || f.type)}${f.estimated ? ' <span class="tag">estimé</span>' : ''}</td>
        <td class="r">${eur(f.amount, 2)}${f.currency && f.currency !== e.currency ? ' ' + f.currency : ''}</td><td class="cm">${esc(f.note || '')}</td></tr>`; }).join('')}
      </tbody></table>${flows.length ? '' : '<p class="muted">Aucun mouvement.</p>'}</section>`;
  },
  bind(root, ctx) {
    root.querySelector('#fenv').onchange = e => { ctx.state.flowEnv = e.target.value; ctx.render(); };
    root.querySelector('#add').onclick = () => edit(ctx, null);
    root.querySelectorAll('[data-edit]').forEach(tr => tr.onclick = () => edit(ctx, tr.dataset.edit));
    root.querySelector('#tplF').onclick = e => { e.preventDefault(); download('modele-mouvements.csv', TEMPLATE_FLOWS); };
    root.querySelector('#tplV').onclick = e => { e.preventDefault(); download('modele-valeurs.csv', TEMPLATE_VALUES); };
    root.querySelector('#impF').onchange = async e => importFlows(ctx, parseCSV(await readFile(e.target.files[0])));
    root.querySelector('#impV').onchange = async e => importValues(ctx, parseCSV(await readFile(e.target.files[0])));
  },
};

function ensureLine(d, r) {
  if (r.l) return r.l.id;
  const env = d.envelopes.find(x => x.id === r.e.id);
  env.mode = 'detail';
  const base = d.lines.find(l => l.envelope === env.id);
  const id = `${env.id}:${uid('l')}`;
  const isIsin = /^[A-Z]{2}[A-Z0-9]{9}\d$/.test(r.newLine);
  d.lines.push({ id, envelope: env.id, name: r.newLine, isin: isIsin ? r.newLine : null, alloc: { ...(base?.alloc || { actions: 100 }) } });
  r.l = { id };
  return id;
}

async function importFlows(ctx, rows) {
  const errors = [], ok = [];
  rows.forEach((r, i) => {
    const date = normDate(r.date || ''), amount = parseNum(r.montant), type = (r.type || 'apport').toLowerCase();
    const res = resolveLine(ctx, r.enveloppe, r.ligne);
    if (!date || amount == null || res.err || !FLOW_TYPE[type]) { errors.push(`ligne ${i + 2} : ${res.err || 'date, montant ou type invalide'}`); return; }
    ok.push({ date, amount, type, res, currency: r.devise || null, note: r.note || '' });
  });
  if (!ok.length) { alert('Aucun mouvement importé.\n' + errors.join('\n')); return; }
  await ctx.commit(d => {
    for (const o of ok) d.flows.push({ id: uid('f'), date: o.date, line: ensureLine(d, o.res), type: o.type, amount: Math.abs(o.amount), currency: o.currency, note: o.note });
  }, `${ok.length} mouvement(s) importé(s)`);
  if (errors.length) alert(`${errors.length} ligne(s) ignorée(s) :\n` + errors.join('\n'));
}

async function importValues(ctx, rows) {
  const errors = [], ok = [];
  rows.forEach((r, i) => {
    const date = normDate(r.date || ''), v = parseNum(r.valeur), q = parseNum(r.quantite);
    const res = resolveLine(ctx, r.enveloppe, r.ligne);
    if (!date || v == null || res.err) { errors.push(`ligne ${i + 2} : ${res.err || 'date ou valeur invalide'}`); return; }
    ok.push({ date, v, q, res });
  });
  if (!ok.length) { alert('Aucune valeur importée.\n' + errors.join('\n')); return; }
  await ctx.commit(d => {
    for (const o of ok) {
      const lid = ensureLine(d, o.res);
      let s = d.snapshots.find(x => x.date === o.date);
      if (!s) { s = { id: uid('s'), date: o.date, comment: 'Import CSV', values: {} }; d.snapshots.push(s); }
      s.values[lid] = { v: o.v, ...(o.q != null ? { q: o.q } : {}) };
      // une enveloppe détaillée ne doit pas garder de valeur sur sa ligne principale vide
    }
  }, `${ok.length} valeur(s) importée(s)`);
  if (errors.length) alert(`${errors.length} ligne(s) ignorée(s) :\n` + errors.join('\n'));
}

function edit(ctx, id) {
  const f = id ? { ...ctx.data.flows.find(x => x.id === id) } : { date: today(), line: ctx.data.lines[0]?.id, type: 'apport', amount: '', note: '' };
  const envs = visibleEnvs(ctx);
  const lineOpts = envs.flatMap(e => (ctx.ix.linesByEnv.get(e.id) || []).map(l => opt(l.id, e.mode === 'detail' ? `${e.name} / ${l.name}` : e.name, f.line))).join('');
  modal(id ? 'Modifier le mouvement' : 'Nouveau mouvement', `<form id="ff">
    <div class="row wrap"><label>Date<input type="date" name="date" value="${f.date}" required></label>
    <label class="grow">Enveloppe / ligne<select name="line">${lineOpts}</select></label></div>
    <div class="row wrap"><label class="grow">Type<select name="type">${FLOW_TYPES.map(t => opt(t.id, t.name, f.type)).join('')}</select></label>
    <label>Montant<input class="num" name="amount" value="${num(f.amount)}" required></label>
    <label>Devise<input class="sm" name="currency" value="${esc(f.currency || '')}" placeholder="celle de l’enveloppe" maxlength="3"></label></div>
    <label>Note<input name="note" value="${esc(f.note || '')}"></label>
    ${f.estimated ? '<p class="muted">Mouvement estimé (import Excel ou apport net saisi avec un relevé). L’enregistrer le marque comme confirmé.</p>' : ''}
    <div class="actions">${id ? '<button type="button" class="danger ghost" id="del">Supprimer</button>' : ''}<button type="submit">Enregistrer</button></div></form>`,
  (root, close) => {
    const form = root.querySelector('#ff');
    root.querySelector('#del')?.addEventListener('click', async () => {
      if (!await confirmBox('Supprimer ce mouvement ?')) return;
      close(); await ctx.commit(d => { d.flows = d.flows.filter(x => x.id !== id); }, 'Mouvement supprimé');
    });
    form.onsubmit = async ev => {
      ev.preventDefault();
      const amount = parseNum(form.amount.value);
      if (amount == null) { toast('Montant illisible', 'err'); return; }
      const out = { ...f, id: id || uid('f'), date: form.date.value, line: form.line.value, type: form.type.value, amount: Math.abs(amount),
        currency: form.currency.value.trim().toUpperCase() || null, note: form.note.value, estimated: false };
      delete out.snapshot; delete out.envelopeFlow;
      close();
      await ctx.commit(d => { const i = d.flows.findIndex(x => x.id === out.id); if (i >= 0) d.flows[i] = out; else d.flows.push(out); }, 'Mouvement enregistré');
    };
  });
}
