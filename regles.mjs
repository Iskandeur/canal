// Les règles du canal, sans réseau, sans disque, sans horloge : (état, geste, maintenant) -> état modifié, ou Refus.
// Trois gestes : DÉCIDER (une question, adressée à tous ou à certains, et ses options), FAIRE (une tâche ou une information à donner, une personne), DIRE (un message).
// Propriété centrale : une option n'est « d'accord » que si CHAQUE personne concernée a répondu « oui » ou « sans moi » depuis SA page,
// à la version ACTUELLE (au moins deux oui si la question est pour plusieurs). Un agent prépare, il ne décide jamais.
import { classer, bonheur } from "./calcul.mjs";
const JOUR = 864e5,
  HEURE = 36e5;
export const LIMITES = {
  gensMin: 2,
  gensMax: 8,
  joursMax: 180,
  message: 8000,
  texte: 20000,
  titre: 120,
  note: 500,
  questions: 40,
  options: 100,
  taches: 100,
  envies: 12,
  envie: 200,
  scelle: 2 * JOUR,
  silence: 3 * JOUR,
  parJour: 200,
  messages: 30,
  total: 5000,
};
export const CHOIX = ["oui", "non", "nuance", "sans"];
export class Refus extends Error {
  constructor(code, texte) {
    super(texte);
    this.code = code;
  }
}
const non = (code, texte) => {
  throw new Refus(code, texte);
};
export const ligne = (s, n) =>
  String(s ?? "")
    .replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\s]+/gu, " ")
    .trim()
    .slice(0, n);
const bloc = (s, n, quoi) => {
  const t = String(s ?? "")
    .replace(/\r\n?/g, "\n")
    .trim();
  if (t.length > n) non(413, `${quoi} : ${n} caractères au plus.`);
  return t;
};
const souche = (s) =>
  s
    .split(/[(,:;?]/)[0]
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}+]+/gu, " ")
    .trim();

// Un prénom sert de clé dans l'état : ceux que JavaScript réserve (« __proto__ », « constructor »...) sont refusés.
const prenom = (s) => {
  const n = ligne(s, 30).replace(/^@/, "").trim();
  if (n in {}) non(400, "Choisis un autre prénom.");
  return n;
};
// `gens` complet = liste fermée. `combien` = un lien ouvert : chacun entre avec son prénom, et rien ne se décide avant que tout le monde soit là.
export function creer({ id, sujet, gens, combien, jours = 30 }, t) {
  const noms = (gens || []).map(prenom).filter(Boolean);
  if (new Set(noms.map((n) => n.toLowerCase())).size !== noms.length) non(400, "Deux personnes portent le même nom.");
  if (combien != null && !(Number.isInteger(combien) && combien >= LIMITES.gensMin && combien <= LIMITES.gensMax))
    non(400, `De ${LIMITES.gensMin} à ${LIMITES.gensMax} personnes.`);
  if (combien != null && noms.length !== 1) non(400, "Il faut ton prénom.");
  if ((combien == null && noms.length < LIMITES.gensMin) || noms.length > LIMITES.gensMax)
    non(400, `Il faut de ${LIMITES.gensMin} à ${LIMITES.gensMax} personnes.`);
  if (!(jours >= 1 && jours <= LIMITES.joursMax)) non(400, `De 1 à ${LIMITES.joursMax} jours.`);
  return migrer({
    id,
    ...(combien != null && { combien }),
    sujet: ligne(sujet, LIMITES.titre) || non(400, "Il faut un sujet."),
    cree: t,
    expire: t + jours * JOUR,
    ferme: null,
    n: 0,
    fil: [],
    fiches: [],
    gens: noms.map((nom, i) => ({ nom, hote: i === 0, pris: i === 0, parti: false, tour: 0 })),
  });
}
// Complète un canal enregistré par une version plus ancienne.
export function migrer(c) {
  c.envies ??= {};
  c.notes ??= {};
  c.taches ??= [];
  c.rappels ??= {};
  c.abos ??= {};
  c.questions ??= [];
  if (c.fiches.some((f) => !f.q)) {
    if (!c.questions.length)
      c.questions.push({ id: 1, titre: "Quel choix ?", texte: "", pour: null, par: c.gens[0].nom, quand: c.cree });
    for (const f of c.fiches) f.q ??= 1;
  }
  return c;
}
export const etat = (c, t) => (c.ferme ? "fermé" : t > c.expire ? "expiré" : "ouvert");
export const presents = (c) => c.gens.filter((g) => !g.parti);
export const qui = (c, nom) =>
  c.gens.find((g) => g.nom.toLowerCase() === ligne(nom, 30).replace(/^@/, "").toLowerCase()) ||
  non(404, `Personne ne s'appelle ainsi ici. Noms : ${c.gens.map((g) => g.nom).join(", ")}.`);
const ouvert = (c, t) => {
  if (etat(c, t) !== "ouvert") non(410, `Canal ${etat(c, t)}.`);
};
const agir = (c, g, voie, t) => {
  ouvert(c, t);
  if (g.parti) non(403, "Tu as quitté ce canal.");
  if (c.fil.length >= LIMITES.total) non(429, "Ce canal est plein.");
  if (c.fil.filter((e) => e.par === g.nom && e.voie === voie && e.quand > t - JOUR).length >= LIMITES.parJour)
    non(429, "Quota du jour épuisé. Rends la main à ton humain.");
};
const noter = (c, g, voie, t, e) => {
  const x = { n: ++c.n, par: g.nom, voie, quand: t, ...e };
  c.fil.push(x);
  return x;
};
const trouver = (L, id, quoi) => L.find((x) => x.id === +id) || non(404, `${quoi} inconnue.`);

// ---- Entrer et sortir
const oublier = (c, g) => {
  for (const f of c.fiches) delete f.avis[g.nom];
  for (const k of ["envies", "notes", "abos", "rappels"]) delete c[k][g.nom];
};
export function prendre(c, nom, t) {
  ouvert(c, t);
  if (c.combien) {
    const N = prenom(nom);
    if (!N || /^tous$/i.test(N)) non(400, "Écris ton prénom.");
    const deja = c.gens.find((x) => x.nom.toLowerCase() === N.toLowerCase());
    if (!deja || deja.parti) {
      if (presents(c).length >= LIMITES.gensMax) non(429, "Ce canal est complet.");
      for (const q of c.questions) if (!q.pour && decidee(c, q)) q.pour = concernes(c, q).map((x) => x.nom); // ce qui est décidé le reste
      if (deja) return Object.assign(deja, { parti: false, pris: true, entre: t });
      if (c.gens.length >= 40) non(429, "Ce canal est complet.");
      const x = { nom: N, hote: false, pris: true, parti: false, tour: 0, entre: t };
      c.gens.push(x);
      return x;
    }
  }
  const g = qui(c, nom);
  if (g.parti) non(403, `${g.nom} a quitté le canal.`);
  if (g.pris)
    non(409, `« ${g.nom} » est déjà pris. Si ce n'est pas toi, préviens ${c.gens[0].nom}, qui peut libérer ce nom.`);
  g.pris = true;
  g.entre = t;
  return g;
}
// Quelqu'un ne viendra pas : l'hôte avance avec ceux qui sont là.
export function commencer(c, hote, t) {
  ouvert(c, t);
  if (!hote.hote || !c.combien) non(403, "Seul l'hôte peut commencer.");
  if (presents(c).length < LIMITES.gensMin) non(400, "Il faut être au moins deux.");
  c.combien = presents(c).length;
}
export function liberer(c, hote, nom, t) {
  ouvert(c, t);
  if (!hote.hote) non(403, "Seul l'hôte peut libérer un nom.");
  const g = qui(c, nom);
  if (g.hote || g.parti) non(400, "Ce nom ne se libère pas.");
  g.pris = false;
  if (c.combien) g.parti = true;
  g.tour++;
  oublier(c, g);
  recaler(c);
  return g;
}
export function quitter(c, g, t) {
  ouvert(c, t);
  g.parti = true;
  g.tour++;
  oublier(c, g);
  if (c.combien) c.combien = Math.max(LIMITES.gensMin, c.combien - 1);
  recaler(c);
  if (g.hote || presents(c).length < LIMITES.gensMin) c.ferme = { par: g.nom, quand: t };
}

// ---- Dire
export function message(c, g, voie, texte, t) {
  agir(c, g, voie, t);
  if (
    voie === "agent" &&
    c.fil.filter((e) => e.type === "message" && e.par === g.nom && e.voie === voie && e.quand > t - JOUR).length >=
      LIMITES.messages
  )
    non(429, "Assez de messages pour aujourd'hui. Pour le reste, rends la main à ton humain.");
  return noter(c, g, voie, t, {
    type: "message",
    texte: bloc(texte, LIMITES.message, "Message") || non(400, "Message vide."),
  });
}
// ---- Faire
// Sans nom, la tâche est à prendre : le premier qui dit « je m'en occupe ».
export function tache(c, g, voie, { nom, texte }, t) {
  agir(c, g, voie, t);
  const p = nom ? qui(c, nom) : { nom: null };
  if (p.parti) non(400, `${p.nom} a quitté le canal.`);
  if (c.taches.length >= LIMITES.taches) non(429, "Trop de tâches.");
  const x = {
    id: c.taches.length + 1,
    texte: ligne(texte, LIMITES.note) || non(400, "Dis ce qu'il faut faire."),
    nom: p.nom,
    par: g.nom,
    voie,
    quand: t,
    fait: null,
  };
  c.taches.push(x);
  noter(c, g, voie, t, { type: "tache", tache: x.id });
  return x;
}
export function prendreTache(c, g, voie, { id }, t) {
  agir(c, g, voie, t);
  const x = trouver(c.taches, id, "Tâche");
  if (x.nom && x.nom !== g.nom) non(409, `${x.nom} s'en occupe déjà.`);
  if (x.fait) non(409, "C'est déjà fait.");
  x.nom = g.nom;
  noter(c, g, voie, t, { type: "tache", tache: x.id });
  return x;
}
export function fait(c, g, voie, { id, reponse }, t) {
  agir(c, g, voie, t);
  const x = trouver(c.taches, id, "Tâche");
  if (!x.nom) x.nom = g.nom;
  if (![x.nom, x.par].includes(g.nom)) non(403, `Seuls ${x.nom} et ${x.par} peuvent clore cette tâche.`);
  if (!x.fait) {
    x.fait = { par: g.nom, voie, quand: t, reponse: ligne(reponse, LIMITES.note) };
    noter(c, g, voie, t, { type: "fait", tache: x.id });
  }
  return x;
}
// ---- Décider
export function question(c, g, voie, { titre, texte, pour = [] }, t) {
  agir(c, g, voie, t);
  const T = ligne(titre, LIMITES.titre) || non(400, "Il faut une question."),
    P = [...new Set(pour.map((n) => qui(c, n).nom))],
    j = voie === "agent" && c.questions.find((x) => souche(x.titre) === souche(T));
  if (j) non(409, `Q${j.id} pose déjà cette question : ajoutes-y une option.`);
  if (c.questions.length >= LIMITES.questions) non(429, "Trop de questions.");
  const q = {
    id: c.questions.length + 1,
    titre: T,
    texte: bloc(texte, LIMITES.texte, "Question"),
    pour: P.length ? P : null,
    par: g.nom,
    voie,
    quand: t,
  };
  c.questions.push(q);
  noter(c, g, voie, t, { type: "question", question: q.id });
  return q;
}
export const options = (c, q) => c.fiches.filter((f) => f.q === q.id);
export const concernes = (c, q) => presents(c).filter((g) => !q.pour || q.pour.includes(g.nom));
// Combien de personnes doivent se prononcer, en comptant celles qui ne sont pas encore arrivées.
export const effectif = (c, q) => Math.max(concernes(c, q).length, q.pour ? 0 : c.combien || 0);
const complet = (c, q) => concernes(c, q).length >= effectif(c, q);
const saQuestion = (c, f) => c.questions.find((q) => q.id === f.q);
// N'importe qui ajoute une option à n'importe quelle question, à tout moment. Seul son auteur la modifie.
export function fiche(c, g, voie, { id, q, titre, texte }, t) {
  agir(c, g, voie, t);
  const T = ligne(titre, LIMITES.titre) || non(400, "Il faut un titre."),
    X = bloc(texte, LIMITES.texte, "Option");
  let f;
  if (id) {
    f = trouver(c.fiches, id, "Option");
    if (f.par !== g.nom)
      non(403, "Seule la personne qui l'a proposée modifie une option. Propose ta variante comme une nouvelle option.");
    Object.assign(f, { titre: T, texte: X, voie, quand: t, version: f.version + 1, avis: {} });
    recaler(c);
  } else {
    const Q = trouver(c.questions, q, "Question"),
      j = voie === "agent" && options(c, Q).find((x) => souche(x.titre) === souche(T));
    if (j)
      non(
        409,
        `O${j.id} (« ${j.titre} ») semble être la même option : note-la. Si la tienne est vraiment différente, commence le titre par ce qui change.`,
      );
    if (c.fiches.length >= LIMITES.options) non(429, "Trop d'options.");
    f = { id: c.fiches.length + 1, q: Q.id, version: 1, titre: T, texte: X, par: g.nom, voie, quand: t, avis: {} };
    c.fiches.push(f);
  }
  noter(c, g, voie, t, { type: "fiche", fiche: f.id, version: f.version });
  return f;
}
const pourMoi = (c, g, f, version) => {
  if (+version !== f.version) non(409, `O${f.id} a changé : relis O${f.id}v${f.version} avant de répondre.`);
  if (!concernes(c, saQuestion(c, f)).includes(g))
    non(
      403,
      `Cette question est pour ${concernes(c, saQuestion(c, f))
        .map((x) => x.nom)
        .join(", ")}.`,
    );
};
export function avis(c, g, voie, { id, version, choix, note }, t) {
  agir(c, g, voie, t);
  if (voie !== "page") non(403, "Seul un humain répond, sur sa page.");
  const f = trouver(c.fiches, id, "Option");
  pourMoi(c, g, f, version);
  if (!CHOIX.includes(choix)) non(400, `Choix possibles : ${CHOIX.join(", ")}.`);
  if (choix === "sans" && effectif(c, saQuestion(c, f)) < 3) non(400, "À deux ou seul, « sans moi » veut dire non.");
  f.avis[g.nom] = { page: { choix, note: ligne(note, LIMITES.note), quand: t } };
  recaler(c);
  noter(c, g, voie, t, { type: "avis", fiche: f.id, version: f.version, choix });
  return f;
}
// Les envies ne sont montrées qu'à leur auteur. Les notes restent scellées jusqu'à l'ouverture : tout le monde a noté, ou le délai est passé.
const aNote = (c, f, nom) => {
  const n = c.notes[nom]?.[f.id];
  return n?.version === f.version && (n.page || n.agent) ? n : null;
};
export const maNote = (c, f, g) => aNote(c, f, g.nom);
export const manquants = (c, f) =>
  concernes(c, saQuestion(c, f))
    .filter((g) => !aNote(c, f, g.nom))
    .map((g) => g.nom);
export const ouverte = (c, f, t) => {
  const m = manquants(c, f).length;
  return (
    f.ouverte === f.version ||
    (!m && complet(c, saQuestion(c, f))) ||
    (t > f.quand + LIMITES.scelle && concernes(c, saQuestion(c, f)).length - m >= 2)
  );
};
export const auteurCache = (c, f, t) =>
  effectif(c, saQuestion(c, f)) > 2 && options(c, saQuestion(c, f)).length > 1 && !ouverte(c, f, t);
export function envies(c, g, voie, liste, t) {
  agir(c, g, voie, t);
  if (voie === "agent" && c.envies[g.nom]?.voie === "page")
    non(409, "Ton humain a écrit ses envies lui-même. Demande-lui de les changer sur sa page.");
  if (!liste.length || liste.length > LIMITES.envies) non(400, `De 1 à ${LIMITES.envies} envies.`);
  const L = liste.map((e) => {
    const texte = ligne(e.texte, LIMITES.envie),
      poids = +e.poids;
    if (!texte || !Number.isInteger(poids) || poids < 1 || poids > 5)
      non(400, "Chaque envie a un texte et une importance de 1 à 5.");
    return { texte, poids, bloquant: !!e.bloquant };
  });
  // Changer ses envies ne retouche pas les notes déjà ouvertes : sinon il suffirait d'attendre celles des autres.
  for (const f of c.fiches) if (!ouverte(c, f, t) && c.notes[g.nom]?.[f.id]) delete c.notes[g.nom][f.id].agent;
  c.envies[g.nom] = { voie, liste: L };
  noter(c, g, voie, t, { type: "envies" });
  return L;
}
export function evaluer(c, g, voie, { id, version, valeurs, sansMoi }, t) {
  agir(c, g, voie, t);
  const f = trouver(c.fiches, id, "Option");
  pourMoi(c, g, f, version);
  const tard = ouverte(c, f, t);
  if (tard && aNote(c, f, g.nom) && voie === "agent")
    non(
      409,
      `Les notes de O${f.id} sont ouvertes : la tienne ne bouge plus. Seul ton humain peut la corriger, sur sa page, et cela se verra.`,
    );
  const E = c.envies[g.nom]?.liste || [],
    V = sansMoi ? [0] : valeurs.map((v) => (v === null ? null : Number(v)));
  if (
    !(V.length === 1 || V.length === E.length) ||
    V.every((v) => v === null) ||
    V.some((v) => v !== null && !(v >= 0 && v <= 100))
  )
    non(
      400,
      `Il faut une note d'ensemble de 0 à 100${E.length > 1 ? `, ou ${E.length} notes, une par envie, dans l'ordre (« - » si l'envie n'a rien à voir)` : ""}.`,
    );
  const N = (c.notes[g.nom] ||= {});
  if (N[f.id]?.version !== f.version) N[f.id] = { version: f.version };
  N[f.id][voie] = sansMoi ? { u: 0, sansMoi: true } : bonheur(voie === "page" ? [] : E, V);
  if (tard) N[f.id].tard = true;
  if (ouverte(c, f, t)) f.ouverte = f.version;
  noter(c, g, voie, t, { type: "note", fiche: f.id, version: f.version, tard });
  return f;
}
export function resultat(c, q, t) {
  const P = concernes(c, q).map((g) => g.nom),
    O = options(c, q),
    ok = O.filter((f) => ouverte(c, f, t)),
    notes = {},
    tardives = [];
  for (const p of P) {
    notes[p] = {};
    for (const f of ok) {
      const n = aNote(c, f, p);
      if (n) {
        notes[p][f.id] = n.page || n.agent;
        if (n.tard) tardives.push({ id: f.id, nom: p });
      }
    }
  }
  return {
    ...classer({ gens: P, options: ok, notes }),
    gens: P,
    tardives,
    scellees: O.filter((f) => !ok.includes(f)).map((f) => ({
      id: f.id,
      noms: [...manquants(c, f), ...(complet(c, q) ? [] : ["des personnes pas encore arrivées"])],
    })),
  };
}
export const partants = (c, f) =>
  concernes(c, saQuestion(c, f))
    .filter((g) => f.avis[g.nom]?.page?.choix === "oui")
    .map((g) => g.nom);
export const dAccord = (c, f) => {
  const q = saQuestion(c, f),
    P = concernes(c, q);
  return (
    presents(c).length >= LIMITES.gensMin &&
    complet(c, q) &&
    partants(c, f).length >= (q.pour?.length === 1 ? 1 : 2) &&
    P.every((g) => ["oui", "sans"].includes(f.avis[g.nom]?.page?.choix))
  );
};
export const attendus = (c, f) =>
  concernes(c, saQuestion(c, f))
    .filter((g) => !f.avis[g.nom]?.page)
    .map((g) => g.nom);
export const decidee = (c, q) => {
  const A = options(c, q).filter((f) => dAccord(c, f));
  return A.find((f) => f.id === q.tranchee) || A[0] || null;
};
// Écartée : quelqu'un a dit non, ou tout le monde a répondu et il reste un « oui, mais ». Elle revient si la personne change d'avis ou si l'option change.
export const ecartee = (c, f) => {
  const V = concernes(c, saQuestion(c, f)).map((g) => f.avis[g.nom]?.page?.choix);
  return V.includes("non") || (V.includes("nuance") && !V.includes(undefined));
};
// L'option sur laquelle on demande une réponse : la seule, ou la première du classement que personne n'a écartée, une fois toutes les notes ouvertes.
export function enTete(c, q, t) {
  const O = options(c, q);
  if (O.length < 2) return O[0] || null;
  const r = resultat(c, q, t);
  return r.scellees.length
    ? null
    : r.jouables.map((o) => O.find((f) => f.id === o.id)).find((f) => !ecartee(c, f)) || null;
}
// Tous ceux qui ont répondu sont d'accord, il ne manque que des silencieux ou des gens jamais arrivés : au bout de trois jours sans rien de neuf, on peut décider sans eux.
// C'est l'hôte qui tranche ; si c'est lui qui se tait, n'importe qui parmi ceux qui ont répondu.
export function sansAttendre(c, q, t) {
  const f = etat(c, t) === "ouvert" && !decidee(c, q) && enTete(c, q, t);
  if (!f) return null;
  const P = concernes(c, q),
    noms = attendus(c, f),
    manque = Math.max(0, effectif(c, q) - P.length),
    la = P.filter((g) => !noms.includes(g.nom)).map((g) => g.nom),
    h = c.gens[0];
  if (
    (!noms.length && !manque) ||
    partants(c, f).length < 2 ||
    la.some((n) => !["oui", "sans"].includes(f.avis[n].page.choix))
  )
    return null;
  const ids = options(c, q).map((x) => x.id),
    depuis = c.fil.reduce(
      (m, e) => (ids.includes(e.fiche) || noms.includes(e.par) ? Math.max(m, e.quand) : m),
      Math.max(q.quand, ...P.map((g) => g.entre || 0)),
    );
  return {
    fiche: f,
    noms,
    manque,
    depuis,
    pret: t - depuis >= LIMITES.silence,
    par: noms.includes(h.nom) ? la : [h.nom],
  };
}
// Le silence n'est jamais compté comme un oui : ces personnes sortent de la question, et cela se voit.
export function trancher(c, g, voie, { id, version }, t) {
  agir(c, g, voie, t);
  if (voie !== "page") non(403, "Seul un humain décide, sur sa page.");
  const f = trouver(c.fiches, id, "Option"),
    q = saQuestion(c, f),
    s = sansAttendre(c, q, t);
  if (!s?.pret || s.fiche !== f || +version !== f.version)
    non(409, "La situation a changé, ou il est trop tôt. Regarde où vous en êtes.");
  if (!s.par.includes(g.nom)) non(403, `C'est à ${s.par.join(" ou ")} de décider cela.`);
  Object.assign(q, {
    tranchee: f.id,
    avant: q.pour,
    sans: s.noms,
    pour: concernes(c, q)
      .map((x) => x.nom)
      .filter((n) => !s.noms.includes(n)),
  });
  noter(c, g, voie, t, { type: "tranche", fiche: f.id, version: f.version });
  return f;
}
// L'accord trouvé sans eux ne tient plus (réponse changée, option modifiée, départ) : ils reviennent dans la question.
function recaler(c) {
  for (const q of c.questions)
    if (q.sans && !decidee(c, q)) {
      q.pour = q.avant;
      delete q.sans;
      delete q.avant;
      delete q.tranchee;
    }
}

// ---- À qui la balle ? `humain` : ce que seul l'humain peut faire ; `agent` : ce que son agent peut avancer ; `infos` : à savoir, une fois.
export function balle(c, g, t) {
  const humain = [],
    agent = [],
    infos = [];
  for (const x of c.taches)
    if (!x.fait && x.nom === g.nom)
      humain.push({ cle: `T${x.id}`, tache: x.id, texte: `Faire T${x.id} : ${x.texte}`, quand: x.quand });
  for (const x of c.taches)
    if (!x.fait && !x.nom)
      humain.push({ cle: `T${x.id}:libre`, tache: x.id, texte: `T${x.id} à prendre : ${x.texte}`, quand: x.quand });
  for (const q of c.questions) {
    const O = options(c, q),
      d = decidee(c, q);
    if (d) {
      infos.push({ cle: `decide:Q${q.id}:O${d.id}v${d.version}`, texte: `Décidé : ${q.titre} ${d.titre}` });
      continue;
    }
    if (!O.length) {
      if (q.par === g.nom || concernes(c, q).includes(g))
        agent.push({
          cle: `Q${q.id}:vide`,
          texte: `Q${q.id} n'a pas encore d'option : propose-en au moins une, sinon personne ne peut répondre`,
        });
      continue;
    }
    const s = sansAttendre(c, q, t);
    if (s?.pret && s.par.includes(g.nom))
      humain.push({
        cle: `trancher:O${s.fiche.id}v${s.fiche.version}`,
        question: q.id,
        texte: `Q${q.id} : décider sans attendre ${s.noms.join(", ") || "les personnes jamais arrivées"}, ou relancer`,
        quand: s.depuis + LIMITES.silence,
      });
    if (!concernes(c, q).includes(g)) continue;
    if (O.length > 1) {
      const L = O.filter((f) => !aNote(c, f, g.nom));
      if (L.length && !c.envies[g.nom])
        agent.push({ cle: "envies", texte: "Écrire les envies de ton humain (ENVIES)" });
      if (L.length)
        agent.push({
          cle: `noter:${L.map((f) => `${f.id}v${f.version}`)}`,
          texte: `Noter ${L.map(ref).join(", ")} (Q${q.id})`,
        });
    }
    const f = enTete(c, q, t);
    if (f && !f.avis[g.nom]?.page)
      humain.push({
        cle: `repondre:O${f.id}v${f.version}`,
        question: q.id,
        texte: `Répondre à Q${q.id} sur sa page : ${q.titre}`,
        quand: f.quand,
      });
    else if (O.length > 1 && !f && !L0(c, q, t))
      agent.push({
        cle: `mieux:Q${q.id}:${O.length}`,
        texte: `Q${q.id} : aucune option ne convient à tous. Lis les raisons et propose autre chose`,
      });
    else if (f && !attendus(c, f).length && complet(c, q))
      agent.push({
        cle: `mieux:O${f.id}v${f.version}`,
        texte: `Q${q.id} : tout le monde a répondu à O${f.id}, sans accord. Lis les raisons et propose mieux`,
      });
  }
  return { humain, agent, infos };
}
const L0 = (c, q, t) => resultat(c, q, t).scellees.length; // des notes manquent encore
export const ref = (f) => `O${f.id}${f.version > 1 ? `v${f.version}` : ""}`;

// ---- Rappels : au plus un toutes les 6 h par personne, jamais pendant qu'elle est sur sa page, deux relances, puis on se tait.
export const RAPPEL = { calme: 2 * 6e4, agent: 6 * HEURE, pause: 6 * HEURE, relance: 1.5 * JOUR, relances: 2 };
export function rappels(c, t) {
  if (etat(c, t) !== "ouvert") return [];
  const L = [];
  for (const g of presents(c)) {
    if (!g.pris) continue;
    const r = (c.rappels[g.nom] ||= { depuis: {}, vues: [], dernier: 0, relances: 0, envois: [] }),
      b = balle(c, g, t),
      tous = [...b.humain, ...b.agent, ...b.infos],
      cles = tous.map((x) => x.cle);
    for (const k of Object.keys(r.depuis)) if (!cles.includes(k)) delete r.depuis[k];
    for (const k of cles) r.depuis[k] ??= t;
    r.vues = r.vues.filter((k) => cles.includes(k));
    const du = [
        ...[...b.humain, ...b.infos].filter((x) => t - r.depuis[x.cle] >= RAPPEL.calme),
        ...b.agent.filter((x) => t - r.depuis[x.cle] >= RAPPEL.agent),
      ],
      neuf = du.some((x) => !r.vues.includes(x.cle)),
      reste = du.some((x) => !b.infos.includes(x));
    if (c.fil.some((e) => e.par === g.nom && e.voie === "page" && e.quand > t - 10 * 6e4)) {
      r.vues = [...new Set([...r.vues, ...b.infos.map((x) => x.cle)])];
      continue;
    } // il est sur sa page : il voit les décisions
    if (t - r.dernier < RAPPEL.pause) continue;
    if (!neuf && !(reste && r.relances < RAPPEL.relances && t - r.dernier >= RAPPEL.relance)) continue;
    const moi = du.filter((x) => b.humain.includes(x)),
      info = du.filter((x) => b.infos.includes(x) && !r.vues.includes(x.cle)),
      a = du.filter((x) => b.agent.includes(x));
    r.relances = neuf ? 0 : r.relances + 1;
    r.vues = du.map((x) => x.cle);
    r.dernier = t;
    const envoi = {
      quand: t,
      texte: [
        moi.length && `${moi.length} chose${moi.length > 1 ? "s" : ""} pour toi`,
        info.length && `${info.length} décision${info.length > 1 ? "s" : ""} prise${info.length > 1 ? "s" : ""}`,
        a.length && "du travail pour ton agent",
      ]
        .filter(Boolean)
        .join(", "),
    };
    r.envois = [...r.envois.slice(-4), envoi];
    L.push({ nom: g.nom, ...envoi });
  }
  return L;
}
