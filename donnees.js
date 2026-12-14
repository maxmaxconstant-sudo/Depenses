// Couche de données : Firebase (synchro temps réel, réservé au propriétaire) ou démo locale.
//
// Firestore :
//   dep_mois/{AAAA-MM}     { ops: { <id>: opération } }   ← un document par mois (peu de lectures)
//   dep_config/regles      { liste: [{m, n, c, s, ok}] }   ← règles de labellisation
//   dep_config/categories  { liste: [{n, c, s}] }
//   dep_config/etat        { debutSynchro, derniereSynchro, consentements, dernierImportCsv, ... }
//   dep_previsions/{id}    { libelle, du, au, montant, n, c, s }
//   dep_config/annexe_*    { json, maj }  ← reprise de l'ancien dashboard : amazon, courses, invest, simulation
//   dep_config/amazon_labels { labels: { <n° de commande>: { cat } } }
// Les règles de sécurité réservent tout cela au propriétaire ; la synchro nocturne écrit
// avec un compte de service (hors de ce code public).
import { firebaseConfig } from './firebase-config.js';
import { donneesDemo } from './demo.js';

const SDK = 'https://www.gstatic.com/firebasejs/10.14.1/';
export const modeDemo = new URLSearchParams(location.search).has('demo')
  || !firebaseConfig.apiKey || firebaseConfig.apiKey === 'A_REMPLACER';

export const moisDe = (date) => date.slice(0, 7);

export function demarrer(cb) {
  return modeDemo ? storeDemo(cb) : storeFirebase(cb);
}

// Annexes du dashboard : JSON stocké en texte (Firestore refuse les tableaux imbriqués)
const NOMS_ANNEXES = ['amazon', 'courses', 'invest', 'simulation'];
const cacheAnnexes = {};
function lireAnnexes(config) {
  const out = {};
  for (const nom of NOMS_ANNEXES) {
    const d = config['annexe_' + nom];
    if (!d?.json) continue;
    const cle = d.maj + ':' + d.json.length;
    if (cacheAnnexes[nom]?.cle !== cle) {
      try { cacheAnnexes[nom] = { cle, v: JSON.parse(d.json) }; } catch { continue; }
    }
    out[nom] = cacheAnnexes[nom].v;
  }
  out.amazonLabels = config.amazon_labels?.labels || {};
  return out;
}

const groupeParMois = (liste) => {
  const g = new Map();
  for (const x of liste) {
    const m = moisDe(x.op ? x.op.date : x.date);
    if (!g.has(m)) g.set(m, []);
    g.get(m).push(x);
  }
  return g;
};

/* ===================== Firebase ===================== */
async function storeFirebase(cb) {
  const [appMod, fa, fs] = await Promise.all([
    import(SDK + 'firebase-app.js'),
    import(SDK + 'firebase-auth.js'),
    import(SDK + 'firebase-firestore.js'),
  ]);
  const app = appMod.initializeApp(firebaseConfig);
  const auth = fa.getAuth(app);
  const db = fs.initializeFirestore(app, {
    localCache: fs.persistentLocalCache({ tabManager: fs.persistentMultipleTabManager() }),
  });
  const refMois = (m) => fs.doc(db, 'dep_mois', m);
  const refConfig = (nom) => fs.doc(db, 'dep_config', nom);
  const chemin = (id, champ) => new fs.FieldPath('ops', id, champ);

  const signaler = (e) => {
    if (e.code === 'permission-denied') cb.surAcces(false);
    else cb.surErreur('Problème de synchronisation : ' + (e.message || e));
  };

  let desabonnements = [];
  const arreter = () => { desabonnements.forEach((f) => f()); desabonnements = []; };
  fa.getRedirectResult(auth).catch(signaler);

  fa.onAuthStateChanged(auth, (user) => {
    arreter();
    cb.surUtilisateur(user);
    if (!user) return;
    const etat = { mois: null, config: null, previsions: null };
    const emettre = () => {
      if (!etat.mois || !etat.config || !etat.previsions) return;
      const ops = [];
      for (const d of etat.mois) for (const [id, o] of Object.entries(d.ops || {})) ops.push({ ...o, id });
      cb.surDonnees({
        ops,
        regles: etat.config.regles?.liste || [],
        categories: etat.config.categories?.liste || [],
        etat: etat.config.etat || {},
        previsions: etat.previsions,
        annexes: lireAnnexes(etat.config),
        enAttente: etat.enAttente,
      });
    };
    desabonnements.push(fs.onSnapshot(fs.collection(db, 'dep_mois'), { includeMetadataChanges: true }, (snap) => {
      etat.mois = snap.docs.map((d) => d.data());
      etat.enAttente = snap.metadata.hasPendingWrites;
      emettre();
    }, signaler));
    desabonnements.push(fs.onSnapshot(fs.collection(db, 'dep_config'), (snap) => {
      etat.config = Object.fromEntries(snap.docs.map((d) => [d.id, d.data()]));
      emettre();
    }, signaler));
    desabonnements.push(fs.onSnapshot(fs.collection(db, 'dep_previsions'), (snap) => {
      etat.previsions = snap.docs.map((d) => ({ ...d.data(), id: d.id }));
      emettre();
    }, signaler));
  });

  // Met à jour des champs de plusieurs opérations, un document par mois.
  async function majChamps(liste) {   // liste : [{op, champs}]
    const lots = [...groupeParMois(liste)];
    for (let i = 0; i < lots.length; i += 400) {
      const batch = fs.writeBatch(db);
      for (const [m, items] of lots.slice(i, i + 400)) {
        const args = [];
        for (const { op, champs } of items) for (const [k, v] of Object.entries(champs)) args.push(chemin(op.id, k), v ?? null);
        batch.update(refMois(m), ...args);
      }
      await batch.commit();
    }
  }

  async function ecrireOps(ops, progression) {
    const lots = [...groupeParMois(ops)];
    for (let i = 0; i < lots.length; i += 20) {
      const batch = fs.writeBatch(db);
      for (const [m, items] of lots.slice(i, i + 20)) {
        const contenu = {};
        for (const o of items) { const { id, ...reste } = o; contenu[id] = reste; }
        batch.set(refMois(m), { ops: contenu }, { merge: true });
      }
      await batch.commit();
      progression?.(Math.min(i + 20, lots.length), lots.length);
    }
  }

  return {
    connexion: async () => {
      const fournisseur = new fa.GoogleAuthProvider();
      try { await fa.signInWithPopup(auth, fournisseur); } catch (e) {
        if (['auth/popup-blocked', 'auth/operation-not-supported-in-this-environment'].includes(e.code)) {
          await fa.signInWithRedirect(auth, fournisseur);
        } else if (e.code !== 'auth/popup-closed-by-user' && e.code !== 'auth/cancelled-popup-request') throw e;
      }
    },
    deconnexion: () => fa.signOut(auth),
    majChamps,
    creer: (ops) => ecrireOps(ops),
    majEtat: (champs) => fs.setDoc(refConfig('etat'), champs, { merge: true }),
    ajouterCategorie: (cat, toutes) => fs.setDoc(refConfig('categories'), { liste: [...toutes, cat] }, { merge: true }),
    ajouterPrevision: (p) => fs.addDoc(fs.collection(db, 'dep_previsions'), p),
    supprimerPrevision: (id) => fs.deleteDoc(fs.doc(db, 'dep_previsions', id)),
    etiqueterCommande: (n, cat) => fs.setDoc(refConfig('amazon_labels'), { labels: { [n]: { cat } } }, { merge: true }),
    async importerHistorique(h, progression) {
      await fs.setDoc(refConfig('regles'), { liste: h.regles, maj: new Date().toISOString() });
      await fs.setDoc(refConfig('categories'), { liste: h.categories });
      await fs.setDoc(refConfig('etat'), { debutSynchro: h.debutSynchro, historique: h.genere }, { merge: true });
      await ecrireOps(h.operations, progression);
    },
  };
}

/* ===================== Démo (données fictives, rien n'est envoyé) ===================== */
function storeDemo(cb) {
  const d = donneesDemo();
  const emettre = () => cb.surDonnees({ ...d, ops: d.ops.map((o) => ({ ...o })) });
  setTimeout(() => { cb.surUtilisateur({ email: 'demo', displayName: 'Démo' }); emettre(); });
  const parId = (id) => d.ops.find((o) => o.id === id);
  return {
    connexion: async () => {},
    deconnexion: async () => { location.search = ''; },
    async majChamps(liste) { for (const { op, champs } of liste) Object.assign(parId(op.id), champs); emettre(); },
    async creer(ops) { for (const o of ops) { const x = parId(o.id); if (x) Object.assign(x, o); else d.ops.push({ ...o }); } emettre(); },
    async majEtat(champs) { Object.assign(d.etat, champs); emettre(); },
    async ajouterCategorie(cat) { d.categories.push(cat); emettre(); },
    async ajouterPrevision(p) { d.previsions.push({ ...p, id: 'p' + Date.now() }); emettre(); },
    async supprimerPrevision(id) { d.previsions = d.previsions.filter((p) => p.id !== id); emettre(); },
    async etiqueterCommande(n, cat) { d.annexes.amazonLabels[n] = { cat }; emettre(); },
    async importerHistorique(h, progression) {
      d.regles = h.regles; d.categories = h.categories; Object.assign(d.etat, { debutSynchro: h.debutSynchro });
      await this.creer(h.operations); progression?.(1, 1);
    },
  };
}
