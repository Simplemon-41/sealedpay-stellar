# AGENTS.md — SealedPay Stellar (frontend + agent API)

Instructions for AI agents working in this directory. Human overview: `README.md`.
Machine manifest: `api/agent.json`. LLM brief: `llms.txt`.

## Run / verify

```sh
python3 -m http.server 8000   # then http://localhost:8000
```

Static site only: `index.html`, `style.css`, `app.js`. No build step, no
dependencies, no trackers/analytics/cookies, no external fonts or CDN assets.
Keep it that way unless a human explicitly approves otherwise.

## Source of truth

- `config.json` holds network + contract IDs. Empty string = not deployed yet.
  **Never invent a contract ID, tx hash, or "live" claim.** When IDs land, edit
  only `config.json`; the UI and Status section update themselves.
- `api/agent.json` and `.well-known/agent.json` must stay identical — edit one,
  copy to the other, validate both with `python3 -m json.tool`.

## Honesty rules (non-negotiable)

- The payroll panel is a **local demo**: simulated sealing, SHA-256 placeholder
  commitments, no funds move. Keep its "LOCAL DEMO" labelling visible.
- Wallet connect must only report "connected" when the Freighter/Varial
  extension itself returns an address. No detected wallet → say so.
- Agent actions are manifest-described until the backend exists; x402 is a
  stretch goal. Update `status` in the manifest when reality changes, not before.
- State SDK limits plainly: OZ Confidential Token contracts audited (v0.8),
  client SDK demo-grade, browser proving can be heavy.

## Privacy / safety rules

- Never request, handle, log, or transmit secret keys or seed phrases — in UI,
  code, docs, or API schemas. Signing belongs to the user's wallet or a scoped
  smart account.
- No API action may return individual salaries. Auditor surface = totals only.
- Demo roster addresses are fake `GDEMO…` strings; keep them obviously fake.
- Escape all user-entered text before inserting into the DOM (see `esc()` in
  `app.js`).

## Scope

- This folder is frontend + agent API manifest only. Do not modify sibling
  `oz/` or `contracts/` directories from here.
- Payroll guardrails for agent execution (caps, roster allowlist, human
  approval above threshold) live in `api/agent.json` — enforce them in any
  backend you add; do not weaken them in docs to make a demo easier.
