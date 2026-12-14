// Données FICTIVES pour tester l'appli sans connexion (adresse ?demo).

const CATEGORIES = [
  ['Dépense', 'Alimentation', 'Courses'], ['Dépense', 'Alimentation', 'Boulangerie & pâtisserie'],
  ['Dépense', 'Restauration', 'Restaurants & cafés'], ['Dépense', 'Restauration', 'Livraison'],
  ['Dépense', 'Transport', 'Carburant'], ['Dépense', 'Transport', 'Péages'], ['Dépense', 'Transport', 'Train'],
  ['Dépense', 'Logement', 'Loyer'], ['Dépense', 'Abonnements & numérique', 'Téléphone & internet'],
  ['Dépense', 'Parachutisme', 'Sauts'], ['Dépense', 'Shopping', 'Vêtements'], ['Dépense', 'Maison', 'Bricolage & quincaillerie'],
  ['Dépense', 'Santé', 'Pharmacie'], ['Dépense', 'Loisirs', 'Sorties & événements'],
  ['Revenu', "Rentrées d'argent", 'Salaire'], ['Virement interne', 'Virement interne', 'Entre mes comptes'],
  ['Épargne & Investissement', 'Investissement', "Plan d'épargne"],
].map(([n, c, s]) => ({ n, c, s }));

const REGLES = [
  ['SUPER U|CARREFOUR|LIDL|INTERMARCHE', 'Alimentation', 'Courses'],
  ['BOULANGERIE|FOURNIL', 'Alimentation', 'Boulangerie & pâtisserie'],
  ['VINCI|APRR|SANEF', 'Transport', 'Péages'],
  ['TOTAL|ESSO|RELAIS', 'Transport', 'Carburant'],
  ['SNCF', 'Transport', 'Train'],
  ['UBER \\*EATS|DELIVEROO', 'Restauration', 'Livraison'],
].map(([m, c, s]) => ({ m, n: 'Dépense', c, s, ok: true }));

const MODELES = [
  ['Super U', 'SUPER U 9235595', 'Avoir', 'Alimentation', 'Courses', [35, 120], 6],
  ['Boulangerie du Centre', 'BOULANGERIE DU CENTRE', 'Avoir', 'Alimentation', 'Boulangerie & pâtisserie', [2, 9], 8],
  ['Le Comptoir', 'LE COMPTOIR', 'Avoir', 'Restauration', 'Restaurants & cafés', [12, 45], 3],
  ['Total Energies', 'TOTAL RELAIS 4512', 'Avoir', 'Transport', 'Carburant', [40, 75], 3],
  ['Vinci Autoroutes', 'VINCI AUTOROUTES', 'Avoir', 'Transport', 'Péages', [8.2, 8.2], 1],
  ['Club para', 'CLUB PARA 77', 'Avoir', 'Parachutisme', 'Sauts', [30, 160], 2],
  ['Pharmacie', 'PHARMACIE DU MARCHE', 'Avoir', 'Santé', 'Pharmacie', [6, 30], 1],
  ['Brico Dépôt', 'BRICO DEPOT', 'Avoir', 'Maison', 'Bricolage & quincaillerie', [15, 140], 1],
];

const FIXES = [
  [-20, 'Virement vers Propriétaire', 'Dépense', 'Logement', 'Eau'],
  [-45, 'Prélèvement Fournisseur énergie', 'Dépense', 'Logement', 'Électricité & gaz'],
  [-11.98, 'Opérateur mobile', 'Dépense', 'Abonnements & numérique', 'Téléphone & internet'],
  [-82.17, 'Assurance auto', 'Dépense', 'Assurances & mutuelle', 'Assurances'],
  [-13.99, 'Plateforme vidéo', 'Dépense', 'Abonnements & numérique', 'Streaming & TV'],
  [-150, 'Plan d\'épargne ETF', 'Épargne & Investissement', 'Investissement', "Plan d'épargne"],
  [6.12, 'Intérêts', 'Revenu', "Rentrées d'argent", 'Revenus financiers'],
];
const AMAZON = [
  { tot: 24.99, articles: [{ nom: 'Pince à dénuder automatique', q: 1, prix: 24.99 }], cat: 'Bricolage' },
  { tot: 15.98, articles: [{ nom: 'Verre trempé pour téléphone', q: 2, prix: 7.99 }], cat: 'Téléphone' },
  { tot: 42.5, articles: [{ nom: 'Livre de cuisine', q: 1, prix: 19.9 }, { nom: 'Gourde isotherme', q: 1, prix: 22.6 }], cat: '' },
];

function hasard(graine) {
  let x = graine;
  return () => { x = (x * 1103515245 + 12345) % 2147483648; return x / 2147483648; };
}
const iso = (d) => d.toISOString().slice(0, 10);
const ilYa = (j) => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - j); return d; };

export function donneesDemo() {
  const r = hasard(42);
  const ops = [];
  let n = 0;
  for (let j = 400; j >= 2; j--) {
    const d = ilYa(j);
    const date = iso(d);
    if (d.getDate() === 1) {
      ops.push({ id: 'd' + n++, banque: 'Trade Republic', compte: 'Compte courant', date, montant: -480, libelle: 'Virement vers Propriétaire',
        brut: 'Outgoing transfer for PROPRIETAIRE', type: 'Virement', n: 'Dépense', c: 'Logement', s: 'Loyer', etat: 'ok', src: 'hist' });
      ops.push({ id: 'd' + n++, banque: 'Trade Republic', compte: 'Compte courant', date, montant: 2025.69, libelle: 'Virement reçu de Employeur',
        brut: 'Incoming transfer from EMPLOYEUR', type: 'Virement', n: 'Revenu', c: "Rentrées d'argent", s: 'Salaire', etat: 'ok', src: 'hist' });
      for (const [m, lib, n2, c, s2] of FIXES) {
        ops.push({ id: 'd' + n++, banque: 'Trade Republic', compte: 'Compte courant', date, montant: m, libelle: lib, n: n2, c, s: s2, etat: 'ok', src: 'hist' });
      }
    }
    if (d.getDate() === 12 && r() < 0.7) {
      ops.push({ id: 'amz' + d.getMonth(), banque: 'Trade Republic', compte: 'Compte courant', date, montant: -AMAZON[d.getMonth() % AMAZON.length].tot,
        libelle: 'Amazon', brut: 'AMAZON PAYMENTS', n: 'Dépense', c: 'Shopping', s: 'Achats en ligne', etat: 'ok', src: 'hist' });
    }
    for (const [lib, brut, type, c, s, [min, max], parMois] of MODELES) {
      if (r() < parMois / 30) {
        const montant = -Math.round((min + r() * (max - min)) * 100) / 100;
        const banque = r() < 0.8 ? 'Trade Republic' : 'BoursoBank';
        ops.push({ id: 'd' + n++, banque, compte: 'Compte courant', date, montant, libelle: lib, brut, type,
          n: 'Dépense', c, s, etat: 'ok', src: 'hist' });
      }
    }
  }
  ops.push({ id: 'd' + n++, banque: 'BoursoBank', compte: 'Compte courant', date: iso(ilYa(300)), montant: -23.9, libelle: 'Paiement inconnu',
    brut: 'CARTE XYZ SARL', type: '', n: 'À déterminer', c: '', s: '', etat: 'a_verifier', src: 'hist' });

  // À trier : ce que la synchro de la nuit aurait apporté
  const hier = iso(ilYa(1)), avantHier = iso(ilYa(2));
  ops.push(
    { id: 'tr-a', banque: 'Trade Republic', compte: 'Compte courant', date: hier, montant: -8.2, libelle: '', brut: '', type: '', etat: 'a_faire', src: 'synchro' },
    { id: 'tr-b', banque: 'Trade Republic', compte: 'Compte courant', date: hier, montant: -98.94, libelle: '', brut: '', type: '', etat: 'a_faire', src: 'synchro' },
    { id: 'tr-c', banque: 'Trade Republic', compte: 'Compte courant', date: hier, montant: -31.74, libelle: '', brut: '', type: '', etat: 'a_faire', src: 'synchro' },
    { id: 'bo-a', banque: 'BoursoBank', compte: 'Compte courant', date: avantHier, montant: -12, libelle: 'Sncf-Voyageurs',
      brut: 'CARTE 13/12/26 SNCF-VOYAGEURS CB*0000', type: '', etat: 'a_faire', src: 'synchro' },
    { id: 'tr-d', banque: 'Trade Republic', compte: 'Compte courant', date: avantHier, montant: -100, libelle: '', brut: '', type: '', etat: 'a_faire', src: 'synchro' },
  );

  const dans = (j) => iso(ilYa(-j));
  const commandes = ops.filter((o) => o.id.startsWith('amz')).map((o, i) => {
    const a = AMAZON[+o.id.slice(3) % AMAZON.length];
    return { d: o.date, n: '000-000000' + i, dest: 'Domicile – Ville', tot: a.tot, articles: a.articles, statut: 'moi', info: 'Payée par toi',
      cat: a.cat, note: '', prel: [{ id: o.id, d: o.date, m: a.tot, banque: o.banque }] };
  });
  commandes.push({ d: iso(ilYa(40)), n: '000-0000099', dest: 'Proche – Autre ville', tot: 35, articles: [{ nom: 'Jeu de société', q: 1, prix: 35 }],
    statut: 'autre', info: "Aucun prélèvement de ce montant : payée par quelqu'un d'autre", cat: '', note: '', prel: [] });
  const an = String(new Date().getFullYear());
  const articles = [], tickets = [];
  const PRODUITS = [['Alimentaire', 'Beurre, lait & crème', 'Lait', 'LAIT DEMI ECR 1L', 1.05], ['Alimentaire', 'Pâtes, riz & féculents', 'Pâtes', 'PATES COQUILLETTES', 0.89],
    ['Achats', 'Hygiène & beauté', 'Dentifrice', 'COLGATE MAX WHITE', 2.45], ['Alimentaire', 'Viande & volaille', 'Poulet', 'FILET POULET X2', 6.9],
    ['Alimentaire', 'Fruits & légumes', 'Bananes', 'BANANE CAT 1', 1.99], ['Achats', 'Entretien', 'Liquide vaisselle', 'PAIC CITRON', 1.6]];
  for (let i = 0; i < 14; i++) {
    const d = `${an}-${String(1 + Math.floor(i * 11 / 14)).padStart(2, '0')}-${String(3 + i).padStart(2, '0')}`;
    if (d > iso(ilYa(0))) continue;
    const t = 'T' + String(i + 1).padStart(3, '0');
    let tot = 0;
    PRODUITS.forEach(([type, rayon, p, lib, prix], k) => { if ((i + k) % 3) { articles.push({ d, t, type, rayon, p, lib, q: 1, kg: 0, prix }); tot += prix; } });
    tickets.push({ t, d, h: '18:30', mag: 'Supermarché', tot: Math.round(tot * 100) / 100, payeur: i === 4 ? 'Maman / remboursé' : 'Moi', nb: 4, rem: '' });
  }
  const moisInv = Array.from({ length: 12 }, (_, i) => iso(ilYa(30 * (11 - i))).slice(0, 7));
  const annexes = {
    amazon: { annee: +an, etiquettes: ['Achats', 'Bricolage', 'Téléphone', 'Cadeaux'], commandes, dernierImport: iso(ilYa(2)) },
    courses: { tickets, articles },
    invest: {
      tr: {
        periode: [iso(ilYa(360)), iso(ilYa(5))], cours_le: iso(ilYa(2)), mois: moisInv,
        serie: { cout: moisInv.map((_, i) => 150 * (i + 1)), valeur: { ETF: moisInv.map((_, i) => 150 * (i + 1) * (1 + i / 80)), Crypto: moisInv.map((_, i) => 40 + i * 6) } },
        revenus: Object.fromEntries(moisInv.map((m, i) => [m, { 'Dividendes': i % 3 ? 0 : 4.2, 'Intérêts': 6.12, 'Saveback & bonus': 3 }])),
        poche: Object.fromEntries(moisInv.map((m) => [m, 150])),
        positions: [
          { nom: 'MSCI World (Acc)', isin: 'XX0000000001', env: 'CTO', classe: 'ETF', parts: 18.4, cout: 1500, prix: 92.1, prix_date: iso(ilYa(2)), valeur: 1694.6, realise: 0, dividendes: 0, marche: true,
            mouv: [{ d: iso(ilYa(300)), t: 'Achat', parts: 9.2, eur: 750 }, { d: iso(ilYa(100)), t: 'Achat', parts: 9.2, eur: 750 }] },
          { nom: 'S&P 500 (Acc)', isin: 'XX0000000002', env: 'PEA', classe: 'ETF', parts: 3, cout: 300, prix: 105, prix_date: iso(ilYa(2)), valeur: 315, realise: 0, dividendes: 0, marche: true, mouv: [] },
          { nom: 'Bitcoin', isin: 'BTC', env: 'CTO', classe: 'Crypto', parts: 0.0021, cout: 80, prix: 50000, prix_date: iso(ilYa(2)), valeur: 105, realise: 0, dividendes: 0, marche: true, mouv: [] },
          { nom: 'Action vendue', isin: 'XX0000000003', env: 'CTO', classe: 'Actions', parts: 0, cout: 0, prix: 0, prix_date: null, valeur: 0, realise: 12.4, dividendes: 1.1, marche: false, mouv: [] },
        ],
      },
      comptes: [{ banque: 'Trade Republic', compte: 'Compte courant', solde: 840 }, { banque: 'BoursoBank', compte: 'Compte courant', solde: 65 }],
      autres: [{ nom: 'Livret A', verse: 1200, rem: 'Virements cumulés, hors intérêts.' }],
    },
    simulation: {
      annee: +an + 1, copies: ['Parachutisme', 'Alimentation', 'Transport'], investMensuel: 0,
      fixes: [{ j: 2, m: 2025.69, n: 'Revenu', c: "Rentrées d'argent", s: 'Salaire', lib: 'Salaire' }, { j: 5, m: -480, n: 'Dépense', c: 'Logement', s: 'Loyer', lib: 'Loyer' },
        { j: 5, m: -20, n: 'Dépense', c: 'Logement', s: 'Eau', lib: 'Eau' }, { j: 8, m: -82.17, n: 'Dépense', c: 'Assurances & mutuelle', s: 'Assurances', lib: 'Assurance' }],
      note: 'Données fictives de démonstration.',
    },
    amazonLabels: {},
  };
  return {
    ops,
    annexes,
    regles: REGLES,
    categories: CATEGORIES,
    previsions: [{ id: 'p1', libelle: 'Week-end chez les parents', du: iso(ilYa(3)), au: hier, montant: null,
      n: 'Dépense', c: 'Transport', s: 'Péages' }],
    etat: {
      debutSynchro: { 'Trade Republic': iso(ilYa(10)), BoursoBank: iso(ilYa(10)) },
      derniereSynchro: ilYa(1).toISOString().slice(0, 10) + 'T22:55:00Z',
      dernierImportCsv: iso(ilYa(9)),
      consentements: { 'Trade Republic': dans(12), BoursoBank: dans(170) },
    },
  };
}
