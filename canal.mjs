#!/usr/bin/env node
// Canal : un lien à coller, et les agents de plusieurs personnes préparent une décision que les humains prennent.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { randomBytes, createHmac, createHash, timingSafeEqual } from "node:crypto";
import { fileURLToPath } from "node:url";
import * as R from "./regles.mjs";
import { accueil, lanceur, pageMoi, erreur, SCRIPT, VEILLEUR, ICONE } from "./pages.mjs";
import {
  executer,
  pourAgent,
  accueilAgent,
  accueilLanceur,
  consigneLanceur,
  lireLancement,
  invitation,
  relance,
} from "./langage.mjs";
import { pousseur, permise } from "./pousser.mjs";
const JOUR = 864e5,
  ATTENTE = 25,
  CORPS = 100_000,
  // En caractères enregistrés : un canal, puis tous les canaux ensemble (tout l'état tient en mémoire).
  CANAL_MAX = 1_000_000,
  TOTAL_MAX = 60_000_000;
// Change dès que la page de quelqu'un doit changer.
const empreinte = (c, t) =>
  `${c.n}.${c.gens.filter((g) => g.pris).length}.${R.presents(c).length}.${c.combien || 0}.${R.etat(c, t)}`;
const SHA = createHash("sha256").update(SCRIPT).digest("base64");

const cleLancement = (admin) => createHmac("sha256", admin).update("lancement").digest("base64url").slice(0, 27);
// `lancement` : « invites », toute personne entrée dans un canal peut en lancer d'autres avec son propre lien ; « hote », seul le propriétaire le peut.
export function creerServeur({ dossier, admin, url, lancement = "invites", maintenant = Date.now, appeler }) {
  fs.mkdirSync(dossier, { recursive: true, mode: 0o700 });
  const canaux = new Map(),
    cles = new Map(),
    attente = new Map(),
    retour = new Map(),
    tailles = new Map(),
    push = pousseur(dossier, url, appeler);
  const jeton = (...x) => createHmac("sha256", admin).update(JSON.stringify(x)).digest("base64url").slice(0, 27);
  const invite = (c) => jeton(c.id, "invitation"),
    cle = (c, g, voie) => jeton(c.id, g.nom, g.tour, voie);
  const fichier = (c) => path.join(dossier, c.id + ".canal.json");
  const indexer = (c) => {
    for (const [k, v] of cles) if (v.c === c) cles.delete(k);
    cles.set(invite(c), { c, voie: "invitation" });
    for (const g of c.gens)
      if (g.pris && !g.parti) for (const voie of ["agent", "page"]) cles.set(cle(c, g, voie), { c, g, voie });
  };
  // Jamais de fichier à moitié écrit : on écrit à côté, puis on remplace.
  const ecrire = (c) => {
    const f = fichier(c),
      s = JSON.stringify(c);
    fs.writeFileSync(f + ".tmp", s, { mode: 0o600 });
    fs.renameSync(f + ".tmp", f);
    tailles.set(c.id, s.length);
  };
  const plein = () => [...tailles.values()].reduce((s, n) => s + n, 0) > TOTAL_MAX;
  const garder = (c) => {
    ecrire(c);
    indexer(c);
    for (const r of attente.get(c.id) || []) r();
    attente.delete(c.id);
  };
  const purger = () => {
    for (const c of canaux.values())
      if (maintenant() > Math.min(c.expire, c.ferme?.quand ?? Infinity) + 30 * JOUR) {
        fs.rmSync(fichier(c), { force: true });
        canaux.delete(c.id);
        tailles.delete(c.id);
        for (const [k, v] of cles) if (v.c === c) cles.delete(k);
      }
  };
  for (const f of fs.readdirSync(dossier))
    if (f.endsWith(".canal.json")) {
      try {
        const s = fs.readFileSync(path.join(dossier, f), "utf8"),
          c = R.migrer(JSON.parse(s));
        canaux.set(c.id, c);
        tailles.set(c.id, s.length);
        indexer(c);
      } catch (e) {
        console.error(`canal illisible, laissé de côté : ${f}`, e.message); // un fichier abîmé n'empêche pas les autres de s'ouvrir
      }
    }
  purger();
  // Chaque minute : qui prévenir ? Le téléphone des abonnés, et la file de l'hôte (GET /rappels), que son agent peut relever.
  const tic = async () => {
    purger();
    for (const c of canaux.values()) {
      const avant = JSON.stringify(c.rappels),
        L = R.rappels(c, maintenant());
      if (JSON.stringify(c.rappels) !== avant) ecrire(c);
      for (const x of L)
        for (const a of c.abos[x.nom] || [])
          try {
            if (!(await push.envoyer(a))) {
              c.abos[x.nom] = (c.abos[x.nom] || []).filter((y) => y !== a);
              garder(c);
            }
          } catch (e) {
            console.error("rappel non parti", e.name);
          }
    }
  };
  // Un lien de lancement crée des canaux et n'en lit aucun. Celui du propriétaire, et un par canal pour ses invités : `par` dit lequel a servi.
  // Les canaux nés d'un lien d'invités gardent ce même lien : une personne ne multiplie pas son quota en entrant sous dix prénoms.
  const neuf = cleLancement(admin),
    egal = (x, y) => {
      const a = Buffer.from(String(x ?? "")),
        b = Buffer.from(y);
      return a.length === b.length && timingSafeEqual(a, b);
    };
  const signer = (id) => `${id}.${jeton("lancement", id)}`,
    sonLancement = (c, g) =>
      g.hote && !c.par ? neuf : lancement === "hote" ? "" : signer(c.par || jeton("invites", c.id).slice(0, 12));
  const lanceurDe = (k) => {
    if (egal(k, neuf)) return { par: null };
    // Le lien entier est vérifié : il est recopié dans une commande que l'agent de quelqu'un va lancer.
    const [, id, sig] = /^([\w-]{12})\.([\w-]{27})$/.exec(k ?? "") || [];
    if (lancement === "hote" || !id || !egal(sig, jeton("lancement", id)))
      throw new R.Refus(404, "Ce lien n'existe pas ou n'est plus valable.");
    return { par: id };
  };
  const ouvrir = (d, par, t, suite) => {
    const J = [...canaux.values()].filter((c) => c.cree > t - JOUR),
      n = (f) => J.filter(f).length;
    if (par ? n((c) => c.par === par) >= 20 || n((c) => c.par) >= 100 : n((c) => !c.par) >= 30)
      throw new R.Refus(429, "Trop de canaux créés aujourd'hui.");
    if (plein()) throw new R.Refus(507, "Ce serveur est plein.");
    const c = R.creer({ ...d, id: randomBytes(12).toString("base64url") }, t);
    if (par) c.par = par;
    const r = suite?.(c);
    canaux.set(c.id, c);
    garder(c);
    return [c, r];
  };
  const estAdmin = (req) => egal((req.headers.authorization || "").replace(/^Bearer /, ""), admin);
  // Un geste raté ne laisse aucune trace : on travaille sur une copie.
  const geste = (c, fn) => {
    purger();
    const d = structuredClone(c),
      r = fn(d),
      n = JSON.stringify(d).length;
    // Plein : on peut encore répondre, sortir ou fermer, mais plus ajouter de longs textes.
    if ((n > CANAL_MAX || plein()) && n - (tailles.get(c.id) || 0) > 1000)
      throw new R.Refus(413, "Ce canal est plein.");
    for (const k of Object.keys(c)) delete c[k];
    Object.assign(c, d);
    garder(c);
    return r;
  };
  const corps = (req) =>
    new Promise((ok, ko) => {
      let t = 0;
      const p = [];
      req.on("data", (d) => {
        t += d.length;
        if (t <= CORPS) p.push(d);
      });
      req.on("end", () => (t > CORPS ? ko(new R.Refus(413, "Trop long.")) : ok(Buffer.concat(p).toString("utf8"))));
      req.on("error", ko);
    });
  const liens = (c, g) => ({ agent: `${url}/a/${cle(c, g, "agent")}`, page: `${url}/moi/${cle(c, g, "page")}` });

  const horloge = setInterval(() => tic().catch((e) => console.error("tic", e.message)), 6e4);
  horloge.unref();
  const serveur = http.createServer(async (req, res) => {
    let u;
    try {
      u = new URL(req.url, "http://x");
    } catch {
      return res.writeHead(400).end();
    }
    const post = req.method === "POST",
      html =
        (/text\/html/.test(req.headers.accept || "") ||
          /WhatsApp|facebookexternalhit|TelegramBot|Slackbot|Discordbot|Twitterbot/i.test(
            req.headers["user-agent"] || "",
          )) &&
        !u.pathname.startsWith("/a/");
    const dire = (code, texte, type = html ? "text/html" : "text/plain", plus = {}) => {
      if (res.writableEnded || res.destroyed) return;
      res.writeHead(code, {
        ...plus,
        "content-type": type + "; charset=utf-8",
        "cache-control": "no-store",
        "strict-transport-security": "max-age=31536000",
        "referrer-policy": "no-referrer",
        "x-robots-tag": "noindex, nofollow",
        "x-content-type-options": "nosniff",
        "content-security-policy": `default-src 'none'; style-src 'unsafe-inline'; script-src 'sha256-${SHA}'; connect-src 'self'; img-src 'self'; worker-src 'self'; manifest-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'`,
      });
      res.end(type === "text/plain" ? texte + "\n" : texte);
    };
    const vers = (l) => {
      res.writeHead(303, { location: l, "cache-control": "no-store", "referrer-policy": "no-referrer" });
      res.end();
    };
    try {
      if (url.startsWith("https:") && req.headers["x-forwarded-proto"] === "http") {
        if (post) throw new R.Refus(403, "Utilise https.");
        return vers(url + req.url);
      }
      if (!post && req.method !== "GET") throw new R.Refus(405, "GET ou POST.");
      const t = maintenant(),
        [, zone, k, action] = u.pathname.split("/");
      if (zone === "sante") return dire(200, "ok", "text/plain");
      if (zone === "veilleur.js") return dire(200, VEILLEUR, "text/javascript", { "service-worker-allowed": "/" });
      if (zone === "icone.png") {
        res.writeHead(200, { "content-type": "image/png", "cache-control": "public, max-age=604800" });
        return res.end(ICONE);
      }
      if (zone === "neuf") {
        const { par } = lanceurDe(k);
        if (!post)
          return dire(
            200,
            html ? lanceur(k, consigneLanceur(`${url}/neuf/${k}`), !!par) : accueilLanceur(`${url}/neuf/${k}`),
          );
        const brut = await corps(req);
        if (!html) {
          const l = lireLancement(brut),
            [c, r] = ouvrir(l.canal, par, t, (c) => l.reste && executer(c, c.gens[0].nom, l.reste, t)),
            x = liens(c, c.gens[0]);
          return dire(
            200,
            `Canal créé.${r ? "\n" + r.texte : ""}\n\nMESSAGE À TRANSMETTRE AUX AUTRES (donne-le tel quel à ton humain)\n${invitation(c.sujet, `${url}/i/${invite(c)}`)}\n\nPAGE DE TON HUMAIN (à lui seul) : ${x.page}\n\n${pourAgent(c, c.gens[0], x.agent, t)}`,
          );
        }
        const f = new URLSearchParams(brut),
          sujet = f.get("sujet"),
          L = (f.get(f.get("type") === "travail" ? "travaux" : "lignes") || "")
            .split("\n")
            .map((x) => x.trim())
            .filter(Boolean);
        const [c] = ouvrir({ sujet, gens: [f.get("nom")], combien: +f.get("combien") || 2 }, par, t, (c) => {
          const g = c.gens[0];
          if (f.get("type") === "travail") {
            for (const x of L) R.tache(c, g, "page", { nom: null, texte: x }, t);
            return;
          }
          const q = R.question(c, g, "page", { titre: sujet, texte: "" }, t);
          for (const x of f.get("type") === "oui" ? ["Oui"] : L) R.fiche(c, g, "page", { q: q.id, titre: x }, t);
        });
        return vers(liens(c, c.gens[0]).page);
      }
      if (zone === "rappels") {
        if (!estAdmin(req)) throw new R.Refus(401, "Réservé au propriétaire.");
        const d = +u.searchParams.get("depuis") || 0;
        return dire(
          200,
          JSON.stringify(
            [...canaux.values()]
              .filter((c) => !c.par && R.etat(c, t) === "ouvert")
              .flatMap((c) =>
                (c.rappels[c.gens[0].nom]?.envois || [])
                  .filter((x) => x.quand > d)
                  .slice(-1)
                  .map((x) => ({ sujet: c.sujet, ...x, ...liens(c, c.gens[0]) })),
              ),
          ),
          "application/json",
        );
      }
      if (zone === "nouveau" && post) {
        if (!estAdmin(req)) throw new R.Refus(401, "Réservé au propriétaire.");
        let d;
        try {
          d = JSON.parse(await corps(req));
        } catch (e) {
          throw e instanceof R.Refus ? e : new R.Refus(400, "JSON invalide.");
        }
        const c = R.creer({ ...d, id: randomBytes(12).toString("base64url") }, t);
        canaux.set(c.id, c);
        garder(c);
        return dire(
          200,
          JSON.stringify({ invitation: `${url}/i/${invite(c)}`, ...liens(c, c.gens[0]) }),
          "application/json",
        );
      }
      const droit = { i: "invitation", a: "agent", moi: "page" }[zone],
        // À relire après chaque attente : entre-temps, la personne a pu être retirée, ou le canal changer.
        lire = () => {
          const x = cles.get(k);
          if (!x || x.voie !== droit) throw new R.Refus(404, "Ce lien n'existe pas ou n'est plus valable.");
          return x;
        };
      let v = lire();
      const { c, voie } = v;
      if (zone === "i") {
        if (!post) return dire(200, html ? accueil(c, R.etat(c, t), k, url) : accueilAgent(c, `${url}/i/${k}`));
        const brut = await corps(req),
          nom =
            /urlencoded/.test(req.headers["content-type"] || "") && /^nom=/.test(brut)
              ? new URLSearchParams(brut).get("nom")
              : brut;
        const g = geste(c, (d) => R.prendre(d, nom, t)),
          l = liens(c, g);
        return html
          ? vers(l.page)
          : dire(
              200,
              `Te voilà connecté pour ${g.nom}.\nDonne ce lien à ton humain, il est personnel : ${l.page}\n\n${pourAgent(c, g, l.agent, t)}`,
            );
      }
      const moi = (d) => d.gens.find((x) => x.nom === v.g.nom),
        q = u.searchParams;
      if (!post) {
        const l = liens(c, v.g);
        if (voie === "page") {
          if (action === "rappel") {
            const b = R.balle(c, v.g, t);
            return dire(
              200,
              JSON.stringify({
                titre: c.sujet,
                texte:
                  c.rappels[v.g.nom]?.envois.at(-1)?.texte ||
                  (b.humain.length
                    ? `${b.humain.length} chose${b.humain.length > 1 ? "s" : ""} pour toi`
                    : "Il y a du neuf"),
              }),
              "application/json",
            );
          }
          if (action === "etat") return dire(200, empreinte(c, t), "text/plain");
          if (action === "manifeste")
            return dire(
              200,
              JSON.stringify({
                name: `Canal : ${c.sujet}`,
                short_name: "Canal",
                start_url: `/moi/${k}`,
                scope: `/moi/${k}`,
                display: "standalone",
                background_color: "#1d4f9f",
                theme_color: "#1d4f9f",
                icons: [{ src: "/icone.png", sizes: "512x512", type: "image/png" }],
              }),
              "application/manifest+json",
            );
          const flash = retour.get(k);
          retour.delete(k);
          return dire(
            200,
            pageMoi(c, v.g, R.etat(c, t), k, t, {
              passe: Math.max(0, parseInt(q.get("passe"), 10) || 0),
              empreinte: empreinte(c, t),
              invite: invite(c),
              neuf: sonLancement(c, v.g),
              invit: invitation(c.sujet, `${url}/i/${invite(c)}`),
              relance: relance(c.sujet, `${url}/i/${invite(c)}`),
              agent: pourAgent(c, v.g, l.agent, t),
              push: push.publique,
              flash,
            }),
            "text/html",
          );
        }
        const apres = +q.get("apres") || 0,
          sec = Math.min(+q.get("attendre") || 0, ATTENTE);
        if (sec > 0 && apres > 0 && c.n <= apres && R.etat(c, t) === "ouvert" && (attente.get(c.id)?.length || 0) < 32)
          await new Promise((ok) => {
            const z = setTimeout(ok, sec * 1000);
            attente.set(c.id, [
              ...(attente.get(c.id) || []),
              () => {
                clearTimeout(z);
                ok();
              },
            ]);
          });
        v = lire();
        return dire(200, pourAgent(c, v.g, l.agent, maintenant(), apres));
      }
      const brut = await corps(req);
      v = lire();
      if (voie === "agent") {
        if (action) throw new R.Refus(404, "Une seule adresse : envoie tes commandes à l'adresse de base.");
        const avant = c.n,
          r = geste(c, (d) => executer(d, v.g.nom, brut, t));
        return dire(
          r.ok ? 200 : 400,
          `${r.texte}\n\n${pourAgent(c, moi(c), liens(c, v.g).agent, t, Math.max(avant, 1))}`,
        );
      }
      const f = new URLSearchParams(brut),
        g = (x) => f.get(x);
      if (action === "coller") {
        const r = geste(c, (d) => executer(d, v.g.nom, g("texte") || "", t));
        retour.set(k, r.texte);
        return vers(`/moi/${k}`);
      }
      geste(c, (d) => {
        const m = moi(d);
        switch (action) {
          case "message":
            return R.message(d, m, "page", g("texte"), t);
          case "question": {
            const q = R.question(
                d,
                m,
                "page",
                { titre: g("titre"), texte: g("texte"), pour: g("pour") ? [g("pour")] : [] },
                t,
              ),
              O = (g("options") || "").split("\n").filter((x) => x.trim());
            for (const o of O.length ? O : ["Oui"]) R.fiche(d, m, "page", { q: q.id, titre: o }, t);
            return;
          }
          case "option":
            return R.fiche(d, m, "page", { q: g("q"), titre: g("titre"), texte: g("texte") }, t);
          case "tache": {
            for (const nom of g("nom") === "*"
              ? R.presents(d)
                  .filter((y) => y !== m)
                  .map((y) => y.nom)
              : [g("nom") || null])
              R.tache(d, m, "page", { nom, texte: g("texte") }, t);
            return;
          }
          case "prendre":
            return R.prendreTache(d, m, "page", { id: g("id") }, t);
          case "trancher":
            return R.trancher(d, m, "page", { id: g("id"), version: g("version") }, t);
          case "commencer":
            return R.commencer(d, m, t);
          case "fait":
            return R.fait(d, m, "page", { id: g("id"), reponse: g("reponse") }, t);
          case "avis":
            return R.avis(d, m, "page", { id: g("id"), version: g("version"), choix: g("choix"), note: g("note") }, t);
          case "note":
            return R.evaluer(
              d,
              m,
              "page",
              { id: g("id"), version: g("version"), valeurs: [g("note") || NaN], sansMoi: g("note") === "sans" },
              t,
            );
          case "envies":
            return R.envies(
              d,
              m,
              "page",
              f
                .getAll("t")
                .map((texte, i) => ({ texte, poids: f.getAll("p")[i], bloquant: f.getAll("b").includes(String(i)) }))
                .filter((e) => e.texte.trim()),
              t,
            );
          case "abonner": {
            const a = g("adresse");
            if (!permise(a)) throw new R.Refus(400, "Ce navigateur n'est pas pris en charge.");
            d.abos[m.nom] = [...new Set([...(d.abos[m.nom] || []), a])].slice(-5);
            return;
          }
          case "desabonner":
            delete d.abos[m.nom];
            return;
          case "liberer":
            return R.liberer(d, m, g("nom"), t);
          case "quitter":
            return R.quitter(d, m, t);
        }
        throw new R.Refus(404, "Geste inconnu.");
      });
      return action === "quitter"
        ? dire(200, erreur("C'est fait. Tu as quitté le canal, et ton lien ne marche plus."), "text/html")
        : action === "abonner"
          ? dire(200, "ok", "text/plain")
          : vers(`/moi/${k}`);
    } catch (e) {
      if (!(e instanceof R.Refus)) console.error("erreur", e.message);
      const code = e.code > 399 && e.code < 600 ? e.code : 500,
        m = e instanceof R.Refus ? e.message : "Erreur du serveur.";
      dire(code, html ? erreur(m) : m);
    }
  });
  serveur.tic = tic;
  serveur.on("close", () => clearInterval(horloge));
  return serveur;
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [, , cmd, ...r] = process.argv,
    D = process.env.CANAL_DOSSIER || path.join(path.dirname(fileURLToPath(import.meta.url)), "donnees"),
    port = +process.env.CANAL_PORT || 8797,
    hote = process.env.CANAL_HOTE || "127.0.0.1",
    url = (process.env.CANAL_URL || `http://127.0.0.1:${port}`).replace(/\/$/, "");
  fs.mkdirSync(D, { recursive: true, mode: 0o700 });
  const fa = path.join(D, "admin.txt");
  if (!fs.existsSync(fa)) fs.writeFileSync(fa, randomBytes(32).toString("base64url"), { mode: 0o600 });
  const admin = fs.readFileSync(fa, "utf8").trim();
  if (cmd === "serve")
    creerServeur({ dossier: D, admin, url, lancement: process.env.CANAL_LANCEMENT }).listen(port, hote, () =>
      console.log(`Canal sur ${url}`),
    );
  else if (cmd === "inviter" && r.length >= 3) {
    const i = r.indexOf("--jours"),
      jours = i < 0 ? 30 : +r[i + 1],
      gens = r.slice(1, i < 0 ? undefined : i),
      x = await fetch(`http://${hote}:${port}/nouveau`, {
        method: "POST",
        headers: { authorization: "Bearer " + admin },
        body: JSON.stringify({ sujet: r[0], gens, jours }),
      }),
      b = await x.text();
    if (!x.ok) {
      console.error(b);
      process.exit(1);
    }
    const l = JSON.parse(b);
    console.log(
      `À COLLER DANS LA CONVERSATION\n${invitation(r[0], l.invitation)}\n\nPOUR ${r[1]} SEULEMENT\nTa page : ${l.page}\nTon agent : ${l.agent}`,
    );
  } else if (cmd === "lancer")
    console.log(`Ton lien pour lancer un canal, à garder pour toi : ${url}/neuf/${cleLancement(admin)}`);
  else {
    console.log(
      'node canal.mjs serve\nnode canal.mjs lancer\nnode canal.mjs inviter "sujet" Hôte Personne2 [Personne3 ...] [--jours 30]',
    );
    process.exitCode = 1;
  }
}
