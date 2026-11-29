// Chiffrement de bout en bout : la phrase de passe ne quitte jamais l'appareil.
// PBKDF2-SHA256 (600 000 itérations) → clé AES-GCM 256 bits. Google ne stocke que du contenu illisible.
export const ENC_FORMAT = 'patrimoine-enc/1';
const ITERATIONS = 600000;
const te = new TextEncoder(), td = new TextDecoder();

export const b64 = buf => {
  const bytes = new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
};
export const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));

export const newSalt = () => crypto.getRandomValues(new Uint8Array(16));

// Clé non exportable : elle peut être mémorisée dans le navigateur sans qu'aucun script ne puisse la lire.
export async function deriveKey(passphrase, salt, iterations = ITERATIONS) {
  const base = await crypto.subtle.importKey('raw', te.encode(passphrase.normalize('NFC')), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations, hash: 'SHA-256' }, base,
    { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

export async function encryptJSON(obj, key, salt, iterations = ITERATIONS) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, te.encode(JSON.stringify(obj)));
  return JSON.stringify({
    format: ENC_FORMAT,
    note: 'Données chiffrées par l’app Patrimoine (AES-256-GCM). Illisibles sans la phrase de passe.',
    kdf: { name: 'PBKDF2', hash: 'SHA-256', iterations, salt: b64(salt) },
    cipher: { name: 'AES-GCM', iv: b64(iv) },
    data: b64(ct),
  });
}

export function parseEnvelope(text) {
  const f = JSON.parse(text);
  if (f.format !== ENC_FORMAT) throw new Error('Ce fichier n’est pas un fichier Patrimoine chiffré.');
  return { ...f, salt: unb64(f.kdf.salt), iterations: f.kdf.iterations };
}

export async function decryptJSON(env, key) {
  try {
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(env.cipher.iv) }, key, unb64(env.data));
    return JSON.parse(td.decode(pt));
  } catch (e) {
    throw new Error('Phrase de passe incorrecte (ou fichier altéré).');
  }
}
