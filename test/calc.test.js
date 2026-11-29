import { describe, it, expect } from 'vitest';
import { index, xirr, performance, loanBalance, balanceAt, monthlySeries, monthOf, allocation, liquidation } from '../src/calc.js';

const mk = (over = {}) => ({
  persons: [{ id: 'moi' }, { id: 'lauriane' }],
  envelopes: [{ id: 'a', name: 'A', type: 'cto', currency: 'EUR', owners: [{ person: 'moi', share: 100 }], opened: '2020-01-01', perf: true, perfStart: '2020-01-01' }],
  lines: [{ id: 'a:main', envelope: 'a', alloc: { actions: 100 } }],
  snapshots: [], flows: [], fx: [], debts: [], targets: {}, ...over,
});

describe('xirr', () => {
  it('10 % sur un an', () => {
    expect(xirr([{ date: '2020-01-01', amount: -100 }, { date: '2020-12-31', amount: 110 }])).toBeCloseTo(0.1003, 3);
  });
  it('flux intermédiaire', () => {
    const r = xirr([{ date: '2020-01-01', amount: -1000 }, { date: '2020-07-01', amount: -1000 }, { date: '2021-01-01', amount: 2150 }]);
    expect(r).toBeGreaterThan(0.09); expect(r).toBeLessThan(0.11);
  });
});

describe('performance', () => {
  it('sans flux : TWR = variation', () => {
    const ix = index(mk({ snapshots: [
      { id: 's1', date: '2020-01-01', values: { 'a:main': { v: 1000 } } },
      { id: 's2', date: '2021-01-01', values: { 'a:main': { v: 1100 } } }] }));
    const p = performance(ix, { level: 'global' });
    expect(p.twr).toBeCloseTo(0.10, 6); expect(p.gain).toBeCloseTo(100, 6);
  });
  it('un apport ne crée pas de rendement', () => {
    const ix = index(mk({
      snapshots: [{ id: 's1', date: '2020-01-01', values: { 'a:main': { v: 1000 } } },
        { id: 's2', date: '2021-01-01', values: { 'a:main': { v: 2000 } } }],
      flows: [{ id: 'f', date: '2020-07-01', line: 'a:main', type: 'apport', amount: 1000 }] }));
    const p = performance(ix, { level: 'global' });
    expect(p.twr).toBeCloseTo(0, 6); expect(p.irr).toBeCloseTo(0, 4); expect(p.netFlows).toBe(1000);
  });
  it('compte non suivi : poids dans le capital, rendement nul', () => {
    const d = mk({
      envelopes: [...mk().envelopes, { id: 'c', type: 'courant', currency: 'EUR', owners: [{ person: 'moi', share: 100 }], opened: '2020-01-01', perf: false }],
      lines: [...mk().lines, { id: 'c:main', envelope: 'c', alloc: { liq_courant: 100 } }],
      snapshots: [{ id: 's1', date: '2020-01-01', values: { 'a:main': { v: 1000 }, 'c:main': { v: 1000 } } },
        { id: 's2', date: '2021-01-01', values: { 'a:main': { v: 1100 }, 'c:main': { v: 5000 } } }] });
    const p = performance(index(d), { level: 'global' });
    expect(p.twr).toBeCloseTo(0.05, 6);
    expect(p.gain).toBeCloseTo(100, 6);
  });
  it('quote-part joint 50/50', () => {
    const d = mk({ snapshots: [{ id: 's1', date: '2020-01-01', values: { 'a:main': { v: 1000 } } }] });
    d.envelopes[0].owners = [{ person: 'moi', share: 50 }, { person: 'lauriane', share: 50 }];
    const ix = index(d);
    expect(balanceAt(ix, '2020-01-01', 'moi').net).toBe(500);
    expect(balanceAt(ix, '2020-01-01', 'foyer').net).toBe(1000);
  });
});

describe('divers', () => {
  it('crédit amortissable', () => {
    expect(loanBalance({ principal: 120000, ratePct: 0, months: 120, start: '2020-01-05' }, '2020-12-31')).toBeCloseTo(108000, 6);
    const b = loanBalance({ principal: 200000, ratePct: 3.6, months: 240, start: '2024-01-01' }, '2044-01-01');
    expect(b).toBeCloseTo(0, 2);
  });
  it('mois de rattachement', () => {
    expect(monthOf('2019-07-28')).toBe('2019-08-01');
    expect(monthOf('2021-06-30')).toBe('2021-07-01');
    expect(monthOf('2024-03-02')).toBe('2024-03-01');
  });
  it('lissage entre deux relevés espacés', () => {
    const ix = index(mk({ snapshots: [
      { id: 's1', date: '2020-01-01', values: { 'a:main': { v: 1000 } } },
      { id: 's2', date: '2020-05-01', values: { 'a:main': { v: 2000 } } }] }));
    const s = monthlySeries(ix);
    expect(s.points.map(p => p.kind)).toEqual(['actual', 'interp', 'interp', 'interp', 'actual']);
    expect(s.points[2].net).toBeGreaterThan(1400); expect(s.points[2].net).toBeLessThan(1600);
  });
});
