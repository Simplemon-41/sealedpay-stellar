# SealedPay Stellar — Confidential Payroll on Stellar

Payroll where salaries stay sealed: an employer pays stablecoin salaries through an
OpenZeppelin **Confidential Token** wrapper (SEP-41 / ERC-7984 interface) on Stellar.
Balances and amounts are Pedersen commitments with UltraHonk proofs verified on
Soroban. Each employee decrypts only their own salary; a designated **auditor key
decrypts only the run total**. AI agents can prepare and execute runs through a
documented API with spending guardrails.

Built during **Stellar Hacks: Full Orbit** (deadline 30 Dec 2026, 03:00 WIB).

## Run it (one command)

```sh
python3 -m http.server 8000
```

Then open <http://localhost:8000>. No build step, no dependencies, no trackers,
no cookies. (Any static file server works; `config.json` is fetched over HTTP,
so opening `index.html` via `file://` shows the demo but not deployment status.)

## What you get

- **Employer / Employee / Auditor views** of one payroll run — switch tabs to see
  exactly what each party can and cannot read.
- **Clearly labelled local demo**: the panel simulates sealing in your browser
  (SHA-256 placeholder commitments), moves no funds, and sends nothing anywhere.
- **Wallet connect** for Freighter/Varial when the extension is detected; if it
  isn't, the page says so plainly instead of faking a connection.
- **Agent API manifest** at [`api/agent.json`](api/agent.json) (mirrored at
  `.well-known/agent.json`) plus [`llms.txt`](llms.txt) for LLM agents:
  `payroll.quote`, `payroll.create_run`, `payroll.execute`,
  `payroll.audit_total`, `payroll.status`, with caps, roster allowlist, and
  human-approval guardrails. Individual salaries are never returned by any action.

## Honest status

- **Testnet contract suite: deploying.** Contract IDs go into
  [`config.json`](config.json) — the single source of truth the UI reads at load.
  Empty string = not deployed yet, and the Status section says exactly that.
  To wire a deployment: paste the IDs into `config.json` `contracts`, done —
  explorer links appear automatically.
- **Agent backend: manifest only for now.** The actions describe the intended
  interface; per-call x402 payment is a stretch goal after core payroll works.
  Nothing here claims to be live that isn't.
- **SDK maturity:** OpenZeppelin's Confidential Token contracts are audited
  (v0.8); the client SDK is still demo-grade and browser proving can be heavy.
- Hackathon build on testnet. No mainnet funds, no production payroll claim.

## Privacy model

| | Public | Employee (own key) | Auditor key |
|---|---|---|---|
| Who was paid, when | ✅ | ✅ | ✅ |
| Individual salary | 🔒 commitment | ✅ own only | 🔒 |
| Run total | 🔒 | 🔒 | ✅ |

Confidential, not anonymous — payroll needs a public recipient list for audit;
it does not need public payslips.

## Files

```
index.html            static site (hero, demo, how it works, agent API, status)
style.css             styling, no external fonts or assets
app.js                demo logic, wallet detection, config/status loading
config.json           network + contract IDs (edit this at deploy time)
api/agent.json        agent capability manifest
.well-known/agent.json  same manifest at the well-known location
llms.txt              plain-text brief for LLM agents
AGENTS.md             instructions for AI agents working in this repo
```

Contracts live outside this folder and are deployed separately; this frontend
only reads their IDs from `config.json`.
