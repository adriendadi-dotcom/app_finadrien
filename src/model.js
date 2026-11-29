// Référentiels : classes d'actifs, types d'enveloppes, fiscalité par défaut.

export const SCHEMA = 'patrimoine/1';

export const CLASS_GROUPS = [
  { id: 'liquidites', name: 'Liquidités' },
  { id: 'garantis', name: 'Fonds garantis' },
  { id: 'obligations', name: 'Obligations' },
  { id: 'actions', name: 'Actions' },
  { id: 'immobilier', name: 'Immobilier' },
  { id: 'dette_privee', name: 'Dette privée' },
  { id: 'crypto', name: 'Crypto-actifs' },
  { id: 'tangibles', name: 'Actifs tangibles' },
  { id: 'creances', name: 'Créances' },
  { id: 'passif', name: 'Passif' },
];

// kind: asset | passif | creance. inAlloc : compte dans l'allocation cible (V1 : sans RP, passif, créances).
export const CLASSES = [
  { id: 'liq_courant', name: 'Comptes courants', group: 'liquidites', kind: 'asset', inAlloc: true, color: '#7FB3D5' },
  { id: 'liq_epargne', name: 'Épargne réglementée & livrets', group: 'liquidites', kind: 'asset', inAlloc: true, color: '#5499C7' },
  { id: 'fonds_euros', name: 'Fonds euros', group: 'garantis', kind: 'asset', inAlloc: true, color: '#48C9B0' },
  { id: 'obligations', name: 'Obligations', group: 'obligations', kind: 'asset', inAlloc: true, color: '#F7DC6F' },
  { id: 'actions', name: 'Actions', group: 'actions', kind: 'asset', inAlloc: true, color: '#2E86C1' },
  { id: 'immo_rp', name: 'Résidence principale', group: 'immobilier', kind: 'asset', inAlloc: false, color: '#A04000' },
  { id: 'immo_locatif', name: 'Immobilier locatif', group: 'immobilier', kind: 'asset', inAlloc: true, color: '#DC7633' },
  { id: 'immo_papier', name: 'Pierre-papier (SCPI…)', group: 'immobilier', kind: 'asset', inAlloc: true, color: '#EB984E' },
  { id: 'dette_privee', name: 'Crowdfunding / dette privée', group: 'dette_privee', kind: 'asset', inAlloc: true, color: '#AF7AC5' },
  { id: 'crypto', name: 'Crypto-actifs', group: 'crypto', kind: 'asset', inAlloc: true, color: '#F39C12' },
  { id: 'tangibles_vin', name: 'Vin', group: 'tangibles', kind: 'asset', inAlloc: true, color: '#922B21' },
  { id: 'tangibles_vehicule', name: 'Véhicules', group: 'tangibles', kind: 'asset', inAlloc: true, color: '#7B7D7D' },
  { id: 'tangibles_autre', name: 'Autres objets', group: 'tangibles', kind: 'asset', inAlloc: true, color: '#A6ACAF' },
  { id: 'creances', name: 'Créances', group: 'creances', kind: 'creance', inAlloc: false, color: '#58D68D' },
  { id: 'passif_immo', name: 'Crédit immobilier', group: 'passif', kind: 'passif', inAlloc: false, color: '#C0392B' },
  { id: 'passif_autre', name: 'Autres crédits & dettes', group: 'passif', kind: 'passif', inAlloc: false, color: '#E74C3C' },
];
export const CLASS = Object.fromEntries(CLASSES.map(c => [c.id, c]));

// perf : suivi de performance par défaut. alloc : répartition par défaut de la ligne principale.
export const ENVELOPE_TYPES = [
  { id: 'courant', name: 'Compte courant', perf: false, alloc: { liq_courant: 100 } },
  { id: 'livret', name: 'Livret / épargne réglementée', perf: true, alloc: { liq_epargne: 100 } },
  { id: 'pel', name: 'PEL / CEL', perf: true, alloc: { liq_epargne: 100 } },
  { id: 'cto', name: 'Compte-titres (CTO)', perf: true, alloc: { actions: 100 } },
  { id: 'pea', name: 'PEA', perf: true, alloc: { actions: 100 } },
  { id: 'assurance_vie', name: 'Assurance-vie', perf: true, alloc: { fonds_euros: 50, actions: 50 } },
  { id: 'per', name: 'PER', perf: true, alloc: { actions: 100 } },
  { id: 'epargne_salariale', name: 'Épargne salariale (PEE/PERCO)', perf: true, alloc: { actions: 100 } },
  { id: 'crypto', name: 'Compte crypto', perf: true, alloc: { crypto: 100 } },
  { id: 'crowdfunding', name: 'Crowdfunding', perf: true, alloc: { dette_privee: 100 } },
  { id: 'scpi', name: 'SCPI en direct', perf: true, alloc: { immo_papier: 100 } },
  { id: 'immobilier', name: 'Immobilier en direct', perf: true, alloc: { immo_rp: 100 } },
  { id: 'collection', name: 'Collection (vin, art…)', perf: true, alloc: { tangibles_vin: 100 } },
  { id: 'vehicule', name: 'Véhicule', perf: false, alloc: { tangibles_vehicule: 100 } },
  { id: 'credit', name: 'Crédit', perf: false, alloc: { passif_autre: 100 } },
  { id: 'autre', name: 'Autre', perf: true, alloc: { actions: 100 } },
];
export const ENV_TYPE = Object.fromEntries(ENVELOPE_TYPES.map(t => [t.id, t]));

// Flux : signe appliqué au montant saisi (positif) du point de vue de l'enveloppe/ligne.
export const FLOW_TYPES = [
  { id: 'apport', name: 'Apport / versement', sign: 1 },
  { id: 'retrait', name: 'Retrait / rachat', sign: -1 },
  { id: 'revenu', name: 'Revenu distribué (dividende, loyer, coupon versé hors enveloppe)', sign: -1 },
  { id: 'achat', name: 'Achat (ligne)', sign: 1 },
  { id: 'vente', name: 'Vente (ligne)', sign: -1 },
  { id: 'info', name: 'Information (frais, dividende réinvesti… sans impact)', sign: 0 },
];
export const FLOW_TYPE = Object.fromEntries(FLOW_TYPES.map(t => [t.id, t]));

// Fiscalité française applicable au 1er janvier 2026 (paramétrable dans l'app).
export const DEFAULT_TAX = {
  asOf: '2026-01-01',
  ir_pfu: 12.8,        // part impôt sur le revenu du PFU
  ps: 18.6,            // prélèvements sociaux, cas général (PEA, CTO, épargne salariale, crypto, PER)
  ps_av: 17.2,         // prélèvements sociaux assurance-vie, épargne logement, immobilier
  ir_av_8ans: 7.5,     // IR assurance-vie après 8 ans (primes < 150 k€)
  av_abattement: 4600, // 9 200 € pour un couple soumis à imposition commune
  ir_pv_immo: 19,      // plus-values immobilières (hors abattements pour durée de détention)
};

export const emptyData = () => ({
  schema: SCHEMA,
  baseCurrency: 'EUR',
  persons: [{ id: 'moi', name: 'Moi' }, { id: 'lauriane', name: 'Lauriane' }],
  envelopes: [], lines: [], snapshots: [], flows: [], fx: [],
  targets: {}, debts: [],
  settings: { snapshotDay: 1, tax: { ...DEFAULT_TAX } },
});
