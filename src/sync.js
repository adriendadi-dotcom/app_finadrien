// Synchronisation chiffrée avec Google Drive.
// Le navigateur garde une copie locale (hors ligne) ; Drive est la référence partagée entre appareils.
import * as drive from './drive.js';
import { deriveKey, encryptJSON, decryptJSON, parseEnvelope, newSalt, b64, unb64 } from './crypto.js';
import { idbGet, idbSet, idbDel } from './store.js';
import { esc, modal, toast } from './ui.js';
import { GOOGLE_CLIENT_ID } from './config.js';

const LS = 'sync.v1';
export const sync = {
  enabled: false, fileId: null, version: null, dirty: false, email: null, salt: null, iterations: null,
  key: null, status: 'off', message: '', lastSync: null,
};
let ctxRef = null, timer = null, busy = false;

const persist = () => {
  const { enabled, fileId, version, dirty, email, salt, iterations, lastSync } = sync;
  localStorage.setItem(LS, JSON.stringify({ enabled, fileId, version, dirty, email, salt, iterations, lastSync }));
};
const setStatus = (status, message = '') => { sync.status = status; sync.message = message; ctxRef?.renderStatus?.(); };

export const clientId = () => localStorage.getItem('gClientId') || GOOGLE_CLIENT_ID;
export const setClientId = v => v ? localStorage.setItem('gClientId', v.trim()) : localStorage.removeItem('gClientId');

export async function init(ctx) {
  ctxRef = ctx;
  try { Object.assign(sync, JSON.parse(localStorage.getItem(LS) || '{}')); } catch {}
  if (!sync.enabled) return setStatus('off');
  try { const k = await idbGet('cryptoKey'); if (k?.key && k.salt === sync.salt) sync.key = k.key; } catch {}
  setStatus(sync.key ? 'login' : 'locked');
}

// ------------------------------------------------------------------ boîtes de dialogue
function askPassphrase({ create = false, title, intro = '' }) {
  return new Promise(res => {
    modal(title, `<form id="pp">${intro}
      <label>Phrase de passe<input type="password" name="p1" autocomplete="${create ? 'new-password' : 'current-password'}" required minlength="${create ? 12 : 1}"></label>
      ${create ? '<label>Confirmer<input type="password" name="p2" autocomplete="new-password" required></label>' : ''}
      <label class="inline"><input type="checkbox" name="remember" checked> mémoriser sur cet appareil (sinon, à saisir à chaque ouverture)</label>
      <p class="err-msg neg" hidden></p>
      <div class="actions"><button type="button" class="ghost" data-cancel>Annuler</button><button type="submit">Valider</button></div></form>`,
    (root, close) => {
      const f = root.querySelector('#pp');
      f.p1.focus();
      root.querySelector('[data-cancel]').onclick = () => { close(); res(null); };
      f.onsubmit = e => {
        e.preventDefault();
        const err = root.querySelector('.err-msg');
        if (create && f.p1.value !== f.p2.value) { err.textContent = 'Les deux saisies diffèrent.'; err.hidden = false; return; }
        close(); res({ pass: f.p1.value, remember: f.remember.checked });
      };
    });
  });
}

function choose(title, html, buttons) {
  return new Promise(res => {
    modal(title, `${html}<div class="actions">${buttons.map((b, i) => `<button type="button" data-i="${i}" class="${b.cls || ''}">${esc(b.label)}</button>`).join('')}</div>`,
      (root, close) => root.querySelectorAll('[data-i]').forEach(btn => btn.onclick = () => { close(); res(buttons[+btn.dataset.i].value); }));
  });
}

async function rememberKey(remember) {
  if (remember) await idbSet('cryptoKey', { key: sync.key, salt: sync.salt });
  else await idbDel('cryptoKey');
}

const strip = d => { const { savedAt, exportedAt, ...rest } = d || {}; return JSON.stringify(rest); };

// ------------------------------------------------------------------ actions (appelées depuis un clic)
export async function connect() {
  const ctx = ctxRef;
  try {
    setStatus('syncing', 'Connexion à Google…');
    await drive.signIn(clientId(), { prompt: 'select_account' });
    sync.email = (await drive.whoAmI())?.emailAddress || null;
    const file = await drive.findFile();
    if (file) {
      setStatus('syncing', 'Lecture du fichier Drive…');
      const env = parseEnvelope(await drive.download(file.id));
      let remote = null, remember = true;
      while (!remote) {
        const a = await askPassphrase({ title: 'Déverrouiller tes données', intro: `<p class="muted">Un fichier Patrimoine chiffré existe déjà dans le Drive de ${esc(sync.email || 'ce compte')}. Saisis sa phrase de passe.</p>` });
        if (!a) return setStatus(sync.enabled ? 'locked' : 'off');
        const key = await deriveKey(a.pass, env.salt, env.iterations);
        try { remote = await decryptJSON(env, key); sync.key = key; remember = a.remember; } catch (e) { toast(e.message, 'err'); }
      }
      Object.assign(sync, { enabled: true, fileId: file.id, salt: b64(env.salt), iterations: env.iterations });
      await rememberKey(remember);
      const local = ctx.data;
      let use = 'remote';
      if (local.envelopes.length && strip(local) !== strip(remote)) {
        use = await choose('Deux versions différentes', `<p>Les données de cet appareil diffèrent de celles du Drive.</p>
          <ul><li>Drive : ${remote.envelopes?.length || 0} enveloppes, ${remote.snapshots?.length || 0} relevés${remote.savedAt ? `, modifié le ${new Date(remote.savedAt).toLocaleString('fr-FR')}` : ''}</li>
          <li>Cet appareil : ${local.envelopes.length} enveloppes, ${local.snapshots.length} relevés${local.savedAt ? `, modifié le ${new Date(local.savedAt).toLocaleString('fr-FR')}` : ''}</li></ul>`,
          [{ label: 'Garder cet appareil (remplace Drive)', value: 'local', cls: 'ghost' }, { label: 'Garder la version Drive', value: 'remote' }]);
      }
      if (use === 'remote') { sync.version = file.version; sync.dirty = false; await ctx.applyRemote(remote); }
      else { sync.version = file.version; sync.dirty = true; await push({ force: true }); }
    } else {
      const a = await askPassphrase({ create: true, title: 'Choisis une phrase de passe',
        intro: `<p>Tes données seront chiffrées <strong>sur cet appareil</strong> avant d’être envoyées dans le Drive de ${esc(sync.email || 'ce compte')} (dossier « Patrimoine »). Google ne pourra pas les lire.</p>
        <p class="neg"><strong>Sans cette phrase de passe, les données sont irrécupérables.</strong> Range-la dans un gestionnaire de mots de passe. 12 caractères minimum ; une suite de 4 ou 5 mots est idéale.</p>` });
      if (!a) return setStatus('off');
      const salt = newSalt();
      sync.key = await deriveKey(a.pass, salt);
      Object.assign(sync, { enabled: true, salt: b64(salt), iterations: 600000 });
      await rememberKey(a.remember);
      setStatus('syncing', 'Création du fichier chiffré…');
      const meta = await drive.create(await encryptJSON(ctx.data, sync.key, salt, sync.iterations));
      Object.assign(sync, { fileId: meta.id, version: meta.version, dirty: false, lastSync: new Date().toISOString() });
    }
    persist();
    setStatus('ok');
    toast('Google Drive connecté');
    ctx.render();
  } catch (e) { fail(e); }
}

// Reprise d'une session (bouton « Synchroniser ») : déverrouille si besoin, se reconnecte, récupère les changements.
export async function resume() {
  try {
    if (!sync.key) {
      const a = await askPassphrase({ title: 'Déverrouiller tes données' });
      if (!a) return;
      const key = await deriveKey(a.pass, unb64(sync.salt), sync.iterations);
      if (!drive.hasToken()) await drive.signIn(clientId(), { hint: sync.email });
      const env = parseEnvelope(await drive.download(sync.fileId));
      await decryptJSON(env, key); // vérifie la phrase de passe
      sync.key = key; await rememberKey(a.remember);
    } else if (!drive.hasToken()) {
      setStatus('syncing', 'Connexion à Google…');
      await drive.signIn(clientId(), { hint: sync.email });
    }
    await syncNow();
  } catch (e) { fail(e); }
}

export async function syncNow() {
  if (!ready()) return;
  if (sync.dirty) await push(); else await pull();
}

export const ready = () => sync.enabled && sync.key && drive.hasToken() && sync.status !== 'conflict';

export async function pull({ force = false } = {}) {
  if (busy) return; busy = true;
  try {
    setStatus('syncing', 'Vérification…');
    const meta = await drive.getMeta(sync.fileId);
    if (meta.version === sync.version && !force) { sync.lastSync = new Date().toISOString(); persist(); return setStatus('ok'); }
    if (sync.dirty && !force) return conflict();
    const env = parseEnvelope(await drive.download(sync.fileId));
    if (b64(env.salt) !== sync.salt) { // phrase de passe changée depuis un autre appareil
      sync.key = null; await idbDel('cryptoKey'); sync.salt = b64(env.salt); sync.iterations = env.iterations; persist();
      return setStatus('locked', 'La phrase de passe a changé sur un autre appareil.');
    }
    const remote = await decryptJSON(env, sync.key);
    Object.assign(sync, { version: meta.version, dirty: false, lastSync: new Date().toISOString() });
    persist();
    await ctxRef.applyRemote(remote);
    setStatus('ok');
  } catch (e) { fail(e); } finally { busy = false; }
}

export async function push({ force = false } = {}) {
  if (busy) { schedule(); return; } busy = true;
  try {
    setStatus('syncing', 'Enregistrement dans Drive…');
    const meta = await drive.getMeta(sync.fileId);
    if (meta.version !== sync.version && !force) { busy = false; return conflict(); }
    const content = await encryptJSON(ctxRef.data, sync.key, unb64(sync.salt), sync.iterations);
    const m = await drive.update(sync.fileId, content);
    Object.assign(sync, { version: m.version, dirty: false, lastSync: new Date().toISOString() });
    persist();
    setStatus('ok');
  } catch (e) { fail(e); } finally { busy = false; }
}

async function conflict() {
  setStatus('conflict', 'Modifié ailleurs');
  const v = await choose('Modifications en parallèle', `<p>Le fichier Drive a été modifié depuis un autre appareil pendant que tu modifiais celui-ci.</p>
    <p class="muted">La fusion automatique viendra plus tard. Pour l’instant, choisis la version à garder ; tu peux télécharger une sauvegarde de cet appareil avant (Paramètres → Données).</p>`,
    [{ label: 'Plus tard', value: null, cls: 'ghost' }, { label: 'Garder cet appareil', value: 'local', cls: 'ghost' }, { label: 'Garder la version Drive', value: 'remote' }]);
  sync.status = 'ok';
  if (v === 'local') await push({ force: true });
  else if (v === 'remote') await pull({ force: true });
  else setStatus('conflict', 'Modifié ailleurs');
}

function fail(e) {
  console.error(e);
  busy = false;
  if (e.auth) return setStatus('login', 'Reconnexion requise');
  setStatus('error', e.message);
  toast(e.message, 'err');
}

// Appelé après chaque modification locale.
export function onLocalChange() {
  if (!sync.enabled) return;
  sync.dirty = true; persist();
  schedule();
}
function schedule() {
  clearTimeout(timer);
  timer = setTimeout(() => { if (ready()) push(); else if (sync.status === 'ok') setStatus('login', 'Reconnexion requise'); }, 1500);
}

export async function disconnect() {
  drive.signOut();
  await idbDel('cryptoKey');
  Object.assign(sync, { enabled: false, fileId: null, version: null, dirty: false, email: null, salt: null, iterations: null, key: null, lastSync: null });
  persist();
  setStatus('off');
}

export async function changePassphrase() {
  const a = await askPassphrase({ create: true, title: 'Nouvelle phrase de passe', intro: '<p class="muted">Le fichier Drive sera rechiffré avec la nouvelle phrase. Les autres appareils la demanderont à leur prochaine synchronisation.</p>' });
  if (!a) return;
  const salt = newSalt();
  sync.key = await deriveKey(a.pass, salt);
  sync.salt = b64(salt); sync.iterations = 600000;
  await rememberKey(a.remember);
  await push({ force: true });
  toast('Phrase de passe changée');
}

// Retour sur l'onglet : on récupère les changements faits ailleurs.
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && ready() && !sync.dirty) pull(); });
