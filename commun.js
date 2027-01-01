// Verrou commun : qui est connecté, a-t-il droit à la clé, et déchiffrement de l'appli.
// Rien de secret ici : la clé est dans Firestore, lisible seulement par les comptes que les règles autorisent.
export const CONFIG = {"app": "depenses", "cle": "dep_config/acces", "partage": false, "anciens": "depenses-"};
const SDK = /*SDK*/'https://www.gstatic.com/firebasejs/10.14.1/';
const FIRESTORE = /*FIRESTORE*/'https://firestore.googleapis.com';
const firebaseConfig = {
  apiKey: "AIzaSyBV8qTtzoF68yWcB9YgnuBJRkNB7CaaJa4",
  authDomain: "jarvis-5b21a.firebaseapp.com",
  projectId: "jarvis-5b21a",
  storageBucket: "jarvis-5b21a.firebasestorage.app",
  messagingSenderId: "323393612445",
  appId: "1:323393612445:web:121820f9441b4c902a8274"
};
const CACHE = 'ouvert:' + CONFIG.app;
const MARQUE = new URL('__version', location.href.split(/[?#]/)[0]).href;

export async function authentification() {
  const [a, fa] = await Promise.all([import(SDK + 'firebase-app.js'), import(SDK + 'firebase-auth.js')]);
  const auth = fa.getAuth(a.initializeApp(firebaseConfig));
  return { auth, fa };
}

/** Renvoie la clé de l'appli. Lève une erreur avec .refus = true si le compte n'est pas autorisé. */
export async function demanderCle(user) {
  const url = `${FIRESTORE}/v1/projects/${firebaseConfig.projectId}/databases/(default)/documents/${CONFIG.cle}`;
  const lire = async (forcer) => fetch(url, { headers: { Authorization: 'Bearer ' + await user.getIdToken(forcer) }, cache: 'no-store' });
  let r = await lire(false);
  if (r.status === 401) r = await lire(true);
  if (r.status === 403) throw Object.assign(new Error('refus'), { refus: true });
  if (!r.ok) throw new Error('Firestore ' + r.status);
  return (await r.json()).fields.cle.stringValue;
}

const octets = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));

export async function versionEnLigne() {
  const r = await fetch('version.json', { cache: 'no-store' });
  if (!r.ok) throw new Error('version ' + r.status);
  return (await r.json()).v;
}
export async function versionOuverte() {
  const r = await (await caches.open(CACHE)).match(MARQUE);
  return r ? r.text() : null;
}

/** Télécharge l'appli chiffrée, la déchiffre et la range dans le cache de cet appareil. */
export async function ouvrir(cle64, version) {
  const r = await fetch(`coffre-${version}.bin`);
  if (!r.ok) throw new Error('coffre ' + r.status);
  const d = new Uint8Array(await r.arrayBuffer());
  const cle = await crypto.subtle.importKey('raw', octets(cle64), 'AES-GCM', false, ['decrypt']);
  const clair = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: d.slice(0, 12) }, cle, d.slice(12));
  const fichiers = await new Response(new Blob([clair]).stream().pipeThrough(new DecompressionStream('gzip'))).json();
  const c = await caches.open(CACHE);
  await c.delete(MARQUE);
  for (const x of await c.keys()) await c.delete(x);
  await Promise.all(Object.entries(fichiers).map(([chemin, f]) =>
    c.put(new URL(chemin, MARQUE).href, new Response(octets(f.b), { headers: { 'Content-Type': f.t } }))));
  await c.put(MARQUE, new Response(version));
}
/** Efface l'appli de cet appareil, y compris les copies en clair d'avant le verrou. */
export async function fermer() {
  for (const k of await caches.keys()) if (k === CACHE || k.startsWith(CONFIG.anciens)) await caches.delete(k);
}
