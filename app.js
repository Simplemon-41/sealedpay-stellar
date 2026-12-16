"use strict";
/* SealedPay Stellar — static frontend.
   The payroll panel is a LOCAL DEMO: state lives in this tab, commitments are
   SHA-256 placeholders, no funds move and nothing is sent anywhere.
   Real contract IDs come from config.json once the testnet suite is deployed. */

const $ = (sel) => document.querySelector(sel);
const fmt = (n) => n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const shortAddr = (a) => (a.length > 14 ? a.slice(0, 6) + "…" + a.slice(-4) : a);

const DEFAULT_ROSTER = [
  { name: "Alya — Engineer", address: "GDEMOALYA7XK2QWERTYUIOPASDFGHJKLZXCVBNM1234567890ABC", salary: 3200 },
  { name: "Bima — Designer", address: "GDEMOBIMA7XK2QWERTYUIOPASDFGHJKLZXCVBNM1234567890DEF", salary: 2600 },
  { name: "Citra — Ops", address: "GDEMOCITRA7XK2QWERTYUIOPASDFGHJKLZXCVBNM123456789GHI", salary: 2100 },
];

let roster = structuredClone(DEFAULT_ROSTER);
let sealedRun = null; // { commitments: Map<address,string>, total, count }

async function sha256Hex(text) {
  if (crypto?.subtle) {
    const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
    return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
  }
  let h = 0; // fallback for non-secure contexts, still only a placeholder
  for (const ch of text) h = ((h << 5) - h + ch.charCodeAt(0)) | 0;
  return "demo" + Math.abs(h).toString(16).padStart(12, "0");
}

/* ---------- Employer view ---------- */
function renderRoster() {
  const tbody = $("#rosterTable tbody");
  tbody.innerHTML = roster.map((e, i) => `
    <tr>
      <td>${esc(e.name)}</td>
      <td title="${esc(e.address)}"><code>${esc(shortAddr(e.address))}</code></td>
      <td class="num">${fmt(e.salary)}</td>
      <td><button class="row-remove" data-remove="${i}" aria-label="Remove ${esc(e.name)}" title="Remove">✕</button></td>
    </tr>`).join("") || `<tr><td colspan="4" class="muted">Roster is empty — add someone below.</td></tr>`;
  tbody.querySelectorAll("[data-remove]").forEach((b) =>
    b.addEventListener("click", () => { roster.splice(Number(b.dataset.remove), 1); unseal(); renderAll(); }));

  const total = roster.reduce((s, e) => s + e.salary, 0);
  $("#sumCount").textContent = String(roster.length);
  $("#sumTotal").textContent = roster.length ? fmt(total) + " USDC" : "–";
  $("#sumStatus").textContent = sealedRun ? "Sealed (demo)" : "Draft";
  $("#sealBtn").disabled = roster.length === 0;
}

$("#addForm").addEventListener("submit", (ev) => {
  ev.preventDefault();
  const f = new FormData(ev.target);
  const salary = Number(f.get("salary"));
  if (!Number.isFinite(salary) || salary <= 0) return;
  roster.push({ name: String(f.get("name")).trim(), address: String(f.get("address")).trim(), salary });
  ev.target.reset();
  unseal(); renderAll();
});

function unseal() {
  sealedRun = null;
  $("#sealedBox").hidden = true;
  $("#sealHint").textContent = "Sealing encrypts each salary to its employee and the total to the auditor key (simulated locally).";
}

$("#sealBtn").addEventListener("click", async () => {
  const salt = Math.random().toString(36).slice(2);
  const commitments = new Map();
  for (const e of roster) {
    commitments.set(e.address, await sha256Hex(`sealedpay-demo|${salt}|${e.address}|${e.salary}`));
  }
  sealedRun = { commitments, total: roster.reduce((s, e) => s + e.salary, 0), count: roster.length };
  $("#sealedBody").innerHTML = roster.map((e) => `
    <tr><td>${esc(shortAddr(e.address))}</td><td>🔒 sealed</td>
    <td title="Demo placeholder — on testnet this is a Pedersen commitment">0x${commitments.get(e.address).slice(0, 24)}…</td></tr>`).join("");
  $("#sealedBox").hidden = false;
  $("#sealHint").textContent = "Run sealed (demo). Switch to Employee or Auditor to see what each side can read.";
  renderAll();
});

$("#resetBtn").addEventListener("click", () => {
  roster = structuredClone(DEFAULT_ROSTER);
  unseal(); renderAll();
});

/* ---------- Employee view ---------- */
function renderEmployee() {
  const sel = $("#employeeSelect");
  const prev = sel.value;
  sel.innerHTML = roster.map((e, i) => `<option value="${i}">${esc(e.name)}</option>`).join("");
  if (prev && roster[Number(prev)]) sel.value = prev;
  const me = roster[Number(sel.value || 0)];
  const box = $("#payslip");
  if (!me) { box.innerHTML = `<p class="sealed-note">Roster is empty.</p>`; return; }
  if (!sealedRun) {
    box.innerHTML = `<p class="sealed-note">No sealed run yet. Ask the employer to seal a run in the Employer view, then come back — your payslip will decrypt here, and only yours.</p>`;
    return;
  }
  box.innerHTML = `
    <p class="sealed-note">Payslip for <strong>${esc(me.name)}</strong> · <code>${esc(shortAddr(me.address))}</code></p>
    <p class="amount">${fmt(me.salary)} USDC</p>
    <p class="sealed-note">Decrypted with your key (simulated). ${sealedRun.count - 1} colleague salar${sealedRun.count - 1 === 1 ? "y remains" : "ies remain"} sealed — you cannot read them, and they cannot read yours.</p>`;
}
$("#employeeSelect").addEventListener("change", renderEmployee);

/* ---------- Auditor view ---------- */
function renderAuditor() {
  if (!sealedRun) {
    $("#audTotal").textContent = "Seal a run first";
    $("#audCount").textContent = "–";
    $("#audCheck").textContent = "–";
    $("#audBody").innerHTML = `<tr><td colspan="2" class="muted">No sealed run yet.</td></tr>`;
    return;
  }
  $("#audTotal").textContent = fmt(sealedRun.total) + " USDC";
  $("#audCount").textContent = String(sealedRun.count);
  $("#audCheck").textContent = "✓ commitments sum to the decrypted total (demo check)";
  $("#audBody").innerHTML = roster.map((e) => `
    <tr><td>${esc(shortAddr(e.address))}</td><td>🔒 sealed</td></tr>`).join("");
}

function renderAll() { renderRoster(); renderEmployee(); renderAuditor(); }

/* ---------- Tabs ---------- */
document.querySelectorAll(".tab").forEach((tab) => {
  tab.addEventListener("click", () => {
    document.querySelectorAll(".tab").forEach((t) => {
      const on = t === tab;
      t.classList.toggle("active", on);
      t.setAttribute("aria-selected", String(on));
      const view = document.getElementById(t.getAttribute("aria-controls"));
      view.hidden = !on;
      view.classList.toggle("active", on);
    });
    renderAll();
  });
});

/* ---------- Config / deployment status ---------- */
async function loadConfig() {
  const set = (id, html) => { document.getElementById(id).innerHTML = html; };
  try {
    const cfg = await (await fetch("config.json", { cache: "no-store" })).json();
    set("stNetwork", esc(cfg.network || "unknown"));
    const link = (id) => id
      ? `<a href="${esc(cfg.explorerBaseUrl || "")}/contract/${encodeURIComponent(id)}" target="_blank" rel="noopener"><code>${esc(id)}</code></a>`
      : `<span class="muted">pending deployment — paste the ID into config.json</span>`;
    set("stConfidential", link(cfg.contracts?.confidentialToken));
    set("stPayroll", link(cfg.contracts?.payroll));
    set("stAuditor", link(cfg.contracts?.auditorRegistry));
    set("stUnderlying", link(cfg.contracts?.underlyingToken));
  } catch {
    ["stNetwork", "stConfidential", "stPayroll", "stAuditor", "stUnderlying"]
      .forEach((id) => set(id, `<span class="muted">config.json could not be loaded (serve over HTTP, not file://)</span>`));
  }
}

/* ---------- Wallet (Freighter / Varial) — honest detection ----------
   Freighter is rebranding to Varial. The extension API surface varies by
   version, so we probe known injected objects and only claim "connected"
   when the wallet itself returns an address. No fake connect, ever. */
function detectWallet() {
  const candidates = [
    ["Freighter/Varial", window.freighterApi],
    ["Freighter/Varial", window.freighter],
    ["Varial", window.varial],
    ["Stellar wallet", window.stellar],
  ];
  for (const [name, api] of candidates) {
    if (api && (typeof api.requestAccess === "function" || typeof api.getAddress === "function" || typeof api.isConnected === "function")) {
      return { name, api };
    }
  }
  return null;
}

async function connectWallet() {
  const btn = $("#walletBtn");
  const state = $("#walletState");
  const found = detectWallet();
  if (!found) {
    btn.textContent = "No wallet detected";
    state.innerHTML = `no Freighter/Varial extension detected in this browser. Install it from <a href="https://www.freighter.app" target="_blank" rel="noopener">freighter.app</a>, reload, and try again. The demo above works without a wallet.`;
    return;
  }
  btn.disabled = true;
  btn.textContent = "Connecting…";
  try {
    let address = "";
    if (typeof found.api.requestAccess === "function") {
      const res = await found.api.requestAccess();
      address = res?.address || res || "";
    }
    if (!address && typeof found.api.getAddress === "function") {
      const res = await found.api.getAddress();
      address = res?.address || res || "";
    }
    if (address && typeof address === "string") {
      btn.textContent = shortAddr(address);
      state.textContent = `connected via ${found.name}: ${address}`;
    } else {
      btn.textContent = "Connect wallet";
      state.textContent = `${found.name} detected, but it did not return an address (request may have been declined). Nothing was connected.`;
    }
  } catch (err) {
    btn.textContent = "Connect wallet";
    state.textContent = `${found.name} detected, connection failed: ${err?.message || err}. Nothing was connected.`;
  } finally {
    btn.disabled = false;
  }
}
$("#walletBtn").addEventListener("click", connectWallet);
$("#walletState").textContent = detectWallet()
  ? "a Freighter/Varial-compatible wallet was detected — use Connect wallet."
  : "no Freighter/Varial extension detected in this browser (demo works without one).";

renderAll();
loadConfig();
