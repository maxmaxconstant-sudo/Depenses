// Onglet « Dashboard » : tout l'ancien tableau de bord des finances, repensé pour le téléphone.
// Vues : Mois · Vue d'ensemble (→ détail des revenus, charges, autres dépenses ; → placements) ·
// Catégories · Achats (Amazon, courses). Les données personnelles (commandes, tickets,
// placements, simulation) viennent de Firestore (dep_config/annexe_*), jamais de ce code.

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const eur0f = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
const eur2f = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' });
const e0 = (v) => eur0f.format(Math.abs(v) < 0.5 ? 0 : v);
const e2 = (v) => eur2f.format(v);
const compact = (v) => {
  const a = Math.abs(v);
  if (a >= 1000) return (v / 1000).toLocaleString('fr-FR', { maximumFractionDigits: a >= 10000 ? 0 : 1 }) + ' k€';
  return Math.round(v).toLocaleString('fr-FR') + ' €';
};
const signe = (v) => (v > 0.5 ? '+' : v < -0.5 ? '−' : '') + eur0f.format(Math.abs(v) < 0.5 ? 0 : Math.abs(v));
const pct = (v) => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v * 100).toLocaleString('fr-FR', { maximumFractionDigits: 1 }) + ' %';
const fdate = (d) => (d ? d.slice(0, 10).split('-').reverse().join('/') : '–');
const jourCourt = (d) => new Date(d + 'T12:00:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
const sansAccents = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const MOIS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
const MOIS_L = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const SLOTS = [1, 2, 3, 4, 5, 6, 7].map((i) => `var(--s${i})`);
const AUTRE = 'var(--s-autre)';
const ACHATS_POUR = 'Achats pour ';

/* ---------------- Mois ---------------- */
const decaler = (m, n) => { const [a, mo] = m.split('-').map(Number); const d = new Date(a, mo - 1 + n, 15); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };
function moisEntre(a, b) { const out = []; for (let m = a; m <= b; m = decaler(m, 1)) out.push(m); return out; }
function cle(m, g) { const [y, mo] = m.split('-'); return g === 'an' ? y : g === 'trim' ? `${y}-T${Math.ceil(+mo / 3)}` : m; }
function libPeriode(k, long) {
  if (/^\d{4}$/.test(k)) return k;
  if (k.includes('-T')) { const [y, t] = k.split('-T'); return long ? `${t === '1' ? '1er' : t + 'e'} trimestre ${y}` : `T${t} ${y.slice(2)}`; }
  const [y, m] = k.split('-');
  return long ? `${MOIS_L[+m - 1]} ${y}` : `${MOIS[+m - 1].replace('.', '')} ${y.slice(2)}`;
}
const nomMois = (m) => libPeriode(m, true);

/* ---------------- État de l'onglet ---------------- */
const D = {
  vue: 'mois', periode: '12m', perim: 'perso', banque: 'toutes',
  detail: null, detailSel: null, detailMois: null, off: new Set(),
  cat: null, sous: null, q: '', limite: 60,
  mois: null, catMois: null,
  achats: 'amazon', amzFiltre: 'toutes', amzQ: '', crsType: 'Tout', crsQ: '',
  invGroupe: null, invOuverts: new Set(),
};
let C = null;          // contexte donné par app.js : { racine, ops, annexes, aujourdhui, ligneOp, brancherLignes, etiqueterCommande }

export function ouvrirDashboard(vue) { D.vue = vue; }

/* ---------------- Classement d'une opération ---------------- */
// R = revenu, D = dépense, E = argent placé, T = échanges famille / autres comptes
const contrepartie = (o) => (String(o.note || '').match(/↔ (\S+(?: \S+)?) \d\d\/\d\d\/\d{4}/) || [])[1] || '';
const commentaire = (o) => String(o.note || '').split(';').map((x) => x.trim()).filter((x) => x && !x.startsWith('↔') && !x.startsWith('contrepartie')).join(' ; ');

function classer(o, f = D) {
  const pro = o.banque === 'Qonto';
  if (f.perim === 'perso' && pro) return null;
  if (f.perim === 'pro' && !pro) return null;
  if (f.banque !== 'toutes' && o.banque !== f.banque) return null;
  const s = o.s || '';
  if (s.startsWith(ACHATS_POUR)) return null;    // avancé pour quelqu'un puis remboursé : neutre
  if (o.etat === 'a_faire' || !o.n) return o.montant < 0 ? { k: 'D', c: 'À trier', s: 'À trier' } : { k: 'R', c: "Rentrées d'argent", s: 'À trier' };
  switch (o.n) {
    case 'Revenu': return { k: 'R', c: o.c || "Rentrées d'argent", s: s || 'Autres' };
    case 'Dépense': return { k: 'D', c: o.c || 'Non classé', s: s || o.c || 'Non classé' };
    case 'À déterminer': return { k: 'D', c: 'Non classé', s: 'Non classé' };
    case 'Épargne & Investissement': return { k: 'E', c: o.c, s };
    case 'Transfert personne': return { k: 'T', c: o.c, s };
    case 'Virement interne': {
      const cp = contrepartie(o);
      if (f.perim === 'perso' && cp === 'Qonto') return { k: 'R', c: "Rentrées d'argent", s: 'Versements depuis le compte pro' };
      if (f.perim === 'pro' && cp && cp !== 'Qonto') return { k: 'T', c: 'Exploitant', s: 'Versé sur mes comptes perso' };
      if (f.banque !== 'toutes') return { k: 'T', c: 'Mes autres comptes', s };
      return null;
    }
  }
  return null;
}

// Charges fixes : catégorie entière (null) ou liste de sous-catégories
const CHARGES = {
  'Logement': ['Loyer', 'Eau', 'Électricité & gaz', 'Location garage', 'Caution'],
  'Assurances & mutuelle': null,
  'Abonnements & numérique': ['Téléphone & internet'],
  'Frais bancaires': ['Frais & cotisations'],
};
const estCharge = (x) => x.k === 'D' && x.c in CHARGES && (!CHARGES[x.c] || CHARGES[x.c].includes(x.s));

/* ---------------- Périodes et sélection ---------------- */
const moisCourant = () => C.aujourdhui().slice(0, 7);
const premierMois = () => C.ops.reduce((m, o) => (o.date < m ? o.date : m), moisCourant()).slice(0, 7);

function periodes() {
  const fin = moisCourant(), prem = premierMois();
  let a, b = fin;
  if (D.periode === '12m') a = decaler(fin, -11);
  else if (D.periode === 'tout') a = prem;
  else { a = D.periode + '-01'; if (D.periode + '-12' < fin) b = D.periode + '-12'; }
  if (a < prem && D.periode === 'tout') a = prem;
  const months = moisEntre(a, b);
  const g = months.length <= 18 ? 'mois' : months.length <= 48 ? 'trim' : 'an';
  return { a, b, months, g, keys: [...new Set(months.map((m) => cle(m, g)))], enCours: cle(fin, g) };
}

function selection(P) {
  const out = [];
  for (const o of C.ops) {
    const m = o.date.slice(0, 7);
    if (m < P.a || m > P.b) continue;
    const k = classer(o);
    if (k) out.push({ o, ...k, p: cle(m, P.g) });
  }
  return out;
}

function agreger(sel, keys) {
  const z = () => ({ R: 0, D: 0, C: 0, E: 0, T: 0 });
  const by = Object.fromEntries(keys.map((k) => [k, z()])), tot = z();
  for (const x of sel) {
    if (!by[x.p]) continue;
    if (x.k === 'E') { if (x.o.montant < 0) { by[x.p].E -= x.o.montant; tot.E -= x.o.montant; } continue; }
    const v = x.k === 'R' || x.k === 'T' ? x.o.montant : -x.o.montant;
    by[x.p][x.k] += v; tot[x.k] += v;
    if (estCharge(x)) { by[x.p].C += v; tot.C += v; }
  }
  for (const a of [...Object.values(by), tot]) { a.A = a.D - a.C; a.DT = a.D + a.E; }
  return { by, tot };
}

/* ---------------- Couleurs fixes (ne bougent pas avec les filtres) ---------------- */
let couleurs = { pour: null };
function rang(totaux) {
  const out = {};
  Object.entries(totaux).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).slice(0, 7).forEach(([k], i) => { out[k] = SLOTS[i]; });
  return out;
}
function preparerCouleurs() {
  if (couleurs.pour === C.ops) return;
  const f = { perim: 'perso', banque: 'toutes' };
  const cat = {}, sous = {}, det = { R: {}, C: {}, A: {} };
  for (const o of C.ops) {
    const x = classer(o, f);
    if (!x) continue;
    const v = -o.montant;
    if (x.k === 'D') {
      cat[x.c] = (cat[x.c] || 0) + v;
      (sous[x.c] = sous[x.c] || {})[x.s] = (sous[x.c][x.s] || 0) + v;
      if (estCharge(x)) det.C[DETAILS.C.cle(x)] = (det.C[DETAILS.C.cle(x)] || 0) + v;
      else det.A[x.c] = (det.A[x.c] || 0) + v;
    }
    if (x.k === 'R') det.R[x.s] = (det.R[x.s] || 0) + o.montant;
  }
  couleurs = {
    pour: C.ops, cat: rang(cat),
    sous: Object.fromEntries(Object.entries(sous).map(([c, t]) => [c, rang(t)])),
    det: { R: rang(det.R), C: rang(det.C), A: rang(det.A) },
  };
}

/* ---------------- Graphiques ---------------- */
const NS = 'http://www.w3.org/2000/svg';
function S(tag, attrs, parent) { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); if (parent) parent.appendChild(e); return e; }
function graduations(min, max, n = 4) {
  if (min === max) max = min + 1;
  const pas0 = (max - min) / n, mag = 10 ** Math.floor(Math.log10(pas0)), err = pas0 / mag;
  const pas = (err >= 7.5 ? 10 : err >= 3.5 ? 5 : err >= 1.5 ? 2 : 1) * mag;
  const t = [];
  for (let v = Math.floor(min / pas) * pas; v <= Math.ceil(max / pas) * pas + pas / 2; v += pas) t.push(Math.round(v * 100) / 100);
  return t;
}
function cadre(host, keys, mn, mx, H, libelle = (k) => libPeriode(k)) {
  host.innerHTML = '';
  const W = Math.max(280, host.clientWidth || 320), M = { l: 46, r: 6, t: 8, b: 22 };
  const t = graduations(mn, mx); mn = t[0]; mx = t[t.length - 1];
  const pw = W - M.l - M.r, ph = H - M.t - M.b;
  const svg = S('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H, class: 'graph-svg', role: 'img' }, host);
  const y = (v) => M.t + ph - ((v - mn) / (mx - mn)) * ph;
  for (const v of t) {
    S('line', { x1: M.l, x2: W - M.r, y1: y(v), y2: y(v), class: v === 0 ? 'g-zero' : 'g-grille' }, svg);
    S('text', { x: M.l - 6, y: y(v) + 4, 'text-anchor': 'end' }, svg).textContent = compact(v);
  }
  const slot = pw / keys.length;
  const tous = Math.max(1, Math.ceil((keys.length * 46) / pw));
  keys.forEach((k, i) => {
    if ((keys.length - 1 - i) % tous) return;       // on garde toujours la dernière période
    S('text', { x: M.l + slot * (i + 0.5), y: H - 6, 'text-anchor': 'middle' }, svg).textContent = libelle(k);
  });
  return { svg, W, H, M, pw, ph, y, slot, cx: (i) => M.l + slot * (i + 0.5) };
}
function colonne(x, w, y0, y1) {
  const h = Math.abs(y1 - y0), r = Math.min(4, h, w / 2);
  if (h < 0.5) return '';
  return y1 < y0
    ? `M${x},${y0}V${y1 + r}Q${x},${y1} ${x + r},${y1}H${x + w - r}Q${x + w},${y1} ${x + w},${y1 + r}V${y0}Z`
    : `M${x},${y0}V${y1 - r}Q${x},${y1} ${x + r},${y1}H${x + w - r}Q${x + w},${y1} ${x + w},${y1 - r}V${y0}Z`;
}
// Zone touchée → index ; l'info s'affiche sous le graphique (lisible au doigt comme à la souris)
function zones(f, n, surIndex, surClic) {
  const hit = S('rect', { x: f.M.l, y: f.M.t, width: f.pw, height: f.ph, fill: 'transparent', class: 'g-cible' }, f.svg);
  const idx = (ev) => { const r = f.svg.getBoundingClientRect(); const sx = ((ev.clientX - r.left) * f.W) / r.width; return Math.max(0, Math.min(n - 1, Math.floor((sx - f.M.l) / f.slot))); };
  hit.addEventListener('pointermove', (ev) => surIndex(idx(ev)));
  hit.addEventListener('click', (ev) => { const i = idx(ev); surIndex(i); surClic?.(i); });
}
function courbes(host, info, keys, series, infoFn, libelle) {
  const all = series.flatMap((s) => s.values);
  const f = cadre(host, keys, Math.min(0, ...all), Math.max(0, ...all), 210, libelle);
  const croix = S('line', { y1: f.M.t, y2: f.M.t + f.ph, class: 'g-croix', visibility: 'hidden' }, f.svg);
  const points = series.map((s) => {
    S('path', { d: s.values.map((v, i) => `${i ? 'L' : 'M'}${f.cx(i)},${f.y(v)}`).join(''), fill: 'none', stroke: s.color, 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round', 'stroke-dasharray': s.pointille ? '5 4' : 'none' }, f.svg);
    return S('circle', { r: 4, fill: s.color, stroke: '#fff', 'stroke-width': 2, visibility: 'hidden' }, f.svg);
  });
  const montrer = (i) => {
    croix.setAttribute('x1', f.cx(i)); croix.setAttribute('x2', f.cx(i)); croix.setAttribute('visibility', 'visible');
    series.forEach((s, j) => { points[j].setAttribute('cx', f.cx(i)); points[j].setAttribute('cy', f.y(s.values[i])); points[j].setAttribute('visibility', 'visible'); });
    info.innerHTML = infoFn(i);
  };
  zones(f, keys.length, montrer);
  montrer(keys.length - 1);
}
function colonnes(host, info, keys, couches, { infoFn, surClic, choisie, libelle, H = 190 } = {}) {
  const tot = keys.map((_, i) => couches.reduce((s, L) => s + Math.max(0, L.values[i]), 0));
  const f = cadre(host, keys, 0, Math.max(1, ...tot), H, libelle);
  const bw = Math.max(3, Math.min(22, f.slot * 0.64));
  keys.forEach((k, i) => {
    const x = f.M.l + f.slot * i + (f.slot - bw) / 2;
    if (choisie === k) S('rect', { x: f.M.l + f.slot * i + 1, y: f.M.t, width: f.slot - 2, height: f.ph, rx: 4, class: 'g-choisie' }, f.svg);
    const segs = couches.map((L) => ({ L, v: Math.max(0, L.values[i]) })).filter((s) => f.y(0) - f.y(s.v) >= 0.5);
    let cum = 0;
    segs.forEach((s, j) => {
      const y0 = f.y(cum) - (j ? 2 : 0), y1 = f.y(cum + s.v); cum += s.v;
      if (y0 - y1 < 0.5) return;
      if (j === segs.length - 1) S('path', { d: colonne(x, bw, y0, y1), fill: s.L.color }, f.svg);
      else S('rect', { x, y: y1, width: bw, height: y0 - y1, fill: s.L.color }, f.svg);
    });
  });
  const montrer = (i) => { info.innerHTML = infoFn(i); };
  zones(f, keys.length, montrer, surClic && ((i) => surClic(keys[i])));
  montrer(choisie && keys.includes(choisie) ? keys.indexOf(choisie) : keys.length - 1);
  if (surClic) f.svg.classList.add('cliquable');
}
const ligneInfo = (couleur, nom, valeur, cls = '') =>
  `<div class="gi-ligne ${cls}"><span>${couleur ? `<i class="pastille" style="background:${couleur}"></i>` : ''}${esc(nom)}</span><b>${valeur}</b></div>`;

// Barres horizontales (HTML) : nom + montant + part, cliquables si data-k
function barresH(items, { choisi, cliquable = true, total } = {}) {
  if (!items.length) return '<p class="vide-petit">Rien sur cette période.</p>';
  const max = Math.max(...items.map((i) => i.v)), somme = total ?? items.reduce((s, i) => s + i.v, 0);
  return `<div class="hb-liste">${items.map((it) => `
    <${cliquable ? 'button type="button"' : 'div'} class="hb" ${cliquable ? `data-k="${esc(it.k)}" aria-pressed="${choisi === it.k}"` : ''}>
      <span class="hb-nom"><i class="pastille" style="background:${it.color || 'var(--s1)'}"></i>${esc(it.nom ?? it.k)}</span>
      <span class="hb-val">${it.texte ?? e0(it.v)}${somme > 0 && !it.texte ? ` <small>${Math.round((it.v / somme) * 100)} %</small>` : ''}</span>
      <span class="hb-piste"><span class="hb-barre" style="width:${Math.max(0.5, (Math.max(0, it.v) / max) * 100).toFixed(1)}%;background:${it.color || 'var(--s1)'}"></span></span>
    </${cliquable ? 'button' : 'div'}>`).join('')}</div>`;
}
const legende = (couches) => `<div class="legende-fixe">${couches.map((L) => `<span><i class="pastille" style="background:${L.color}"></i>${esc(L.name)}</span>`).join('')}</div>`;

/* ---------------- Rendu principal ---------------- */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

export function rendreDashboard(ctx) {
  C = ctx;
  preparerCouleurs();
  const r = C.racine;
  const onglets = [['mois', 'Mois'], ['ensemble', 'Ensemble'], ['categories', 'Catégories'], ['achats', 'Achats']];
  const nav = D.vue === 'placements'
    ? `<button type="button" class="retour" data-nav="ensemble">‹ Retour à l'ensemble</button>`
    : `<div class="sous-nav">${onglets.map(([v, l]) => `<button type="button" data-nav="${v}" aria-pressed="${D.vue === v}">${l}</button>`).join('')}</div>`;
  r.innerHTML = nav + (['ensemble', 'categories'].includes(D.vue) ? filtres() : '') + '<div id="db-corps"></div>';
  $$('[data-nav]', r).forEach((b) => { b.onclick = () => { D.vue = b.dataset.nav; rendreDashboard(C); window.scrollTo(0, 0); }; });
  $$('.filtres select', r).forEach((s) => { s.onchange = () => { D[s.dataset.f] = s.value; D.detailSel = D.detailMois = null; D.limite = 60; rendreDashboard(C); }; });
  const corps = $('#db-corps', r);
  ({ mois: vueMois, ensemble: vueEnsemble, categories: vueCategories, achats: vueAchats, placements: vuePlacements })[D.vue](corps);
}
const redessiner = () => rendreDashboard(C);

function filtres() {
  const annees = [...new Set(C.ops.map((o) => o.date.slice(0, 4)))].sort().reverse();
  const banques = [...new Set(C.ops.map((o) => o.banque))].sort();
  const opt = (v, l, cur) => `<option value="${esc(v)}"${v === cur ? ' selected' : ''}>${esc(l)}</option>`;
  return `<div class="filtres">
    <select data-f="periode" aria-label="Période">${opt('12m', '12 mois', D.periode)}${annees.map((a) => opt(a, a, D.periode)).join('')}${opt('tout', 'Tout l\'historique', D.periode)}</select>
    <select data-f="perim" aria-label="Périmètre">${opt('perso', 'Perso', D.perim)}${opt('pro', 'Pro', D.perim)}${opt('tout', 'Perso + pro', D.perim)}</select>
    <select data-f="banque" aria-label="Banque">${opt('toutes', 'Toutes banques', D.banque)}${banques.map((b) => opt(b, b, D.banque)).join('')}</select>
  </div>`;
}

/* ================= Vue « Mois » ================= */
function vueMois(el) {
  const courant = moisCourant();
  const m = D.mois || courant;
  const f = { perim: 'perso', banque: 'toutes' };
  const totaux = new Map();
  for (const o of C.ops) {
    const x = classer(o, f);
    if (!x || x.k !== 'D' || x.c === 'À trier') continue;
    const mm = o.date.slice(0, 7);
    totaux.set(mm, (totaux.get(mm) || 0) - o.montant);
  }
  const premier = [...totaux.keys()].sort()[0] || courant;
  const opsMois = C.ops.filter((o) => o.date.startsWith(m));
  const total = totaux.get(m) || 0;
  const prec = [1, 2, 3, 4, 5, 6].map((i) => decaler(m, -i)).filter((x) => totaux.has(x));
  const moyenne = prec.length ? prec.reduce((s, x) => s + totaux.get(x), 0) / prec.length : 0;
  const aTrier = opsMois.filter((o) => o.etat === 'a_faire').length;
  let comp = '';
  if (moyenne > 0) {
    const ecart = total - moyenne;
    comp = m === courant ? `Moyenne des 6 derniers mois : ${e0(moyenne)}`
      : `<span class="${ecart > 0 ? 'ecart-haut' : 'ecart-bas'}">${ecart > 0 ? '+' : '−'}${Math.round((Math.abs(ecart) / moyenne) * 100)} %</span> par rapport à la moyenne des 6 mois précédents (${e0(moyenne)})`;
  }
  const parCat = new Map();
  let revenus = 0, place = 0;
  for (const o of opsMois) {
    const x = classer(o, f);
    if (!x) continue;
    if (x.k === 'R') revenus += o.montant;
    if (x.k === 'E' && o.montant < 0) place -= o.montant;
    if (x.k !== 'D' || x.c === 'À trier') continue;
    if (!parCat.has(x.c)) parCat.set(x.c, { total: 0, sous: new Map() });
    const c = parCat.get(x.c);
    c.total -= o.montant;
    c.sous.set(x.s, (c.sous.get(x.s) || 0) - o.montant);
  }
  const cats = [...parCat.entries()].sort((a, b) => b[1].total - a[1].total);
  const max = Math.max(1, ...cats.map(([, v]) => v.total));
  el.innerHTML = `
    <div class="mois-nav">
      <button type="button" class="btn-icone" id="mois-prec" aria-label="Mois précédent" ${m <= premier ? 'disabled' : ''}>‹</button>
      <h2>${esc(nomMois(m))}</h2>
      <button type="button" class="btn-icone" id="mois-suiv" aria-label="Mois suivant" ${m >= courant ? 'disabled' : ''}>›</button>
    </div>
    <div class="total-mois">
      <div class="grand">${esc(e0(total))}</div>
      <p>dépensés${m === courant ? ' depuis le 1er' : ''}${aTrier ? ` · ${aTrier} opération${aTrier > 1 ? 's' : ''} encore à trier` : ''}</p>
      ${comp ? `<p>${comp}</p>` : ''}
      <div class="mini-chiffres"><span>Revenus <b>${e0(revenus)}</b></span><span>Placé <b>${e0(place)}</b></span></div>
    </div>
    <div class="bloc"><h3>Dépenses des 12 derniers mois</h3>${graphique12Mois(totaux, m)}<div class="graph-info" id="mois-info">${esc(nomMois(m))} : <b>${esc(e0(total))}</b></div></div>
    <div class="bloc"><h3>Par catégorie</h3>
      ${cats.length ? `<div class="cat-barres">${cats.map(([c, v]) => `
        <button type="button" class="cat-ligne" data-cat="${esc(c)}" aria-expanded="${D.catMois === c}">
          <div class="cl-haut"><span>${esc(c)}</span><span>${esc(e2(v.total))}</span></div>
          <div class="cl-piste"><div class="cl-barre" style="width:${Math.max(0, (v.total / max) * 100).toFixed(1)}%;background:${couleurs.cat[c] || AUTRE}"></div></div>
        </button>
        ${D.catMois === c ? `<div class="cat-detail">${[...v.sous.entries()].sort((a, b) => b[1] - a[1])
          .map(([s, t]) => `<div><span>${esc(s)}</span><span>${esc(e2(t))}</span></div>`).join('')}</div><div class="groupe-ops" id="mois-ops"></div>` : ''}`).join('')}</div>`
      : '<p class="vide-petit">Aucune dépense labellisée ce mois-ci.</p>'}
    </div>`;
  $('#mois-prec', el).onclick = () => { D.mois = decaler(m, -1); D.catMois = null; redessiner(); };
  $('#mois-suiv', el).onclick = () => { D.mois = decaler(m, 1); D.catMois = null; redessiner(); };
  $$('.cat-ligne', el).forEach((b) => { b.onclick = () => { D.catMois = D.catMois === b.dataset.cat ? null : b.dataset.cat; redessiner(); }; });
  const lst = $('#mois-ops', el);
  if (lst) {
    const ops = opsMois.filter((o) => { const x = classer(o, f); return x && x.k === 'D' && x.c === D.catMois; }).sort((a, b) => (a.date < b.date ? 1 : -1));
    lst.innerHTML = ops.map(C.ligneOp).join('');
    C.brancherLignes(lst);
  }
  const info = $('#mois-info', el);
  $$('.graph-mois .cible', el).forEach((c) => {
    c.addEventListener('pointerenter', () => { info.innerHTML = `${esc(nomMois(c.dataset.mois))} : <b>${esc(e0(+c.dataset.total))}</b>`; });
    c.addEventListener('click', () => { D.mois = c.dataset.mois; D.catMois = null; redessiner(); });
  });
}

function graphique12Mois(totaux, choisi) {
  const courant = moisCourant();
  const fin = choisi >= decaler(courant, -11) ? courant : decaler(choisi, 6);
  const mois = Array.from({ length: 12 }, (_, i) => decaler(fin, i - 11));
  const W = 340, H = 150, bas = 124, haut = 18, pas = W / 12, larg = pas - 8;
  const max = Math.max(1, ...mois.map((m) => totaux.get(m) || 0));
  return `<svg class="graph-mois" viewBox="0 0 ${W} ${H}" role="img" aria-label="Dépenses mensuelles sur 12 mois">
    <line class="axe" x1="0" x2="${W}" y1="${bas}" y2="${bas}"/>${mois.map((m, i) => {
    const v = totaux.get(m) || 0;
    const h = v > 0 ? Math.max(3, (v / max) * (bas - haut)) : 0;
    const x = i * pas + 4, y = bas - h;
    const initiale = new Date(m + '-15T12:00:00').toLocaleDateString('fr-FR', { month: 'narrow' });
    return `${h ? `<path class="barre${m === choisi ? ' choisie' : ''}" d="${colonne(x, larg, bas, y)}"/>` : ''}${m === choisi && v ? `<text x="${x + larg / 2}" y="${y - 5}" text-anchor="middle" font-weight="700">${Math.round(v).toLocaleString('fr-FR')}</text>` : ''}
      <text x="${x + larg / 2}" y="${bas + 16}" text-anchor="middle">${initiale}</text>
      <rect class="cible" x="${i * pas}" y="0" width="${pas}" height="${H}" data-mois="${m}" data-total="${v.toFixed(2)}"><title>${nomMois(m)} : ${e0(v)}</title></rect>`;
  }).join('')}</svg>`;
}

/* ================= Vue d'ensemble ================= */
const COURBES = [
  { id: 'R', name: 'Revenus', color: 'var(--s1)' },
  { id: 'DT', name: 'Dépenses totales', color: 'var(--s2)' },
  { id: 'C', name: 'Charges', color: 'var(--s4)' },
  { id: 'A', name: 'Autres dépenses', color: 'var(--s5)' },
  { id: 'E', name: 'Investissements', color: 'var(--s3)' },
];
const DETAILS = {
  R: { titre: "D'où viennent tes revenus", filtre: (x) => x.k === 'R', cle: (x) => x.s, signe: 1, unite: 'source' },
  C: { titre: 'Tes charges', filtre: (x) => estCharge(x), cle: (x) => (x.c === 'Assurances & mutuelle' ? x.c : x.s), signe: -1, unite: 'charge' },
  A: { titre: 'Tes autres dépenses', filtre: (x) => x.k === 'D' && !estCharge(x), cle: (x) => x.c, signe: -1, unite: 'catégorie' },
};
const parMoisDe = (g) => ({ mois: 'par mois', trim: 'par trimestre', an: 'par année' })[g];

function vueEnsemble(el) {
  const P = periodes(), sel = selection(P), { by, tot } = agreger(sel, P.keys), n = P.months.length;
  const part = (v) => (tot.R > 0 ? ` · ${Math.round((v / tot.R) * 100)} % des revenus` : '');
  const tuiles = [
    { id: 'R', l: 'Revenus', v: tot.R, d: `${e0(tot.R / n)} par mois` },
    { id: 'C', l: 'Charges', v: tot.C, d: `${e0(tot.C / n)} par mois${part(tot.C)}` },
    { id: 'A', l: 'Autres dépenses', v: tot.A, d: `${e0(tot.A / n)} par mois${part(tot.A)}` },
    { id: 'E', l: 'Investissements', v: tot.E, d: `${e0(tot.E / n)} investis par mois` },
  ];
  // Année par année
  const annees = [...new Set(sel.map((x) => x.o.date.slice(0, 4)))].sort().reverse();
  const parAn = agreger(sel.map((x) => ({ ...x, p: x.o.date.slice(0, 4) })), annees).by;
  const nbMois = (a) => P.months.filter((m) => m.startsWith(a)).length;

  el.innerHTML = `
    <div class="tuiles">${tuiles.map((t) => `
      <button type="button" class="tuile" data-tuile="${t.id}" aria-pressed="${D.detail === t.id}">
        <span class="t-lbl">${t.l}</span><span class="t-val">${e0(t.v)}</span><span class="t-det">${t.d}</span>
        <span class="t-fleche" aria-hidden="true">${t.id === 'E' ? '›' : D.detail === t.id ? '▴' : '▾'}</span></button>`).join('')}</div>
    ${D.detail ? '<section class="bloc detail" id="db-detail"></section>' : ''}
    <section class="bloc">
      <h3>Revenus et dépenses</h3>
      <p class="bloc-sous">Montants ${parMoisDe(P.g)}. Dépenses totales = charges + autres dépenses + investissements. Touche le nom d'une courbe pour l'afficher ou la masquer.</p>
      <div class="legende">${COURBES.map((c) => `<button type="button" data-courbe="${c.id}" aria-pressed="${!D.off.has(c.id)}"><i class="pastille trait" style="background:${c.color}"></i>${c.name}</button>`).join('')}</div>
      <div class="graph" id="g-courbes"></div><div class="graph-info" id="gi-courbes"></div>
    </section>
    <section class="bloc">
      <h3>Année par année</h3>
      <div class="tableau-defile"><table class="tableau">
        <thead><tr><th>Année</th><th>Revenus</th><th>Charges</th><th>Autres</th><th>Investi</th><th>Il reste</th></tr></thead>
        <tbody>${annees.map((a) => { const x = parAn[a], reste = x.R - x.D + x.T; return `<tr>
          <td>${a}${nbMois(a) < 12 ? ` <small>${nbMois(a)} m.</small>` : ''}</td><td>${compact(x.R)}</td><td>${compact(x.C)}</td><td>${compact(x.A)}</td>
          <td>${compact(x.E)}</td><td class="${reste >= 0 ? 'positif' : 'negatif'}">${compact(reste)}</td></tr>`; }).join('')}</tbody></table></div>
      <p class="bloc-sous">Il reste = revenus − charges − autres dépenses ± argent échangé avec la famille, avant investissement.</p>
    </section>
    ${carteSimulation()}`;

  $$('[data-tuile]', el).forEach((b) => {
    b.onclick = () => {
      const d = b.dataset.tuile;
      if (d === 'E') { D.vue = 'placements'; redessiner(); window.scrollTo(0, 0); return; }
      D.detail = D.detail === d ? null : d; D.detailSel = D.detailMois = null; redessiner();
    };
  });
  $$('[data-courbe]', el).forEach((b) => { b.onclick = () => { const id = b.dataset.courbe; D.off.has(id) ? D.off.delete(id) : D.off.add(id); redessiner(); }; });

  const visibles = COURBES.filter((c) => !D.off.has(c.id)).map((c) => ({ ...c, values: P.keys.map((k) => by[k][c.id]) }));
  const host = $('#g-courbes', el), info = $('#gi-courbes', el);
  if (!visibles.length) host.innerHTML = '<p class="vide-petit">Touche une courbe ci-dessus pour l\'afficher.</p>';
  else courbes(host, info, P.keys, visibles, (i) => {
    const a = by[P.keys[i]];
    return `<div class="gi-titre">${esc(libPeriode(P.keys[i], true))}${P.keys[i] === P.enCours ? ' <small>(en cours)</small>' : ''}</div>`
      + ligneInfo('var(--s1)', 'Revenus', e0(a.R)) + ligneInfo('var(--s2)', 'Dépenses totales', e0(a.DT), 'fort')
      + ligneInfo('var(--s4)', '· charges', e0(a.C)) + ligneInfo('var(--s5)', '· autres dépenses', e0(a.A))
      + ligneInfo('var(--s3)', '· investissements', e0(a.E)) + (Math.abs(a.T) >= 0.5 ? ligneInfo('', 'Famille, amis & autres', signe(a.T)) : '');
  });
  if (D.detail) detail($('#db-detail', el), P, sel);
  const sim = $('#g-sim', el);
  if (sim) dessinerSimulation(sim);
}

function detail(el, P, sel) {
  const Dt = DETAILS[D.detail], COUL = couleurs.det[D.detail];
  const lst = sel.filter(Dt.filtre);
  const par = {};
  for (const x of lst) par[Dt.cle(x)] = (par[Dt.cle(x)] || 0) + Dt.signe * x.o.montant;
  const items = Object.entries(par).filter(([, v]) => Math.abs(v) >= 0.5).sort((a, b) => b[1] - a[1]);
  const total = items.reduce((s, [, v]) => s + v, 0), n = P.months.length;
  // évolution : les 7 groupes principaux + « Autres »
  const noms = Object.keys(COUL).filter((k) => par[k]);
  const couches = noms.map((k) => ({ name: k, color: COUL[k], values: P.keys.map(() => 0) }));
  const autres = { name: 'Autres', color: AUTRE, values: P.keys.map(() => 0) };
  for (const x of lst) {
    const i = P.keys.indexOf(x.p); if (i < 0) continue;
    (couches.find((L) => L.name === Dt.cle(x)) || autres).values[i] += Dt.signe * x.o.montant;
  }
  if (autres.values.some((v) => Math.abs(v) >= 0.5)) couches.push(autres);
  if (D.detailMois && !P.keys.includes(D.detailMois)) D.detailMois = null;

  el.innerHTML = `
    <div class="detail-tete"><h3>${Dt.titre}</h3><button type="button" class="btn-icone" id="detail-fermer" aria-label="Fermer">✕</button></div>
    <p class="bloc-sous">${e0(total)} sur la période, soit ${e0(total / n)} par mois. Touche une ${Dt.unite} ou une colonne pour voir les opérations.</p>
    ${barresH(items.map(([k, v]) => ({ k, v, color: COUL[k] || AUTRE })), { choisi: D.detailSel })}
    <h4 class="sous-titre">Évolution ${parMoisDe(P.g)}</h4>
    ${legende(couches)}
    <div class="graph" id="g-detail"></div><div class="graph-info" id="gi-detail"></div>
    <div id="detail-ops"></div>`;
  $('#detail-fermer', el).onclick = () => { D.detail = D.detailSel = D.detailMois = null; redessiner(); };
  $$('.hb[data-k]', el).forEach((b) => { b.onclick = () => { D.detailSel = D.detailSel === b.dataset.k ? null : b.dataset.k; redessiner(); }; });
  colonnes($('#g-detail', el), $('#gi-detail', el), P.keys, couches, {
    choisie: D.detailMois,
    surClic: (k) => { D.detailMois = D.detailMois === k ? null : k; redessiner(); },
    infoFn: (i) => `<div class="gi-titre">${esc(libPeriode(P.keys[i], true))}</div>`
      + couches.slice().reverse().filter((L) => Math.abs(L.values[i]) >= 0.5).map((L) => ligneInfo(L.color, L.name, e0(L.values[i]))).join('')
      + ligneInfo('', 'Total', e0(couches.reduce((s, L) => s + L.values[i], 0)), 'fort'),
  });
  if (!D.detailSel && !D.detailMois) return;
  const ops = lst.filter((x) => (!D.detailSel || Dt.cle(x) === D.detailSel) && (!D.detailMois || x.p === D.detailMois));
  const tot = ops.reduce((s, x) => s + Dt.signe * x.o.montant, 0);
  const titre = [D.detailMois && libPeriode(D.detailMois, true), D.detailSel].filter(Boolean).join(' · ');
  let resume = '';
  if (D.detailMois && !D.detailSel) {
    const g = {};
    for (const x of ops) g[Dt.cle(x)] = (g[Dt.cle(x)] || 0) + Dt.signe * x.o.montant;
    resume = `<div class="resume">${Object.entries(g).sort((a, b) => b[1] - a[1]).map(([k, v]) => ligneInfo(COUL[k] || AUTRE, k, e2(v))).join('')}</div>`;
  }
  ops.sort((a, b) => (a.o.date < b.o.date ? 1 : -1));
  const zone = $('#detail-ops', el);
  zone.innerHTML = `<div class="ops-tete"><b>${esc(titre)}</b><span>${ops.length} opération${ops.length > 1 ? 's' : ''} · ${e2(tot)}</span>
      <button type="button" class="btn-lien" id="detail-ops-fermer">Fermer</button></div>${resume}
    <div class="groupe-ops">${ops.slice(0, 150).map((x) => C.ligneOp(x.o)).join('')}</div>${ops.length > 150 ? `<p class="bloc-sous">Les 150 plus récentes sur ${ops.length}.</p>` : ''}`;
  $('#detail-ops-fermer', zone).onclick = () => { D.detailSel = D.detailMois = null; redessiner(); };
  C.brancherLignes(zone);
}

/* ---------------- Simulation de l'année prochaine ---------------- */
function calculSimulation() {
  const Sm = C.annexes.simulation;
  if (!Sm) return null;
  const an = Sm.annee, mois = Array.from({ length: 12 }, (_, i) => ({ R: 0, C: 0, A: 0, E: Sm.investMensuel || 0, cats: {} }));
  const ajouter = (i, n, c, s, m) => {
    const x = { k: n === 'Revenu' ? 'R' : 'D', c, s };
    if (x.k === 'R') { mois[i].R += m; return; }
    if (estCharge(x)) mois[i].C -= m; else { mois[i].A -= m; mois[i].cats[c] = (mois[i].cats[c] || 0) - m; }
  };
  for (let i = 0; i < 12; i++) for (const f of Sm.fixes) ajouter(i, f.n, f.c, f.s, f.m);
  for (const o of C.ops) {
    if (o.n !== 'Dépense' || !Sm.copies.includes(o.c) || o.banque === 'Qonto' || String(o.s || '').startsWith(ACHATS_POUR)) continue;
    const y = +o.date.slice(0, 4), mo = +o.date.slice(5, 7);
    if ((y === an - 1 && mo < 12) || (y === an - 2 && mo === 12)) ajouter(mo - 1, o.n, o.c, o.s, o.montant);
  }
  for (const m of mois) m.reste = m.R - m.C - m.A - m.E;
  return { an, mois, note: Sm.note };
}
function carteSimulation() {
  const sim = calculSimulation();
  if (!sim) return '';
  const t = sim.mois.reduce((a, m) => ({ R: a.R + m.R, C: a.C + m.C, A: a.A + m.A, reste: a.reste + m.reste }), { R: 0, C: 0, A: 0, reste: 0 });
  const cats = {};
  for (const m of sim.mois) for (const [c, v] of Object.entries(m.cats)) cats[c] = (cats[c] || 0) + v;
  return `<section class="bloc">
    <h3>Et en ${sim.an} ?</h3>
    <p class="bloc-sous">Simulation : ${esc(sim.note)}</p>
    <div class="mini-tuiles">
      <div><span>Revenus</span><b>${compact(t.R)}</b></div><div><span>Charges</span><b>${compact(t.C)}</b></div>
      <div><span>Autres</span><b>${compact(t.A)}</b></div><div><span>Il reste</span><b class="${t.reste >= 0 ? 'positif' : 'negatif'}">${compact(t.reste)}</b></div>
    </div>
    <h4 class="sous-titre">Ce qu'il resterait chaque mois</h4>
    <div class="graph" id="g-sim"></div><div class="graph-info" id="gi-sim"></div>
    <h4 class="sous-titre">Autres dépenses prévues sur l'année</h4>
    ${barresH(Object.entries(cats).sort((a, b) => b[1] - a[1]).map(([k, v]) => ({ k, v, color: couleurs.cat[k] || AUTRE })), { cliquable: false })}
  </section>`;
}
function dessinerSimulation(host) {
  const sim = calculSimulation();
  const keys = sim.mois.map((_, i) => `${sim.an}-${String(i + 1).padStart(2, '0')}`);
  colonnes(host, $('#gi-sim'), keys, [{ name: 'Il reste', color: 'var(--s1)', values: sim.mois.map((m) => m.reste) }], {
    H: 160, libelle: (k) => MOIS[+k.slice(5) - 1].replace('.', ''),
    infoFn: (i) => { const m = sim.mois[i]; return `<div class="gi-titre">${esc(libPeriode(keys[i], true))}</div>`
      + ligneInfo('', 'Revenus', e0(m.R)) + ligneInfo('', 'Charges', e0(m.C)) + ligneInfo('', 'Autres dépenses', e0(m.A))
      + (m.E ? ligneInfo('', 'Investissement', e0(m.E)) : '') + ligneInfo('var(--s1)', 'Il reste', e0(m.reste), 'fort'); },
  });
}

/* ================= Catégories (où part l'argent) ================= */
function vueCategories(el) {
  const P = periodes();
  const sel = selection(P).filter((x) => x.k === 'D');
  const inCat = D.cat ? sel.filter((x) => x.c === D.cat) : sel;
  const inSous = D.sous ? inCat.filter((x) => x.s === D.sous) : inCat;
  const grp = (arr, key) => { const g = {}; for (const x of arr) g[key(x)] = (g[key(x)] || 0) - x.o.montant; return g; };
  const cs = D.cat ? couleurs.sous[D.cat] || {} : couleurs.cat;
  const g = D.cat ? grp(inCat, (x) => x.s) : grp(sel, (x) => x.c);
  const items = Object.entries(g).filter(([, v]) => v > 0.5).sort((a, b) => b[1] - a[1]).map(([k, v]) => ({ k, v, color: cs[k] || AUTRE }));
  const total = items.reduce((s, i) => s + i.v, 0);
  // Commerçants
  const gm = grp(inSous, (x) => x.o.libelle || x.o.commercant || 'Sans libellé');
  const nb = {}; for (const x of inSous) { const k = x.o.libelle || x.o.commercant || 'Sans libellé'; nb[k] = (nb[k] || 0) + 1; }
  const marchands = Object.entries(gm).filter(([, v]) => v > 0.5).sort((a, b) => b[1] - a[1]).slice(0, 10)
    .map(([k, v]) => ({ k, v, color: 'var(--s1)', texte: `${e0(v)} <small>${nb[k]} fois</small>` }));
  // Évolution
  const keyOf = (x) => (cs[D.cat ? x.s : x.c] ? (D.cat ? x.s : x.c) : 'Autres');
  const vals = {};
  for (const x of inCat) { const k = keyOf(x); vals[k] = vals[k] || Object.fromEntries(P.keys.map((p) => [p, 0])); if (x.p in vals[k]) vals[k][x.p] -= x.o.montant; }
  const ordre = Object.keys(cs).filter((k) => vals[k]).concat(vals.Autres ? ['Autres'] : []);
  const couches = ordre.map((k) => ({ name: k, color: cs[k] || AUTRE, values: P.keys.map((p) => vals[k][p]) }));

  el.innerHTML = `
    <section class="bloc">
      ${D.cat ? `<nav class="ariane"><button type="button" data-ariane="tout">Toutes</button> › ${D.sous
        ? `<button type="button" data-ariane="cat">${esc(D.cat)}</button> › <span>${esc(D.sous)}</span>` : `<span>${esc(D.cat)}</span>`}</nav>` : ''}
      <h3>${D.cat ? esc(D.cat) : 'Dépenses par catégorie'}</h3>
      <p class="bloc-sous">${e0(total)} sur la période, ${e0(total / P.months.length)} par mois. ${D.cat ? 'Touche une sous-catégorie pour filtrer.' : 'Touche une catégorie pour voir son détail.'}</p>
      ${barresH(items, { choisi: D.sous })}
    </section>
    <section class="bloc">
      <h3>Évolution ${parMoisDe(P.g)}</h3>
      ${legende(couches)}
      <div class="graph" id="g-cats"></div><div class="graph-info" id="gi-cats"></div>
    </section>
    <section class="bloc">
      <h3>Où exactement</h3>
      <p class="bloc-sous">${D.sous ? `Dans « ${esc(D.sous)} »` : D.cat ? `Dans « ${esc(D.cat)} »` : 'Les commerçants et bénéficiaires où tu dépenses le plus.'}</p>
      ${barresH(marchands, { cliquable: false })}
    </section>
    <section class="bloc">
      <h3>Les opérations</h3>
      <input id="cat-q" class="champ" type="search" placeholder="Chercher : libellé, article Amazon…" value="${esc(D.q)}" autocomplete="off">
      <div id="cat-ops"></div>
    </section>`;
  $$('[data-ariane]', el).forEach((b) => { b.onclick = () => { if (b.dataset.ariane === 'tout') D.cat = null; D.sous = null; D.limite = 60; redessiner(); }; });
  $$('.hb[data-k]', el).forEach((b) => {
    b.onclick = () => { if (!D.cat) { D.cat = b.dataset.k; D.sous = null; } else D.sous = D.sous === b.dataset.k ? null : b.dataset.k; D.limite = 60; redessiner(); };
  });
  if (couches.length) colonnes($('#g-cats', el), $('#gi-cats', el), P.keys, couches, {
    infoFn: (i) => { const rows = couches.filter((L) => Math.abs(L.values[i]) >= 0.5).reverse();
      return `<div class="gi-titre">${esc(libPeriode(P.keys[i], true))}</div>` + rows.map((L) => ligneInfo(L.color, L.name, e0(L.values[i]))).join('')
        + ligneInfo('', 'Total', e0(rows.reduce((s, L) => s + L.values[i], 0)), 'fort'); },
  });
  const liste = () => {
    const mots = sansAccents(D.q).split(/\s+/).filter(Boolean);
    const rows = inSous.filter((x) => !mots.length || mots.every((m) => sansAccents([x.o.libelle, x.o.brut, x.o.commercant, x.c, x.s, x.o.note, C.texteAmazon(x.o.id)].join(' ')).includes(m)))
      .sort((a, b) => (a.o.date < b.o.date ? 1 : -1));
    const z = $('#cat-ops', el);
    z.innerHTML = `<p class="bloc-sous">${rows.length} dépense${rows.length > 1 ? 's' : ''}, ${e2(rows.reduce((s, x) => s - x.o.montant, 0))}</p>
      <div class="groupe-ops">${rows.slice(0, D.limite).map((x) => C.ligneOp(x.o)).join('')}</div>
      ${rows.length > D.limite ? `<button type="button" class="btn btn-choix plus" id="cat-plus">Afficher plus (${rows.length - D.limite} restantes)</button>` : ''}`;
    C.brancherLignes(z);
    const plus = $('#cat-plus', z);
    if (plus) plus.onclick = () => { D.limite += 200; liste(); };
  };
  $('#cat-q', el).oninput = (e) => { D.q = e.target.value; D.limite = 60; liste(); };
  liste();
}

/* ================= Placements ================= */
const COUL_GROUPE = { 'Actions & ETF': 'var(--s1)', 'Crypto': 'var(--s3)', 'Or': 'var(--s4)', 'Private equity': 'var(--s5)' };
const COUL_CLASSE = { 'Actions': 'var(--s1)', 'ETF': 'var(--s2)', 'Crypto': 'var(--s3)', 'Or': 'var(--s4)', 'Private equity': 'var(--s5)' };
const GROUPE = { 'Actions': 'Actions & ETF', 'ETF': 'Actions & ETF' };
const NOM_ENV = { CTO: 'Compte-titres', PEA: 'PEA', Bitstack: 'Bitstack' };
const parts = (v) => v.toLocaleString('fr-FR', { maximumFractionDigits: v < 1 ? 6 : 3 });

function vuePlacements(el) {
  const INV = C.annexes.invest, tr = INV?.tr;
  if (!tr) { el.innerHTML = '<div class="bloc"><p class="vide-petit">Les données de placements ne sont pas encore chargées. Demande à Jarvis de mettre à jour les annexes du dashboard.</p></div>'; return; }
  const tenues = tr.positions.filter((p) => p.parts > 0 || p.valeur > 0);
  const vendues = tr.positions.filter((p) => !(p.parts > 0 || p.valeur > 0));
  const valeur = tenues.reduce((s, p) => s + p.valeur, 0), cout = tenues.reduce((s, p) => s + p.cout, 0);
  const realise = tr.positions.reduce((s, p) => s + p.realise, 0);
  const poche = Object.values(tr.poche).reduce((s, v) => s + v, 0);
  const rev = { 'Dividendes': 0, 'Intérêts': 0, 'Saveback & bonus': 0 };
  for (const d of Object.values(tr.revenus)) for (const k in d) rev[k] = (rev[k] || 0) + d[k];
  const revTot = Object.values(rev).reduce((s, v) => s + v, 0);
  // groupes cliquables
  const groupes = {};
  for (const p of tenues) {
    const g = GROUPE[p.classe] || p.classe;
    (groupes[g] = groupes[g] || { nom: g, valeur: 0, cout: 0, lignes: [] }).lignes.push(p);
    groupes[g].valeur += p.valeur; groupes[g].cout += p.cout;
  }
  const liste = Object.values(groupes).sort((a, b) => b.valeur - a.valeur);
  if (!D.invGroupe || !groupes[D.invGroupe]) D.invGroupe = liste[0]?.nom;
  const G = groupes[D.invGroupe];
  const pvG = G ? G.valeur - G.cout : 0;
  // patrimoine
  const comptes = INV.comptes || [];
  const solde = (b) => comptes.filter((x) => x.banque === b).reduce((s, x) => s + x.solde, 0);
  const pat = [
    { k: 'Portefeuille (estimé)', v: valeur, color: 'var(--s1)' },
    ...['Trade Republic', 'LCL', 'Qonto', 'BoursoBank', 'Revolut', 'Bitstack'].map((b, i) => ({ k: b === 'Trade Republic' ? 'Liquidités Trade Republic' : b === 'Bitstack' ? 'Bitstack (euros)' : b, v: solde(b), color: SLOTS[i + 1] || AUTRE })),
  ].filter((x) => x.v > 0.5);
  const patTot = pat.reduce((s, x) => s + x.v, 0);
  const qk = [...new Set(tr.mois.map((m) => cle(m, 'trim')))];
  const RK = [['Dividendes', 'var(--s1)'], ['Intérêts', 'var(--s3)'], ['Saveback & bonus', 'var(--s4)']];
  const couchesRev = RK.map(([k, c]) => ({ name: k, color: c, values: qk.map(() => 0) }));
  for (const [m, d] of Object.entries(tr.revenus)) { const i = qk.indexOf(cle(m, 'trim')); if (i >= 0) RK.forEach(([k], j) => { couchesRev[j].values[i] += d[k] || 0; }); }
  const byC = {}, byE = {};
  for (const p of tenues) { byC[p.classe] = (byC[p.classe] || 0) + p.valeur; byE[p.env] = (byE[p.env] || 0) + p.valeur; }

  const lots = (p) => (p.mouv || []).map((m) => {
    const val = p.prix && m.parts > 0 && m.t !== 'Vente' ? m.parts * p.prix : null;
    const pv = m.t === 'Vente' ? m.pv : val != null && m.eur > 0 ? val - m.eur : null;
    return `<div class="lot"><span>${fdate(m.d)} · ${esc(m.t)} · ${parts(Math.abs(m.parts))} part${Math.abs(m.parts) > 1 ? 's' : ''}</span>
      <span>${m.eur ? (m.t === 'Vente' ? 'vendu ' : 'payé ') + e2(m.eur) : 'offert'}${pv != null ? ` · <b class="${pv >= 0 ? 'positif' : 'negatif'}">${signe(pv)}</b>` : ''}</span></div>`;
  }).join('');

  el.innerHTML = `
    <p class="intro">Trade Republic (compte-titres + PEA)${tenues.some((p) => p.env === 'Bitstack') ? ' et Bitcoin chez Bitstack' : ''}, d'après l'export du ${fdate(tr.periode[1])}.
      ${tr.cours_le ? `Cours du marché du ${fdate(tr.cours_le)}.` : ''}</p>
    <div class="tuiles statiques">
      <div class="tuile"><span class="t-lbl">Valeur estimée</span><span class="t-val">${e0(valeur)}</span><span class="t-det">${tenues.length} lignes</span></div>
      <div class="tuile"><span class="t-lbl">Sorti de ta poche</span><span class="t-val">${e0(poche)}</span><span class="t-det">achats − ventes, hors argent offert</span></div>
      <div class="tuile"><span class="t-lbl">Plus-value latente</span><span class="t-val ${valeur - cout >= 0 ? 'positif' : 'negatif'}">${signe(valeur - cout)}</span><span class="t-det">${cout ? pct((valeur - cout) / cout) : ''} · ${signe(realise)} déjà réalisés</span></div>
      <div class="tuile"><span class="t-lbl">Revenus perçus</span><span class="t-val">${e0(revTot)}</span><span class="t-det">dividendes, intérêts, Saveback</span></div>
    </div>
    <section class="bloc">
      <h3>Valeur et coût</h3>
      ${legende([{ name: 'Valeur estimée', color: 'var(--s1)' }, { name: "Ce que ça t'a coûté", color: 'var(--encre-2)' }])}
      <div class="graph" id="g-inv"></div><div class="graph-info" id="gi-inv"></div>
    </section>
    <section class="bloc">
      <h3>Tes lignes, par classe</h3>
      <div class="classes">${liste.map((g) => { const pv = g.valeur - g.cout; return `
        <button type="button" class="classe" data-groupe="${esc(g.nom)}" aria-pressed="${g.nom === D.invGroupe}" style="--c:${COUL_GROUPE[g.nom] || AUTRE}">
          <span class="t-lbl">${esc(g.nom)} · ${Math.round((g.valeur / valeur) * 100)} %</span><b>${e0(g.valeur)}</b>
          <span class="${pv >= 0 ? 'positif' : 'negatif'}">${signe(pv)}${g.cout ? ` (${pct(pv / g.cout)})` : ''}</span></button>`; }).join('')}</div>
      ${G ? `<p class="bloc-sous">${esc(G.nom)} : payé ${e0(G.cout)}, vaut ${e0(G.valeur)}, soit <b class="${pvG >= 0 ? 'positif' : 'negatif'}">${signe(pvG)}</b>. Touche une ligne pour voir chacun de tes achats.</p>
      <div class="positions">${G.lignes.slice().sort((a, b) => b.valeur - a.valeur).map((p) => { const k = p.env + '|' + p.isin, ouvert = D.invOuverts.has(k), pv = p.valeur - p.cout; return `
        <div class="position"><button type="button" class="pos-tete" data-pos="${esc(k)}" aria-expanded="${ouvert}">
          <span class="pos-nom">${esc(p.nom)}<small>${esc(NOM_ENV[p.env] || p.env)}${GROUPE[p.classe] ? ' · ' + esc(p.classe) : ''} · ${p.parts ? parts(p.parts) + ' parts' : ''}${p.prix ? ' à ' + e2(p.prix) : ''}</small></span>
          <span class="pos-val">${e0(p.valeur)}<small class="${pv >= 0 ? 'positif' : 'negatif'}">${signe(pv)}${p.cout ? ' ' + pct(pv / p.cout) : ''}</small></span></button>
          ${ouvert ? `<div class="lots">${lots(p)}<div class="lot"><span>Payé au total</span><span>${e2(p.cout)}${p.parts ? ` · prix moyen ${e2(p.cout / p.parts)}` : ''}</span></div></div>` : ''}</div>`; }).join('')}</div>` : ''}
    </section>
    <section class="bloc">
      <h3>Revenus des placements</h3>
      <p class="bloc-sous">Par trimestre. Total : ${e2(revTot)} (dividendes ${e0(rev['Dividendes'])}, intérêts ${e0(rev['Intérêts'])}, Saveback ${e0(rev['Saveback & bonus'])}).</p>
      ${legende(couchesRev)}
      <div class="graph" id="g-invrev"></div><div class="graph-info" id="gi-invrev"></div>
    </section>
    <section class="bloc">
      <h3>Répartition</h3>
      <h4 class="sous-titre">Par type d'actif</h4>
      ${barresH(Object.entries(byC).sort((a, b) => b[1] - a[1]).map(([k, v]) => ({ k, v, color: COUL_CLASSE[k] || AUTRE })), { cliquable: false })}
      <h4 class="sous-titre">Par enveloppe</h4>
      ${barresH(Object.entries(byE).sort((a, b) => b[1] - a[1]).map(([k, v]) => ({ k: NOM_ENV[k] || k, v, color: AUTRE })), { cliquable: false })}
    </section>
    <section class="bloc">
      <h3>Où est ton argent aujourd'hui</h3>
      <p class="bloc-sous">Total connu : ${e0(patTot)}. Soldes au dernier relevé de chaque compte.</p>
      ${barresH(pat, { cliquable: false })}
    </section>
    ${(INV.autres || []).length ? `<section class="bloc"><h3>Pas encore suivi précisément</h3>${INV.autres.map((a) => `
      <div class="ligne-simple"><div><b>${esc(a.nom)}</b><p>${esc(a.rem)}</p></div><span>${e0(a.verse)}</span></div>`).join('')}</section>` : ''}
    ${vendues.length ? `<section class="bloc"><h3>Lignes vendues</h3>${vendues.map((p) => `
      <div class="ligne-simple"><div><b>${esc(p.nom)}</b><p>${esc(p.classe)}${p.dividendes ? ` · ${e2(p.dividendes)} de dividendes` : ''}</p></div>
      <span class="${p.realise >= 0 ? 'positif' : 'negatif'}">${signe(p.realise)}</span></div>`).join('')}</section>` : ''}`;

  $$('[data-groupe]', el).forEach((b) => { b.onclick = () => { D.invGroupe = b.dataset.groupe; redessiner(); }; });
  $$('[data-pos]', el).forEach((b) => { b.onclick = () => { const k = b.dataset.pos; D.invOuverts.has(k) ? D.invOuverts.delete(k) : D.invOuverts.add(k); redessiner(); }; });
  const classes = Object.keys(tr.serie.valeur);
  const vTot = tr.mois.map((_, i) => classes.reduce((s, c) => s + tr.serie.valeur[c][i], 0));
  courbes($('#g-inv', el), $('#gi-inv', el), tr.mois,
    [{ name: 'Valeur', color: 'var(--s1)', values: vTot }, { name: 'Coût', color: 'var(--encre-2)', values: tr.serie.cout, pointille: true }],
    (i) => `<div class="gi-titre">Fin ${esc(libPeriode(tr.mois[i], true))}</div>`
      + classes.filter((c) => tr.serie.valeur[c][i] >= 0.5).map((c) => ligneInfo(COUL_CLASSE[c] || AUTRE, c, e0(tr.serie.valeur[c][i]))).join('')
      + ligneInfo('var(--s1)', 'Valeur estimée', e0(vTot[i]), 'fort') + ligneInfo('var(--encre-2)', 'Coût', e0(tr.serie.cout[i]))
      + ligneInfo('', 'Écart', signe(vTot[i] - tr.serie.cout[i])));
  colonnes($('#g-invrev', el), $('#gi-invrev', el), qk, couchesRev, {
    infoFn: (i) => `<div class="gi-titre">${esc(libPeriode(qk[i], true))}</div>` + couchesRev.map((L) => ligneInfo(L.color, L.name, e2(L.values[i]))).join('')
      + ligneInfo('', 'Total', e2(couchesRev.reduce((s, L) => s + L.values[i], 0)), 'fort'),
  });
}

/* ================= Achats : Amazon et courses ================= */
const STATUTS = {
  moi: 'Payée par toi', doute: 'À vérifier', rendu: 'Avancée puis remboursée', autre: "Payée par quelqu'un d'autre",
  amazon: 'Annulée ou remboursée par Amazon', attente: 'Prélèvement pas encore reçu',
};
const joursEntre = (a, b) => Math.round((new Date(b) - new Date(a)) / 864e5);

// Commandes Amazon + rattachement des prélèvements arrivés depuis (synchro bancaire)
export function commandesAmazon(ops, annexes) {
  const A = annexes?.amazon;
  if (!A) return [];
  const labels = annexes.amazonLabels || {};
  const pris = new Set(A.commandes.flatMap((c) => c.prel.map((p) => p.id)));
  const libres = ops.filter((o) => o.montant < 0 && !pris.has(o.id) && /amazon|amzn/i.test(`${o.brut || ''} ${o.libelle || ''} ${o.commercant || ''}`));
  return A.commandes.map((c) => {
    let { prel, statut, info } = c;
    if (!prel.length && statut === 'attente') {
      const o = libres.find((x) => Math.abs(-x.montant - c.tot) < 0.005 && joursEntre(c.d, x.date) >= -1 && joursEntre(c.d, x.date) <= 12);
      if (o) { libres.splice(libres.indexOf(o), 1); prel = [{ id: o.id, d: o.date, m: -o.montant, banque: o.banque }]; statut = 'moi'; info = 'Payée par toi'; }
    }
    return { ...c, prel, statut, info, cat: labels[c.n]?.cat ?? c.cat };
  });
}
export function amazonParOperation(cmds) {
  const m = new Map();
  for (const c of cmds) {
    const articles = c.articles.map((a) => a.nom + (a.q > 1 ? ` × ${a.q}` : '')).join(' ; ');
    for (const p of c.prel) m.set(p.id, { articles, cat: c.cat });
  }
  return m;
}

function vueAchats(el) {
  el.innerHTML = `<div class="segment">${[['amazon', 'Amazon'], ['courses', 'Courses']].map(([v, l]) =>
    `<button type="button" data-achats="${v}" aria-pressed="${D.achats === v}">${l}</button>`).join('')}</div><div id="achats-corps"></div>`;
  $$('[data-achats]', el).forEach((b) => { b.onclick = () => { D.achats = b.dataset.achats; redessiner(); }; });
  (D.achats === 'amazon' ? vueAmazon : vueCourses)($('#achats-corps', el));
}

function vueAmazon(el) {
  const A = C.annexes.amazon;
  if (!A) { el.innerHTML = '<div class="bloc"><p class="vide-petit">Les commandes Amazon ne sont pas encore chargées.</p></div>'; return; }
  const cmds = C.amazon;
  const etqs = A.etiquettes;
  const coul = Object.fromEntries(etqs.map((e, i) => [e, SLOTS[i] || AUTRE]));
  const paye = (c) => c.prel.reduce((s, p) => s + p.m, 0);
  const miennes = cmds.filter((c) => c.statut === 'moi' || c.statut === 'doute');
  const parEtq = {};
  for (const c of miennes) { const k = c.cat || 'Sans étiquette'; parEtq[k] = (parEtq[k] || 0) + paye(c); }
  const totalMoi = miennes.reduce((s, c) => s + paye(c), 0);
  const rendues = cmds.filter((c) => c.statut === 'rendu');
  const filtres = [['toutes', 'Toutes'], ...etqs.map((e) => [e, e]), ['sans', 'Sans étiquette'], ['autres', "Payées par d'autres"]];

  el.innerHTML = `
    <div class="mini-tuiles">
      <div><span>Commandes ${A.annee}</span><b>${cmds.length}</b></div>
      <div><span>Payé par toi</span><b>${compact(totalMoi)}</b></div>
      <div><span>Avancé puis remboursé</span><b>${compact(rendues.reduce((s, c) => s + paye(c), 0))}</b></div>
      <div><span>Payé par d'autres</span><b>${cmds.filter((c) => c.statut === 'autre').length}</b></div>
    </div>
    <section class="bloc">
      <h3>Tes achats par étiquette</h3>
      <p class="bloc-sous">Commandes payées par toi et gardées pour toi (ou à vérifier).</p>
      ${barresH(Object.entries(parEtq).sort((a, b) => b[1] - a[1]).map(([k, v]) => ({ k, v, color: coul[k] || AUTRE })), { choisi: D.amzFiltre })}
    </section>
    <div class="puces-filtre">${filtres.map(([v, l]) => `<button type="button" class="puce" data-amz="${esc(v)}" aria-pressed="${D.amzFiltre === v}">${esc(l)}</button>`).join('')}</div>
    <input id="amz-q" class="champ" type="search" placeholder="Chercher un article" value="${esc(D.amzQ)}" autocomplete="off">
    <div id="amz-liste"></div>`;
  $$('[data-amz]', el).forEach((b) => { b.onclick = () => { D.amzFiltre = b.dataset.amz; redessiner(); }; });
  $$('.hb[data-k]', el).forEach((b) => { b.onclick = () => { D.amzFiltre = D.amzFiltre === b.dataset.k ? 'toutes' : b.dataset.k === 'Sans étiquette' ? 'sans' : b.dataset.k; redessiner(); }; });
  const liste = () => {
    const mots = sansAccents(D.amzQ).split(/\s+/).filter(Boolean);
    const f = D.amzFiltre;
    const rows = cmds.filter((c) => (f === 'toutes' || (f === 'autres' ? c.statut === 'autre' : f === 'sans' ? !c.cat && (c.statut === 'moi' || c.statut === 'doute') : c.cat === f))
      && (!mots.length || mots.every((m) => sansAccents(c.articles.map((a) => a.nom).join(' ') + ' ' + c.dest + ' ' + c.note).includes(m))))
      .sort((a, b) => (a.d < b.d ? 1 : -1));
    const z = $('#amz-liste', el);
    z.innerHTML = `<p class="bloc-sous">${rows.length} commande${rows.length > 1 ? 's' : ''} · ${e2(rows.reduce((s, c) => s + c.tot, 0))}</p>` + rows.map((c) => `
      <article class="cmd statut-${c.statut}">
        <div class="cmd-haut"><span>${esc(jourCourt(c.d))} · ${esc(c.dest.split(' –')[0])}</span><b>${e2(c.tot)}</b></div>
        <ul class="cmd-articles">${c.articles.map((a) => `<li>${esc(a.nom)}${a.q > 1 ? ` <span>× ${a.q}</span>` : ''}</li>`).join('')}</ul>
        <p class="cmd-info">${esc(c.info || STATUTS[c.statut] || '')}${c.prel.length ? ` · prélevé ${c.prel.map((p) => `${jourCourt(p.d)} (${esc(p.banque)})`).join(', ')}` : ''}</p>
        <label class="cmd-etq"><i class="pastille" style="background:${c.cat ? coul[c.cat] || AUTRE : 'transparent'}"></i>
          <select data-cmd="${esc(c.n)}" aria-label="Étiquette de la commande">
            <option value=""${c.cat ? '' : ' selected'}>Sans étiquette</option>${etqs.map((e) => `<option${e === c.cat ? ' selected' : ''}>${esc(e)}</option>`).join('')}
          </select></label>
      </article>`).join('');
    $$('[data-cmd]', z).forEach((s) => { s.onchange = () => C.etiqueterCommande(s.dataset.cmd, s.value); });
  };
  $('#amz-q', el).oninput = (e) => { D.amzQ = e.target.value; liste(); };
  liste();
}

function vueCourses(el) {
  const K = C.annexes.courses;
  if (!K) { el.innerHTML = '<div class="bloc"><p class="vide-petit">Les tickets de caisse ne sont pas encore chargés.</p></div>'; return; }
  const tickets = Object.fromEntries(K.tickets.map((t) => [t.t, t]));
  const moi = (a) => tickets[a.t]?.payeur === 'Moi';
  const types = ['Tout', 'Alimentaire', 'Achats'];
  const arts = K.articles.filter((a) => moi(a) && (D.crsType === 'Tout' || a.type === D.crsType));
  const total = arts.reduce((s, a) => s + a.prix, 0);
  const tMoi = K.tickets.filter((t) => t.payeur === 'Moi');
  const parRayon = {};
  for (const a of arts) parRayon[a.rayon] = (parRayon[a.rayon] || 0) + a.prix;
  const rayons = Object.entries(parRayon).sort((a, b) => b[1] - a[1]);
  const an = (K.tickets[0]?.d || '').slice(0, 4);
  const moisK = Array.from({ length: 12 }, (_, i) => `${an}-${String(i + 1).padStart(2, '0')}`).filter((m) => m <= moisCourant());
  const parMois = moisK.map((m) => arts.filter((a) => a.d.startsWith(m)).reduce((s, a) => s + a.prix, 0));

  el.innerHTML = `
    <section class="bloc">
      <h3>Qu'est-ce que j'ai acheté ?</h3>
      <input id="crs-q" class="champ" type="search" placeholder="dentifrice, œufs, farine…" value="${esc(D.crsQ)}" autocomplete="off">
      <div id="crs-res"></div>
    </section>
    <div class="puces-filtre">${types.map((t) => `<button type="button" class="puce" data-crs="${t}" aria-pressed="${D.crsType === t}">${t}</button>`).join('')}</div>
    <div class="mini-tuiles">
      <div><span>Payé par toi</span><b>${compact(total)}</b></div>
      <div><span>Tickets</span><b>${tMoi.length}</b></div>
      <div><span>Panier moyen</span><b>${tMoi.length ? e0(tMoi.reduce((s, t) => s + t.tot, 0) / tMoi.length) : '–'}</b></div>
      <div><span>Articles</span><b>${arts.length}</b></div>
    </div>
    <section class="bloc">
      <h3>Par rayon</h3>
      <p class="bloc-sous">Tickets payés par toi${D.crsType !== 'Tout' ? ` · ${D.crsType.toLowerCase()} seulement` : ''}.</p>
      ${barresH(rayons.map(([k, v], i) => ({ k, v, color: SLOTS[i] || AUTRE })), { cliquable: false })}
    </section>
    <section class="bloc">
      <h3>Par mois</h3>
      <div class="graph" id="g-crs"></div><div class="graph-info" id="gi-crs"></div>
    </section>
    <section class="bloc">
      <h3>Tickets de caisse</h3>
      ${K.tickets.slice().sort((a, b) => (a.d + a.h < b.d + b.h ? 1 : -1)).map((t) => `
        <details class="ticket"><summary><span>${esc(jourCourt(t.d))} · ${esc(t.mag)}${t.payeur !== 'Moi' ? ` <small class="ticket-payeur">${esc(t.payeur)}</small>` : ''}</span><b>${e2(t.tot)}</b></summary>
          <div class="ticket-articles">${K.articles.filter((a) => a.t === t.t).map((a) => `<div><span>${esc(a.p)}<small>${esc(a.lib)}${a.q > 1 ? ` × ${a.q}` : ''}${a.kg ? ` · ${a.kg} kg` : ''}</small></span><span>${e2(a.prix)}</span></div>`).join('')}</div>
        </details>`).join('')}
    </section>`;
  $$('[data-crs]', el).forEach((b) => { b.onclick = () => { D.crsType = b.dataset.crs; redessiner(); }; });
  colonnes($('#g-crs', el), $('#gi-crs', el), moisK, [{ name: 'Courses', color: 'var(--s1)', values: parMois }], {
    H: 160, libelle: (k) => MOIS[+k.slice(5) - 1].replace('.', '').slice(0, 3),
    infoFn: (i) => `<div class="gi-titre">${esc(libPeriode(moisK[i], true))}</div>` + ligneInfo('var(--s1)', 'Courses payées par toi', e2(parMois[i]), 'fort'),
  });
  const recherche = () => {
    const z = $('#crs-res', el);
    const mots = sansAccents(D.crsQ).split(/\s+/).filter(Boolean);
    if (!mots.length) { z.innerHTML = '<p class="bloc-sous">Tous tes tickets, y compris ceux payés par quelqu\'un d\'autre.</p>'; return; }
    const r = K.articles.filter((a) => mots.every((m) => sansAccents(`${a.p} ${a.lib} ${a.rayon}`).includes(m)));
    if (!r.length) { z.innerHTML = '<p class="bloc-sous">Aucun article trouvé.</p>'; return; }
    const q = r.reduce((s, a) => s + (a.q || 0), 0), m = r.reduce((s, a) => s + a.prix, 0), mm = r.filter(moi).reduce((s, a) => s + a.prix, 0);
    const dates = r.map((a) => a.d).sort();
    const parProduit = {};
    for (const a of r) { const p = (parProduit[a.p] = parProduit[a.p] || { q: 0, m: 0 }); p.q += a.q || 0; p.m += a.prix; }
    z.innerHTML = `<div class="mini-tuiles">
        <div><span>Quantité</span><b>${q.toLocaleString('fr-FR')}</b></div><div><span>Dépensé</span><b>${e2(m)}</b></div>
        <div><span>Dont payé par toi</span><b>${e2(mm)}</b></div><div><span>Prix moyen</span><b>${q ? e2(m / q) : '–'}</b></div></div>
      <p class="bloc-sous">${r.length} ligne${r.length > 1 ? 's' : ''} de ticket, du ${fdate(dates[0])} au ${fdate(dates[dates.length - 1])}.</p>
      ${Object.entries(parProduit).sort((a, b) => b[1].m - a[1].m).map(([p, v]) => `<div class="ligne-simple"><div><b>${esc(p)}</b><p>${v.q} acheté${v.q > 1 ? 's' : ''}</p></div><span>${e2(v.m)}</span></div>`).join('')}`;
  };
  $('#crs-q', el).oninput = (e) => { D.crsQ = e.target.value; recherche(); };
  recherche();
}
