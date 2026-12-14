import { demarrer, modeDemo, moisDe } from './donnees.js';
import { preparer, suggerer, texteLabel, cleLabel } from './regles.js';
import { lireCSV, lignesUtiles, rapprocher, BANQUE_TR } from './csv-tr.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const euros = (m, signe = false) => {
  const t = Math.abs(m).toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' });
  return signe ? (m < 0 ? '−' : '+') + t : t;
};
const aujourdhui = () => new Date().toLocaleDateString('sv-SE');      // AAAA-MM-JJ, heure locale
const joursDepuis = (iso) => Math.floor((new Date(aujourdhui()) - new Date(iso.slice(0, 10))) / 86400000);
const sansAccents = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const NOMS_BANQUES = { 'Trade Republic': 'Trade Republic', BoursoBank: 'BoursoBank' };

const etat = {
  ops: [], regles: [], categories: [], previsions: [], config: {},
  vue: 'trier', recherche: '', limite: 150, mois: null, catOuverte: null, ctx: null, charge: false,
};
let store = null;

/* ===================== Démarrage ===================== */
store = await demarrer({
  surUtilisateur(user) {
    $('#ecran-connexion').hidden = !!user;
    $('#appli').hidden = !user;
    if (!user) $('#msg-connexion').textContent = '';
  },
  surAcces(ok) {
    if (ok) return;
    $('#appli').hidden = true;
    $('#ecran-connexion').hidden = false;
    $('#msg-connexion').textContent = 'Accès réservé au propriétaire de l\'appli. Déconnecte-toi et utilise le bon compte Google.';
    $('#btn-connexion').textContent = 'Changer de compte';
    $('#btn-connexion').onclick = () => store.deconnexion();
  },
  surDonnees(d) {
    etat.ops = d.ops; etat.regles = d.regles; etat.categories = d.categories;
    etat.previsions = d.previsions; etat.config = d.etat || {}; etat.enAttente = d.enAttente;
    etat.ctx = preparer(etat.ops, etat.regles, etat.previsions);
    etat.charge = true;
    rendre();
  },
  surErreur(msg) { toast(msg); },
});

$('#btn-connexion').addEventListener('click', () => store.connexion().catch((e) => {
  $('#msg-connexion').textContent = 'Connexion impossible : ' + (e.code || e.message);
}));

/* ===================== Rendu ===================== */
function rendre() {
  if (!etat.charge) return;
  const aTrier = etat.ops.filter((o) => o.etat === 'a_faire');
  const c = $('#compteur-trier');
  c.hidden = !aTrier.length; c.textContent = aTrier.length;
  $('#titre-vue').textContent = { trier: 'À trier', operations: 'Opérations', bilan: 'Bilan' }[etat.vue];
  rendreEtatSynchro();
  rendreBandeaux(aTrier);
  $('#bandeaux').hidden = etat.vue !== 'trier';
  for (const v of ['trier', 'operations', 'bilan']) $('#vue-' + v).hidden = etat.vue !== v;
  document.querySelectorAll('.onglets button').forEach((b) => b.classList.toggle('actif', b.dataset.vue === etat.vue));
  if (etat.vue === 'trier') rendreTrier(aTrier);
  if (etat.vue === 'operations') rendreOperations();
  if (etat.vue === 'bilan') rendreBilan();
}

function rendreEtatSynchro() {
  const d = etat.config.derniereSynchro;
  let t = '';
  if (modeDemo) t = 'Démo';
  else if (d) {
    const dt = new Date(d);
    const j = joursDepuis(dt.toLocaleDateString('sv-SE'));
    const h = dt.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
    t = 'Synchro ' + (j === 0 ? `à ${h}` : j === 1 ? `hier ${h}` : `il y a ${j} j`);
  }
  $('#etat-synchro').textContent = t;
}

function rendreBandeaux(aTrier) {
  const b = [];
  const cfg = etat.config;
  if (cfg.erreur) b.push({ alerte: true, texte: 'Dernière synchro en échec : ' + cfg.erreur });
  for (const [banque, fin] of Object.entries(cfg.consentements || {})) {
    const reste = -joursDepuis(fin);
    if (reste <= 15) b.push({ alerte: true, texte: reste < 0
      ? `L'accès ${banque} a expiré : demande à Jarvis de relancer la connexion.`
      : `L'accès ${banque} expire dans ${reste} jour${reste > 1 ? 's' : ''} : demande à Jarvis de le renouveler.` });
  }
  const sansNom = aTrier.filter((o) => o.banque === BANQUE_TR && !o.brut).length;
  const dernier = cfg.dernierImportCsv;
  const vieux = !dernier || joursDepuis(dernier) > 7;
  if (sansNom || vieux) {
    let t = sansNom ? `${sansNom} paiement${sansNom > 1 ? 's' : ''} Trade Republic sans nom de commerçant.` : '';
    if (vieux) t += (t ? ' ' : '') + (dernier ? `Dernier import du relevé il y a ${joursDepuis(dernier)} jours.` : 'Relevé Trade Republic jamais importé.');
    b.push({ texte: t, bouton: 'Importer', action: 'csv' });
  }
  $('#bandeaux').innerHTML = b.map((x, i) => `<div class="bandeau${x.alerte ? ' alerte' : ''}"><p>${esc(x.texte)}</p>${
    x.bouton ? `<button type="button" data-bandeau="${i}">${esc(x.bouton)}</button>` : ''}</div>`).join('');
  $('#bandeaux').querySelectorAll('[data-bandeau]').forEach((el) => {
    el.onclick = () => action(b[+el.dataset.bandeau].action);
  });
}

const titreJour = (iso) => {
  const j = joursDepuis(iso);
  if (j === 0) return "Aujourd'hui";
  if (j === 1) return 'Hier';
  return new Date(iso + 'T12:00:00').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
};
const heureDe = (o) => (o.heure ? new Date(o.heure).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) : '');
const nomOp = (o) => o.libelle || o.commercant || (o.brut ? o.brut : '');
const parDateDesc = (a, b) => (a.date === b.date ? String(b.heure || '').localeCompare(String(a.heure || '')) : a.date < b.date ? 1 : -1);

function rendreTrier(aTrier) {
  const vue = $('#vue-trier');
  const revoir = etat.ops.filter((o) => o.etat === 'a_verifier').sort(parDateDesc);
  let h = '';
  if (!aTrier.length) {
    h += `<div class="vide"><strong>Tout est trié.</strong>Les paiements d'aujourd'hui arriveront après la synchro de 23h55.</div>`;
  }
  let jourCourant = '';
  for (const o of [...aTrier].sort(parDateDesc)) {
    if (o.date !== jourCourant) { jourCourant = o.date; h += `<h2 class="jour">${esc(titreJour(o.date))}</h2>`; }
    const props = suggerer(o, etat.ctx);
    const [p, ...autres] = props;
    const nom = nomOp(o);
    const detail = [heureDe(o), o.brut && o.brut !== nom ? o.brut : ''].filter(Boolean).join(' · ');
    h += `<article class="carte-op" data-id="${esc(o.id)}">
      <div class="op-haut"><span class="op-montant${o.montant > 0 ? ' positif' : ''}">${esc(euros(o.montant, o.montant > 0))}</span>
        <span class="op-banque">${esc(NOMS_BANQUES[o.banque] || o.banque)}</span></div>
      <p class="op-libelle${nom ? '' : ' inconnu'}">${esc(nom || 'Commerçant inconnu pour l\'instant')}</p>
      ${detail ? `<p class="op-detail">${esc(detail)}</p>` : ''}
      ${p ? `<div class="suggestion"><div class="suggestion-texte"><div class="suggestion-label">${esc(texteLabel(p))}</div>
        <div class="suggestion-pourquoi">${esc(p.pourquoi)}</div></div>
        <button type="button" class="btn btn-valider" data-valider="0">Valider</button></div>` : ''}
      <div class="autres">${autres.map((a, i) => `<button type="button" class="puce" data-valider="${i + 1}" title="${esc(a.pourquoi)}">${esc(texteLabel(a))}</button>`).join('')}</div>
      <div class="op-actions"><button type="button" class="btn btn-lien" data-choisir>${p ? 'Autre catégorie…' : 'Choisir une catégorie'}</button></div>
    </article>`;
    o._props = props;
  }
  if (revoir.length) {
    h += `<details class="section-revoir"><summary>Anciennes opérations à vérifier (${revoir.length})</summary>
      <div class="groupe-ops">${revoir.map(ligneOp).join('')}</div></details>`;
  }
  vue.innerHTML = h;
  vue.querySelectorAll('.carte-op').forEach((carte) => {
    const o = etat.ops.find((x) => x.id === carte.dataset.id);
    carte.querySelectorAll('[data-valider]').forEach((btn) => {
      btn.onclick = () => labelliser(o, o._props[+btn.dataset.valider], '', carte);
    });
    carte.querySelector('[data-choisir]').onclick = () => choisirCategorie(o, (l, note) => labelliser(o, l, note, carte));
  });
  brancherLignes(vue);
}

function ligneOp(o) {
  const cat = o.etat === 'a_faire' ? 'À trier' : o.n === 'À déterminer' || !o.n ? 'À vérifier' : texteLabel(o);
  const d = new Date(o.date + 'T12:00:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
  return `<button type="button" class="ligne-op" data-ligne="${esc(o.id)}">
    <span class="l-nom">${esc(nomOp(o) || 'Paiement ' + o.banque)}</span>
    <span class="l-montant${o.montant > 0 ? ' positif' : ''}">${esc(euros(o.montant, true))}</span>
    <span class="l-cat${o.etat !== 'ok' ? ' a-faire' : ''}">${esc(cat)}</span>
    <span class="l-date">${esc(d)}</span></button>`;
}

function brancherLignes(racine) {
  racine.querySelectorAll('[data-ligne]').forEach((el) => {
    el.onclick = () => {
      const o = etat.ops.find((x) => x.id === el.dataset.ligne);
      choisirCategorie(o, (l, note) => labelliser(o, l, note));
    };
  });
}

function rendreOperations() {
  const q = sansAccents(etat.recherche.trim());
  const mots = q.split(/\s+/).filter(Boolean);
  let ops = etat.ops;
  if (mots.length) {
    ops = ops.filter((o) => {
      const t = sansAccents([o.libelle, o.brut, o.commercant, o.c, o.s, o.n, o.note, o.banque,
        Math.abs(o.montant).toFixed(2).replace('.', ',')].join(' '));
      return mots.every((m) => t.includes(m));
    });
  }
  ops = [...ops].sort(parDateDesc);
  const visibles = ops.slice(0, etat.limite);
  let h = '', mois = '', groupe = [];
  const fermer = () => { if (groupe.length) h += `<div class="groupe-ops">${groupe.join('')}</div>`; groupe = []; };
  for (const o of visibles) {
    const m = moisDe(o.date);
    if (m !== mois) {
      fermer(); mois = m;
      const dep = ops.filter((x) => moisDe(x.date) === m && x.n === 'Dépense').reduce((s, x) => s + x.montant, 0);
      h += `<div class="mois-titre"><span>${esc(nomMois(m))}</span><span>${dep ? esc(euros(dep)) + ' dépensés' : ''}</span></div>`;
    }
    groupe.push(ligneOp(o));
  }
  fermer();
  if (!ops.length) h = `<div class="vide">${mots.length ? 'Aucune opération ne correspond.' : 'Aucune opération pour l\'instant. Importe ton historique depuis le menu ⋯.'}</div>`;
  if (ops.length > etat.limite) h += `<button type="button" class="btn btn-choix plus" id="btn-plus">Afficher plus (${ops.length - etat.limite} restantes)</button>`;
  const liste = $('#liste-operations');
  liste.innerHTML = h;
  brancherLignes(liste);
  const plus = $('#btn-plus');
  if (plus) plus.onclick = () => { etat.limite += 300; rendreOperations(); };
}

const nomMois = (m) => new Date(m + '-15T12:00:00').toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });

/* ---------- Bilan ---------- */
const HORS = ['Revenu', 'Épargne & Investissement', 'Transfert personne', 'Virement interne'];

function totauxParMois() {
  const t = new Map();
  for (const o of etat.ops) {
    if (o.n !== 'Dépense') continue;
    const m = moisDe(o.date);
    t.set(m, (t.get(m) || 0) - o.montant);
  }
  return t;
}

function decalerMois(m, n) {
  const [a, mo] = m.split('-').map(Number);
  const d = new Date(a, mo - 1 + n, 15);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function rendreBilan() {
  const courant = moisDe(aujourdhui());
  const m = etat.mois || courant;
  const totaux = totauxParMois();
  const premier = [...totaux.keys()].sort()[0] || courant;
  const opsMois = etat.ops.filter((o) => moisDe(o.date) === m);
  const total = totaux.get(m) || 0;
  const precedents = [1, 2, 3, 4, 5, 6].map((i) => decalerMois(m, -i)).filter((x) => totaux.has(x));
  const moyenne = precedents.length ? precedents.reduce((s, x) => s + totaux.get(x), 0) / precedents.length : 0;
  const aTrier = opsMois.filter((o) => o.etat === 'a_faire');

  let comparaison = '';
  if (moyenne > 0) {
    const ecart = total - moyenne;
    const pct = Math.round((Math.abs(ecart) / moyenne) * 100);
    comparaison = m === courant
      ? `Moyenne des 6 derniers mois : ${euros(moyenne)}`
      : `<span class="${ecart > 0 ? 'ecart-haut' : 'ecart-bas'}">${ecart > 0 ? '+' : '−'}${pct} %</span> par rapport à la moyenne des 6 mois précédents (${euros(moyenne)})`;
  }

  // Catégories de dépenses
  const parCat = new Map();
  for (const o of opsMois) {
    if (o.n !== 'Dépense') continue;
    if (!parCat.has(o.c)) parCat.set(o.c, { total: 0, sous: new Map() });
    const c = parCat.get(o.c);
    c.total -= o.montant;
    c.sous.set(o.s || '—', (c.sous.get(o.s || '—') || 0) - o.montant);
  }
  const cats = [...parCat.entries()].sort((a, b) => b[1].total - a[1].total);
  const max = Math.max(1, ...cats.map(([, v]) => v.total));

  const hors = HORS.map((n) => [n, opsMois.filter((o) => o.n === n).reduce((s, o) => s + o.montant, 0)]).filter(([, v]) => v);

  $('#vue-bilan').innerHTML = `
    <div class="mois-nav">
      <button type="button" class="btn-icone" id="mois-prec" aria-label="Mois précédent" ${m <= premier ? 'disabled' : ''}>‹</button>
      <h2>${esc(nomMois(m))}</h2>
      <button type="button" class="btn-icone" id="mois-suiv" aria-label="Mois suivant" ${m >= courant ? 'disabled' : ''}>›</button>
    </div>
    <div class="total-mois">
      <div class="grand">${esc(euros(total))}</div>
      <p>dépensés${m === courant ? ' depuis le 1er' : ''}${aTrier.length ? ` · ${aTrier.length} opération${aTrier.length > 1 ? 's' : ''} encore à trier` : ''}</p>
      ${comparaison ? `<p>${comparaison}</p>` : ''}
    </div>
    <div class="bloc"><h3>Dépenses des 12 derniers mois</h3>${graphique12Mois(totaux, m)}<div class="infobulle" id="infobulle"></div></div>
    <div class="bloc"><h3>Par catégorie</h3>
      ${cats.length ? `<div class="cat-barres">${cats.map(([c, v]) => `
        <button type="button" class="cat-ligne" data-cat="${esc(c)}" aria-expanded="${etat.catOuverte === c}">
          <div class="cl-haut"><span>${esc(c)}</span><span>${esc(euros(v.total))}</span></div>
          <div class="cl-piste"><div class="cl-barre" style="width:${Math.max(0, (v.total / max) * 100).toFixed(1)}%"></div></div>
        </button>
        ${etat.catOuverte === c ? `<div class="cat-detail">${[...v.sous.entries()].sort((a, b) => b[1] - a[1])
          .map(([s, t]) => `<div><span>${esc(s)}</span><span>${esc(euros(t))}</span></div>`).join('')}</div>` : ''}`).join('')}</div>`
      : '<p class="hors">Aucune dépense labellisée ce mois-ci.</p>'}
    </div>
    ${hors.length ? `<div class="bloc"><h3>Hors dépenses</h3><div class="hors">${hors.map(([n, v]) =>
      `<div><span>${esc(n)}</span><span>${esc(euros(v, true))}</span></div>`).join('')}</div></div>` : ''}`;

  $('#mois-prec').onclick = () => { etat.mois = decalerMois(m, -1); etat.catOuverte = null; rendreBilan(); };
  $('#mois-suiv').onclick = () => { etat.mois = decalerMois(m, 1); etat.catOuverte = null; rendreBilan(); };
  document.querySelectorAll('.cat-ligne').forEach((el) => {
    el.onclick = () => { etat.catOuverte = etat.catOuverte === el.dataset.cat ? null : el.dataset.cat; rendreBilan(); };
  });
  const bulle = $('#infobulle');
  document.querySelectorAll('.graph-mois .cible').forEach((el) => {
    const montrer = () => { bulle.textContent = `${nomMois(el.dataset.mois)} : ${euros(+el.dataset.total)}`; };
    el.addEventListener('mouseenter', montrer);
    el.addEventListener('click', () => { etat.mois = el.dataset.mois; etat.catOuverte = null; rendreBilan(); });
  });
}

function graphique12Mois(totaux, choisi) {
  const courant = moisDe(aujourdhui());
  const fin = choisi >= decalerMois(courant, -11) ? courant : decalerMois(choisi, 6);
  const mois = Array.from({ length: 12 }, (_, i) => decalerMois(fin, i - 11));
  const W = 340, H = 150, bas = 124, haut = 18, pas = W / 12, larg = pas - 8;
  const max = Math.max(1, ...mois.map((m) => totaux.get(m) || 0));
  const barres = mois.map((m, i) => {
    const v = totaux.get(m) || 0;
    const h = v > 0 ? Math.max(3, (v / max) * (bas - haut)) : 0;
    const x = i * pas + 4, y = bas - h, r = Math.min(4, h / 2);
    const forme = h ? `<path class="barre${m === choisi ? ' choisie' : ''}" d="M${x},${bas} V${y + r} Q${x},${y} ${x + r},${y} H${x + larg - r} Q${x + larg},${y} ${x + larg},${y + r} V${bas} Z"/>` : '';
    const initiale = new Date(m + '-15T12:00:00').toLocaleDateString('fr-FR', { month: 'narrow' });
    const etiquette = m === choisi && v ? `<text x="${x + larg / 2}" y="${y - 5}" text-anchor="middle" font-weight="700">${Math.round(v).toLocaleString('fr-FR')}</text>` : '';
    return `${forme}${etiquette}<text x="${x + larg / 2}" y="${bas + 16}" text-anchor="middle">${initiale}</text>
      <rect class="cible" x="${i * pas}" y="0" width="${pas}" height="${H}" data-mois="${m}" data-total="${v.toFixed(2)}"><title>${nomMois(m)} : ${euros(v)}</title></rect>`;
  }).join('');
  return `<svg class="graph-mois" viewBox="0 0 ${W} ${H}" role="img" aria-label="Dépenses mensuelles sur 12 mois">
    <line class="axe" x1="0" x2="${W}" y1="${bas}" y2="${bas}"/>${barres}</svg>`;
}

/* ===================== Actions ===================== */
async function labelliser(o, l, note, carte) {
  if (!l) return;
  const avant = { n: o.n ?? null, c: o.c ?? null, s: o.s ?? null, etat: o.etat, note: o.note ?? '' };
  const champs = { n: l.n, c: l.c, s: l.s, etat: 'ok', labelLe: new Date().toISOString() };
  if (note !== undefined && note !== null) champs.note = note;
  if (carte && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    carte.classList.add('partie');
    await new Promise((r) => setTimeout(r, 220));
  }
  try {
    await store.majChamps([{ op: o, champs }]);
    toast('Classé : ' + texteLabel(l), 'Annuler', () => store.majChamps([{ op: o, champs: avant }]));
  } catch (e) {
    carte?.classList.remove('partie');
    toast('Échec : ' + (e.message || e));
  }
}

/* ---------- Choix de catégorie ---------- */
let rappelCategorie = null;
let opCategorie = null;
const dlgCat = $('#dlg-categorie');

function choisirCategorie(op, rappel) {
  rappelCategorie = rappel;
  opCategorie = op;
  $('#cat-montant').textContent = op ? euros(op.montant, op.montant > 0) : 'Catégorie';
  $('#cat-libelle').textContent = op ? [nomOp(op) || 'Commerçant inconnu', new Date(op.date + 'T12:00:00').toLocaleDateString('fr-FR')].join(' · ') : '';
  $('#cat-note').value = op?.note || '';
  $('#cat-note').closest('label').hidden = !op;
  $('#cat-recherche').value = '';
  rendreCategories();
  dlgCat.showModal();
}

function toutesCategories() {
  const vues = new Map();
  for (const c of etat.categories) vues.set(cleLabel(c), c);
  for (const o of etat.ops) if (o.n && o.c && o.n !== 'À déterminer') { const k = cleLabel(o); if (!vues.has(k)) vues.set(k, { n: o.n, c: o.c, s: o.s }); }
  return [...vues.values()];
}

function rendreCategories() {
  const q = sansAccents($('#cat-recherche').value.trim());
  const toutes = toutesCategories();
  const filtre = (l) => !q || sansAccents(`${l.n} ${l.c} ${l.s}`).includes(q);
  const actuelle = opCategorie?.n ? cleLabel(opCategorie) : '';
  const option = (l, pourquoi) => `<button type="button" class="cat-option${cleLabel(l) === actuelle ? ' actuelle' : ''}" data-label="${esc(JSON.stringify([l.n, l.c, l.s]))}">
    <b>${esc(l.c)}</b> <span>› ${esc(l.s || '—')}</span>${pourquoi ? `<br><span>${esc(pourquoi)}</span>` : ''}</button>`;
  let h = '';
  if (!q && opCategorie) {
    const props = suggerer(opCategorie, etat.ctx);
    if (props.length) h += `<div class="cat-groupe"><h4>Suggestions</h4>${props.map((p) => option(p, p.pourquoi)).join('')}</div>`;
  }
  if (!q) {
    const recentes = [];
    const vus = new Set();
    for (const o of [...etat.ops].filter((x) => x.labelLe).sort((a, b) => (a.labelLe < b.labelLe ? 1 : -1))) {
      const k = cleLabel(o);
      if (!vus.has(k)) { vus.add(k); recentes.push(o); }
      if (recentes.length >= 6) break;
    }
    if (recentes.length) h += `<div class="cat-groupe"><h4>Utilisées récemment</h4>${recentes.map((l) => option(l)).join('')}</div>`;
  }
  const parNature = new Map();
  for (const l of toutes.filter(filtre).sort((a, b) => (a.c + a.s).localeCompare(b.c + b.s, 'fr'))) {
    if (!parNature.has(l.n)) parNature.set(l.n, []);
    parNature.get(l.n).push(l);
  }
  const ordre = ['Dépense', 'Revenu', 'Épargne & Investissement', 'Transfert personne', 'Virement interne'];
  for (const n of [...parNature.keys()].sort((a, b) => (ordre.indexOf(a) + 99) % 99 - (ordre.indexOf(b) + 99) % 99)) {
    h += `<div class="cat-groupe"><h4>${esc(n)}</h4>${parNature.get(n).map((l) => option(l)).join('')}</div>`;
  }
  if (!h) h = '<p class="aide">Aucune catégorie ne correspond. Crée-la avec « Nouvelle catégorie ».</p>';
  $('#cat-liste').innerHTML = h;
  $('#cat-liste').querySelectorAll('[data-label]').forEach((el) => {
    el.onclick = () => {
      const [n, c, s] = JSON.parse(el.dataset.label);
      const note = opCategorie ? $('#cat-note').value.trim() : undefined;
      dlgCat.close();
      rappelCategorie?.({ n, c, s }, note);
    };
  });
}
$('#cat-recherche').addEventListener('input', rendreCategories);

$('#cat-nouvelle').addEventListener('click', () => {
  const toutes = toutesCategories();
  const natures = [...new Set(['Dépense', 'Revenu', 'Épargne & Investissement', 'Transfert personne', 'Virement interne', ...toutes.map((l) => l.n)])];
  $('#nc-nature').innerHTML = natures.map((n) => `<option>${esc(n)}</option>`).join('');
  $('#nc-cats').innerHTML = [...new Set(toutes.map((l) => l.c))].sort().map((c) => `<option value="${esc(c)}">`).join('');
  $('#nc-cat').value = ''; $('#nc-sous').value = '';
  $('#dlg-nouvelle-cat').showModal();
});
$('#form-nouvelle-cat').addEventListener('submit', async (e) => {
  e.preventDefault();
  const l = { n: $('#nc-nature').value, c: $('#nc-cat').value.trim(), s: $('#nc-sous').value.trim() };
  if (!l.c || !l.s) return;
  $('#dlg-nouvelle-cat').close();
  const note = opCategorie ? $('#cat-note').value.trim() : undefined;
  dlgCat.close();
  try { await store.ajouterCategorie(l, etat.categories); } catch (err) { toast('Échec : ' + (err.message || err)); }
  rappelCategorie?.(l, note);
});

/* ---------- Menu ---------- */
$('#btn-menu').addEventListener('click', () => {
  const cfg = etat.config;
  const lignes = [];
  if (cfg.derniereSynchro) lignes.push('Dernière synchro : ' + new Date(cfg.derniereSynchro).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }));
  if (cfg.dernierImportCsv) lignes.push('Dernier relevé Trade Republic importé le ' + new Date(cfg.dernierImportCsv + 'T12:00:00').toLocaleDateString('fr-FR'));
  for (const [b, fin] of Object.entries(cfg.consentements || {})) lignes.push(`Accès ${b} valable jusqu'au ${new Date(fin + 'T12:00:00').toLocaleDateString('fr-FR')}`);
  lignes.push(`${etat.ops.length.toLocaleString('fr-FR')} opérations`);
  $('#menu-infos').textContent = lignes.join('\n');
  $('#dlg-menu').showModal();
});
$('#dlg-menu').addEventListener('click', (e) => {
  const b = e.target.closest('[data-action]');
  if (!b) return;
  $('#dlg-menu').close();
  action(b.dataset.action);
});

function action(a) {
  if (a === 'csv') $('#fichier-csv').click();
  if (a === 'historique') $('#fichier-historique').click();
  if (a === 'prevoir') ouvrirPrevisions();
  if (a === 'deconnexion') store.deconnexion();
}

/* ---------- Import du relevé Trade Republic ---------- */
$('#fichier-csv').addEventListener('change', async (e) => {
  const f = e.target.files[0];
  e.target.value = '';
  if (!f) return;
  try {
    const lignes = lignesUtiles(lireCSV(await f.text()));
    const debut = etat.config.debutSynchro?.[BANQUE_TR];
    const r = rapprocher(lignes, etat.ops, debut);
    if (r.completer.length) await store.majChamps(r.completer);
    if (r.creer.length) await store.creer(r.creer);
    await store.majEtat({ dernierImportCsv: aujourdhui(), dernierCsvJusquau: r.derniere });
    const morceaux = [];
    morceaux.push(r.completer.length ? `${r.completer.length} commerçant${r.completer.length > 1 ? 's' : ''} retrouvé${r.completer.length > 1 ? 's' : ''}` : 'aucun commerçant à compléter');
    if (r.creer.length) morceaux.push(`${r.creer.length} nouvelle${r.creer.length > 1 ? 's' : ''} opération${r.creer.length > 1 ? 's' : ''}`);
    toast('Relevé importé : ' + morceaux.join(', ') + '.');
  } catch (err) {
    toast('Import impossible : ' + (err.message || err));
  }
});

/* ---------- Import de l'historique ---------- */
$('#fichier-historique').addEventListener('change', async (e) => {
  const f = e.target.files[0];
  e.target.value = '';
  if (!f) return;
  try {
    const h = JSON.parse(await f.text());
    if (h.version !== 1 || !Array.isArray(h.operations)) throw new Error('fichier inattendu');
    const ok = confirm(`Importer ${h.operations.length} opérations, ${h.categories.length} catégories et ${h.regles.length} règles ?\n\n`
      + 'Les opérations de l\'historique déjà présentes seront remplacées par celles du fichier.');
    if (!ok) return;
    toast('Import en cours…');
    await store.importerHistorique(h, (n, total) => toast(`Import en cours… ${n}/${total} mois`));
    toast(`Historique importé : ${h.operations.length} opérations.`);
  } catch (err) {
    toast('Import impossible : ' + (err.message || err));
  }
});

/* ---------- Prévisions ---------- */
let labelPrevision = null;
function ouvrirPrevisions() {
  labelPrevision = null;
  $('#pv-libelle').value = '';
  $('#pv-montant').value = '';
  $('#pv-du').value = aujourdhui();
  $('#pv-au').value = aujourdhui();
  $('#pv-cat').textContent = 'Choisir la catégorie';
  rendrePrevisions();
  $('#dlg-prevoir').showModal();
}
function rendrePrevisions() {
  const liste = [...etat.previsions].sort((a, b) => (a.du < b.du ? 1 : -1));
  const fmt = (d) => new Date(d + 'T12:00:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
  $('#pv-liste').innerHTML = liste.length ? '<p class="aide">Prévisions enregistrées</p>' + liste.map((p) => `<div class="pv-item"><div>
    <b>${esc(p.libelle)}</b><br>${esc(fmt(p.du))} → ${esc(fmt(p.au))} · ${esc(texteLabel(p))}${p.montant ? ' · ' + esc(euros(p.montant)) : ''}</div>
    <button type="button" class="btn-icone" data-suppr="${esc(p.id)}" aria-label="Supprimer">✕</button></div>`).join('') : '';
  $('#pv-liste').querySelectorAll('[data-suppr]').forEach((b) => {
    b.onclick = async () => { await store.supprimerPrevision(b.dataset.suppr); rendrePrevisions(); };
  });
}
$('#pv-cat').addEventListener('click', () => {
  choisirCategorie(null, (l) => { labelPrevision = l; $('#pv-cat').textContent = texteLabel(l); if (!$('#dlg-prevoir').open) $('#dlg-prevoir').showModal(); });
});
$('#form-prevoir').addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!labelPrevision) { toast('Choisis la catégorie.'); return; }
  const montant = parseFloat($('#pv-montant').value.replace(',', '.').replace(/[^\d.]/g, ''));
  let du = $('#pv-du').value, au = $('#pv-au').value;
  if (au < du) [du, au] = [au, du];
  await store.ajouterPrevision({ libelle: $('#pv-libelle').value.trim(), du, au, montant: montant > 0 ? montant : null,
    n: labelPrevision.n, c: labelPrevision.c, s: labelPrevision.s, cree: new Date().toISOString() });
  toast('Prévision enregistrée.');
  ouvrirPrevisions();
});

/* ---------- Navigation, dialogues, toast ---------- */
document.querySelectorAll('.onglets button').forEach((b) => {
  b.addEventListener('click', () => { etat.vue = b.dataset.vue; window.scrollTo(0, 0); rendre(); });
});
$('#champ-recherche').addEventListener('input', (e) => { etat.recherche = e.target.value; etat.limite = 150; rendreOperations(); });
document.querySelectorAll('dialog').forEach((d) => {
  d.addEventListener('click', (e) => {
    if (e.target.closest('[data-fermer]')) d.close();
    else if (e.target === d) {     // clic sur le fond
      const r = d.getBoundingClientRect();
      if (e.clientY < r.top || e.clientY > r.bottom || e.clientX < r.left || e.clientX > r.right) d.close();
    }
  });
});

let minuteurToast = null;
function toast(texte, bouton, surBouton) {
  const t = $('#toast');
  t.innerHTML = `<span>${esc(texte)}</span>${bouton ? `<button type="button">${esc(bouton)}</button>` : ''}`;
  if (bouton) t.querySelector('button').onclick = () => { t.classList.remove('visible'); surBouton(); };
  t.classList.add('visible');
  clearTimeout(minuteurToast);
  minuteurToast = setTimeout(() => t.classList.remove('visible'), bouton ? 5000 : 3500);
}

/* ---------- Service worker (mises à jour fiables, comme Courses) ---------- */
if ('serviceWorker' in navigator && !modeDemo && location.protocol === 'https:') {
  const avaitControleur = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then((r) => r.update()).catch(() => {});
  let recharge = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (avaitControleur && !recharge) { recharge = true; location.reload(); }
  });
}
