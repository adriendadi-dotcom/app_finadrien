# Patrimoine — V1 locale

Application de suivi de patrimoine (PWA statique, sans serveur). Les données sont chiffrées sur l'appareil (AES-256-GCM, clé dérivée de la phrase de passe par PBKDF2) puis stockées dans le Google Drive de chaque utilisateur. Ce dépôt ne contient aucune donnée personnelle.

## Utiliser
- Ouvrir l'adresse GitHub Pages du dépôt (déployée automatiquement à chaque push sur `main`).
- Paramètres → Synchronisation → « Connecter Google Drive ».
- Sur iPhone/iPad : Safari → Partager → « Sur l'écran d'accueil ».

## Développer
```
npm install
npm run dev     # serveur local
npm test        # tests des calculs (vitest)
npm run build   # produit dist/index.html (fichier unique)
```

## Structure
- `src/model.js` : classes d'actifs, types d'enveloppes, types de mouvements, fiscalité par défaut (au 01/01/2026).
- `src/calc.js` : calculs purs — valorisation, lissage, TWR (Dietz modifiée chaînée), TRI (XIRR), allocation, crédit amortissable, valeur liquidative.
- `src/store.js` : persistance (IndexedDB), migration de schéma, import/export.
- `src/views/*` : écrans.
- `src/crypto.js`, `src/drive.js`, `src/sync.js` : chiffrement, accès Drive (permission `drive.file`), synchronisation et conflits.

## Format de données (`patrimoine/1`)
`persons`, `envelopes` (type, devise, propriétaires et quotes-parts, ouverture/clôture, suivi de performance, crédit, paramètres de liquidation), `lines` (répartition par classe en %), `snapshots` (date, commentaire, valeur par ligne), `flows` (apports, retraits, revenus, achats, ventes), `fx` (taux datés, unités pour 1 €), `targets` (allocation cible), `debts` (dettes et créances personnelles), `settings`.
