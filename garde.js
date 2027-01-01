// Tourne dans l'appli ouverte : vérifie que le compte est toujours autorisé et installe les nouvelles versions.
import { CONFIG, authentification, demanderCle, versionEnLigne, versionOuverte, ouvrir, fermer } from './commun.js';

sessionStorage.removeItem('essais:' + CONFIG.app);
let user = null, derniere = 0;
async function sortir() { await fermer(); location.replace(location.pathname); }
async function verifier() {
  if (!user || !navigator.onLine || Date.now() - derniere < 6e5) return;
  derniere = Date.now();
  try {
    const cle = await demanderCle(user);
    const v = await versionEnLigne();
    if (v !== await versionOuverte()) { await ouvrir(cle, v); location.reload(); }
  } catch (e) {
    if (e.refus) sortir();                       // accès retiré : l'appli s'efface de l'appareil
    else { derniere = 0; console.warn('Vérification remise à plus tard :', e.message); }
  }
}
const { auth, fa } = await authentification();
fa.onAuthStateChanged(auth, (u) => { user = u; if (u) verifier(); else sortir(); });
document.addEventListener('visibilitychange', () => { if (!document.hidden) verifier(); });
