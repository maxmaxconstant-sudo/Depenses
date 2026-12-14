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
  return {
    ops,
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
