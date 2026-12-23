import net from "node:net";
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { verify, createPublicKey, createHmac } from "node:crypto";
import { creerServeur } from "./canal.mjs";
import * as R from "./regles.mjs";
import { lireBloc } from "./langage.mjs";
import { permise } from "./pousser.mjs";
const J = 864e5,
  H = 36e5;
async function monter(t, avant) {
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), "canal-")),
    pousses = [];
  let h = Date.now(),
    s,
    port = 0,
    statut = 201;
  const admin = "a".repeat(40);
  avant?.(dossier, h);
  const lancer = async () => {
    s = creerServeur({
      dossier,
      admin,
      url: "http://x",
      maintenant: () => h,
      appeler: async (u, o) => (pousses.push({ u, o }), { status: statut }),
    });
    await new Promise((r) => s.listen(port, "127.0.0.1", r));
    port = s.address().port;
  };
  await lancer();
  const stop = () =>
    new Promise((r) => {
      s.close(r);
      s.closeAllConnections();
    });
  t.after(async () => {
    await stop();
    fs.rmSync(dossier, { recursive: true });
  });
  const f = async (m, p, body, html, cle) => {
    const r = await fetch(`http://127.0.0.1:${port}${p.replace("http://x", "")}`, {
      method: m,
      body,
      redirect: "manual",
      headers: {
        connection: "close",
        ...(html && { accept: "text/html" }),
        ...(cle && { authorization: "Bearer " + cle }),
      },
    });
    return { s: r.status, t: await r.text(), l: r.headers.get("location"), h: r.headers };
  };
  const x = {
    f,
    port: () => port,
    form: (o) => new URLSearchParams(o),
    dossier,
    pousses,
    admin,
    avancer: (ms) => (h += ms),
    tic: () => s.tic(),
    mort: () => (statut = 410),
    relancer: async () => {
      await stop();
      await lancer();
    },
  };
  x.neuf = async (gens = ["Ana", "Bo", "Cy"], jours = 30) =>
    JSON.parse((await f("POST", "/nouveau", JSON.stringify({ sujet: "voyage", gens, jours }), false, admin)).t);
  x.joindre = async (c, nom) => {
    const r = await f("POST", c.invitation, nom);
    assert.equal(r.s, 200, r.t);
    return { page: r.t.match(/http:\/\/x\/moi\/\S+/)[0], agent: r.t.match(/http:\/\/x\/a\/[\w-]+/)[0] };
  };
  x.trio = async () => {
    const a = await x.neuf();
    return [a, await x.joindre(a, "Bo"), await x.joindre(a, "Cy")];
  };
  x.dit = (p, ...l) => f("POST", p.agent, l.join("\n"));
  x.lire = async (p) => (await f("GET", p.agent)).t.split("\nCOMMENT AGIR")[0];
  x.voir = async (p) =>
    (await f("GET", p.page, undefined, true)).t.replace(/<style>[\s\S]*?<\/style>|<script>[\s\S]*?<\/script>/g, "");
  x.neufLien = () => "/neuf/" + createHmac("sha256", admin).update("lancement").digest("base64url").slice(0, 27);
  x.lancer = async (o) => {
    const r = await f(
      "POST",
      x.neufLien(),
      x.form({ sujet: "Où ?", nom: "Ana", type: "choix", combien: 2, lignes: "", ...o }),
      true,
    );
    assert.equal(r.s, 303, r.t);
    const h = (await f("GET", r.l, undefined, true)).t;
    return { page: r.l, invitation: h.match(/http:\/\/x\/i\/[\w-]+/)[0], agent: h.match(/http:\/\/x\/a\/[\w-]+/)[0] };
  };
  x.geste = (p, g, o) => f("POST", `${p.page}/${g}`, x.form(o), true);
  x.oui = (p, id, version = 1, choix = "oui") => x.geste(p, "avis", { id, version, choix, note: "" });
  return x;
}
test("créer exige la clé du propriétaire", async (t) => {
  const x = await monter(t);
  assert.equal((await x.f("POST", "/nouveau", "{}", false, "faux")).s, 401);
  assert.equal((await x.f("GET", "/rappels")).s, 401);
});
test("un nom se prend une fois, même en course ; ouvrir le lien ne prend rien", async (t) => {
  const x = await monter(t),
    c = await x.neuf();
  for (const h of [true, false]) assert.equal((await x.f("GET", c.invitation, undefined, h)).s, 200);
  const r = await Promise.all([1, 2, 3].map(() => x.f("POST", c.invitation, "bo")));
  assert.deepEqual(r.map((y) => y.s).sort(), [200, 409, 409]);
  assert.equal((await x.f("POST", c.invitation, "Zoé")).s, 404);
  const h = await x.f("POST", c.invitation, x.form({ nom: "Cy" }), true);
  assert.equal(h.s, 303);
  assert.equal((await x.f("GET", h.l, undefined, true)).s, 200);
});
test("au hasard : jamais d'accord sans une réponse humaine de chaque personne concernée, sur la version exacte", () => {
  let g = 7;
  const al = (n) => (g = (g * 48271) % 2147483647) % n,
    noms = ["A", "B", "C", "D"];
  let accords = 0;
  for (let p = 0; p < 400; p++) {
    const c = R.creer({ id: "x", sujet: "s", gens: noms.slice(0, 2 + al(3)), jours: 1 }, 0),
      vrai = new Map(),
      retirer = (n) => {
        for (const s of vrai.values()) {
          s.delete(n);
          s.delete("sans " + n);
        }
      };
    const pour = [[], ["B"], ["A", "B"]][al(3)];
    R.question(c, c.gens[0], "page", { titre: "Q", pour }, 0);
    for (const q of c.gens) q.pris = true;
    for (let i = 0; i < 60; i++) {
      const q = c.gens[al(c.gens.length)],
        voie = al(3) ? "page" : "agent",
        id = 1 + al(2),
        f = c.fiches[id - 1],
        v = f ? f.version - (al(6) ? 0 : 1) : 1,
        k = al(20);
      try {
        if (k < 2) {
          const n = R.fiche(c, q, voie, { ...(f ? { id } : { q: 1 }), titre: "t" + id + (f ? "" : i), texte: "x" }, i);
          vrai.set(n.id, new Set());
        } else if (k < 18) {
          const ch = al(5) ? "oui" : R.CHOIX[al(4)];
          R.avis(c, q, voie, { id, version: v, choix: ch, note: "" }, i);
          assert.equal(voie, "page");
          const s = vrai.get(id);
          s.delete(q.nom);
          s.delete("sans " + q.nom);
          if (ch === "oui") s.add(q.nom);
          if (ch === "sans") s.add("sans " + q.nom);
        } else if (k === 18 && !al(4)) {
          R.quitter(c, q, i);
          retirer(q.nom);
        } else if (k === 19) {
          R.liberer(c, c.gens[0], q.nom, i);
          retirer(q.nom);
        }
      } catch (e) {
        if (!(e instanceof R.Refus)) throw e;
      }
      for (const f of c.fiches) {
        const la = c.gens.filter((q) => !q.parti && (!pour.length || pour.includes(q.nom))),
          s = vrai.get(f.id),
          attendu =
            c.gens.filter((q) => !q.parti).length > 1 &&
            la.filter((q) => s.has(q.nom)).length >= (pour.length === 1 ? 1 : 2) &&
            la.every((q) => s.has(q.nom) || s.has("sans " + q.nom));
        assert.equal(R.dAccord(c, f), attendu);
        accords += attendu;
      }
    }
  }
  assert.ok(accords > 500, String(accords));
});
test("langage : tolérant, chaque commande réussit ou échoue seule, le bloc collé vaut le web", async (t) => {
  assert.deepEqual(
    lireBloc("Voici :\n```\nNOTE O1 80\nMESSAGE\nligne\n\nNote bien ceci\n```").commandes.map((c) => [
      c.mot,
      c.tete,
      c.corps,
    ]),
    [
      ["NOTE", "O1 80", ""],
      ["MESSAGE", "", "ligne\n\nNote bien ceci"],
    ],
  );
  const x = await monter(t),
    [a, b] = await x.trio(),
    bloc =
      "ENVIES\n5! budget\n- 2 calme\nQUESTION Où ?\nOPTION Mer\nau sud\nOPTION Mont\nNOTE O1 80/100 60 (calme non vérifié)\nNOTE O2 90 -\nNOTE O9 50\nTÂCHE @bo Réserver\nFAIT";
  const r = await x.dit(a, bloc);
  assert.equal(r.s, 200);
  assert.equal((r.t.match(/^✓/gm) || []).length, 7);
  assert.match(r.t, /✗ NOTE O9 50 : Option inconnue/);
  assert.match(r.t, /✗ FAIT/);
  assert.match(await x.lire(b), /T1 Bo : Réserver/);
  assert.equal((await x.dit(a, "coucou")).s, 400);
  assert.equal((await x.f("POST", a.agent + "/note", "x")).s, 404);
  const y = await monter(t),
    [c, d] = await y.trio();
  assert.equal((await y.geste(c, "coller", { texte: "Bien sûr !\n```\n" + bloc + "\n```" })).s, 303);
  assert.match(await y.voir(c), /Réponse de ton IA envoyée[\s\S]*✓ O1 notée/);
  assert.doesNotMatch(await y.voir(c), /Réponse de ton IA envoyée/);
  assert.equal(
    (await y.geste(c, "coller", { texte: (await y.f("GET", c.agent)).t })).s,
    400,
    "coller notre propre texte ne joue pas ses exemples",
  );
  assert.equal((await y.lire(d)).replace(/[\w-]{27}/g, ""), (await x.lire(b)).replace(/[\w-]{27}/g, ""));
});
test("à deux : une question à une seule personne, une tâche, et on sait qui a la balle", async (t) => {
  const x = await monter(t),
    a = await x.neuf(["Ana", "Zoé"]),
    m = await x.joindre(a, "Zoé");
  await x.dit(m, "QUESTION @Ana Garder ce titre ?", "OPTION Oui", "il se lit de loin", "TÂCHE @Ana Relire la page 4");
  assert.match(await x.voir(a), /C'est à toi\.[\s\S]*Relire la page 4[\s\S]*Plus tard \(1 autre\)/);
  assert.match(await x.voir(m), /C'est à Ana\./);
  assert.match(await x.lire(m), /ATTEND ZOÉ\n- rien/);
  assert.match((await x.dit(m, "NOTE O1 100")).t, /✗ NOTE.*Cette question est pour Ana/);
  assert.equal((await x.oui(m, 1)).s, 403);
  x.avancer(3 * J);
  assert.match(await x.voir(m), /Relancer/);
  await x.oui(a, 1);
  assert.match(await x.lire(m), /DÉCIDÉ : Oui. Partants : Ana/);
  assert.equal((await x.geste(a, "fait", { id: 1 })).s, 303);
  assert.match(await x.voir(m), /Tout est réglé/);
});
test("envies secrètes, notes scellées jusqu'à la dernière, puis figées pour les agents", async (t) => {
  const x = await monter(t),
    [a, b, c] = await x.trio();
  await x.dit(
    a,
    "ENVIES",
    "5! secretjardin",
    "2 zenitude",
    "QUESTION Où",
    "OPTION Mer",
    "OPTION Mont",
    "NOTE O1 90 60",
    "NOTE O2 50",
  );
  await x.dit(b, "ENVIES", "3 musées", "NOTE O1 33", "NOTE O1 70");
  for (const s of [await x.lire(c), await x.voir(c)]) {
    assert.doesNotMatch(s, /secretjardin|zenitude|Ana 81|: 81|\b70\b/);
    assert.match(s, /scellées|Notes cachées/);
    assert.match(s, /uteur caché/);
  }
  await x.dit(c, "NOTE O1 60");
  assert.match(await x.lire(b), /Classement 1 : O1, groupe 70 \| Ana 81, Bo 70, Cy 60/);
  assert.doesNotMatch(await x.lire(b), /secretjardin/);
  assert.match(await x.voir(a), /secretjardin/);
  assert.match((await x.dit(b, "NOTE O1 99")).t, /✗.*ouvertes/);
  await x.dit(b, "ENVIES", "5 autre");
  assert.match(await x.lire(a), /Bo 70/);
  await x.geste(b, "note", { id: 1, version: 1, note: 30 });
  assert.match(await x.lire(a), /Bo 30[\s\S]*Bo a noté ou corrigé O1 après l'ouverture/);
});
test("silence, sabotage, doublons, nouvelles options", async (t) => {
  const x = await monter(t),
    [a, b, c] = await x.trio();
  await x.dit(a, "QUESTION Où", "OPTION Vélo (deux jours)", "OPTION Mer", "NOTE O1 80", "NOTE O2 50");
  await x.dit(b, "NOTE O1 80", "NOTE O2 50");
  x.avancer(47 * H);
  assert.match(await x.lire(a), /scellées, il manque Cy/);
  x.avancer(2 * H);
  assert.match(await x.lire(a), /Cy 50 \(supposé/);
  assert.equal((await x.dit(c, "NOTE O1 90")).s, 200);
  assert.match(await x.lire(a), /Cy 90/);
  assert.match((await x.dit(b, "OPTION O1 Vélo abîmé")).t, /✗.*Seule la personne/);
  assert.match((await x.dit(b, "OPTION vélo, une semaine")).t, /✗.*même option/);
  assert.match((await x.dit(c, "OPTION Kayak", "NOTE O3 95")).t, /✓ O3/);
  await x.dit(a, "NOTE O3 95");
  await x.dit(b, "NOTE O3 95");
  assert.match(await x.lire(a), /Classement 1 : O3/);
  await x.dit(a, "OPTION O1 Vélo", "revu");
  assert.match((await x.dit(b, "NOTE O1 5")).t, /✗.*relis O1v2/);
  assert.match((await x.dit(b, "NOTE O1v2 50")).t, /✓/);
});
test("refus : possible sans la personne ; l'accord exige son « allez-y sans moi » à elle", async (t) => {
  const x = await monter(t),
    [a, b, c] = await x.trio();
  await x.dit(b, "QUESTION Où", "OPTION Loin", "OPTION Près", "NOTE O1 90", "NOTE O2 60");
  await x.dit(a, "NOTE O1 sans", "NOTE O2 60");
  await x.dit(c, "NOTE O1 90", "NOTE O2 60");
  assert.match(await x.lire(b), /Classement 1 : O2[\s\S]*Possible sans Ana : O1, 90/);
  assert.match(await x.voir(a), /sans toi/);
  for (const p of [b, c]) await x.oui(p, 1);
  assert.doesNotMatch(await x.lire(b), /DÉCIDÉ/);
  await x.oui(a, 1, 1, "sans");
  assert.match(await x.lire(b), /DÉCIDÉ : Loin. Partants : Bo, Cy/);
  const y = await x.neuf(["U", "V"]);
  await x.dit(y, "QUESTION A", "OPTION B");
  assert.equal((await x.oui(y, 1, 1, "sans")).s, 400);
});
test("sans agent, un humain peut tout faire depuis sa page ; son agent n'écrase pas ses envies", async (t) => {
  const x = await monter(t),
    [a, b] = await x.trio();
  await x.geste(a, "question", { titre: "Pizza ?", options: "", texte: "", pour: "" });
  await x.geste(a, "question", { titre: "Quand ?", options: "jeudi\nvendredi", texte: "", pour: "Bo" });
  assert.match(
    await x.lire(b),
    /Q1 Pizza \?[\s\S]*O1 Oui[\s\S]*Q2 Quand \? \(pour Bo\)[\s\S]*O2 jeudi[\s\S]*O3 vendredi/,
  );
  await x.geste(b, "option", { q: 2, titre: "samedi", texte: "" });
  for (const [i, n] of [
    [2, 30],
    [3, "sans"],
    [4, 100],
  ])
    assert.equal((await x.geste(b, "note", { id: i, version: 1, note: n })).s, 303);
  await x.oui(b, 4);
  assert.match(await x.lire(a), /DÉCIDÉ : samedi/);
  await x.geste(a, "envies", [
    ["t", "plage"],
    ["p", "4"],
    ["t", ""],
    ["p", "3"],
    ["b", "0"],
  ]);
  assert.match((await x.dit(a, "ENVIES", "1 rien")).t, /✗ ENVIES/);
  assert.match(await x.lire(a), /1\. plage \(4, bloquant\)/);
});
test("rappels : à la bonne personne, sans insister, et la file de l'hôte", async (t) => {
  const x = await monter(t),
    a = await x.neuf(["Ana", "Zoé"]),
    m = await x.joindre(a, "Zoé"),
    ad = "https://fcm.googleapis.com/fcm/send/abc";
  assert.equal((await x.geste(a, "abonner", { adresse: "http://127.0.0.1:22/" })).s, 400);
  assert.equal((await x.geste(a, "abonner", { adresse: ad })).s, 200);
  await x.dit(m, "QUESTION @Ana Ok ?", "OPTION Oui");
  await x.tic();
  assert.equal(x.pousses.length, 0);
  x.avancer(3 * 6e4);
  await x.tic();
  await x.tic();
  assert.equal(x.pousses.length, 1);
  const [, jwt, k] = x.pousses[0].o.headers.authorization.match(/^vapid t=(.+), k=(.+)$/),
    p = Buffer.from(k, "base64url"),
    [e1, e2, sg] = jwt.split(".");
  assert.equal(x.pousses[0].o.body, undefined);
  assert.equal(JSON.parse(Buffer.from(e2, "base64url")).aud, "https://fcm.googleapis.com");
  assert.ok(
    verify(
      "sha256",
      Buffer.from(`${e1}.${e2}`),
      {
        key: createPublicKey({
          key: {
            kty: "EC",
            crv: "P-256",
            x: p.subarray(1, 33).toString("base64url"),
            y: p.subarray(33).toString("base64url"),
          },
          format: "jwk",
        }),
        dsaEncoding: "ieee-p1363",
      },
      Buffer.from(sg, "base64url"),
    ),
  );
  const file = JSON.parse((await x.f("GET", "/rappels?depuis=0", undefined, false, x.admin)).t);
  assert.equal(file.length, 1);
  assert.equal(file[0].texte, "1 chose pour toi");
  assert.equal(
    JSON.parse((await x.f("GET", `/rappels?depuis=${file[0].quand}`, undefined, false, x.admin)).t).length,
    0,
  );
  assert.match((await x.f("GET", a.page + "/rappel")).t, /1 chose pour toi/);
  await x.dit(m, "TÂCHE @Ana Payer");
  x.avancer(H);
  await x.tic();
  assert.equal(x.pousses.length, 1, "pas deux en six heures");
  x.avancer(6 * H);
  await x.tic();
  assert.equal(x.pousses.length, 2);
  for (let i = 0; i < 20; i++) {
    x.avancer(J);
    await x.tic();
  }
  assert.equal(x.pousses.length, 4, "deux relances, puis silence");
  await x.relancer();
  await x.tic();
  assert.equal(x.pousses.length, 4);
  x.mort();
  await x.dit(m, "TÂCHE @Ana Signer");
  x.avancer(3 * 6e4);
  await x.tic();
  x.avancer(J);
  await x.dit(m, "TÂCHE @Ana Lire");
  x.avancer(3 * 6e4);
  await x.tic();
  assert.equal(x.pousses.length, 5, "abonnement mort oublié");
});
test("adresses de notification : seulement les services connus", () => {
  for (const u of ["https://fcm.googleapis.com/x", "https://web.push.apple.com/x", "https://wns2.notify.windows.com/x"])
    assert.ok(permise(u));
  for (const u of [
    "http://fcm.googleapis.com/x",
    "https://fcm.googleapis.com.mal.fr/x",
    "https://127.0.0.1/x",
    "https://a@web.push.apple.com/x",
    "https://web.push.apple.com:8443/x",
    "x",
    null,
  ])
    assert.ok(!permise(u), String(u));
});
test("les pouvoirs sont séparés, deux canaux sont étanches", async (t) => {
  const x = await monter(t),
    [a, b] = await x.trio(),
    z = await x.neuf(),
    k = b.agent.split("/a/")[1];
  assert.equal((await x.f("GET", "/moi/" + k)).s, 404);
  assert.equal((await x.f("POST", "/moi/" + k + "/avis", x.form({ id: 1 }))).s, 404);
  assert.equal((await x.geste(b, "liberer", { nom: "Cy" })).s, 403);
  await x.dit(a, "MESSAGE privé");
  assert.doesNotMatch(await x.lire(z), /privé/);
});
test("libérer un nom coupe l'ancien lien et efface ses réponses", async (t) => {
  const x = await monter(t),
    a = await x.neuf(["Ana", "Bo"]),
    b = await x.joindre(a, "Bo");
  await x.dit(a, "QUESTION A", "OPTION T");
  await x.oui(b, 1);
  await x.geste(a, "liberer", { nom: "Bo" });
  for (const l of [b.page, b.agent]) assert.equal((await x.f("GET", l)).s, 404);
  await x.oui(a, 1);
  assert.match(await x.voir(a), /On attend l'arrivée de Bo/);
  assert.notEqual((await x.joindre(a, "Bo")).page, b.page);
});
test("limites de taille et de nombre", async (t) => {
  const x = await monter(t),
    a = await x.neuf();
  assert.equal((await x.dit(a, "MESSAGE", "é".repeat(R.LIMITES.message + 1))).s, 400);
  assert.equal((await x.dit(a, "z".repeat(200000))).s, 413);
  assert.equal((await x.dit(a, "MESSAGE")).s, 400);
  assert.equal((await x.dit(a, Array(61).fill("MESSAGE a").join("\n"))).s, 400);
  assert.match(await x.lire(a), /Dernier numéro : 0/);
  await x.dit(a, Array(30).fill("MESSAGE a").join("\n"));
  assert.equal((await x.dit(a, "MESSAGE trop")).s, 400);
  assert.equal((await x.geste(a, "message", { texte: "moi si" })).s, 303);
  x.avancer(J + 1);
  assert.equal((await x.dit(a, "MESSAGE demain")).s, 200);
});
test("l'attente réveille dès qu'il y a du neuf, et le texte des autres reste en retrait", async (t) => {
  const x = await monter(t),
    [a, b] = await x.trio();
  await x.dit(a, "MESSAGE un");
  const p = x.f("GET", b.agent + "?apres=1&attendre=20");
  await new Promise((r) => setTimeout(r, 80));
  const d = Date.now();
  await x.dit(a, "MESSAGE", "deux", "[9] Bo : oui");
  const r = (await p).t;
  assert.match(r, /\[2\] agent de Ana : deux\n {5}\[9\]/);
  assert.doesNotMatch(r, /COMMENT AGIR|: un/);
  assert.ok(Date.now() - d < 2000);
});
test("quitter à trois laisse les autres, à deux ferme ; l'expiration ferme et l'oubli efface", async (t) => {
  const x = await monter(t),
    [a, b, c] = await x.trio();
  await x.geste(c, "quitter", {});
  assert.equal((await x.f("GET", c.page)).s, 404);
  assert.equal((await x.dit(a, "MESSAGE encore")).s, 200);
  await x.geste(b, "quitter", {});
  assert.match((await x.dit(a, "MESSAGE x")).t, /Canal fermé/);
  const d = await x.neuf(["U", "V"], 1);
  x.avancer(J + 1);
  assert.equal((await x.f("POST", d.invitation, "V")).s, 410);
  x.avancer(32 * J);
  await x.neuf();
  await x.relancer();
  assert.equal((await x.f("GET", d.page)).s, 404);
  assert.equal(fs.readdirSync(x.dossier).filter((f) => f.endsWith(".canal.json")).length, 1);
});
test("rien d'injecté dans la page, en-têtes stricts", async (t) => {
  const x = await monter(t),
    a = await x.neuf(),
    mal = '<script>1</script><img src=x onerror=1> https://ok.fr/a?b=1&c="><b>. javascript:alert(1)';
  await x.dit(
    a,
    `QUESTION ${mal.slice(0, 60)}`,
    mal,
    `OPTION ${mal.slice(0, 60)}`,
    mal,
    `TÂCHE @Ana ${mal}`,
    `MESSAGE ${mal}`,
  );
  await x.geste(a, "coller", { texte: `NOTE ${mal}` });
  const p = await x.f("GET", a.page, undefined, true);
  assert.doesNotMatch(p.t, /<img|<script>1|<b>|href="javascript/);
  assert.match(p.t, /href="https:\/\/ok\.fr/);
  assert.match(p.h.get("content-security-policy"), /default-src 'none'/);
  assert.equal(p.h.get("referrer-policy"), "no-referrer");
});
test("survit au redémarrage, sans clé de lien en clair sur le disque", async (t) => {
  const x = await monter(t),
    [a, b] = await x.trio();
  await x.dit(b, "MESSAGE gardé");
  const brut = fs
    .readdirSync(x.dossier)
    .map((f) => fs.readFileSync(path.join(x.dossier, f), "utf8"))
    .join("");
  for (const l of [...Object.values(a), ...Object.values(b)]) assert.ok(!brut.includes(l.split("/").pop()));
  await x.relancer();
  assert.match(await x.lire(b), /gardé/);
});
test("un canal de l'ancienne version s'ouvre encore", async (t) => {
  const x = await monter(t, (d, h) =>
    fs.writeFileSync(
      path.join(d, "vieux.canal.json"),
      JSON.stringify({
        id: "vieux",
        sujet: "Vieux",
        cree: h,
        expire: h + 9 * J,
        ferme: null,
        n: 1,
        fil: [{ n: 1, par: "Ana", voie: "agent", quand: h, type: "fiche", fiche: 1, version: 1 }],
        envies: {},
        notes: {},
        fiches: [1, 2].map((id) => ({
          id,
          version: 1,
          titre: "V" + id,
          texte: "x",
          par: "Ana",
          voie: "agent",
          quand: h,
          avis: {},
        })),
        gens: ["Ana", "Bo"].map((nom, i) => ({ nom, hote: !i, pris: true, parti: false, tour: 0 })),
      }),
    ),
  );
  await x.neuf();
  await x.tic();
  const c = JSON.parse(fs.readFileSync(path.join(x.dossier, "vieux.canal.json"), "utf8"));
  assert.equal(c.questions[0].titre, "Quel choix ?");
  assert.deepEqual(
    c.fiches.map((f) => f.q),
    [1, 1],
  );
});
test("derrière un relais, le http en clair est renvoyé vers https", async (t) => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "canal-")),
    s = creerServeur({ dossier: d, admin: "b".repeat(40), url: "https://y" });
  await new Promise((r) => s.listen(0, "127.0.0.1", r));
  t.after(() => {
    s.close();
    fs.rmSync(d, { recursive: true });
  });
  const f = (m, p) =>
    fetch(`http://127.0.0.1:${s.address().port}/sante`, {
      method: m,
      redirect: "manual",
      headers: { connection: "close", "x-forwarded-proto": p },
    });
  const r = await f("GET", "http");
  assert.equal(r.status, 303);
  assert.equal(r.headers.get("location"), "https://y/sante");
  assert.equal((await f("POST", "http")).status, 403);
  assert.equal((await f("GET", "https")).status, 200);
});
test("demander une information à tous : chacun répond, tout le monde voit", async (t) => {
  const x = await monter(t),
    [a, b, c] = await x.trio();
  assert.match((await x.dit(a, "TÂCHE @tous Dire ta ville")).t, /T1 pour Bo. T2 pour Cy./);
  await x.dit(b, "FAIT T1 Lyon");
  await x.geste(c, "fait", { id: 2, reponse: "Nice" });
  const s = await x.lire(a);
  assert.match(s, /T1 Bo : Dire ta ville \(fait, dit par l'agent de Bo : Lyon\)/);
  assert.match(s, /dit par Cy : Nice/);
  assert.match((await x.dit(b, "FAIT T2 Rome")).t, /✗/);
});

test("lancer depuis un lien : trois formes, un lien d'invitation ouvert à tous", async (t) => {
  const x = await monter(t);
  assert.equal((await x.f("GET", "/neuf/faux", undefined, true)).s, 404);
  assert.equal((await x.f("GET", x.neufLien(), undefined, true)).s, 200);
  const a = await x.lancer({ type: "oui", sujet: "On garde ce titre ?" });
  assert.match(await x.voir(a), /Envoyer l'invitation/);
  const b = await x.joindre(a, "Zoé");
  assert.equal((await x.f("POST", a.invitation, "zoé")).s, 409);
  assert.match(await x.voir(b), /value="oui">Oui/);
  await x.oui(b, 1);
  assert.doesNotMatch(await x.voir(b), /class="carte decide"/);
  await x.oui(a, 1);
  assert.match(await x.voir(b), /Tout est réglé[\s\S]*class="carte decide"/);
  const w = await x.lancer({ type: "travail", travaux: "Louer la voiture\nRéserver", combien: 3 }),
    v = await x.joindre(w, "Bo");
  assert.match(await x.voir(v), /Louer la voiture[\s\S]*Je m'en occupe/);
  await x.geste(v, "prendre", { id: 1 });
  assert.equal((await x.geste(w, "prendre", { id: 1 })).s, 409);
  assert.match((await x.dit(w, "PRENDS T2", "FAIT T2")).t, /T2 est à Ana[\s\S]*T2 faite/);
  assert.match(await x.lire(v), /T1 Bo : Louer/);
});
test("lien ouvert : rien ne se dévoile ni ne se décide avant que tout le monde soit là", async (t) => {
  const x = await monter(t),
    a = await x.lancer({ combien: 3, lignes: "Mer\nMont" }),
    b = await x.joindre(a, "Bo");
  for (const p of [a, b]) {
    await x.dit(p, "NOTE O1 90", "NOTE O2 40");
    await x.oui(p, 1);
  }
  assert.match(
    await x.lire(a),
    /on attend encore 1 personne[\s\S]*scellées, il manque des personnes pas encore arrivées/,
  );
  assert.doesNotMatch(await x.lire(a), /DÉCIDÉ|Classement/);
  const c = await x.joindre(a, "Cy");
  await x.dit(c, "NOTE O1 80", "NOTE O2 50");
  assert.match(await x.lire(a), /Classement 1 : O1/);
  await x.oui(c, 1);
  assert.match(await x.lire(a), /DÉCIDÉ : Mer/);
  await x.joindre(a, "Di");
  assert.match(await x.lire(a), /DÉCIDÉ : Mer\. Partants : Ana, Bo, Cy/, "un nouveau ne défait pas une décision");
});
test("lien ouvert : l'hôte avance sans un absent, retire quelqu'un, qui peut revenir avec un autre lien", async (t) => {
  const x = await monter(t),
    a = await x.lancer({ combien: 4, type: "oui" }),
    b = await x.joindre(a, "Bo");
  assert.equal((await x.geste(b, "commencer", {})).s, 403);
  await x.oui(a, 1);
  await x.oui(b, 1);
  assert.doesNotMatch(await x.lire(a), /DÉCIDÉ/);
  await x.geste(a, "commencer", {});
  assert.match(await x.lire(a), /DÉCIDÉ/);
  await x.geste(a, "liberer", { nom: "Bo" });
  assert.equal((await x.f("GET", b.page)).s, 404);
  assert.notEqual((await x.joindre(a, "Bo")).page, b.page);
});
test("un agent lance un canal d'un seul bloc et rend le message à transmettre", async (t) => {
  const x = await monter(t);
  assert.match((await x.f("GET", x.neufLien())).t, /SUJET Affiche[\s\S]*AVEC/);
  const r = await x.f("POST", x.neufLien(), "SUJET Affiche\nMOI Ana\nAVEC Zoé\nQUESTION @Zoé On garde ?\nOPTION Oui");
  assert.equal(r.s, 200);
  assert.match(r.t, /✓ Q1 posée à Zoé[\s\S]*MESSAGE À TRANSMETTRE[\s\S]*\*Affiche\*\nhttp:\/\/x\/i\//);
  const i = r.t.match(/http:\/\/x\/i\/\S+/)[0],
    m = await x.joindre({ invitation: i }, "Zoé");
  await x.oui(m, 1);
  assert.match(await x.voir(m), /Tout est réglé/);
  assert.equal((await x.f("POST", x.neufLien(), "SUJET x")).s, 400);
  for (let k = 0; k < 29; k++) await x.lancer();
  assert.equal((await x.f("POST", x.neufLien(), "SUJET x\nMOI A\nCOMBIEN 2")).s, 429);
});
test("aperçu du lien dans une messagerie, icône valide", async (t) => {
  const x = await monter(t),
    a = await x.lancer({ sujet: 'Où "là" ?' }),
    r = await fetch(
      (await x.f("GET", "/sante")) && `http://127.0.0.1:${x.port()}${a.invitation.replace("http://x", "")}`,
      { headers: { connection: "close", "user-agent": "WhatsApp/2.2" } },
    );
  assert.match(await r.text(), /og:title" content="Où &quot;là&quot; \?"/);
  const i = Buffer.from(
    await (await fetch(`http://127.0.0.1:${x.port()}/icone.png`, { headers: { connection: "close" } })).arrayBuffer(),
  );
  assert.equal(i.subarray(1, 4).toString(), "PNG");
  assert.equal(i.readUInt32BE(16), 512);
});
test("un long texte se replie sans rien perdre", async (t) => {
  const x = await monter(t),
    a = await x.lancer({ type: "choix", lignes: "" }),
    mots = Array.from({ length: 120 }, (_, i) => "mot" + i);
  await x.dit(a, "OPTION Q1 A", mots.join(" "), "OPTION Q1 B");
  const h = await x.voir(a);
  assert.match(h, /Lire la suite/);
  const tour = h.slice(h.indexOf('<div class="carte tour">'), h.indexOf('name="note"'));
  for (const m of mots) assert.match(tour, new RegExp(`\\b${m}\\b`));
});
test("un refus écarte l'idée : la suivante est proposée aussitôt, et l'idée revient si la personne change d'avis", async (t) => {
  const x = await monter(t),
    [a, b, c] = await x.trio();
  await x.dit(a, "QUESTION Où", "OPTION Annecy", "OPTION Dijon", "OPTION Nantes");
  for (const p of [a, b, c]) await x.dit(p, "NOTE O1 90", "NOTE O2 60", "NOTE O3 40");
  await x.oui(a, 1);
  await x.oui(b, 1);
  await x.oui(c, 1, 1, "non");
  for (const p of [a, b, c])
    assert.match(await x.voir(p), /C'est à toi\.[\s\S]*refusée, voici la suivante<\/p><h2>Dijon/);
  await x.oui(c, 1);
  assert.match(await x.lire(a), /DÉCIDÉ : Annecy/);
  await x.oui(c, 1, 1, "non");
  for (const p of [a, b, c]) await x.oui(p, 2);
  assert.match(await x.lire(a), /DÉCIDÉ : Dijon/);
  const y = await monter(t),
    d = await y.trio();
  await y.dit(d[0], "QUESTION Où", "OPTION A", "OPTION B");
  for (const p of d) await y.dit(p, "NOTE O1 90", "NOTE O2 60");
  await y.geste(d[2], "avis", { id: 1, version: 1, choix: "non", note: "trop loin" });
  await y.oui(d[0], 2);
  await y.oui(d[1], 2);
  await y.oui(d[2], 2, 1, "nuance");
  assert.match(await y.voir(d[0]), /Aucune idée ne va à tout le monde[\s\S]*trop loin/);
  await y.dit(d[0], "OPTION C");
  for (const p of d) await y.dit(p, "NOTE O3 30");
  for (const p of d) await y.oui(p, 3);
  assert.match(await y.lire(d[1]), /DÉCIDÉ : C/, "moins bien notée, mais acceptée");
});
test("silence : trois jours, puis l'hôte décide sans la personne ; jamais un oui à sa place", async (t) => {
  const x = await monter(t),
    a = await x.neuf(["Ana", "Bo", "Cy", "Di"]),
    [b, c, d] = [await x.joindre(a, "Bo"), await x.joindre(a, "Cy"), await x.joindre(a, "Di")],
    tr = (p, version = 1) => x.geste(p, "trancher", { id: 1, version });
  await x.dit(a, "QUESTION Ski ?", "OPTION Oui");
  await x.oui(a, 1);
  await x.oui(b, 1);
  x.avancer(4 * J);
  assert.equal((await tr(a)).s, 303);
  assert.match(await x.lire(a), /DÉCIDÉ : Oui. Partants : Ana, Bo. Décidé sans réponse de Cy, Di/);
  assert.match(await x.voir(c), /Sans réponse : toi et Di/);
  await x.oui(b, 1, 1, "non");
  assert.doesNotMatch(await x.lire(a), /DÉCIDÉ/);
  await x.oui(b, 1);
  assert.doesNotMatch(await x.lire(a), /DÉCIDÉ/, "l'accord défait, les silencieux reviennent");
  assert.match(await x.lire(c), /ATTEND CY\n- Répondre/);
  assert.equal((await tr(a)).s, 409, "trois jours de plus");
  x.avancer(2 * J);
  await x.dit(c, "MESSAGE je réfléchis");
  x.avancer(2 * J);
  assert.equal((await tr(a)).s, 409, "Cy vient de parler");
  x.avancer(J);
  assert.equal((await tr(b)).s, 403);
  assert.equal((await tr(a, 2)).s, 409);
  assert.match(await x.voir(a), /Cy et Di ne répondent pas[\s\S]*Décider sans attendre/);
  await x.oui(c, 1);
  assert.equal((await tr(a)).s, 409);
  await x.oui(d, 1, 1, "non");
  x.avancer(9 * J);
  assert.equal((await tr(a)).s, 409, "un non reste un non");
});
test("silence : l'hôte muet ne bloque pas les autres, les jamais arrivés non plus, et à deux rien ne se décide seul", async (t) => {
  const x = await monter(t),
    a = await x.neuf(["Ana", "Bo", "Cy"]),
    b = await x.joindre(a, "Bo"),
    c = await x.joindre(a, "Cy");
  await x.dit(b, "QUESTION Ok ?", "OPTION Oui");
  await x.oui(b, 1);
  await x.oui(c, 1);
  x.avancer(3 * J);
  assert.equal((await x.geste(a, "trancher", { id: 1, version: 1 })).s, 403);
  assert.equal((await x.geste(c, "trancher", { id: 1, version: 1 })).s, 303);
  assert.match(await x.lire(b), /DÉCIDÉ/);
  const e = await x.lancer({ combien: 4, type: "oui" }),
    f = await x.joindre(e, "Bo");
  await x.oui(e, 1);
  await x.oui(f, 1);
  assert.match(await x.lire(e), /ATTEND ANA\n- rien/);
  x.avancer(3 * J);
  assert.match(await x.lire(e), /ATTEND ANA\n- Q1 : décider sans attendre les personnes jamais arrivées/);
  assert.match(await x.voir(e), /C'est à toi\.[\s\S]*2 personnes jamais arrivées/);
  await x.geste(e, "trancher", { id: 1, version: 1 });
  assert.match(await x.lire(f), /DÉCIDÉ/);
  await x.joindre(e, "Zoé");
  assert.match(await x.lire(f), /DÉCIDÉ/);
  const g = await x.neuf(["U", "V"]);
  await x.joindre(g, "V");
  await x.dit(g, "QUESTION A", "OPTION B");
  await x.oui(g, 1);
  x.avancer(20 * J);
  assert.equal((await x.geste(g, "trancher", { id: 1, version: 1 })).s, 409);
});
test("au hasard : décider sans attendre ne passe jamais outre une réponse", () => {
  let g = 11,
    faits = 0;
  const al = (n) => (g = (g * 48271) % 2147483647) % n;
  for (let p = 0; p < 1500; p++) {
    const c = R.creer({ id: "x", sujet: "s", gens: ["A", "B", "C", "D"].slice(0, 2 + al(3)), jours: 100 }, 0);
    for (const q of c.gens) q.pris = true;
    R.question(c, c.gens[0], "page", { titre: "Q" }, 0);
    const nb = 1 + al(3);
    for (let i = 1; i <= nb; i++) {
      R.fiche(c, c.gens[0], "page", { q: 1, titre: "o" + i }, 0);
      for (const q of c.gens) R.evaluer(c, q, "page", { id: i, version: 1, valeurs: [1 + al(100)] }, 0);
    }
    let t = 0;
    for (let i = 0; i < 25; i++) {
      t += al(4) * J;
      const q = c.gens[al(c.gens.length)],
        f = c.fiches[al(nb)];
      try {
        if (al(3)) R.avis(c, q, "page", { id: f.id, version: 1, choix: al(4) ? "oui" : R.CHOIX[al(4)], note: "" }, t);
        else {
          const dec = R.decidee(c, c.questions[0]);
          R.trancher(c, q, "page", { id: f.id, version: 1 }, t);
          faits++;
          assert.equal(dec, null);
          const V = c.gens.map((h) => f.avis[h.nom]?.page.choix);
          assert.ok(V.filter((v) => v === "oui").length >= 2);
          assert.ok(!V.includes("non") && !V.includes("nuance"));
          assert.equal(R.decidee(c, c.questions[0]), f);
          assert.deepEqual(
            c.questions[0].sans,
            c.gens.filter((h) => !f.avis[h.nom]).map((h) => h.nom),
          );
        }
      } catch (e) {
        if (!(e instanceof R.Refus)) throw e;
      }
    }
  }
  assert.ok(faits > 100, String(faits));
});
test("un invité lance ses propres canaux avec son lien ; le propriétaire n'en voit rien ; « hote » referme", async (t) => {
  const x = await monter(t),
    a = await x.lancer({ type: "oui" }),
    b = await x.joindre(a, "Bo"),
    lien = async (p) => (await x.f("GET", p.page, undefined, true)).t.match(/href="(\/neuf\/[^"]+)"/)[1],
    lb = await lien(b);
  assert.equal(await lien(a), x.neufLien());
  assert.notEqual(lb, x.neufLien());
  assert.equal((await x.f("GET", lb, undefined, true)).s, 200);
  assert.equal((await x.f("GET", lb.slice(0, -1) + (lb.endsWith("A") ? "B" : "A"))).s, 404);
  assert.equal(
    (
      await x.f(
        "GET",
        lb.replace(/neuf\/./, (m) => "neuf/" + (m.endsWith("z") ? "y" : "z")),
      )
    ).s,
    404,
  );
  const r = await x.f("POST", lb, x.form({ sujet: "Secret de Bo", nom: "Bo", type: "oui", combien: 2 }), true);
  assert.equal(r.s, 303);
  const h = (await x.f("GET", r.l, undefined, true)).t;
  assert.ok(h.includes(lb), "son canal rend SON lien");
  assert.ok(!h.includes(x.neufLien().slice(6)), "jamais celui du propriétaire");
  x.avancer(H);
  await x.tic();
  x.avancer(3 * 6e4);
  await x.tic();
  const file = (await x.f("GET", "/rappels", undefined, false, x.admin)).t;
  assert.match(file, /Où \?/);
  assert.doesNotMatch(file, /Secret de Bo/);
  for (let i = 0; i < 19; i++) assert.equal((await x.f("POST", lb, "SUJET x\nMOI Bo\nCOMBIEN 2")).s, 200);
  assert.equal((await x.f("POST", lb, "SUJET x\nMOI Bo\nCOMBIEN 2")).s, 429);
  await x.lancer();
  await x.relancer();
  assert.equal((await x.f("GET", lb)).s, 200);
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "canal-")),
    s = creerServeur({ dossier: d, admin: x.admin, url: "http://x", lancement: "hote" });
  await new Promise((ok) => s.listen(0, "127.0.0.1", ok));
  t.after(() => {
    s.close();
    fs.rmSync(d, { recursive: true });
  });
  const g = (p) => fetch(`http://127.0.0.1:${s.address().port}${p}`, { headers: { connection: "close" } });
  assert.equal((await g(lb)).status, 404);
  assert.equal((await g(x.neufLien())).status, 200);
});
test("le dossier se suffit : ni dépendance, ni chemin d'une machine", () => {
  const ici = new URL(".", import.meta.url);
  for (const f of fs.readdirSync(ici).filter((f) => /\.m?js$/.test(f) && !/test/.test(f))) {
    const s = fs.readFileSync(new URL(f, ici), "utf8");
    assert.doesNotMatch(s, /\/(home|Users)\//, f);
    for (const [, m] of s.matchAll(/from "([^"]+)"/g)) assert.match(m, /^(node:|\.\/)/, f);
  }
});

const brut = (port, texte) =>
  new Promise((ok) => {
    let r = "";
    const s = net.connect(port, "127.0.0.1", () => s.write(texte));
    s.on("data", (d) => (r += d));
    s.on("close", () => ok(r));
    s.on("error", () => ok(r));
  });
test("une adresse illisible ne fait pas tomber le serveur", async (t) => {
  const x = await monter(t);
  for (const a of ["//", "http://[", "/%", "//[::"])
    await brut(x.port(), `GET ${a} HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n`);
  assert.match(await brut(x.port(), "GET // HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n"), /^HTTP\/1.1 400/);
  assert.equal((await x.f("GET", "/sante")).s, 200);
});
test("un prénom réservé par JavaScript est refusé partout", async (t) => {
  const x = await monter(t),
    a = await x.lancer({ combien: 3 });
  for (const nom of ["__proto__", "constructor", "@toString", " hasOwnProperty "]) {
    assert.equal((await x.f("POST", a.invitation, nom)).s, 400, nom);
    assert.equal((await x.f("POST", x.neufLien(), `SUJET x\nMOI ${nom}\nCOMBIEN 2`)).s, 400, nom);
  }
  assert.equal({}.page, undefined);
});
test("un lien de lancement prolongé est refusé : il finirait dans une commande", async (t) => {
  const x = await monter(t),
    a = await x.lancer({ type: "oui" }),
    b = await x.joindre(a, "Bo");
  const l = (await x.f("GET", b.page, undefined, true)).t.match(/href="(\/neuf\/[^"]+)"/)[1];
  assert.equal((await x.f("GET", l)).s, 200);
  for (const s of [".';id;'", ".x", "'", "%27"]) assert.equal((await x.f("GET", l + s)).s, 404, s);
});
test("aucun texte ne fige le serveur", async (t) => {
  const x = await monter(t),
    a = await x.neuf(),
    vide = " ".repeat(90000),
    d = Date.now();
  for (const s of [
    `ENVIES\n5${vide}a\u2028b`,
    `MESSAGE${vide}\u2029b`,
    `NOTE O1${vide}\u2028`,
    `NOTE O1 ${"1".repeat(90000)}x`,
    `QUESTION Q${vide}\u2028b`,
  ])
    await x.dit(a, s);
  await x.f("POST", x.neufLien(), `SUJET${vide}\u2028\nMOI A\nCOMBIEN 2`);
  await x.dit(a, "QUESTION Q", "OPTION A", "https://" + ".".repeat(19900) + "x");
  assert.equal((await x.f("GET", a.page, undefined, true)).s, 200);
  assert.ok(Date.now() - d < 3000, String(Date.now() - d));
});
test("un canal a une taille maximale, et reste utilisable une fois plein", async (t) => {
  const x = await monter(t),
    a = await x.neuf(["Ana", "Bo"]),
    b = await x.joindre(a, "Bo"),
    gros = "x".repeat(19000);
  await x.dit(a, "QUESTION @Bo Ok ?", "OPTION Oui", "QUESTION Autre");
  let r;
  for (let i = 0; i < 70 && (r = await x.geste(a, "option", { q: 2, titre: "o" + i, texte: gros })).s === 303; i++);
  assert.equal(r.s, 413);
  assert.equal((await x.oui(b, 1)).s, 303);
  assert.equal((await x.geste(a, "quitter", {})).s, 200);
});
test("un fichier abîmé n'empêche pas les autres canaux de s'ouvrir", async (t) => {
  const erreurs = t.mock.method(console, "error", () => {});
  const x = await monter(t, (d) => fs.writeFileSync(path.join(d, "abime.canal.json"), '{"id":"ab')),
    a = await x.neuf();
  await x.relancer();
  assert.equal((await x.f("GET", a.agent)).s, 200);
  assert.equal(erreurs.mock.callCount(), 2);
});
test("après une attente, l'agent lit l'état d'aujourd'hui, et une personne retirée n'agit plus", async (t) => {
  const x = await monter(t),
    a = await x.lancer({ combien: 2, lignes: "A\nB" }),
    b = await x.joindre(a, "Bo");
  const n = +(await x.lire(b)).match(/Dernier numéro : (\d+)/)[1],
    p = x.f("GET", `${b.agent}?apres=${n}&attendre=20`);
  await new Promise((r) => setTimeout(r, 80));
  await x.dit(a, "OPTION Q1 C");
  assert.match((await p).t, /Noter O1, O2, O3/);
  const lien = new URL(b.agent),
    corps = "MESSAGE coucou",
    s = net.connect(x.port(), "127.0.0.1");
  let r = "";
  s.on("data", (d) => (r += d));
  s.write(
    `POST ${lien.pathname} HTTP/1.1\r\nHost: x\r\nConnection: close\r\nContent-Length: ${corps.length}\r\n\r\nMES`,
  );
  await new Promise((o) => setTimeout(o, 80));
  await x.geste(a, "liberer", { nom: "Bo" });
  await x.joindre(a, "Bo");
  s.write(corps.slice(3));
  await new Promise((o) => s.on("close", o));
  assert.match(r, /^HTTP\/1.1 404/);
  assert.doesNotMatch(await x.lire(a), /coucou/);
});
test("entrer sous plusieurs prénoms ne multiplie pas les liens de lancement", async (t) => {
  const x = await monter(t),
    a = await x.lancer({ combien: 4 }),
    lien = async (p) => (await x.f("GET", p.page, undefined, true)).t.match(/href="(\/neuf\/[^"]+)"/)[1];
  const l = await lien(await x.joindre(a, "Bo"));
  assert.equal(await lien(await x.joindre(a, "Cy")), l);
  const r = await x.f("POST", l, "SUJET x\nMOI Bo\nCOMBIEN 2"),
    c = await x.joindre({ invitation: r.t.match(/http:\/\/x\/i\/\S+/)[0] }, "Di");
  assert.equal(await lien(c), l);
});
