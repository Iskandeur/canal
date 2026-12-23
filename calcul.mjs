// L'équation. Bonheur d'une personne : 0 = son plan B (ce qu'elle ferait sans les autres), 100 = parfait.
// Bonheur du groupe : moyenne géométrique (solution de Nash). Trois protections, choisies en mesurant ce que gagne un menteur (calcul.test.mjs) :
// 1) une option acceptée compte au moins PLANCHER, donc la noter 1 ne l'écrase plus ; 2) refuser veut dire « sans moi », jamais « personne n'y va » ;
// 3) quelqu'un qui se tait compte NEUTRE : le silence ne bloque rien et ne rapporte rien.
export const PLANCHER = 20,
  NEUTRE = 50,
  AVANCE = 1.15;
// Une note par envie, null si l'envie n'a rien à voir avec la question ; ou une seule note d'ensemble.
export function bonheur(envies, notes) {
  if (notes.length === 1)
    return { u: notes[0], sansMoi: notes[0] <= 0 || !!(envies.length === 1 && envies[0].bloquant && notes[0] < 50) };
  const V = envies.map((e, k) => ({ ...e, v: notes[k] })).filter((e) => e.v != null),
    p = V.reduce((s, e) => s + e.poids, 0),
    u = V.reduce((s, e) => s + e.poids * e.v, 0) / p;
  return { u, sansMoi: u <= 0 || V.some((e) => e.bloquant && e.v < 50) };
}
export const nash = (us) =>
  us.length ? Math.exp(us.reduce((s, u) => s + Math.log(Math.max(PLANCHER, u)), 0) / us.length) : 0;
const EPS = 1e-9,
  ordre = (a, b) =>
    Math.abs(b.score - a.score) > EPS ? b.score - a.score : Math.abs(b.min - a.min) > EPS ? b.min - a.min : a.id - b.id;

export function classer({ gens, options, notes }, tirages = 300) {
  const jouables = [],
    sans = [],
    impossibles = [];
  for (const { id } of options) {
    const N = gens.map((g) => notes[g]?.[id] || null),
      us = N.map((n) => n?.u ?? NEUTRE),
      absents = gens.filter((_, i) => N[i]?.sansMoi),
      muets = gens.filter((_, i) => !N[i]);
    const la = us.filter((_, i) => !N[i]?.sansMoi),
      o = { id, us, absents, muets, score: nash(la), min: Math.min(...la) };
    (!absents.length ? jouables : la.length >= 2 ? sans : impossibles).push(o);
  }
  jouables.sort(ordre);
  sans.sort(ordre);
  const g1 = jouables[0];
  let part = null;
  // « Devant » : ceux qui viendraient y gagneraient nettement par rapport au meilleur choix à tous.
  for (const o of sans) o.devant = !g1 || o.score > AVANCE * nash(g1.us.filter((_, i) => !o.absents.includes(gens[i])));
  // Les notes sont des estimations : on les bouscule de +/- 10 points et on regarde si le même choix gagne encore.
  if (jouables.length > 1 && tirages) {
    let g = 20261222,
      n = 0;
    const al = () => (g = (g * 48271) % 2147483647) / 2147483647;
    for (let t = 0; t < tirages; t++) {
      const x = jouables
        .map((o) => {
          const us = o.us.map((u) => Math.min(100, Math.max(1, u + 20 * al() - 10)));
          return { id: o.id, score: nash(us), min: Math.min(...us) };
        })
        .sort(ordre);
      if (x[0].id === g1.id) n++;
    }
    part = n / tirages;
  }
  return { jouables, sans, impossibles, part, bas: g1 ? gens[g1.us.indexOf(g1.min)] : null };
}
