// Regenerates contract/token.vectors.json: run `npm run vectors` and commit the result.
// The signing key is generated here and thrown away; only the public key set and the signed tokens are written.
import { generateKeyPair, exportJWK, SignJWT } from "jose";
import { writeFileSync } from "node:fs";

const NOW = Math.floor(Date.UTC(2026, 11, 10) / 1000);
const issuer = "https://practice-example-00.clerk.accounts.dev";
const allowedOrigins = ["http://localhost:3192", "http://localhost:3193", "http://localhost:3194"];

const { publicKey, privateKey } = await generateKeyPair("RS256", { modulusLength: 2048, extractable: true });
const other = await generateKeyPair("RS256", { modulusLength: 2048, extractable: true });
const jwk = { ...(await exportJWK(publicKey)), kid: "ins_test_key", alg: "RS256", use: "sig" };

const claims = (over = {}) => ({
  sub: "user_2abc",
  sid: "sess_2abc",
  azp: "http://localhost:3192",
  iss: issuer,
  iat: NOW - 10,
  nbf: NOW - 10,
  exp: NOW + 50,
  v: 2,
  ...over,
});
const sign = (payload, { alg = "RS256", key = privateKey, kid = "ins_test_key" } = {}) =>
  new SignJWT(payload).setProtectedHeader({ alg, kid, typ: "JWT" }).sign(key);

const ok = (token, name, sub = "user_2abc") => ({ name, token, expect: { ok: true, sub } });
const bad = (token, name, code) => ({ name, token, expect: { ok: false, code } });

const valid = await sign(claims());
const [h, p, s] = valid.split(".");
const forgedPayload = Buffer.from(JSON.stringify(claims({ sub: "user_someone_else" }))).toString("base64url");

const cases = [
  ok(valid, "a valid token"),
  ok(await sign(claims({ azp: "http://localhost:3194" })), "a valid token for another allowed origin"),
  ok(await sign(claims({ azp: undefined })), "a valid token without azp"),
  ok(await sign(claims({ exp: NOW - 3 })), "a token that expired 3 seconds ago is inside the 5 second skew"),
  bad(await sign(claims({ exp: NOW - 100 })), "an expired token", "expired"),
  bad(await sign(claims({ exp: undefined })), "a token without an expiry", "malformed"),
  bad(await sign(claims({ nbf: NOW + 100 })), "a token that is not valid yet", "not-yet-valid"),
  bad(await sign(claims({ iss: "https://other-instance.clerk.accounts.dev" })), "a token from another instance", "issuer"),
  bad(await sign(claims({ azp: "https://evil.example" })), "a token whose azp is not an allowed origin", "azp"),
  bad(await sign(claims({ sts: "pending" })), "a session that is still pending", "pending"),
  bad(
    await sign(claims(), { alg: "HS256", key: new TextEncoder().encode("a-shared-secret-of-at-least-32-bytes!!") }),
    "a token signed with HS256",
    "algorithm",
  ),
  bad(await sign(claims(), { key: other.privateKey }), "a token signed by another key under the same key id", "signature"),
  bad(await sign(claims(), { kid: "some_other_key" }), "a token naming a key id the key set does not hold", "signature"),
  bad(`${h}.${forgedPayload}.${s}`, "a token whose payload was changed after signing", "signature"),
  bad(await sign(claims({ sub: undefined })), "a token without a subject", "malformed"),
  bad("not-a-token", "a string that is not a token", "malformed"),
  bad("", "an empty string", "malformed"),
];

writeFileSync(
  new URL("./token.vectors.json", import.meta.url),
  JSON.stringify({ version: 1, now: NOW, issuer, allowedOrigins, jwks: { keys: [jwk] }, cases }, null, 2) + "\n",
);
console.log(`wrote ${cases.length} cases`);
