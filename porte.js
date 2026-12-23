// La page noire : seule chose visible sans autorisation.
import { CONFIG, authentification, demanderCle, versionEnLigne, ouvrir, fermer } from './commun.js';

const $ = (id) => document.getElementById(id);
const DESOLE = "Désolé, vous n'êtes pas autorisé à accéder à ce site.";
let action = null;
function montrer(titre, detail = '', bouton = '', plein = false, faire = null) {
  $('titre').textContent = titre;
  $('detail').textContent = detail; $('detail').hidden = !detail;
  $('bouton').textContent = bouton; $('bouton').hidden = !bouton;
  $('bouton').className = plein ? 'plein' : 'discret';
  action = faire;
}
$('bouton').onclick = () => action?.();

/** Attend que le service worker du verrou soit actif : c'est lui qui servira l'appli déchiffrée. */
async function gardien() {
  if (!('serviceWorker' in navigator)) throw new Error('service worker absent');
  const reg = await navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' });
  const w = reg.installing || reg.waiting;
  if (w && w.state !== 'activated') {
    await new Promise((ok, ko) => w.addEventListener('statechange', () => {
      if (w.state === 'activated') ok(); if (w.state === 'redundant') ko(new Error('installation interrompue'));
    }));
  }
  await navigator.serviceWorker.ready;
  await fermer();                                // rien ne reste tant que le compte n'est pas vérifié
}

function accueillir() {
  if (CONFIG.partage) montrer('Connectez-vous', 'Cette page est réservée aux personnes invitées.', 'Se connecter avec Google', true, connecter);
  else montrer(DESOLE, '', 'Se connecter', false, connecter);
}

let fb, garde;
async function connecter() {
  const g = new fb.fa.GoogleAuthProvider();
  g.setCustomParameters({ prompt: 'select_account' });
  try { await fb.fa.signInWithPopup(fb.auth, g); } catch (e) {
    if (['auth/popup-blocked', 'auth/operation-not-supported-in-this-environment'].includes(e.code)) await fb.fa.signInWithRedirect(fb.auth, g);
    else if (!['auth/popup-closed-by-user', 'auth/cancelled-popup-request'].includes(e.code)) montrer('Connexion impossible', 'Vérifiez votre connexion Internet, puis réessayez.', 'Réessayer', true, connecter);
  }
}

async function entrer(user) {
  montrer('Vérification…');
  try {
    const cle = await demanderCle(user);
    montrer('Ouverture…');
    // Sécurité : jamais plus de 3 essais d'affilée (évite une boucle de rechargement).
    const essais = +(sessionStorage.getItem('essais:' + CONFIG.app) || 0);
    if (essais >= 3) { sessionStorage.removeItem('essais:' + CONFIG.app); throw new Error('ouverture impossible'); }
    sessionStorage.setItem('essais:' + CONFIG.app, essais + 1);
    // Au plus 6 s : si le navigateur tarde, on recharge quand même (3 essais maximum).
    await Promise.race([garde, new Promise((ok) => setTimeout(ok, 6000))]);
    await ouvrir(cle, await versionEnLigne());
    location.reload();
  } catch (e) {
    if (e.refus) {
      await fermer();
      montrer(DESOLE, `Compte utilisé : ${user.email}`, 'Utiliser un autre compte', false, connecter);
    } else if (e.navigateur && navigator.onLine) {
      montrer('Ouverture impossible', 'Ce navigateur bloque une fonction nécessaire. Ouvrez la page dans Chrome, Edge, Firefox ou Safari, hors navigation privée.', 'Réessayer', true, () => location.reload());
    } else {
      console.error(e);
      montrer('Ouverture impossible', 'Vérifiez votre connexion Internet, puis réessayez.', 'Réessayer', true, () => entrer(user));
    }
  }
}

(async () => {
  if (CONFIG.partage) montrer('Chargement…'); else montrer(DESOLE);
  garde = gardien().catch((e) => { console.error(e); throw Object.assign(e, { navigateur: true }); }); garde.catch(() => {});
  try {
    fb = await authentification();
    fb.fa.getRedirectResult(fb.auth).catch(() => {});
    fb.fa.onAuthStateChanged(fb.auth, (user) => { if (user) entrer(user); else accueillir(); });
  } catch (e) {
    console.error(e);
    montrer(CONFIG.partage ? 'Connexion impossible' : DESOLE, 'Vérifiez votre connexion Internet.', 'Réessayer', false, () => location.reload());
  }
})();
