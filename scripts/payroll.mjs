// SealedPay Stellar — confidential payroll proof on testnet.
// Employer registers, deposits underlying, merges, pays 3 employees
// confidentially; auditor decrypts amounts from events and checks the total.
// Secrets come from env (CI-generated testnet keys only). Never mainnet.
import { Keypair } from "@stellar/stellar-sdk";
import {
  ChainClient, keypairSigner, CircuitProver, StateEngine, deriveSk, deriveKeys,
  buildRegisterWitness, buildTransferWitness, buildWithdrawWitness,
  submitRegister, submitDeposit, submitMerge, submitTransfer, submitWithdraw,
  fetchEvents, auditTransfer,
} from "stellar-confidential-token-sdk";
import { loadCircuit } from "stellar-confidential-token-sdk/proving/artifacts";
import { JsonFileStore } from "stellar-confidential-token-sdk/state/json-store";
import { randomBytes } from "node:crypto";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";

const PASSPHRASE = "Test SDF Network ; September 2015";
const dep = JSON.parse(readFileSync("deployment.json", "utf8"));
const TOKEN = dep.contracts.token, VERIFIER = dep.contracts.verifier, AUDITOR = dep.contracts.auditor;
const client = new ChainClient({
  rpcUrl: process.env.STELLAR_RPC_URL || "https://soroban-testnet.stellar.org",
  networkPassphrase: PASSPHRASE,
  contracts: { token: TOKEN, verifier: VERIFIER, auditor: AUDITOR },
});
const fromLedger = dep.fromLedger;
mkdirSync("state", { recursive: true });

function holder(name, secret) {
  const kp = Keypair.fromSecret(secret);
  const root = randomBytes(32);
  const d = deriveSk(root, TOKEN, kp.publicKey());
  const keys = deriveKeys(d.sk, d.addrF);
  const engine = new StateEngine({
    client, store: new JsonFileStore(`state/${name}.json`), keys,
    address: kp.publicKey(), fromLedger,
  });
  return { name, address: kp.publicKey(), signer: keypairSigner(kp.secret(), PASSPHRASE), keys, engine };
}

const provers = {
  register: new CircuitProver(loadCircuit("register")),
  transfer: new CircuitProver(loadCircuit("transfer")),
  withdraw: new CircuitProver(loadCircuit("withdraw")),
};

async function register(h) {
  const rw = buildRegisterWitness(h.keys, h.address);
  const { proof } = await provers.register.prove(rw.inputs);
  await submitRegister(client, h.signer, h.address, 0, rw, proof);
  console.log("registered", h.name, h.address);
}

async function transfer(from, toAddress, amount) {
  await from.engine.sync();
  const { v, r } = await from.engine.spendableForProof();
  const [sender, recipient] = await Promise.all([
    client.confidentialBalance(from.address),
    client.confidentialBalance(toAddress),
  ]);
  const tw = buildTransferWitness({
    keys: from.keys, v, r, amount,
    pvkB: recipient.viewingPublicKey,
    kAudR: await client.auditorKey(recipient.auditorId),
    kAudS: await client.auditorKey(sender.auditorId),
  });
  const { proof } = await provers.transfer.prove(tw.inputs);
  await submitTransfer(client, from.signer, from.address, toAddress, tw, proof);
}

const employer = holder("employer", process.env.EMPLOYER_SECRET);
const employees = [
  holder("alice", process.env.ALICE_SECRET),
  holder("bob", process.env.BOB_SECRET),
  holder("carol", process.env.CAROL_SECRET),
];
// salaries in underlying units (7 decimals): 2500, 3500, 4000
const salaries = [2500n, 3500n, 4000n].map((x) => x * 10_000_000n);
const total = salaries.reduce((a, b) => a + b, 0n);

for (const h of [employer, ...employees]) await register(h);
await submitDeposit(client, employer.signer, employer.address, employer.address, total);
await submitMerge(client, employer.signer, employer.address);
console.log("employer funded confidential balance, total", total.toString());

for (let i = 0; i < employees.length; i++) {
  await transfer(employer, employees[i].address, salaries[i]);
  console.log("paid", employees[i].name, "(amount hidden onchain)");
}

// employee merges + withdraws part, proving claim path
const bob = employees[1];
await bob.engine.sync();
await submitMerge(client, bob.signer, bob.address);
const s = await bob.engine.sync();
const acct = await client.confidentialBalance(bob.address);
const ww = buildWithdrawWitness({
  keys: bob.keys, v: s.spendable.v, r: s.spendable.r, amount: 500n * 10_000_000n,
  kAudS: await client.auditorKey(acct.auditorId),
});
const { proof } = await provers.withdraw.prove(ww.inputs);
await submitWithdraw(client, bob.signer, bob.address, bob.address, 500n * 10_000_000n, ww, proof);
console.log("bob withdrew 500 underlying");

// auditor decrypts transfer amounts from events, verifies total
const { k } = JSON.parse(readFileSync("auditor-secret.json", "utf8"));
const { events } = await fetchEvents(client, { startLedger: fromLedger });
let audited = 0n, count = 0;
for (const ev of events.filter((e) => e.type === "transfer")) {
  const { amount, channelsAgree } = auditTransfer(BigInt(k), ev);
  if (!channelsAgree) throw new Error("auditor channels disagree");
  audited += BigInt(amount); count++;
}
console.log("auditor transfers", count, "audited total", audited.toString(), "expected", total.toString());
if (audited !== total) throw new Error("auditor total mismatch");

writeFileSync("payroll-proof.json", JSON.stringify({
  network: "testnet", contracts: dep.contracts, asset: dep.asset,
  employer: employer.address, employees: employees.map((e) => e.address),
  salariesHiddenOnchain: true, auditorTotal: audited.toString(),
  auditorTransfers: count, fromLedger,
}, null, 2));
console.log("PAYROLL_PROOF_OK");
