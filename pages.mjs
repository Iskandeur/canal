import { deflateSync, crc32 } from "node:zlib";
import { readFileSync } from "node:fs";
import * as R from "./regles.mjs";
const fichier = (nom) => readFileSync(new URL(nom, import.meta.url), "utf8");
const { LIMITES } = R;
const H = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" },
  e = (s) => String(s).replace(/[&<>"']/g, (c) => H[c]);
const riche = (s) =>
  e(s).replace(
    /https:\/\/[^\s<>]+?(?=[.,;:!?)]{0,9}(?:\s|$)|&quot;|&#39;|&gt;|&lt;)/g,
    (l) => `<a href="${l}" target="_blank" rel="noopener noreferrer">${l}</a>`,
  );
// Réveillé par une notification vide, il demande au canal ce qui attend, puis ouvre la page de la personne.
export const VEILLEUR = fichier("veilleur.js");
// L'icône : une balle orange sur une table bleue, dessinée ici pour n'avoir aucun fichier à servir.
export const ICONE = (() => {
  const N = 512,
    brut = Buffer.alloc(N * (1 + N * 3));
  let o = 0;
  for (let y = 0; y < N; y++) {
    o++;
    for (let x = 0; x < N; x++) {
      const d = Math.hypot(x - 256, y - 256),
        a = Math.min(1, Math.max(0, 128.5 - d)),
        fond = Math.abs(y - 256) < 11 ? [255, 255, 255] : [29, 79, 159];
      [255, 140, 40].forEach((v, i) => {
        brut[o++] = Math.round(v * a + fond[i] * (1 - a));
      });
    }
  }
  const bout = (type, d) => {
      const t = Buffer.concat([Buffer.from(type), d]),
        l = Buffer.alloc(4),
        c = Buffer.alloc(4);
      l.writeUInt32BE(d.length);
      c.writeUInt32BE(crc32(t));
      return Buffer.concat([l, t, c]);
    },
    h = Buffer.alloc(13);
  h.writeUInt32BE(N);
  h.writeUInt32BE(N, 4);
  h[8] = 8;
  h[9] = 2;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    bout("IHDR", h),
    bout("IDAT", deflateSync(brut, { level: 9 })),
    bout("IEND", Buffer.alloc(0)),
  ]);
})();

// Sans ce script, tout marche encore avec des formulaires. Avec lui : rien ne recharge, un clic copie ou colle, et la page se met à jour seule.
export const SCRIPT = fichier("navigateur.js");

const CSS = fichier("style.css");
const page = (titre, x, tete = "") =>
  `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><meta name="theme-color" content="#1d4f9f"><link rel="icon" href="/icone.png"><link rel="apple-touch-icon" href="/icone.png">${tete}<title>${e(titre)}</title><style>${CSS}</style></head><body>${x}<div id="dit" role="status"></div><script>${SCRIPT}</script></body></html>`;
const table = (x) => `<header><div class="l">${x}</div></header>`;
export const erreur = (m) => page("Canal", `<main data-mort>${table(`<h1>${e(m)}</h1>`)}</main>`);
const jour = (t) => new Date(t).toLocaleDateString("fr-FR", { day: "numeric", month: "long", timeZone: "UTC" });
const depuis = (t, n) => {
  const j = Math.floor((n - t) / 864e5);
  return j < 1 ? "" : ` depuis ${j} jour${j > 1 ? "s" : ""}`;
};
const s = (L) => (L.length > 1 ? "s" : ""),
  liste = (L) => (L.length < 2 ? L.join("") : `${L.slice(0, -1).join(", ")} et ${L.at(-1)}`);

const dialogue = (mot) =>
  `<dialog id="ia" aria-labelledby="iat"><h2 id="iat">C'est copié. Colle-le dans ton IA.</h2><p class="d">${mot}</p><div class="g" id="ias">${[
    ["claude", "Claude", "https://claude.ai/new"],
    ["chatgpt", "ChatGPT", "https://chatgpt.com/"],
    ["gemini", "Gemini", "https://gemini.google.com/app"],
  ]
    .map(
      ([x, y, z]) =>
        `<a class="b" data-ia="${x}" href="${z}" target="_blank" rel="noopener noreferrer">Ouvrir ${y}</a>`,
    )
    .join(
      "",
    )}</div><div class="g"><button type="button" id="versapp" hidden>Une autre application</button></div><form method="dialog"><button class="t">Fermer</button></form></dialog>`;

// ---- Lancer
export function lanceur(k, consigne, invite) {
  const type = (v, t, c) => `<label><input type="radio" name="type" value="${v}"${c ? " checked" : ""}>${t}</label>`;
  return page(
    "Nouveau canal",
    `<main>${table(`<h1>Qu'est-ce que vous avez à régler ?</h1>`)}<div class="l bas"><form class="carte tour" method="post" action="/neuf/${k}" data-plein>
<label class="vh" for="sujet">Le sujet</label><input id="sujet" name="sujet" maxlength="${LIMITES.titre}" required placeholder="On part où cet été ?" autocomplete="off">
<fieldset class="nb"><legend class="vh">Il vous faut</legend>${type("choix", "Choisir", true)}${type("oui", "Oui ou non")}${type("travail", "Se répartir")}</fieldset>
<label class="lignes l-choix"><span class="vh">Tes idées</span><textarea name="lignes" rows="2" placeholder="Tes idées, une par ligne. Les autres ajouteront les leurs."></textarea></label><label class="lignes l-travail"><span class="vh">Ce qu'il y a à faire</span><textarea name="travaux" rows="2" placeholder="Ce qu'il y a à faire, une chose par ligne."></textarea></label>
<fieldset class="nb"><legend>Combien êtes-vous, toi compris ?</legend>${[2, 3, 4, 5, 6, 7, 8].map((n) => `<label><input type="radio" name="combien" value="${n}"${n === 2 ? " checked" : ""}>${n}</label>`).join("")}</fieldset>
<label>Ton prénom<input name="nom" data-moi maxlength="30" required autocomplete="given-name"></label>
<div class="g"><button class="p">Créer le lien</button></div><button type="button" class="t" data-lancer>Laisser mon IA s'en charger</button></form>
<p class="d">L'adresse de cette page crée des canaux en ton nom : garde-la pour toi.${invite ? " La personne qui t'a invité ne voit pas tes canaux sur sa page, mais celle qui héberge ce site peut lire ce qui s'y écrit." : ""}</p>${dialogue("Elle crée le canal, puis te donne le message à envoyer aux autres. Il lui faut un accès au web.")}<textarea id="agent" hidden readonly>${e(consigne)}</textarea>
<section id="recents" hidden><h2>Tes canaux sur cet appareil</h2></section></div></main>`,
  );
}
// ---- Entrer
export function accueil(c, etat, k, url = "") {
  const l = c.gens.filter((g) => !g.pris && !g.parti),
    h = c.gens[0].nom,
    libre = !!c.combien;
  return page(
    c.sujet,
    `<main data-entree="${k}">${table(`<h1>${e(c.sujet)}</h1><p class="etat" style="margin-top:.7rem">${etat !== "ouvert" ? `Ce canal est ${etat}.` : `${e(h)} attend ta réponse.`}</p>`)}<div class="l bas">${etat !== "ouvert" ? "" : libre || l.length ? `<form class="carte tour" method="post" action="/i/${k}" data-plein>${libre ? `<label style="margin-top:0">Ton prénom<input name="nom" data-moi maxlength="30" required autocomplete="given-name"></label><div class="g"><button class="p">Entrer</button></div>` : `<h2>Qui es-tu ?</h2><div class="g">${l.map((g) => `<button class="p" name="nom" value="${e(g.nom)}">${e(g.nom)}</button>`).join("")}</div>`}</form><p class="d">Pas de compte à créer. Tu peux aussi donner cette adresse à ton IA.</p>` : `<div class="carte tour"><p>Tout le monde est déjà entré. Si c'est toi, rouvre ce lien sur l'appareil où tu l'as ouvert la première fois, ou demande à ${e(h)} de libérer ton nom.</p></div>`}</div></main>`,
    `<meta property="og:title" content="${e(c.sujet)}"><meta property="og:description" content="${e(h)} attend ta réponse."><meta property="og:image" content="${url}/icone.png">`,
  );
}

// ---- Jouer
const MOT = { oui: "oui", non: "non", nuance: "oui, mais", sans: "allez-y sans moi" },
  NOTES = [
    [25, "Bof"],
    [50, "Bien"],
    [75, "Super"],
    [100, "Parfait"],
  ];
const PUCES = [
  ["Trouver un choix", "Trouve avec les autres ce qui nous rend tous heureux. Pour moi, ce qui compte : "],
  ["Demander un avis", "Pose cette question à la bonne personne, courte et avec ce qu'il faut pour juger : "],
  ["Répartir le travail", "Liste ce qui reste à faire et propose qui fait quoi : "],
];
export function pageMoi(
  c,
  g,
  etat,
  k,
  t,
  { passe = 0, empreinte = "", invite = "", neuf = "", invit, relance = "", agent, push, flash },
) {
  const ok = etat === "ouvert",
    a = `/moi/${k}`,
    P = R.presents(c),
    autres = P.filter((x) => x !== g),
    nom = (n) => (n === g.nom ? "toi" : e(n)),
    Nom = (n) => (n === g.nom ? "Toi" : e(n)),
    r = Math.round;
  const manque = Math.max(0, (c.combien || 0) - P.length),
    pasLa = P.filter((x) => !x.pris),
    seul = !autres.some((x) => x.pris);
  const form = (action, x, plus = "") => (ok ? `<form method="post" action="${a}/${action}"${plus}>${x}</form>` : ""),
    cache = (f) =>
      `<input type="hidden" name="id" value="${f.id}"><input type="hidden" name="version" value="${f.version}">`;
  const plus = (id, titre, x, ouvert) =>
    `<details class="plus" id="${id}"${ouvert ? " open" : ""}><summary>${titre}</summary><div class="dans">${x}</div></details>`;
  const texte = (x) => (x ? `<div class="x">${riche(x)}</div>` : ""),
    titreQ = (q) => (q.titre === c.sujet ? "" : `<p class="d">${e(q.titre)}</p>`);
  const noter = (f) =>
    form(
      "note",
      `${cache(f)}<div class="g quatre">${NOTES.map(([v, m]) => `<button name="note" value="${v}">${m}</button>`).join("")}<button class="large" name="note" value="sans">Pas pour moi</button></div>`,
    );
  const repondre = (q, f) =>
    form(
      "avis",
      `${cache(f)}<div class="g deux"><button class="p" name="choix" value="oui">Oui</button><button name="choix" value="non">Non</button></div><details class="plus" id="mot${f.id}" style="border:0"><summary>Ajouter un mot</summary><div class="dans"><input name="note" maxlength="${LIMITES.note}" aria-label="Ton mot"><div class="g"><button name="choix" value="nuance">Oui, mais…</button></div></div></details>${R.effectif(c, q) > 2 ? `<button class="t" name="choix" value="sans">Allez-y sans moi</button>` : ""}`,
    );
  const proposer = (q, id) =>
    form(
      "option",
      `<input type="hidden" name="q" value="${q.id}"><label for="${id}" class="vh">Ton idée</label><input id="${id}" name="titre" maxlength="${LIMITES.titre}" required placeholder="Ton idée"><div class="g"><button class="p">Proposer</button></div>`,
    );

  // Un long texte se replie : les boutons doivent rester à l'écran.
  const court = (x, id) => {
    if (x.length <= 240 && x.split("\n").length < 6) return texte(x);
    const d = x.slice(0, 170).split("\n").slice(0, 4).join("\n"),
      i = d.length < x.length && !/\s/.test(x[d.length]) ? Math.max(d.lastIndexOf(" "), d.lastIndexOf("\n")) : d.length,
      n = i > 40 ? i : d.length;
    return `${texte(x.slice(0, n).trimEnd() + "…")}${plus("lire" + id, "Lire la suite", texte("…" + x.slice(n).trimStart()))}`;
  };
  // Tout ce que cette personne peut faire, dans l'ordre. On n'en montre qu'une à la fois.
  const F = [];
  for (const x of c.taches)
    if (!x.fait && x.nom === g.nom)
      F.push(
        `<h2>${riche(x.texte)}</h2>${x.par === g.nom ? "" : `<p class="d">${e(x.par)} compte sur toi</p>`}${form("fait", `<input type="hidden" name="id" value="${x.id}"><label for="rep${x.id}" class="vh">Ta réponse, s'il en faut une</label><input id="rep${x.id}" name="reponse" maxlength="${LIMITES.note}" placeholder="Une réponse, s'il en faut une"><div class="g"><button class="p">C'est fait</button></div>`)}`,
      );
  const absents = (x) =>
    liste([
      ...x.noms.map(e),
      ...(x.manque ? [`${x.manque} personne${x.manque > 1 ? "s" : ""} jamais arrivée${x.manque > 1 ? "s" : ""}`] : []),
    ]);
  for (const q of c.questions) {
    const x = R.sansAttendre(c, q, t);
    if (x?.pret && x.par.includes(g.nom)) {
      const j = Math.floor((t - x.depuis) / 864e5),
        O = R.partants(c, x.fiche);
      F.push(
        `<h2>${x.noms.length ? `${liste(x.noms.map(e))} ne répond${x.noms.length > 1 ? "ent" : ""} pas` : "Il manque toujours du monde"}</h2><p>« ${e(/^oui$/i.test(x.fiche.titre) ? q.titre : x.fiche.titre)} » : ${liste(O.map(nom))} ${O.includes(g.nom) ? "avez" : "ont"} dit oui. Rien de neuf depuis ${j} jours.</p><p class="d">Tu peux décider sans attendre ${absents(x)}. Un silence ne compte pas comme un oui, et cela restera écrit.</p>${form("trancher", `${cache(x.fiche)}<div class="g"><button class="p">Décider sans attendre</button><button type="button" data-partage="rel">Relancer</button></div>`)}`,
      );
    }
  }
  for (const q of c.questions) {
    const O = R.options(c, q);
    if (R.decidee(c, q) || !R.concernes(c, q).includes(g)) continue;
    if (!O.length) {
      F.push(
        `<h2>${e(q.titre)}</h2>${texte(q.texte)}<p class="d">Lance la première idée.</p>${proposer(q, "idee" + q.id)}`,
      );
      continue;
    }
    if (O.length > 1) {
      const L = O.filter((f) => !R.maNote(c, f, g));
      if (L.length) {
        const f = L[0];
        F.push(
          `<p class="d">${q.titre === c.sujet ? "" : `${e(q.titre)} `}Idée ${O.length - L.length + 1} sur ${O.length}</p><h2>${e(f.titre)}</h2>${court(f.texte, f.id)}<p class="d" style="margin-top:.8rem">Ça te plaît ? Les autres verront ta note quand tout le monde aura noté.</p>${noter(f)}`,
        );
        continue;
      }
    }
    const f = R.enTete(c, q, t);
    if (f && !f.avis[g.nom]?.page)
      F.push(
        `${O.length > 1 ? `<p class="d">${O.some((y) => R.ecartee(c, y)) ? "Une idée a été refusée, voici la suivante" : "Le meilleur choix pour le groupe"}</p><h2>${e(f.titre)}</h2>` : `${q.titre === c.sujet ? `<h2>Ta réponse</h2>` : `<h2>${e(q.titre)}</h2>`}${/^oui$/i.test(f.titre) ? "" : `<p><strong>${e(f.titre)}</strong></p>`}`}${court(q.texte, "q" + q.id)}${court(f.texte, f.id)}${repondre(q, f)}`,
      );
    else if (O.length > 1 && !f && !R.resultat(c, q, t).scellees.length)
      F.push(
        `${titreQ(q)}<h2>Aucune idée ne va à tout le monde</h2>${O.flatMap((y) =>
          Object.entries(y.avis)
            .filter(([, z]) => z.page?.note && z.page.choix !== "oui")
            .map(([n, z]) => `<p>${Nom(n)}, sur « ${e(y.titre)} » : « ${e(z.page.note)} »</p>`),
        ).join("")}${proposer(q, "idee" + q.id)}`,
      );
    else if (f && !R.attendus(c, f).length && P.length >= (c.combien || 0))
      F.push(
        `${titreQ(q)}<h2>Pas d'accord sur « ${e(f.titre)} »</h2>${Object.entries(f.avis)
          .filter(([, y]) => y.page?.note)
          .map(([n, y]) => `<p>${Nom(n)} : « ${e(y.page.note)} »</p>`)
          .join("")}${proposer(q, "idee" + q.id)}`,
      );
  }
  for (const x of c.taches)
    if (!x.fait && !x.nom)
      F.push(
        `<h2>${riche(x.texte)}</h2><p class="d">Personne ne s'en occupe encore.</p>${form("prendre", `<input type="hidden" name="id" value="${x.id}"><div class="g"><button class="p">Je m'en occupe</button></div>`)}`,
      );
  const joue = (x) => {
      const b = R.balle(c, x, t);
      return b.humain.length + b.agent.length > 0;
    },
    tous = c.questions.length + c.taches.length > 0,
    fini = tous && c.questions.every((q) => R.decidee(c, q)) && c.taches.every((x) => x.fait);
  const eux = autres.filter((x) => joue(x)),
    aMoi = F.length > 0,
    statut = !ok
      ? `Ce canal est ${etat}.`
      : aMoi
        ? "C'est à toi."
        : fini
          ? "Tout est réglé."
          : manque || (eux.length && eux.every((x) => !x.pris))
            ? `On attend ${manque ? `encore ${manque} personne${manque > 1 ? "s" : ""}` : `l'arrivée de ${liste(eux.map((x) => e(x.nom)))}`}.`
            : eux.length
              ? `C'est à ${liste(eux.map((x) => e(x.nom)))}.`
              : tous
                ? "Rien à faire pour l'instant."
                : "Dis ce que tu veux, juste en dessous.";
  let premier = true;
  const rond = (x) => {
    const j = ok && (x === g ? aMoi : joue(x)),
      v = j && premier;
    if (v) premier = false;
    return `<li><span class="rond${j ? " a" : ""}${x.pris ? "" : " v"}"${v ? ' style="view-transition-name:balle"' : ""} aria-hidden="true">${e([...x.nom][0].toUpperCase())}</span>${x === g ? "Toi" : e(x.nom)}${j ? '<span class="vh">, doit jouer</span>' : ""}</li>`;
  };
  const rang = `<ul class="rang">${[g, ...autres].map(rond).join("")}${ok ? Array.from({ length: Math.min(manque, 4) }, (_, j) => (j ? `<li><span class="rond v" aria-hidden="true"></span></li>` : `<li><button type="button" class="rond v" data-partage="inv" aria-label="Inviter">+</button>Inviter</li>`)).join("") : ""}</ul>`;

  const inviter =
    ok && (manque || pasLa.length) && (seul || !aMoi)
      ? `<div class="carte${aMoi ? "" : " tour"}"><h2>${seul ? "Envoie le lien aux autres" : `Il manque ${manque ? `${manque} personne${manque > 1 ? "s" : ""}` : liste(pasLa.map((x) => e(x.nom)))}`}</h2><p class="d">Le même lien pour tout le monde. Il s'ouvre sans compte, et leur IA le comprend aussi.</p><div class="g"><button type="button" class="p" data-partage="inv">Envoyer l'invitation</button></div>${g.hote && c.combien && manque && P.length > 1 ? form("commencer", `<button class="t">Avancer sans attendre</button>`) : ""}</div>`
      : "";
  const attente =
    ok && !aMoi && !inviter && tous && !fini
      ? `<div class="carte tour"><h2>Tu as fait ta part</h2><div class="g deux"><button type="button" data-partage="rel">Relancer</button>${c.abos[g.nom]?.length ? "" : `<button type="button" data-prevenir="${push}">Me prévenir</button>`}</div><p id="prevenu" class="d" style="margin:.7rem 0 0"></p></div>`
      : "";
  const i = F.length ? passe % F.length : 0,
    tour =
      ok && aMoi
        ? `<div class="carte tour">${F[i]}${F.length > 1 ? `<a class="t b" style="margin-top:.4rem" href="${a}?passe=${i + 1}">Plus tard (${F.length - 1} autre${F.length > 2 ? "s" : ""})</a>` : ""}</div>`
        : "";

  // Où on en est : une ligne par option, le détail à la demande.
  const quest = (q) => {
    const O = R.options(c, q);
    if (!O.length) return "";
    const d = R.decidee(c, q),
      D = R.concernes(c, q),
      res = O.length > 1 ? R.resultat(c, q, t) : null;
    const reps = (f) =>
      D.map((x) => {
        const y = f.avis[x.nom]?.page;
        return y ? `<p>${Nom(x.nom)} : ${MOT[y.choix]}${y.note ? `, « ${e(y.note)} »` : ""}</p>` : "";
      }).join("");
    if (d) {
      const L = R.partants(c, d);
      return `<div class="carte decide">${q.titre === c.sujet ? "" : `<p class="d">${e(q.titre)}</p>`}<h2>${e(d.titre)}</h2><p style="margin:0">${L.length > 1 ? `D'accord : ${liste(L.map(nom))}.` : `${Nom(L[0])} ${L[0] === g.nom ? "as" : "a"} dit oui.`}${q.sans?.length ? ` Sans réponse : ${liste(q.sans.map(nom))}.` : ""}</p></div>`;
    }
    const ord = res
      ? [...res.jouables, ...res.scellees, ...res.sans, ...res.impossibles].map((x) => O.find((f) => f.id === x.id))
      : O;
    const ligne = (f) => {
      const o = res && [...res.jouables, ...res.sans, ...res.impossibles].find((x) => x.id === f.id),
        sc = res?.scellees.find((x) => x.id === f.id),
        v = f.avis[g.nom]?.page,
        n = R.maNote(c, f, g),
        dedans = D.includes(g),
        droite = o
          ? o.absents.length
            ? `sans ${liste(o.absents.map(nom))}`
            : `${r(o.score)}`
          : sc
            ? n
              ? "noté"
              : "à noter"
            : v
              ? MOT[v.choix]
              : "",
        refus = O.length > 1 && R.ecartee(c, f);
      const barres = o
        ? res.gens
            .map(
              (x, j) =>
                `<p class="d" style="margin:0">${Nom(x)}${o.absents.includes(x) ? " : pas pour " + (x === g.nom ? "toi" : "cette personne") : ` ${r(o.us[j])}${o.muets.includes(x) ? ", supposé" : ""}${res.tardives.some((y) => y.id === f.id && y.nom === x) ? ", noté après les autres" : ""}`}</p>${o.absents.includes(x) ? "" : `<div class="jauge" style="margin:.1rem 0 .5rem" aria-hidden="true"><i style="width:${r(o.us[j])}%"></i></div>`}`,
            )
            .join("")
        : "";
      return `<details id="o${f.id}"><summary><span>${e(f.titre)}</span><span class="d">${refus ? "refusée" : droite}</span>${o && !o.absents.length ? `<span class="jauge" aria-hidden="true"><i style="width:${r(o.score)}%"></i></span>` : ""}</summary><div class="dans">${texte(f.texte)}<p class="d">${R.auteurCache(c, f, t) && f.par !== g.nom ? "Auteur caché jusqu'à ce que tout le monde ait noté" : f.par === g.nom ? "Ton idée" : `Idée de ${e(f.par)}`}${f.version > 1 ? ". Modifiée : les réponses d'avant ne comptent plus" : ""}</p>${sc ? `<p class="d">Notes cachées. Il manque ${liste(sc.noms.map(nom))}.</p>` : ""}${o?.absents.length && !o.muets.length && D.length - o.absents.length > 1 && o.devant ? "<p>Nettement mieux pour ceux qui viendraient.</p>" : ""}${barres}${reps(f)}${dedans && ok ? `${O.length > 1 ? plus("n" + f.id, n?.page ? "Changer ma note" : n ? "Corriger la note de mon IA" : "Noter", noter(f)) : ""}${v || res ? plus("r" + f.id, v ? "Changer ma réponse" : "Répondre tout de suite", repondre(q, f)) : ""}` : ""}</div></details>`;
    };
    return `<section><h2>${e(q.titre)}</h2>${q.pour ? `<p class="d">Pour ${liste(q.pour.map(nom))}</p>` : ""}${res?.jouables.length > 1 && !res.scellees.length ? `<p class="d">${res.part >= 0.8 ? "Le premier choix est net." : "Les premiers se tiennent de près."}</p>` : ""}${ord.map(ligne).join("")}${ok ? plus("prop" + q.id, "Proposer une autre idée", proposer(q, "autre" + q.id)) : ""}</section>`;
  };
  const enCours = c.questions.filter((q) => !R.decidee(c, q)),
    closes = c.questions.filter((q) => R.decidee(c, q)).reverse();
  const T = [...c.taches.filter((x) => !x.fait), ...c.taches.filter((x) => x.fait)],
    taches = T.length
      ? `<section><h2>Le travail</h2>${T.map((x) => `<details id="t${x.id}"><summary><span>${e(x.texte)}</span><span class="d">${x.fait ? "fait" : x.nom ? nom(x.nom) : "à prendre"}</span></summary><div class="dans">${x.fait?.reponse ? `<p>« ${riche(x.fait.reponse)} »</p>` : ""}<p class="d">${x.fait ? `Dit par ${x.fait.voie === "agent" ? "l'IA de " : ""}${nom(x.fait.par)}` : `Demandé par ${nom(x.par)}${depuis(x.quand, t)}`}</p>${!x.fait && [x.nom, x.par].includes(g.nom) ? form("fait", `<button name="id" value="${x.id}">C'est fait</button>`) : ""}</div></details>`).join("")}</section>`
      : "";
  const ecrit = c.fil.filter((x) => x.type === "message"),
    hum = ecrit.filter((x) => x.voie === "page"),
    ag = ecrit.filter((x) => x.voie === "agent"),
    msg = (m) =>
      `<div class="msg"><p class="d">${m.voie === "agent" ? "L'IA de " : ""}${m.voie === "agent" ? nom(m.par) : Nom(m.par)}, ${jour(m.quand)}</p><div class="x">${riche(m.texte)}</div></div>`;
  const dernier = hum.slice(-3),
    avant = hum.slice(0, -3),
    E = c.envies[g.nom]?.liste || [],
    lignes = [...E, ...Array(Math.min(3, LIMITES.envies - E.length)).fill({ texte: "", poids: 3 })];
  const composer = ok
    ? `<div class="carte"><label for="souhait" style="margin-top:0">Autre chose à dire ?</label><textarea id="souhait" rows="2" placeholder="Je suis libre le week-end, 100 € maximum."></textarea>${aMoi || c.fil.some((x) => x.par === g.nom && x.voie === "agent") ? "" : `<div class="puces">${PUCES.map(([x, y]) => `<button type="button" data-puce="${e(y)}">${x}</button>`).join("")}</div>`}<div class="g"><button type="button" class="${aMoi || inviter ? "" : "p"}" data-agent>Confier à mon IA</button></div><div class="deuxt"><button type="button" class="t" data-coller>Coller sa réponse</button><button type="button" class="t" data-dire>Le dire aux autres</button></div><div id="collage" hidden>${form("coller", `<textarea name="texte" rows="3" aria-label="Réponse de mon IA" required></textarea><div class="g"><button>Envoyer</button></div>`)}</div></div>
<textarea id="agent" hidden readonly>${e(agent)}</textarea><textarea id="inv" hidden readonly>${e(invit)}</textarea><textarea id="rel" hidden readonly>${e(relance)}</textarea>
${dialogue("Si elle a accès au web, elle fait le reste. Sinon, copie sa réponse, reviens ici et appuie sur « Coller sa réponse ».")}`
    : "";
  const suivi = enCours.map(quest).join("") + taches,
    reglages = ok
      ? `<div style="margin-top:${aMoi && suivi ? "0" : "1.6rem"}">${plus(
          "reste",
          "Plus",
          `${plus("demander", "Poser une question", form("question", `<label>Question<input name="titre" maxlength="${LIMITES.titre}" required></label><label>Réponses possibles, une par ligne (vide : oui ou non)<textarea name="options" rows="2"></textarea></label><label>Pour <select name="pour"><option value="">tout le monde</option>${autres.map((x) => `<option>${e(x.nom)}</option>`).join("")}</select></label><div class="g"><button class="p">Poser</button></div>`))}
${plus("confier", "Ajouter une chose à faire", form("tache", `<label>Quoi<input name="texte" maxlength="${LIMITES.note}" required></label><label>Qui <select name="nom"><option value="">qui veut</option>${autres.length > 1 ? '<option value="*">chacun des autres</option>' : ""}${P.map((x) => `<option value="${e(x.nom)}">${x === g ? "moi" : e(x.nom)}</option>`).join("")}</select></label><div class="g"><button class="p">Ajouter</button></div>`))}
${plus("envies", `Ce qui compte pour moi${E.length ? ` (${E.length})` : ""}`, `<p class="d">Toi seul et ton IA le voyez. Elle s'en sert pour noter à ta place.</p>${form("envies", `${lignes.map((v, j) => `<label for="e${j}" class="vh">Envie ${j + 1}</label><input id="e${j}" name="t" maxlength="${LIMITES.envie}" value="${e(v.texte)}" style="margin-top:.8rem"><div style="display:flex;gap:1rem;align-items:center;margin-top:.4rem"><select name="p" aria-label="Importance">${["un peu", "assez", "important", "très important", "vital"].map((m, p) => `<option value="${p + 1}"${p + 1 === v.poids ? " selected" : ""}>${m}</option>`).join("")}</select><label style="margin:0;font-weight:400"><input type="checkbox" name="b" value="${j}"${v.bloquant ? " checked" : ""}> sinon sans moi</label></div>`).join("")}<div class="g"><button class="p">Enregistrer</button></div>`)}`)}
${attente && !c.abos[g.nom]?.length ? "" : plus("prev", `Me prévenir quand c'est à moi${c.abos[g.nom]?.length ? " (activé)" : ""}`, `<p class="d">Une notification au plus toutes les six heures.</p><button type="button" data-prevenir="${push}">Prévenir cet appareil</button><p id="prevenu" class="d"></p>${c.abos[g.nom]?.length ? form("desabonner", `<button class="t">Ne plus me prévenir</button>`) : ""}`)}
${plus(
  "inviter",
  "Le lien d'invitation",
  `<div class="g"><button type="button" data-partage="inv">Envoyer</button></div>${
    g.hote
      ? c.gens
          .filter((x) => x.pris && !x.hote && !x.parti)
          .map((x) =>
            form(
              "liberer",
              `<button class="t" name="nom" value="${e(x.nom)}">${c.combien ? "Retirer" : "Libérer le nom"} ${e(x.nom)}</button>`,
            ),
          )
          .join("")
      : ""
  }`,
)}
${ag.length ? plus("coulisses", `Ce que les IA se disent (${ag.length})`, ag.map(msg).join("")) : ""}
${plus("calcul", "Comment le meilleur choix est trouvé", `<p>Chacun note sans voir les autres. Le canal cherche ce qui rend tout le monde assez content, pas ce qui ravit deux personnes et en oublie une.</p><p>Dire « pas pour moi » n'empêche pas les autres d'y aller. Dire « non » à l'idée en tête l'écarte, et la suivante prend sa place. Se taire compte comme un avis moyen au bout de deux jours. Le plus sûr est donc de noter ce que tu penses.</p><p>Le calcul conseille. C'est vous qui dites oui.</p>`)}
${neuf ? `<details><summary><a href="/neuf/${neuf}">Lancer un canal avec d'autres personnes</a></summary></details>` : ""}
${plus("fin", g.hote || P.length < 3 ? "Fermer le canal" : "Quitter le canal", `<p>C'est immédiat. Tout est effacé 30 jours après.</p>${form("quitter", `<button>${g.hote || P.length < 3 ? "Fermer pour tout le monde" : "Quitter"}</button>`, " data-plein")}`)}`,
        )}</div><p class="d" style="margin-top:1.5rem">Ouvert jusqu'au ${jour(c.expire)}. L'adresse de cette page est ta clé : ne la partage pas.</p>`
      : "";
  return page(
    c.sujet,
    `<main data-etat="${empreinte}" data-invite="${invite}" data-sujet="${e(c.sujet)}">${table(`<h1>${e(c.sujet)}</h1>${rang}<p class="etat" id="etat" tabindex="-1">${statut}</p>`)}<div class="l bas">
${flash ? `<div class="carte"><h2>Réponse de ton IA envoyée</h2><pre>${e(flash)}</pre></div>` : ""}${seul ? inviter + tour : tour + inviter}${attente}${closes.map(quest).join("")}${ok && fini && !aMoi && neuf ? `<div class="carte"><h2>Un autre sujet, avec d'autres personnes ?</h2><p class="d">Tu peux lancer ton propre canal, sans compte.</p><div class="g"><a class="b" href="/neuf/${neuf}">Lancer un canal</a></div></div>` : ""}${composer}
${dernier.length ? `<section><h2>Vos messages</h2>${dernier.map(msg).join("")}${avant.length ? plus("avant", `Les ${avant.length} précédents`, avant.map(msg).join("")) : ""}</section>` : ""}
${suivi ? (aMoi ? `<div style="margin-top:1.6rem">${plus("suivi", "Où on en est", suivi)}</div>` : suivi) : ""}${reglages}</div></main>`,
    `<link rel="manifest" href="${a}/manifeste">`,
  );
}
