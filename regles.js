// Suggestions de labels : règles, historique et prévisions.
// Aucune donnée personnelle ici : les règles et l'historique sont lus dans Firestore.

/** Clé de recherche d'une opération, identique à celle du dashboard (regles.py). */
export function cle(op) {
  let k = `${op.type || ''} | ${op.brut || ''}`.toUpperCase();
  k = k.replace(/NULL\b/g, '').trim();
  k = k.replace(/\s\d{3,}$/, '');
  k = k.replace(/\| CB /g, '| ');
  k = k.replace(/\| CARTE \d\d\/\d\d\/\d\d /g, '| ');
  k = k.replace(/\s+CB\*\d+$/, '');
  k = k.replace(/\s\d\d\/\d\d\/\d\d\b/g, '');
  return k;
}

/** Nom du commerçant (ou du libellé) normalisé, pour retrouver « la dernière fois ». */
export function cleMarchand(op) {
  if (!op.brut) return '';
  return cle(op).replace(/^[^|]*\|\s*/, '').replace(/\s+/g, ' ').trim();
}

export const cleLabel = (l) => `${l.n}|${l.c}|${l.s}`;
export const texteLabel = (l) => (l.s ? `${l.c} › ${l.s}` : l.c || l.n || '');
const centimes = (m) => Math.round(Math.abs(m) * 100) * Math.sign(m || 1);

/** Prépare les index une fois pour toutes (à refaire quand les données changent). */
export function preparer(ops, regles, previsions) {
  const compilees = [];
  for (const r of regles || []) {
    try { compilees.push({ rx: new RegExp(r.m), n: r.n, c: r.c, s: r.s }); } catch { /* règle invalide ignorée */ }
  }
  const parMarchand = new Map();
  const parMontant = new Map();
  const parLabel = new Map();      // montants habituels de chaque label : {min, max}
  const limite = new Date(); limite.setMonth(limite.getMonth() - 24);
  const limiteIso = limite.toISOString().slice(0, 10);
  const labellisees = ops.filter((o) => o.etat === 'ok' && o.n && o.n !== 'À déterminer')
    .sort((a, b) => (a.date < b.date ? 1 : -1));
  for (const o of labellisees) {
    const km = cleMarchand(o);
    if (km) { if (!parMarchand.has(km)) parMarchand.set(km, []); parMarchand.get(km).push(o); }
    const kl = cleLabel(o), a = Math.abs(o.montant);
    const st = parLabel.get(kl);
    if (st) { st.min = Math.min(st.min, a); st.max = Math.max(st.max, a); } else parLabel.set(kl, { min: a, max: a });
    if (o.date >= limiteIso) {
      const kc = centimes(o.montant);
      if (!parMontant.has(kc)) parMontant.set(kc, []);
      parMontant.get(kc).push(o);
    }
  }
  return { compilees, parMarchand, parMontant, parLabel, previsions: previsions || [] };
}

const dateCourte = (iso) => new Date(iso + 'T12:00:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });

/** Jusqu'à 3 propositions [{n, c, s, pourquoi}], la meilleure en premier. */
export function suggerer(op, ctx) {
  const props = [];
  const vus = new Set();
  const ajouter = (l, pourquoi) => {
    if (!l || !l.n) return;
    const k = cleLabel(l);
    if (vus.has(k)) return;
    vus.add(k);
    props.push({ n: l.n, c: l.c, s: l.s, pourquoi });
  };

  const prevues = ctx.previsions.filter((p) => op.date >= p.du && op.date <= p.au && op.montant < 0);
  const avecMontant = prevues.filter((p) => p.montant && Math.abs(Math.abs(op.montant) - p.montant) < 0.01);
  // Sans montant : seulement si le montant ressemble à ce label (un péage à 98 € n'en est pas un)
  const plausible = (p) => {
    const st = ctx.parLabel.get(cleLabel(p));
    const a = Math.abs(op.montant);
    return !st || (a >= st.min * 0.6 && a <= st.max * 1.5);
  };
  const sansMontant = prevues.filter((p) => !p.montant && plausible(p));

  avecMontant.forEach((p) => ajouter(p, `Prévu : ${p.libelle}`));

  if (op.brut) {
    const k = cle(op);
    const r = ctx.compilees.find((x) => x.rx.test(k));
    if (r) ajouter(r, "D'après tes règles");
    const km = cleMarchand(op);
    const deja = km && ctx.parMarchand.get(km);
    if (deja && deja.length) {
      const o = deja.find((x) => x.id !== op.id);
      if (o) ajouter(o, `Comme le ${dateCourte(o.date)}`);
    }
  }

  sansMontant.forEach((p) => ajouter(p, `Prévu : ${p.libelle}`));

  const memes = (ctx.parMontant.get(centimes(op.montant)) || []).filter((x) => x.id !== op.id);
  if (memes.length) {
    const compte = new Map();
    for (const o of memes) {
      const k = cleLabel(o);
      if (!compte.has(k)) compte.set(k, { l: o, n: 0 });
      compte.get(k).n++;
    }
    [...compte.values()].sort((a, b) => b.n - a.n).forEach(({ l, n }) =>
      ajouter(l, n > 1 ? `Même montant vu ${n} fois` : `Même montant le ${dateCourte(l.date)}`));
  }
  return props.slice(0, 3);
}
