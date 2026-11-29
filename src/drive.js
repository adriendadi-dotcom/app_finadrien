// Accès Google Drive depuis le navigateur, sans serveur.
// Permission « drive.file » : l'app ne voit que les fichiers qu'elle a créés (ou qu'on lui a ouverts).
const SCOPE = 'https://www.googleapis.com/auth/drive.file';
const API = 'https://www.googleapis.com/drive/v3';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3';
export const FILE_NAME = 'patrimoine.enc.json';
const FOLDER_NAME = 'Patrimoine';
const META = 'id,name,version,modifiedTime,size';

let gisPromise = null, tokenClient = null, token = null, expiresAt = 0, clientIdUsed = null;

function loadGIS() {
  if (window.google?.accounts?.oauth2) return Promise.resolve();
  gisPromise ||= new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.async = true; s.onload = res;
    s.onerror = () => { gisPromise = null; rej(new Error('Impossible de charger Google (hors ligne ?)')); };
    document.head.appendChild(s);
  });
  return gisPromise;
}

export const hasToken = () => !!token && Date.now() < expiresAt - 60000;

// Doit être appelé depuis un clic (ouverture de la fenêtre Google).
export async function signIn(clientId, { hint, prompt = '' } = {}) {
  if (!clientId) throw new Error('Identifiant client Google manquant (Paramètres → Synchronisation).');
  await loadGIS();
  return new Promise((res, rej) => {
    if (!tokenClient || clientIdUsed !== clientId) {
      tokenClient = google.accounts.oauth2.initTokenClient({ client_id: clientId, scope: SCOPE, callback: () => {} });
      clientIdUsed = clientId;
    }
    tokenClient.callback = r => {
      if (r.error) return rej(new Error(r.error_description || r.error));
      token = r.access_token; expiresAt = Date.now() + Number(r.expires_in || 3600) * 1000;
      res(token);
    };
    tokenClient.error_callback = e => rej(new Error(e?.type === 'popup_closed' ? 'Fenêtre Google fermée' : (e?.message || 'Connexion Google refusée')));
    tokenClient.requestAccessToken({ prompt, ...(hint ? { login_hint: hint } : {}) });
  });
}

export function signOut() {
  if (token && window.google?.accounts?.oauth2) google.accounts.oauth2.revoke(token, () => {});
  token = null; expiresAt = 0;
}

async function call(url, opts = {}) {
  if (!hasToken()) { const e = new Error('Connexion Google expirée'); e.auth = true; throw e; }
  const r = await fetch(url, { ...opts, headers: { Authorization: `Bearer ${token}`, ...(opts.headers || {}) } });
  if (r.status === 401) { token = null; const e = new Error('Connexion Google expirée'); e.auth = true; throw e; }
  if (!r.ok) {
    let msg = r.statusText;
    try { msg = (await r.json()).error?.message || msg; } catch {}
    const e = new Error(`Google Drive : ${msg}`); e.status = r.status; throw e;
  }
  return r;
}

const q = s => encodeURIComponent(s);

export async function whoAmI() {
  const r = await call(`${API}/about?fields=user(emailAddress,displayName)`);
  return (await r.json()).user;
}

export async function findFile() {
  const r = await call(`${API}/files?spaces=drive&orderBy=modifiedTime desc&fields=files(${META})&q=${q(`name='${FILE_NAME}' and trashed=false`)}`);
  return (await r.json()).files?.[0] || null;
}

export async function getMeta(id) {
  const r = await call(`${API}/files/${id}?fields=${META}`);
  return r.json();
}

export async function download(id) {
  const r = await call(`${API}/files/${id}?alt=media`, { cache: 'no-store' });
  return r.text();
}

async function ensureFolder() {
  const r = await call(`${API}/files?spaces=drive&fields=files(id)&q=${q(`name='${FOLDER_NAME}' and mimeType='application/vnd.google-apps.folder' and trashed=false`)}`);
  const f = (await r.json()).files?.[0];
  if (f) return f.id;
  const c = await call(`${API}/files?fields=id`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: FOLDER_NAME, mimeType: 'application/vnd.google-apps.folder' }) });
  return (await c.json()).id;
}

export async function create(content) {
  const folder = await ensureFolder();
  const boundary = 'patrimoine' + Math.random().toString(36).slice(2);
  const body = `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n` +
    JSON.stringify({ name: FILE_NAME, mimeType: 'application/json', parents: [folder] }) +
    `\r\n--${boundary}\r\nContent-Type: application/json\r\n\r\n${content}\r\n--${boundary}--`;
  const r = await call(`${UPLOAD}/files?uploadType=multipart&fields=${META}`, {
    method: 'POST', headers: { 'Content-Type': `multipart/related; boundary=${boundary}` }, body });
  return r.json();
}

export async function update(id, content) {
  const r = await call(`${UPLOAD}/files/${id}?uploadType=media&fields=${META}`, {
    method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: content });
  return r.json();
}
