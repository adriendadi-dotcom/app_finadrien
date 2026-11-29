// Persistance locale (IndexedDB) + import/export JSON. Le stockage Google Drive viendra se brancher ici.
import { SCHEMA, emptyData, DEFAULT_TAX } from './model.js';

const DB = 'patrimoine', STORE = 'kv', KEY = 'data';

function idb() {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
export async function idbGet(k) {
  const db = await idb();
  return new Promise((res, rej) => {
    const t = db.transaction(STORE).objectStore(STORE).get(k);
    t.onsuccess = () => res(t.result); t.onerror = () => rej(t.error);
  });
}
export async function idbSet(k, v) {
  const db = await idb();
  return new Promise((res, rej) => {
    const t = db.transaction(STORE, 'readwrite');
    t.objectStore(STORE).put(v, k);
    t.oncomplete = () => res(); t.onerror = () => rej(t.error);
  });
}

// Mise à niveau des fichiers (ajout de champs par défaut ; les versions futures migreront ici).
export function migrate(d) {
  if (!d || typeof d !== 'object') throw new Error('Fichier illisible');
  if (d.schema && d.schema !== SCHEMA) throw new Error(`Version de fichier non prise en charge : ${d.schema}`);
  const base = emptyData();
  const out = { ...base, ...d, schema: SCHEMA };
  out.settings = { ...base.settings, ...(d.settings || {}) };
  out.settings.tax = { ...DEFAULT_TAX, ...(d.settings?.tax || {}) };
  if (d.settings?.avAbattement && !d.settings?.tax?.av_abattement) out.settings.tax.av_abattement = d.settings.avAbattement;
  for (const k of ['envelopes', 'lines', 'snapshots', 'flows', 'fx', 'debts']) out[k] = Array.isArray(d[k]) ? d[k] : [];
  for (const e of out.envelopes) {
    e.owners ||= [{ person: 'moi', share: 100 }];
    e.liquidation ||= { exitFeePct: 0, costBasis: null };
    e.mode ||= 'macro';
  }
  for (const s of out.snapshots) s.values ||= {};
  return out;
}

export async function idbDel(k) {
  const db = await idb();
  return new Promise((res, rej) => { const t = db.transaction(STORE, 'readwrite'); t.objectStore(STORE).delete(k); t.oncomplete = () => res(); t.onerror = () => rej(t.error); });
}

export async function load() {
  const d = await idbGet(KEY);
  return d ? migrate(d) : null;
}
export async function save(data) {
  data.savedAt = new Date().toISOString();
  await idbSet(KEY, data);
}

export function exportJSON(data) {
  const blob = new Blob([JSON.stringify({ ...data, exportedAt: new Date().toISOString() }, null, 1)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `patrimoine-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export function readFile(file) {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(r.result); r.onerror = () => rej(r.error);
    r.readAsText(file, 'utf-8');
  });
}

export const uid = (p = 'x') => p + Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-3);
