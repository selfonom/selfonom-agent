// Development-only test entry; not imported by the application or production build.
import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { getGetAgentTransferQueryKey, setBaseUrl, type AgentTransfer } from "@selfonom/api-client";
import { NativeTransferPanel } from "../src/components/NativeTransferPanel";
import "../src/index.css";

const fixtureId = "00000000-0000-4000-8000-000000000001";
const prefix = "/__transfer_fixture_no_network__/api/agent-workspace/";
const storageKey = "selfonom-transfer-browser-fixture";
const saved = JSON.parse(sessionStorage.getItem(storageKey) || '{"rows":[],"approvals":0,"previews":0}');
let rows: AgentTransfer[] = saved.rows;
let approvals = saved.approvals;
let previews = saved.previews;
let finalize = false;
let uncertain = false;
const persist = () => {
  sessionStorage.setItem(storageKey, JSON.stringify({ rows, approvals, previews }));
  window.dispatchEvent(new Event("fixture-change"));
};
const realFetch = window.fetch.bind(window);
setBaseUrl("/__transfer_fixture_no_network__");
window.fetch = async (input, options) => {
  const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url, location.href);
  if (!url.pathname.startsWith(prefix)) return realFetch(input, options);
  const method = options?.method ?? "GET";
  const path = url.pathname.split("/transfers")[1] ?? "";
  const body = options?.body ? JSON.parse(String(options.body)) : {};
  const reply = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status, headers: { "Content-Type": "application/json" } });
  if (!path && method === "GET") return reply(rows);
  if (!path && method === "POST") {
    previews++;
    const row: AgentTransfer = {
      id: crypto.randomUUID(), networkId: body.networkId,
      networkName: body.networkId === "solana" ? "Solana" : "Ethereum",
      symbol: body.networkId === "solana" ? "SOL" : "ETH",
      sender: body.networkId === "solana" ? "So11111111111111111111111111111111111111112" : `0x${"11".repeat(20)}`,
      recipient: body.recipient, amount: body.amount, maximumFee: "0.0000252", status: "preview",
      transactionHash: null, error: null, expiresAt: new Date(Date.now() + 120_000).toISOString(), createdAt: new Date().toISOString(),
    };
    rows = [row, ...rows]; persist(); return reply(row, 201);
  }
  const row = rows.find(item => item.id === path.split("/")[1]);
  if (!row) return reply({ error: "Fixture transfer not found" }, 404);
  if (path.endsWith("/confirm") && method === "POST") {
    approvals++;
    if (body.approved !== true || row.status === "preview" && new Date(row.expiresAt).getTime() <= Date.now()) return reply({ error: "Preview expired" }, 409);
    row.status = uncertain ? "signed" : "submitted";
    row.transactionHash = `0x${"ab".repeat(32)}`;
    row.error = uncertain ? "Broadcast is unconfirmed. Retry this same transaction." : null;
    persist(); return reply(row);
  }
  if (finalize && ["signed", "submitted"].includes(row.status)) { row.status = "confirmed"; row.error = null; persist(); }
  return reply(row);
};
const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
function Harness() {
  const [, render] = useState(0);
  useEffect(() => {
    const refresh = () => render(value => value + 1);
    window.addEventListener("fixture-change", refresh);
    return () => window.removeEventListener("fixture-change", refresh);
  }, []);
  return <main style={{ maxWidth: 1040, margin: "0 auto", padding: 20 }}>
    <section style={{ padding: 16, background: "#fff2cc", marginBottom: 24, borderRadius: 10 }}>
      <h1>Native transfer approval test fixture</h1>
      <p>No funds move. This development-only entry uses the actual transfer component with simulated HTTP responses.</p>
      <p>Previews: <b data-testid="fixture-preview-count">{previews}</b> · Approvals: <b data-testid="fixture-approval-count">{approvals}</b></p>
      <label><input type="checkbox" onChange={event => { finalize = event.target.checked; }}/> Finalize on status check</label>{" "}
      <label><input type="checkbox" onChange={event => { uncertain = event.target.checked; }}/> Simulate uncertain broadcast</label>{" "}
      <button onClick={() => { rows = []; approvals = 0; previews = 0; persist(); location.reload(); }}>Reset fixture</button>{" "}
      <button onClick={() => { rows.forEach(row => { if (row.status === "preview") {
        row.status = "expired"; row.expiresAt = new Date(0).toISOString();
        queryClient.setQueryData(getGetAgentTransferQueryKey(fixtureId, row.id), { ...row });
      } }); persist(); void queryClient.invalidateQueries(); }}>Expire previews</button>
    </section>
    <NativeTransferPanel agentId={fixtureId} wallets={{ evmAddress: `0x${"11".repeat(20)}`, solanaAddress: "So11111111111111111111111111111111111111112" }}/>
  </main>;
}
createRoot(document.getElementById("root")!).render(<QueryClientProvider client={queryClient}><Harness/></QueryClientProvider>);
