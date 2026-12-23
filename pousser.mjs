// Notifications du navigateur (Web Push, VAPID), sans contenu : le téléphone demande ensuite au canal ce qui attend. Aucune dépendance.
import fs from "node:fs";
import path from "node:path";
import { generateKeyPairSync, createPrivateKey, sign } from "node:crypto";
const PERMIS = [
  /^fcm\.googleapis\.com$/,
  /^updates\.push\.services\.mozilla\.com$/,
  /\.push\.services\.mozilla\.com$/,
  /\.notify\.windows\.com$/,
  /\.push\.apple\.com$/,
]; // le serveur n'appelle jamais une autre adresse
export const permise = (s) => {
  try {
    const u = new URL(s);
    return (
      u.protocol === "https:" && !u.port && !u.username && s.length < 1000 && PERMIS.some((r) => r.test(u.hostname))
    );
  } catch {
    return false;
  }
};
export function pousseur(dossier, contact, appeler = fetch) {
  const f = path.join(dossier, "vapid.json");
  if (!fs.existsSync(f))
    fs.writeFileSync(
      f,
      JSON.stringify(generateKeyPairSync("ec", { namedCurve: "P-256" }).privateKey.export({ format: "jwk" })),
      { mode: 0o600 },
    );
  const jwk = JSON.parse(fs.readFileSync(f, "utf8")),
    cle = createPrivateKey({ key: jwk, format: "jwk" }),
    publique = Buffer.concat([
      Buffer.from([4]),
      Buffer.from(jwk.x, "base64url"),
      Buffer.from(jwk.y, "base64url"),
    ]).toString("base64url"),
    b = (x) => Buffer.from(JSON.stringify(x)).toString("base64url");
  // rend false si l'abonnement est mort
  const envoyer = async (adresse) => {
    if (!permise(adresse)) return false;
    const corps = `${b({ typ: "JWT", alg: "ES256" })}.${b({ aud: new URL(adresse).origin, exp: Math.floor(Date.now() / 1000) + 43200, sub: contact })}`,
      r = await appeler(adresse, {
        method: "POST",
        redirect: "error",
        signal: AbortSignal.timeout(10_000),
        headers: {
          ttl: "86400",
          urgency: "normal",
          "content-length": "0",
          authorization: `vapid t=${corps}.${sign("sha256", Buffer.from(corps), { key: cle, dsaEncoding: "ieee-p1363" }).toString("base64url")}, k=${publique}`,
        },
      });
    return ![404, 410].includes(r.status);
  };
  return { publique, envoyer };
}
