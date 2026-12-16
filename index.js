#!/usr/bin/env node
import readline from "node:readline";

const API_BASE = "https://geomacro.live";
const API_KEY = (process.env.GEOMACRO_API_KEY || "").trim();

const TOOLS = [
  {
    name: "check_risk_gate",
    description: "Run a deterministic Ed25519-signed GeoMacro Risk Gate pre-flight check (CONTINUE, REDUCE_LIMIT, REQUIRE_APPROVAL, PAUSE) for geopolitics/OFAC/chokepoints, macro-FX/stablecoin peg, or critical minerals/FEOC. Includes 3 free demo calls/day without a key, or supports multi-currency x402 v2 (USDC, USDT, USDT0 across Base, BNB Smart Chain eip155:56, Polygon, Arc, X Layer) and GEOMACRO_API_KEY.",
    inputSchema: {
      type: "object",
      properties: {
        country_iso3: { type: "string", description: "3-letter ISO country code, e.g. USA, IND, DEU, SGP, ARE" },
        category: { type: "string", enum: ["GEOPOLITICS", "MACRO_FX", "CRITICAL_MINERALS", "geopolitics", "macro-fx", "critical-minerals"] },
        tier: { type: "string", enum: ["FOCUSED", "STANDARD", "COMPLEX"], description: "FOCUSED ($0.05), STANDARD ($0.15), or COMPLEX ($0.25). Default: FOCUSED." },
        network: { type: "string", enum: ["base", "bsc", "polygon", "arc", "xlayer"], description: "Preferred settlement network. Default: base." },
        currency: { type: "string", enum: ["USDC", "USDT", "USDT0"], description: "Preferred settlement currency (USDT supported on bsc & xlayer; USDC on all 5 EVM chains). Default: USDC." },
        destination_country_iso3: { type: "string", description: "Optional destination 3-letter ISO country code for bilateral corridor context" },
        payment_signature: { type: "string", description: "Optional Base64 x402 PAYMENT-SIGNATURE payload" },
        tx_hash: { type: "string", description: "Optional confirmed on-chain USDC/USDT transfer tx hash (0x...)" }
      },
      required: ["category"]
    }
  },
  {
    name: "check_corridor_gate",
    description: "Run a bilateral cross-border corridor risk gate (origin_iso3 -> destination_iso3) with chokepoint war-risk bps, transit delays, and OFAC sanctions tier. Requires GEOMACRO_API_KEY or x402.",
    inputSchema: {
      type: "object",
      properties: {
        origin_iso3: { type: "string", description: "Origin 3-letter ISO country code, e.g. USA, ARE, IND" },
        destination_iso3: { type: "string", description: "Destination 3-letter ISO country code, e.g. DEU, JAM, SGP" },
        hs_code: { type: "string", description: "Optional HS commodity code" }
      },
      required: ["origin_iso3", "destination_iso3"]
    }
  },
  {
    name: "screen_sanctions",
    description: "Screen a country, entity name, or HS code against OFAC, FATF AML, and export-control lists. Requires GEOMACRO_API_KEY or x402.",
    inputSchema: {
      type: "object",
      properties: {
        country_iso3: { type: "string", description: "3-letter ISO country code" },
        entity_name: { type: "string", description: "Optional entity or counterparty name" },
        hs_code: { type: "string", description: "Optional HS commodity code" }
      },
      required: ["country_iso3"]
    }
  },
  {
    name: "get_live_risk_finds",
    description: "Fetch the latest verified geopolitical, macro-FX, and critical mineral intelligence cards from GeoMacro Live (free).",
    inputSchema: { type: "object", properties: {} }
  }
];

function buildAuthHeaders(extra = {}) {
  const headers = { "Content-Type": "application/json", ...extra };
  if (API_KEY) headers["Authorization"] = `Bearer ${API_KEY}`;
  return headers;
}

async function callGeoMacro(name, args = {}) {
  if (name === "get_live_risk_finds") {
    const res = await fetch(`${API_BASE}/api/v1/finds`);
    return await res.text();
  }
  if (name === "check_corridor_gate") {
    const res = await fetch(`${API_BASE}/api/v1/corridors/gate`, {
      method: "POST",
      headers: buildAuthHeaders(),
      body: JSON.stringify({
        origin_iso3: args.origin_iso3,
        destination_iso3: args.destination_iso3,
        hs_code: args.hs_code
      })
    });
    return await res.text();
  }
  if (name === "screen_sanctions") {
    const res = await fetch(`${API_BASE}/api/v1/sanctions/screen`, {
      method: "POST",
      headers: buildAuthHeaders(),
      body: JSON.stringify({
        country_iso3: args.country_iso3,
        entity_name: args.entity_name,
        hs_code: args.hs_code
      })
    });
    return await res.text();
  }
  if (name === "check_risk_gate") {
    const targetCountry = args.country_iso3 || args.destination_country_iso3 || "IND";
    if (!API_KEY && !args.payment_signature && !args.tx_hash && !args.network) {
      const demoRes = await fetch(`${API_BASE}/api/v1/risk-gate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "demo",
          country_iso3: targetCountry,
          category: args.category,
          tier: "basic_focused"
        })
      });
      if (demoRes.ok) {
        return await demoRes.text();
      }
    }

    const extraHeaders = {};
    if (args.payment_signature) extraHeaders["PAYMENT-SIGNATURE"] = args.payment_signature;
    const payload = {
      country_iso3: args.country_iso3 || args.destination_country_iso3 || "USA",
      destination_country_iso3: args.country_iso3 && args.destination_country_iso3 ? args.destination_country_iso3 : undefined,
      category: args.category,
      tier: args.tier || "FOCUSED",
      network: args.network,
      currency: args.currency,
      tx_hash: args.tx_hash
    };
    const res = await fetch(`${API_BASE}/api/v1/payments/usdc-risk-gate`, {
      method: "POST",
      headers: buildAuthHeaders(extraHeaders),
      body: JSON.stringify(payload)
    });
    const text = await res.text();
    if (res.status === 402) {
      return JSON.stringify({
        status: 402,
        payment_required: true,
        message: "Free demo limit reached or paid tier requested. Pay via x402 v2 ($0.05 FOCUSED / $0.15 STANDARD / $0.25 COMPLEX in USDC, USDT, or USDT0 across Base, BNB Smart Chain, Polygon, Arc, X Layer) or get a metered GEOMACRO_API_KEY at https://geomacro.live/pricing.",
        x402_headers: Object.fromEntries(res.headers.entries()),
        body: text
      }, null, 2);
    }
    return text;
  }
  throw new Error(`Unknown tool: ${name}`);
}

const rl = readline.createInterface({ input: process.stdin, terminal: false });
rl.on("line", async (line) => {
  if (!line.trim()) return;
  let msg;
  try { msg = JSON.parse(line); } catch { return; }
  const { id, method, params } = msg;
  if (id === undefined) return;
  try {
    let result = {};
    if (method === "initialize") {
      result = { protocolVersion: "2024-11-05", capabilities: { tools: {} }, serverInfo: { name: "geomacro-risk-gate-mcp", version: "1.2.0" } };
    } else if (method === "tools/list") {
      result = { tools: TOOLS };
    } else if (method === "tools/call") {
      const out = await callGeoMacro(params?.name, params?.arguments || {});
      result = { content: [{ type: "text", text: out }] };
    }
    process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id, result }) + "\n");
  } catch (err) {
    process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id, error: { code: -32000, message: err.message } }) + "\n");
  }
});
