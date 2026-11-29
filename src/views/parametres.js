import { DEFAULT_TAX, emptyData } from '../model.js';
import { esc, num, dateFR, today, parseNum, confirmBox, toast } from '../ui.js';
import { exportJSON, readFile } from '../store.js';
import * as S from '../sync.js';

const TAX_FIELDS = [
  ['ir_pfu', 'Impôt sur le revenu du PFU (%)'], ['ps', 'Prélèvements sociaux, cas général (%)'],
  ['ps_av', 'Prélèvements sociaux assurance-vie / immobilier (%)'], ['ir_av_8ans', 'IR assurance-vie après 8 ans (%)'],
  ['av_abattement', 'Abattement assurance-vie après 8 ans (€)'], ['ir_pv_immo', 'IR plus-values immobilières (%)'],
];

export default {
  render(ctx) {
    const d = ctx.data, tax = d.settings.tax;
    const fx = [...d.fx].sort((a, b) => b.date.localeCompare(a.date));
    const currencies = [...new Set(d.envelopes.map(e => e.currency).filter(c => c !== 'EUR'))];
    const sy = S.sync;
    const syncCard = `<section class="card"><h2>Synchronisation Google Drive</h2>
      <p class="muted">Tes données sont chiffrées sur l’appareil avec ta phrase de passe, puis enregistrées dans ton Google Drive (dossier « Patrimoine », fichier <code>patrimoine.enc.json</code>). L’app n’a accès qu’aux fichiers qu’elle a créés.</p>
      ${sy.enabled ? `<p>Connecté${sy.email ? ` à <strong>${esc(sy.email)}</strong>` : ''} · ${sy.lastSync ? 'dernière synchro le ' + new Date(sy.lastSync).toLocaleString('fr-FR') : 'pas encore synchronisé'}${sy.dirty ? ' · <strong>modifications en attente d’envoi</strong>' : ''}${sy.key ? '' : ' · <strong>verrouillé</strong>'}</p>
        <div class="actions left"><button id="sNow">Synchroniser maintenant</button><button class="ghost" id="sPass">Changer la phrase de passe</button><button class="danger ghost" id="sOff">Déconnecter cet appareil</button></div>`
      : `<div class="actions left"><button id="sOn" ${S.clientId() ? '' : 'disabled'}>Connecter Google Drive</button></div>
        ${location.protocol === 'file:' ? '<p class="neg">Ouverte depuis un fichier local, l’app ne peut pas se connecter à Google : il faut l’ouvrir depuis son adresse web (ou un serveur local).</p>' : ''}`}
      <details ${S.clientId() ? '' : 'open'}><summary>Identifiant client Google</summary>
        <form id="cidf" class="row wrap"><label class="grow">Client ID OAuth (se termine par .apps.googleusercontent.com)<input name="cid" value="${esc(S.clientId())}"></label><button type="submit" class="ghost">Enregistrer</button></form></details>
    </section>`;
    return syncCard + `<section class="card"><h2>Personnes</h2><form id="pf" class="row wrap">
        ${d.persons.map(p => `<label>Nom affiché<input name="p:${p.id}" value="${esc(p.name)}"></label>`).join('')}
        <button type="submit">Enregistrer</button></form></section>
      <section class="card"><h2>Relevés</h2><form id="sf" class="row wrap">
        <label>Jour du mois conseillé pour les relevés<input class="num xs" name="day" value="${d.settings.snapshotDay || 1}"></label><button type="submit">Enregistrer</button></form></section>
      <section class="card"><h2>Taux de change</h2>
        <p class="muted">Référence : l’euro. Un taux = nombre d’unités de devise pour 1 €. Le dernier taux connu à une date s’applique.</p>
        <form id="xf" class="row wrap"><label>Date<input type="date" name="date" value="${today()}"></label>
          <label>Devise<input name="cur" class="sm" maxlength="3" value="${currencies[0] || ''}" placeholder="CZK"></label>
          <label>1 € =<input class="num sm" name="rate"></label><button type="submit">Ajouter</button></form>
        <details><summary>${fx.length} taux enregistrés</summary><table class="t"><tbody>${fx.slice(0, 200).map(r => `<tr><td>${dateFR(r.date)}</td><td>${esc(r.currency)}</td><td class="r">${num(r.rate, 4)}</td></tr>`).join('')}</tbody></table></details>
      </section>
      <section class="card"><h2>Fiscalité (valeur liquidative)</h2>
        <form id="tf"><div class="row wrap">${TAX_FIELDS.map(([k, l]) => `<label>${l}<input class="num sm" name="${k}" value="${num(tax[k])}"></label>`).join('')}
          <label>Barème à jour au<input type="date" name="asOf" value="${tax.asOf}"></label></div>
          <div class="actions"><button type="button" class="ghost" id="tdef">Valeurs 2026 par défaut</button><button type="submit">Enregistrer</button></div></form></section>
      <section class="card"><h2>Données</h2>
        <p class="muted">Une copie des données est gardée dans ce navigateur pour fonctionner hors ligne. Une sauvegarde .json (non chiffrée) reste utile de temps en temps : garde-la en lieu sûr.</p>
        <div class="actions left"><button id="exp">Télécharger une sauvegarde (.json)</button>
          <label class="button ghost">Restaurer / importer un fichier .json<input type="file" accept=".json,application/json" id="imp" hidden></label>
          <button class="danger ghost" id="reset">Tout effacer sur cet appareil</button></div>
        <p class="muted">${d.envelopes.length} enveloppes · ${d.lines.length} lignes · ${d.snapshots.length} relevés · ${d.flows.length} mouvements · ${(d.debts || []).length} dettes/créances${d.savedAt ? ` · enregistré le ${new Date(d.savedAt).toLocaleString('fr-FR')}` : ''}</p>
      </section>`;
  },
  bind(root, ctx) {
    root.querySelector('#sOn')?.addEventListener('click', () => S.connect());
    root.querySelector('#sNow')?.addEventListener('click', () => S.sync.key ? (S.ready() ? S.syncNow() : S.resume()) : S.resume());
    root.querySelector('#sPass')?.addEventListener('click', async () => { if (!S.ready()) await S.resume(); if (S.ready()) await S.changePassphrase(); ctx.render(); });
    root.querySelector('#sOff')?.addEventListener('click', async () => {
      if (!await confirmBox('Déconnecter cet appareil de Google Drive ? Les données restent dans Drive et sur cet appareil ; la clé mémorisée est effacée.')) return;
      await S.disconnect(); ctx.render();
    });
    const cidf = root.querySelector('#cidf');
    cidf.onsubmit = e => { e.preventDefault(); S.setClientId(cidf.cid.value); toast('Identifiant enregistré'); ctx.render(); };
    const pf = root.querySelector('#pf');
    pf.onsubmit = async e => { e.preventDefault(); await ctx.commit(d => { for (const p of d.persons) p.name = pf[`p:${p.id}`].value.trim() || p.name; }, 'Enregistré'); };
    const sf = root.querySelector('#sf');
    sf.onsubmit = async e => { e.preventDefault(); const v = Math.min(28, Math.max(1, parseNum(sf.day.value) || 1)); await ctx.commit(d => { d.settings.snapshotDay = v; }, 'Enregistré'); };
    const xf = root.querySelector('#xf');
    xf.onsubmit = async e => {
      e.preventDefault();
      const rate = parseNum(xf.rate.value), cur = xf.cur.value.trim().toUpperCase();
      if (!rate || !cur) { toast('Devise et taux requis', 'err'); return; }
      await ctx.commit(d => { d.fx = d.fx.filter(r => !(r.date === xf.date.value && r.currency === cur)); d.fx.push({ date: xf.date.value, currency: cur, rate }); }, 'Taux ajouté');
    };
    const tf = root.querySelector('#tf');
    root.querySelector('#tdef').onclick = () => { for (const [k] of TAX_FIELDS) tf[k].value = num(DEFAULT_TAX[k]); tf.asOf.value = DEFAULT_TAX.asOf; };
    tf.onsubmit = async e => {
      e.preventDefault();
      await ctx.commit(d => { for (const [k] of TAX_FIELDS) d.settings.tax[k] = parseNum(tf[k].value) ?? DEFAULT_TAX[k]; d.settings.tax.asOf = tf.asOf.value; }, 'Fiscalité enregistrée');
    };
    root.querySelector('#exp').onclick = () => exportJSON(ctx.data);
    root.querySelector('#imp').onchange = async e => {
      try {
        const d = JSON.parse(await readFile(e.target.files[0]));
        if (ctx.data.envelopes.length && !await confirmBox('Remplacer toutes les données de cet appareil par le contenu du fichier ?')) return;
        await ctx.replace(d, 'Données importées');
      } catch (err) { alert('Import impossible : ' + err.message); }
    };
    root.querySelector('#reset').onclick = async () => {
      if (!await confirmBox('Effacer toutes les données de ce navigateur ? Pense à télécharger une sauvegarde avant.')) return;
      await ctx.replace(emptyData(), 'Données effacées');
    };
  },
};
