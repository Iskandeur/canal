import test from "node:test";
import assert from "node:assert/strict";
import { classer, bonheur, nash } from "./calcul.mjs";
let g = 11;
const al = () => (g = (g * 48271) % 2147483647) / 2147483647,
  ent = (n) => Math.floor(al() * n);
// us[option][personne] ; négatif = pire que son plan B, donc « sans moi »
const jeu = (us) => {
  const gens = us[0].map((_, i) => "p" + i);
  return {
    gens,
    options: us.map((_, i) => ({ id: i + 1 })),
    notes: Object.fromEntries(
      gens.map((n, k) => [
        n,
        Object.fromEntries(
          us.map((u, i) => [i + 1, u[k] === null ? null : { u: Math.max(0, u[k]), sansMoi: u[k] < 0 }]),
        ),
      ]),
    ),
  };
};
const tirage = () => {
  const n = 2 + ent(4),
    m = 3 + ent(6);
  return Array.from({ length: m }, () => {
    const q = al() * 50 - 10;
    return Array.from({ length: n }, () => Math.max(-40, Math.min(100, Math.round(q + al() * 90 - 25))));
  });
};
const ids = (L) => L.map((o) => o.id);
test("moyenne pondérée des envies ; bloquant sous 50 = sans moi", () => {
  const E = [{ poids: 5, bloquant: true }, { poids: 1 }];
  assert.deepEqual(bonheur(E, [80, 20]), { u: 70, sansMoi: false });
  assert.equal(bonheur(E, [49, 100]).sansMoi, true);
  assert.equal(bonheur([{ poids: 1 }], [0]).sansMoi, true);
});
test("un choix équilibré bat un choix qui sacrifie quelqu'un, même à moyenne plus haute", () => {
  assert.equal(
    classer(
      jeu([
        [100, 100, 5],
        [68, 68, 68],
      ]),
    ).jouables[0].id,
    2,
  );
});
test("refuser n'empêche pas les autres ; à deux, il ne reste rien", () => {
  const r = classer(
    jeu([
      [-1, 90, 90],
      [60, 50, 50],
    ]),
  );
  assert.deepEqual(ids(r.jouables), [2]);
  assert.deepEqual(
    r.sans.map((o) => [o.id, o.absents, o.devant]),
    [[1, ["p0"], true]],
  );
  assert.deepEqual(
    ids(
      classer(
        jeu([
          [-1, 90],
          [60, 50],
        ]),
      ).impossibles,
    ),
    [1],
  );
  assert.equal(
    classer(
      jeu([
        [-1, 52, 52],
        [60, 50, 50],
      ]),
    ).sans[0].devant,
    false,
  );
});
test("se taire compte comme neutre et ne bloque rien", () => {
  const r = classer(
    jeu([
      [null, 80, 80],
      [null, 60, 60],
    ]),
  );
  assert.deepEqual(ids(r.jouables), [1, 2]);
  assert.equal(r.jouables[0].us[0], 50);
  assert.deepEqual(r.jouables[0].muets, ["p0"]);
});
test("au hasard : vrai maximum, une option de plus ne fait jamais baisser le groupe, les doublons ne changent rien", () => {
  for (let i = 0; i < 3000; i++) {
    const us = tirage(),
      r = classer(jeu(us), 0),
      pleins = us.filter((u) => u.every((x) => x >= 0));
    if (!pleins.length) {
      assert.equal(r.jouables.length, 0);
      continue;
    }
    assert.ok(Math.abs(r.jouables[0].score - Math.max(...pleins.map(nash))) < 1e-9);
    assert.ok(r.jouables.every((o) => us[o.id - 1].every((x) => x >= 0)));
    const plus = classer(jeu([...us, us[0].map(() => ent(101))]), 0);
    assert.ok(plus.jouables[0].score >= r.jouables[0].score - 1e-9);
    assert.equal(classer(jeu([...us, us[ent(us.length)]]), 0).jouables[0].id, r.jouables[0].id);
  }
});
test("solidité : net quand l'écart est grand, incertain quand il est mince, et toujours pareil", () => {
  assert.equal(
    classer(
      jeu([
        [90, 90],
        [40, 40],
      ]),
    ).part,
    1,
  );
  const f = classer(
    jeu([
      [70, 70],
      [70, 69],
    ]),
  ).part;
  assert.ok(f > 0.3 && f < 0.75, String(f));
  assert.equal(
    classer(
      jeu([
        [70, 70],
        [70, 69],
      ]),
    ).part,
    f,
  );
});
test("mesure : un menteur à l'aveugle gagne peu, et le faux refus lui coûte cher", (t) => {
  const N = 4000,
    jeux = Array.from({ length: N }, tirage),
    haut = (J) => Math.max(...J.map((l) => l[0]));
  const issue = (J, dit) => {
    const r = classer(jeu(dit ? J.map((l, o) => [dit(l[0], J), ...l.slice(1)]) : J), 0),
      d = r.sans.find((o) => o.devant),
      o = d || r.jouables[0];
    return !o || o.absents.includes("p0") ? 0 : J[o.id - 1][0];
  };
  const M = {
    "faux refus": (x, J) => (x === haut(J) && x >= 0 ? 100 : -1),
    "écrase les autres": (x, J) => (x < 0 ? -1 : x === haut(J) ? 100 : 1),
    gonfle: (x) => (x < 0 ? -1 : Math.min(100, x * 1.5)),
    exagère: (x, J) => (x < 0 ? -1 : 100 * (x / Math.max(1, haut(J))) ** 3),
  };
  const base = jeux.map((J) => issue(J)),
    G = {};
  for (const [k, f] of Object.entries(M)) {
    const d = jeux.map((J, i) => issue(J, f) - base[i]);
    G[k] = {
      gain: +(d.reduce((a, b) => a + b, 0) / N).toFixed(1),
      gagne: Math.round((100 * d.filter((x) => x > 0).length) / N),
      perd: Math.round((100 * d.filter((x) => x < 0).length) / N),
    };
  }
  const trois = jeux.filter((J) => J[0].length > 2),
    deux = jeux.filter((J) => J[0].length === 2),
    moy = (L, f) => +(L.reduce((s, J) => s + issue(J, f) - issue(J), 0) / L.length).toFixed(1);
  t.diagnostic(JSON.stringify(G));
  t.diagnostic(
    `honnête ${(base.reduce((a, b) => a + b, 0) / N).toFixed(1)} ; faux refus : à 3 ou plus ${moy(trois, M["faux refus"])}, à 2 ${moy(deux, M["faux refus"])}`,
  );
  assert.ok(G["faux refus"].gain < -5);
  for (const x of Object.values(G)) assert.ok(x.gain < 6);
});
