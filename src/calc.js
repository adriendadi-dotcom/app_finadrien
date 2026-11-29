// Calculs purs (aucune dépendance au DOM) : valorisation, séries, performance, allocation, fiscalité.
import { CLASS, CLASSES, FLOW_TYPE, DEFAULT_TAX } from './model.js';

const DAY = 86400000;
export const toTime = d => Date.parse(d + 'T00:00:00Z');
export const fromTime = t => new Date(t).toISOString().slice(0, 10);
export const daysBetween = (a, b) => (toTime(b) - toTime(a)) / DAY;
export const addMonths = (d, n) => {
  const [y, m] = d.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1 + n, 1));
  return fromTime(dt.getTime());
};
// Mois de rattachement d'un relevé : le 1er du mois le plus proche (le 28/07 compte pour le 01/08).
export const monthOf = d => {
  const [y, m, day] = d.split('-').map(Number);
  const first = `${y}-${String(m).padStart(2, '0')}-01`;
  return day >= 16 ? addMonths(first, 1) : first;
};

// ---------------------------------------------------------------- Index
export function index(data) {
  const env = new Map(data.envelopes.map(e => [e.id, e]));
  const line = new Map(data.lines.map(l => [l.id, l]));
  const linesByEnv = new Map();
  for (const l of data.lines) {
    if (!linesByEnv.has(l.envelope)) linesByEnv.set(l.envelope, []);
    linesByEnv.get(l.envelope).push(l);
  }
  const snaps = [...data.snapshots].sort((a, b) => a.date.localeCompare(b.date));
  const fx = {};
  for (const r of [...(data.fx || [])].sort((a, b) => a.date.localeCompare(b.date))) {
    (fx[r.currency] ||= []).push(r);
  }
  const flowsByLine = new Map();
  for (const f of [...data.flows].sort((a, b) => a.date.localeCompare(b.date))) {
    if (!flowsByLine.has(f.line)) flowsByLine.set(f.line, []);
    flowsByLine.get(f.line).push(f);
  }
  // Points réellement saisis par ligne
  const points = new Map();
  for (const s of snaps) {
    for (const [lid, v] of Object.entries(s.values || {})) {
      if (v == null || v.v == null || v.v === '') continue;
      if (!points.has(lid)) points.set(lid, []);
      points.get(lid).push({ date: s.date, v: Number(v.v), q: v.q });
    }
  }
  return { data, env, line, linesByEnv, snaps, fx, flowsByLine, points };
}

// Taux : unités de devise pour 1 €. Dernier taux connu à la date, sinon le premier disponible.
export function fxRate(ix, currency, date) {
  if (!currency || currency === 'EUR') return 1;
  const list = ix.fx[currency];
  if (!list || !list.length) return 1;
  let r = list[0].rate;
  for (const x of list) { if (x.date <= date) r = x.rate; else break; }
  return r || 1;
}
export const toEUR = (ix, amount, currency, date) => amount / fxRate(ix, currency, date);

// Part détenue par le filtre de personne ('foyer' = 100 % des enveloppes visibles).
export function ownership(env, who) {
  const owners = env.owners?.length ? env.owners : [{ person: 'moi', share: 100 }];
  if (who === 'foyer') return owners.reduce((s, o) => s + Number(o.share || 0), 0) / 100;
  const o = owners.find(o => o.person === who);
  return o ? Number(o.share || 0) / 100 : 0;
}

// ---------------------------------------------------------------- Crédit amortissable
export function loanBalance(loan, date) {
  if (!loan || !loan.principal || !loan.start || !loan.months) return null;
  const P = Number(loan.principal), n = Number(loan.months), r = Number(loan.ratePct || 0) / 100 / 12;
  if (date < loan.start) return P;
  const [y1, m1] = loan.start.split('-').map(Number), [y2, m2, d2] = date.split('-').map(Number);
  let k = (y2 - y1) * 12 + (m2 - m1) + 1; // échéances payées (échéance le jour de départ inclus)
  if (d2 < Number(loan.start.slice(8, 10))) k -= 1;
  k = Math.max(0, Math.min(n, k));
  if (r === 0) return Math.max(0, P - (P / n) * k);
  const M = P * r / (1 - Math.pow(1 + r, -n));
  return Math.max(0, P * Math.pow(1 + r, k) - M * (Math.pow(1 + r, k) - 1) / r);
}

// ---------------------------------------------------------------- Valeur d'une ligne à une date
// kind : 'actual' (saisie ce jour), 'carried' (dernière valeur reportée), 'interp' (lissée), 'computed' (crédit), 'none'
export function lineValue(ix, lineId, date, { interpolate = false } = {}) {
  const l = ix.line.get(lineId);
  const e = l && ix.env.get(l.envelope);
  if (!e) return { v: 0, kind: 'none' };
  if (e.opened && date < e.opened) return { v: 0, kind: 'none' };
  const pts = ix.points.get(lineId) || [];
  let prev = null, next = null;
  for (const p of pts) {
    if (p.date <= date) prev = p; else { next = p; break; }
  }
  if (prev && prev.date === date) return { v: prev.v, kind: 'actual' };
  if (e.closed && date >= e.closed) return { v: 0, kind: 'none' };
  if (e.type === 'credit' && e.loan?.principal) {
    const b = loanBalance(e.loan, date);
    if (b != null && (!prev || prev.date < e.loan.start)) return { v: -b, kind: 'computed' };
    if (b != null && prev) {
      // une saisie manuelle prime ; au-delà on applique l'amortissement à partir de la saisie
      const bp = loanBalance(e.loan, prev.date);
      return { v: prev.v + (bp - b), kind: 'computed' };
    }
  }
  if (!prev) return { v: 0, kind: 'none' };
  if (interpolate && next) {
    const t = daysBetween(prev.date, date) / daysBetween(prev.date, next.date);
    return { v: prev.v + (next.v - prev.v) * t, kind: 'interp' };
  }
  return { v: prev.v, kind: 'carried' };
}

export function lineValueEUR(ix, lineId, date, opts) {
  const r = lineValue(ix, lineId, date, opts);
  const e = ix.env.get(ix.line.get(lineId)?.envelope);
  return { ...r, v: e ? toEUR(ix, r.v, e.currency, date) : 0 };
}

// ---------------------------------------------------------------- Dettes & créances personnelles
export function debtOutstanding(d, date) {
  if (date < d.date) return 0;
  const repaid = (d.repayments || []).filter(r => r.date <= date).reduce((s, r) => s + Number(r.amount || 0), 0);
  return Math.max(0, Number(d.amount || 0) - repaid);
}
export function debtsBalance(data, date, who) {
  let creances = 0, dettes = 0;
  for (const d of data.debts || []) {
    if (who !== 'foyer' && d.owner !== who) continue;
    const o = debtOutstanding(d, date);
    if (d.direction === 'dette') dettes += o; else creances += o;
  }
  return { creances, dettes };
}

// ---------------------------------------------------------------- Bilan à une date
// Renvoie la répartition par classe (en €) et les totaux, pondérés par la part détenue.
export function balanceAt(ix, date, who = 'foyer', opts = {}) {
  const byClass = Object.fromEntries(CLASSES.map(c => [c.id, 0]));
  const byEnv = {};
  for (const l of ix.data.lines) {
    const e = ix.env.get(l.envelope);
    if (!e) continue;
    const w = ownership(e, who);
    if (!w) continue;
    const { v } = lineValueEUR(ix, l.id, date, opts);
    if (!v) continue;
    byEnv[e.id] = (byEnv[e.id] || 0) + v * w;
    const alloc = normAlloc(l.alloc);
    for (const [c, p] of Object.entries(alloc)) byClass[c] = (byClass[c] || 0) + v * w * p;
  }
  const db = debtsBalance(ix.data, date, who);
  byClass.creances += db.creances;
  byClass.passif_autre -= db.dettes;
  let actifs = 0, passif = 0, rp = 0, tangibles = 0;
  for (const c of CLASSES) {
    const v = byClass[c.id] || 0;
    if (c.kind === 'passif') passif += v; else actifs += v;
    if (c.id === 'immo_rp') rp += v;
    if (c.group === 'tangibles') tangibles += v;
  }
  return {
    date, byClass, byEnv,
    brut: actifs, passif, net: actifs + passif,
    financier: actifs - rp - tangibles - (byClass.creances || 0),
    debts: db,
  };
}

export function normAlloc(alloc) {
  const a = alloc && Object.keys(alloc).length ? alloc : { actions: 100 };
  const tot = Object.values(a).reduce((s, x) => s + Number(x || 0), 0) || 1;
  return Object.fromEntries(Object.entries(a).filter(([, p]) => Number(p) > 0).map(([c, p]) => [c, Number(p) / tot]));
}

// ---------------------------------------------------------------- Série mensuelle (graphique)
// Un point par 1er du mois. kind 'actual' si un relevé est rattaché au mois, sinon 'interp' (lissé).
export function monthlySeries(ix, who = 'foyer', groupBy = 'total') {
  if (!ix.snaps.length) return { months: [], points: [] };
  const snapByMonth = new Map();
  for (const s of ix.snaps) snapByMonth.set(monthOf(s.date), s); // le plus récent du mois l'emporte
  const first = monthOf(ix.snaps[0].date), last = monthOf(ix.snaps[ix.snaps.length - 1].date);
  const months = [];
  for (let m = first; m <= last; m = addMonths(m, 1)) months.push(m);
  const points = months.map(m => {
    const s = snapByMonth.get(m);
    const date = s ? s.date : m;
    const b = balanceAt(ix, date, who, { interpolate: true });
    return { month: m, date, kind: s ? 'actual' : 'interp', snapshot: s?.id, comment: s?.comment || '', ...b };
  });
  return { months, points };
}

// ---------------------------------------------------------------- Performance
// Sélection : { level: 'global'|'class'|'envelope'|'line', id }
export function selectionWeight(ix, sel, line, who) {
  const e = ix.env.get(line.envelope);
  if (!e) return 0;
  const w = ownership(e, who);
  if (!w) return 0;
  const alloc = normAlloc(line.alloc);
  const isAsset = Object.keys(alloc).some(c => CLASS[c]?.kind === 'asset');
  switch (sel.level) {
    case 'global': return isAsset ? w * Object.entries(alloc).filter(([c]) => CLASS[c]?.kind === 'asset').reduce((s, [, p]) => s + p, 0) : 0;
    case 'class': return w * (alloc[sel.id] || 0);
    case 'envelope': return e.id === sel.id ? w : 0;
    case 'line': return line.id === sel.id ? w : 0;
    default: return 0;
  }
}

function flowAmountEUR(ix, f, env) {
  const t = FLOW_TYPE[f.type];
  const sign = t ? t.sign : 1;
  return sign * toEUR(ix, Math.abs(Number(f.amount || 0)), f.currency || env.currency, f.date);
}

// Dates de relevé à utiliser pour une période (bornes calées sur les relevés existants).
export function periodDates(ix, from, to) {
  const dates = ix.snaps.map(s => s.date);
  if (!dates.length) return [];
  const end = [...dates].reverse().find(d => !to || d <= to) || dates[0];
  let start = dates[0];
  if (from) start = [...dates].reverse().find(d => d <= from) || dates[0];
  return dates.filter(d => d >= start && d <= end);
}

/**
 * Performance d'une sélection sur une période.
 * - TWR (rendement pondéré par le temps) : Modified Dietz entre deux relevés, chaîné.
 * - TRI (rendement pondéré par les capitaux, XIRR) sur l'ensemble des flux.
 * Les lignes sans suivi de performance (ou avant leur date de début de suivi) voient leur variation
 * traitée comme un flux : elles pèsent dans le capital mais leur rendement est nul.
 */
export function performance(ix, sel, { from, to, who = 'foyer' } = {}) {
  const dates = periodDates(ix, from, to);
  const lines = ix.data.lines.map(l => ({ l, w: selectionWeight(ix, sel, l, who) })).filter(x => x.w > 0);
  const out = { dates, intervals: [], twr: null, twrAnn: null, irr: null, gain: 0, netFlows: 0,
    explicitFlows: 0, startValue: 0, endValue: 0, untrackedShare: 0, years: [], series: [] };
  if (dates.length < 1 || !lines.length) return out;

  const valueAt = (x, d) => lineValueEUR(ix, x.l.id, d).v * x.w;
  const tracked = (x, d) => {
    const e = ix.env.get(x.l.envelope);
    return e.perf && e.perfStart && d >= e.perfStart;
  };
  out.startValue = lines.reduce((s, x) => s + valueAt(x, dates[0]), 0);
  const cash = [{ date: dates[0], amount: -out.startValue }];
  let growth = 1, cumFlows = 0;
  out.series.push({ date: dates[0], value: out.startValue, flows: 0, index: 100 });

  // Points de coupure : un relevé n'en est un que si chaque ligne suivie ayant reçu des flux depuis la
  // coupure précédente y a une valeur fraîche (saisie ce jour et différente de la saisie d'avant).
  // Sinon on fusionne l'intervalle avec le suivant (valeurs recopiées, comptes non mis à jour).
  const hasFlows = (x, a, b) => (ix.flowsByLine.get(x.l.id) || []).some(f => f.date > a && f.date <= b && ['apport', 'retrait', 'achat', 'vente'].includes(f.type));
  const fresh = (x, d) => {
    const pts = ix.points.get(x.l.id) || [];
    const k = pts.findIndex(p => p.date === d);
    if (k < 0) return false;
    return !(k > 0 && pts[k - 1].v === pts[k].v);
  };
  const bp = [dates[0]];
  for (let i = 1; i < dates.length - 1; i++) {
    const d = dates[i], a = bp[bp.length - 1];
    if (lines.every(x => !tracked(x, a) || !hasFlows(x, a, d) || fresh(x, d))) bp.push(d);
  }
  if (dates.length > 1) bp.push(dates[dates.length - 1]);
  out.breakpoints = bp;

  for (let i = 1; i < bp.length; i++) {
    const t0 = bp[i - 1], t1 = bp[i], T = daysBetween(t0, t1);
    let V0 = 0, V1 = 0, F = 0, WF = 0, explicit = 0;
    const flowsHere = [];
    for (const x of lines) {
      const e = ix.env.get(x.l.envelope);
      const v0 = valueAt(x, t0), v1 = valueAt(x, t1);
      V0 += v0; V1 += v1;
      if (!tracked(x, t0)) {
        const f = v1 - v0;
        F += f; flowsHere.push({ date: t1, amount: f });
        continue;
      }
      let sf = 0, swf = 0;
      for (const f of ix.flowsByLine.get(x.l.id) || []) {
        if (f.date <= t0 || f.date > t1) continue;
        const a = flowAmountEUR(ix, f, e) * x.w;
        sf += a; swf += a * (T ? daysBetween(f.date, t1) / T : 0);
        flowsHere.push({ date: f.date, amount: a });
        explicit += a;
      }
      // Ouverture / clôture dans l'intervalle : la part non expliquée par les flux est un flux implicite
      // (rendement nul imputé sur l'intervalle d'ouverture ou de clôture).
      const addImp = (date, imp) => {
        if (!imp) return;
        sf += imp; swf += imp * (T ? daysBetween(date, t1) / T : 0);
        flowsHere.push({ date, amount: imp });
      };
      const pts = ix.points.get(x.l.id) || [];
      const eur = (p) => toEUR(ix, p.v, e.currency, p.date) * x.w;
      const flowsUntil = (d) => (ix.flowsByLine.get(x.l.id) || [])
        .filter(f => f.date > t0 && f.date <= d).reduce((a, f) => a + flowAmountEUR(ix, f, e) * x.w, 0);
      if (v0 === 0 && v1 !== 0) {
        // ouverture : la première valeur saisie, moins les flux déjà enregistrés, est un apport initial
        const p = pts.find(p => p.date > t0 && p.date <= t1 && p.v !== 0);
        const d = p ? p.date : t1;
        addImp(d, (p ? eur(p) : v1) - flowsUntil(d));
      } else if (v1 === 0 && v0 !== 0) {
        // clôture : la dernière valeur connue, plus les flux ultérieurs, est retirée à la date de clôture
        const q = [...pts].reverse().find(p => p.date < t1 && p.date >= t0 && p.v !== 0);
        const d = e.closed && e.closed > t0 && e.closed <= t1 ? e.closed : t1;
        const lastV = q ? eur(q) : v0;
        const after = (ix.flowsByLine.get(x.l.id) || []).filter(f => f.date > (q ? q.date : t0) && f.date <= t1)
          .reduce((a, f) => a + flowAmountEUR(ix, f, e) * x.w, 0);
        addImp(d, -(lastV + after));
      }
      F += sf; WF += swf;
    }
    const den = V0 + WF;
    const r = Math.abs(den) > 1e-6 ? (V1 - V0 - F) / den : 0;
    growth *= 1 + r;
    cumFlows += F;
    out.explicitFlows += explicit;
    for (const f of flowsHere) cash.push({ date: f.date, amount: -f.amount });
    out.intervals.push({ t0, t1, V0, V1, F, r });
    out.series.push({ date: t1, value: V1, flows: cumFlows, index: 100 * growth });
  }
  const end = dates[dates.length - 1];
  out.endValue = lines.reduce((s, x) => s + valueAt(x, end), 0);
  out.netFlows = cumFlows;
  out.gain = out.endValue - out.startValue - cumFlows;
  out.twr = dates.length > 1 ? growth - 1 : null;
  const days = daysBetween(dates[0], end);
  out.days = days;
  out.twrAnn = out.twr != null && days >= 365 ? Math.pow(1 + out.twr, 365 / days) - 1 : null;
  cash.push({ date: end, amount: out.endValue });
  out.irr = dates.length > 1 ? xirr(cash) : null;
  const untracked = lines.filter(x => !tracked(x, end)).reduce((s, x) => s + valueAt(x, end), 0);
  out.untrackedShare = out.endValue ? untracked / out.endValue : 0;

  // Rendement par année civile (TWR chaîné des intervalles de l'année, au prorata des intervalles à cheval)
  const byYear = {};
  for (const iv of out.intervals) {
    const y = iv.t1.slice(0, 4);
    (byYear[y] ||= { year: y, g: 1, gain: 0, flows: 0 });
    byYear[y].g *= 1 + iv.r; byYear[y].gain += iv.V1 - iv.V0 - iv.F; byYear[y].flows += iv.F;
  }
  out.years = Object.values(byYear).map(y => ({ year: y.year, twr: y.g - 1, gain: y.gain, flows: y.flows }));
  return out;
}

// TRI annualisé (XIRR). cash : [{date, amount}] du point de vue de l'investisseur.
export function xirr(cash) {
  const cf = cash.filter(c => Math.abs(c.amount) > 1e-9);
  if (cf.length < 2 || !cf.some(c => c.amount > 0) || !cf.some(c => c.amount < 0)) return null;
  const t0 = toTime(cf[0].date);
  const yrs = cf.map(c => (toTime(c.date) - t0) / DAY / 365);
  if (yrs[yrs.length - 1] < 1 / 365) return null;
  const npv = r => cf.reduce((s, c, i) => s + c.amount / Math.pow(1 + r, yrs[i]), 0);
  const d = r => cf.reduce((s, c, i) => s - yrs[i] * c.amount / Math.pow(1 + r, yrs[i] + 1), 0);
  let r = 0.05;
  for (let k = 0; k < 60; k++) {
    const f = npv(r), df = d(r);
    if (!isFinite(f) || !isFinite(df) || df === 0) break;
    const nr = r - f / df;
    if (!isFinite(nr) || nr <= -0.9999) break;
    if (Math.abs(nr - r) < 1e-10) return nr;
    r = nr;
  }
  // repli : dichotomie
  let lo = -0.9999, hi = 10, flo = npv(lo), fhi = npv(hi);
  if (flo * fhi > 0) return null;
  for (let k = 0; k < 200; k++) {
    const mid = (lo + hi) / 2, fm = npv(mid);
    if (Math.abs(fm) < 1e-7) return mid;
    if (flo * fm < 0) { hi = mid; fhi = fm; } else { lo = mid; flo = fm; }
  }
  return (lo + hi) / 2;
}

// ---------------------------------------------------------------- Allocation
export function allocation(ix, date, who, targets = {}) {
  const b = balanceAt(ix, date, who);
  const rows = CLASSES.filter(c => c.inAlloc).map(c => ({ cls: c, value: b.byClass[c.id] || 0 }));
  const total = rows.reduce((s, r) => s + r.value, 0);
  for (const r of rows) {
    const t = targets[r.cls.id] || { pct: 0, tol: 2.5 };
    r.pct = total ? r.value / total * 100 : 0;
    r.target = Number(t.pct || 0); r.tol = Number(t.tol ?? 2.5);
    r.gapPts = r.pct - r.target;
    r.gapEUR = r.value - total * r.target / 100;
    r.status = !r.target && !r.value ? 'na' : Math.abs(r.gapPts) <= r.tol ? 'ok' : r.gapPts > 0 ? 'sur' : 'sous';
  }
  const targetSum = Object.values(targets).reduce((s, t) => s + Number(t.pct || 0), 0);
  return { date, total, rows, targetSum, balance: b };
}

// ---------------------------------------------------------------- Valeur liquidative
// Valeur nette récupérable si l'enveloppe était liquidée à la date : frais de sortie et impôt estimé déduits.
export function costBasis(ix, env, date) {
  if (env.liquidation?.costBasis != null && env.liquidation.costBasis !== '') return { value: Number(env.liquidation.costBasis), source: 'manuel' };
  if (!env.perf || !env.perfStart || !env.opened || env.perfStart > env.opened) return { value: null, source: 'inconnu' };
  const p = performance(ix, { level: 'envelope', id: env.id }, { to: date, who: 'foyer' });
  if (!p.dates.length) return { value: null, source: 'inconnu' };
  return { value: (p.startValue + p.netFlows) / (ownership(env, 'foyer') || 1), source: 'flux' };
}

const fr = n => String(Math.round(n * 100) / 100).replace('.', ',');
export function taxRule(env, date, tax = DEFAULT_TAX) {
  const years = env.opened ? daysBetween(env.opened, date) / 365.25 : 0;
  const pfu = fr(tax.ir_pfu + tax.ps);
  const P = n => fr(n);
  switch (env.type) {
    case 'cto': case 'crypto': return { rate: tax.ir_pfu + tax.ps, label: `PFU ${pfu} %` };
    case 'pea': return years >= 5 ? { rate: tax.ps, label: `PEA > 5 ans : PS ${P(tax.ps)} %` } : { rate: tax.ir_pfu + tax.ps, label: `PEA < 5 ans : PFU ${pfu} %` };
    case 'assurance_vie':
      return years >= 8
        ? { rate: null, av8: true, label: `AV > 8 ans : ${P(tax.ir_av_8ans)} % après abattement + PS ${P(tax.ps_av)} %` }
        : { rate: tax.ir_pfu + tax.ps_av, label: `AV < 8 ans : ${P(tax.ir_pfu + tax.ps_av)} %` };
    case 'epargne_salariale': return { rate: tax.ps, label: `PS ${P(tax.ps)} %` };
    case 'scpi': return { rate: tax.ir_pv_immo + tax.ps_av, label: `PV immo ${P(tax.ir_pv_immo + tax.ps_av)} % (sans abattement de durée)` };
    case 'per': return { rate: null, unsupported: true, label: 'PER : dépend du TMI, non calculé' };
    case 'immobilier': return { rate: 0, label: 'Résidence principale : exonérée' };
    default: return { rate: 0, label: 'Pas d’imposition à la sortie' };
  }
}

export function liquidation(ix, env, date, tax = DEFAULT_TAX) {
  const value = ix.linesByEnv.get(env.id)?.reduce((s, l) => s + lineValueEUR(ix, l.id, date).v, 0) || 0;
  const fees = value * Number(env.liquidation?.exitFeePct || 0) / 100;
  const basis = costBasis(ix, env, date);
  const rule = taxRule(env, date, tax);
  const override = env.liquidation?.taxRatePct;
  let taxAmt = null, gain = null;
  if (basis.value != null) {
    gain = value - fees - basis.value;
    if (gain <= 0) taxAmt = 0;
    else if (override != null && override !== '') taxAmt = gain * Number(override) / 100;
    else if (rule.av8) taxAmt = gain * tax.ps_av / 100 + Math.max(0, gain - tax.av_abattement) * tax.ir_av_8ans / 100;
    else if (rule.rate != null) taxAmt = gain * rule.rate / 100;
  } else if (rule.rate === 0) taxAmt = 0;
  return { env, value, fees, basis, gain, tax: taxAmt, rule, net: taxAmt == null ? null : value - fees - taxAmt };
}
