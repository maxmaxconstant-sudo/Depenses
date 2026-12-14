// Import de l'export CSV officiel de Trade Republic (« Export des transactions »).
// Il apporte ce que la synchro bancaire n'a pas : nom du commerçant, heure, code d'activité.

export const BANQUE_TR = 'Trade Republic';
export const COMPTE_COURANT = 'Compte courant';

/** Lit un CSV (guillemets, virgules ou points-virgules) en tableau d'objets. */
export function lireCSV(texte) {
  texte = texte.replace(/^﻿/, '');
  const premiere = texte.slice(0, texte.indexOf('\n'));
  const sep = (premiere.match(/;/g) || []).length > (premiere.match(/,/g) || []).length ? ';' : ',';
  const lignes = [];
  let champ = '', ligne = [], guillemets = false;
  for (let i = 0; i < texte.length; i++) {
    const ch = texte[i];
    if (guillemets) {
      if (ch === '"' && texte[i + 1] === '"') { champ += '"'; i++; }
      else if (ch === '"') guillemets = false;
      else champ += ch;
    } else if (ch === '"') guillemets = true;
    else if (ch === sep) { ligne.push(champ); champ = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && texte[i + 1] === '\n') i++;
      ligne.push(champ); champ = '';
      if (ligne.some((c) => c !== '')) lignes.push(ligne);
      ligne = [];
    } else champ += ch;
  }
  if (champ !== '' || ligne.length) { ligne.push(champ); if (ligne.some((c) => c !== '')) lignes.push(ligne); }
  const entete = (lignes.shift() || []).map((h) => h.trim());
  return lignes.map((l) => Object.fromEntries(entete.map((h, i) => [h, (l[i] ?? '').trim()])));
}

const TYPES = {
  CARD_TRANSACTION: 'Avoir', CARD_TRANSACTION_INTERNATIONAL: 'Avoir',
  TRANSFER_INSTANT_INBOUND: 'Virement', TRANSFER_INSTANT_OUTBOUND: 'Virement',
  TRANSFER_INBOUND: 'Virement', TRANSFER_OUTBOUND: 'Virement',
  CUSTOMER_INBOUND: 'Virement', CUSTOMER_OUTBOUND_REQUEST: 'Virement', CUSTOMER_INPAYMENT: 'Virement',
  TRANSFER_DIRECT_DEBIT_INBOUND: 'Prelevement bancaire',
  DIVIDEND: 'Rendement', INTEREST_PAYMENT: 'Intérêts',
  BENEFITS_SAVEBACK: 'Bonus', BONUS: 'Bonus', STOCKPERK: 'Bonus',
  BUY: "Exécution d'ordre", SELL: "Exécution d'ordre", PRIVATE_MARKET_BUY: "Exécution d'ordre",
};

const casse = (s) => s.toLowerCase().replace(/(^|[\s'’\-/.*])(\p{L})/gu, (_, a, b) => a + b.toUpperCase());

function libelleLisible(r, montant) {
  const nom = (r.name || r.counterparty_name || '').trim();
  const t = r.type || '';
  if (t.startsWith('CARD_')) return casse(nom || r.description);
  if (t === 'TRANSFER_DIRECT_DEBIT_INBOUND') {
    const m = (r.description || '').match(/transfer to (.+?) \(/i);
    return 'Prélèvement ' + casse(m ? m[1] : nom);
  }
  if (/TRANSFER|CUSTOMER/.test(t) && nom) return (montant < 0 ? 'Virement vers ' : 'Virement reçu de ') + casse(nom);
  if (t === 'DIVIDEND') return 'Dividende ' + nom;
  if (t === 'INTEREST_PAYMENT') return 'Intérêts';
  return casse(nom || r.description || t);
}

/** Lignes du CSV utiles : compte courant (DEFAULT), mouvements d'argent. */
export function lignesUtiles(lignes) {
  if (!lignes.length || !('transaction_id' in lignes[0]) || !('amount' in lignes[0])) {
    throw new Error("Ce fichier ne ressemble pas à l'export Trade Republic.");
  }
  return lignes
    .filter((r) => (r.account_type || 'DEFAULT') === 'DEFAULT' && ['CASH', 'TRADING'].includes(r.category))
    .map((r) => {
      const montant = Math.round(parseFloat(r.amount) * 100) / 100;
      return {
        id: r.transaction_id,
        date: r.date || (r.datetime || '').slice(0, 10),
        heure: r.datetime || '',
        montant,
        brut: (r.description || r.name || '').replace(/\s+/g, ' ').trim(),
        type: TYPES[r.type] || 'Autre',
        libelle: libelleLisible(r, montant),
        commercant: (r.name || '').trim(),
        mcc: r.mcc_code || '',
      };
    })
    .filter((r) => r.id && r.date && Number.isFinite(r.montant) && r.montant !== 0);
}

const jours = (a, b) => Math.round((new Date(a) - new Date(b)) / 86400000);
const idSur = (s) => s.replace(/[^A-Za-z0-9_-]/g, '');

/**
 * Rapproche les lignes du CSV des opérations Trade Republic déjà connues.
 * - même montant, date identique d'abord, puis à 2 jours près ;
 * - opération trouvée sans libellé (venue de la synchro) → on la complète ;
 * - opération trouvée avec libellé (historique) → rien à faire ;
 * - rien trouvé : on crée l'opération si elle est récente (après `debut`), sinon on l'ignore.
 */
export function rapprocher(lignes, ops, debut) {
  const tr = ops.filter((o) => o.banque === BANQUE_TR && o.compte === COMPTE_COURANT);
  const dejaLies = new Set(tr.filter((o) => o.csvId).map((o) => o.csvId));
  const libres = tr.filter((o) => !o.csvId);
  const pris = new Set();
  const resultat = { completer: [], creer: [], deja: 0, ignorees: 0, derniere: '' };
  const aTraiter = [];

  for (const l of lignes) {
    if (l.date > resultat.derniere) resultat.derniere = l.date;
    if (dejaLies.has(l.id)) { resultat.deja++; continue; }
    aTraiter.push(l);
  }
  const lier = (l, o) => {
    pris.add(o.id);
    if (o.brut) { resultat.deja++; return; }
    resultat.completer.push({ op: o, champs: {
      brut: l.brut, type: l.type, libelle: l.libelle, commercant: l.commercant,
      heure: l.heure, mcc: l.mcc, csvId: l.id,
    } });
  };
  const restants = [];
  for (const l of aTraiter) {               // 1er passage : même date, même montant
    const o = libres.find((x) => !pris.has(x.id) && x.date === l.date && Math.abs(x.montant - l.montant) < 0.005);
    if (o) lier(l, o); else restants.push(l);
  }
  for (const l of restants) {               // 2e passage : à 2 jours près
    const o = libres
      .filter((x) => !pris.has(x.id) && Math.abs(x.montant - l.montant) < 0.005 && Math.abs(jours(x.date, l.date)) <= 2)
      .sort((a, b) => Math.abs(jours(a.date, l.date)) - Math.abs(jours(b.date, l.date)))[0];
    if (o) { lier(l, o); continue; }
    if (debut && l.date >= debut) {
      resultat.creer.push({
        id: 'trc-' + idSur(l.id), banque: BANQUE_TR, compte: COMPTE_COURANT, date: l.date, montant: l.montant,
        libelle: l.libelle, brut: l.brut, type: l.type, commercant: l.commercant, heure: l.heure, mcc: l.mcc,
        csvId: l.id, src: 'csv', etat: 'a_faire', n: null, c: null, s: null, note: '',
      });
    } else resultat.ignorees++;
  }
  return resultat;
}
