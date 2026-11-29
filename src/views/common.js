import { lineValueEUR, lineValue, ownership } from '../calc.js';
import { CLASS, CLASSES, ENV_TYPE } from '../model.js';
import { esc, opt } from '../ui.js';

export const isOpenAt = (e, date) => (!e.opened || e.opened <= date) && (!e.closed || e.closed > date);

export function envValueEUR(ctx, e, date, opts) {
  return (ctx.ix.linesByEnv.get(e.id) || []).reduce((s, l) => s + lineValueEUR(ctx.ix, l.id, date, opts).v, 0);
}
export function envValueNative(ctx, e, date) {
  return (ctx.ix.linesByEnv.get(e.id) || []).reduce((s, l) => s + lineValue(ctx.ix, l.id, date).v, 0);
}
export function lastActual(ctx, lineId, before) {
  const pts = ctx.ix.points.get(lineId) || [];
  let p = null;
  for (const x of pts) { if (x.date < before) p = x; else break; }
  return p;
}
export const visibleEnvs = ctx => ctx.data.envelopes.filter(e => ownership(e, ctx.who) > 0);

export const ownersLabel = (ctx, e) => (e.owners || []).map(o => `${esc(ctx.personName(o.person))}${e.owners.length > 1 ? ' ' + o.share + ' %' : ''}`).join(' · ');
export const typeName = t => ENV_TYPE[t]?.name || t;

export function classSelect(name, sel) {
  return `<select name="${name}">${CLASSES.map(c => opt(c.id, c.name, sel)).join('')}</select>`;
}
export const classDot = id => `<span class="dot" style="background:${CLASS[id]?.color || '#999'}"></span>`;
export const allocLabel = alloc => Object.entries(alloc || {}).filter(([, p]) => Number(p) > 0)
  .map(([c, p]) => `${classDot(c)}${esc(CLASS[c]?.name || c)} ${p} %`).join(' ');

export const lastSnapshotDate = ctx => ctx.ix.snaps.at(-1)?.date;
