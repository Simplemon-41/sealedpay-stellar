import { randomScalar, auditorPublicKey, pointToBytes } from "stellar-confidential-token-sdk";
import { writeFileSync } from "node:fs";
const k = randomScalar();
writeFileSync("auditor-secret.json", JSON.stringify({ k: k.toString() }), { mode: 0o600 });
console.log(Buffer.from(pointToBytes(auditorPublicKey(k))).toString("hex"));
