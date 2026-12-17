import { useMemo, useState } from "react";
import {
  getGetAgentHyperliquidDashboardQueryKey,
  getGetAgentWorkspacePortfolioQueryKey,
  getGetAgentWorkspaceWalletsQueryKey,
  getListAgentActivityQueryKey,
  getListAgentBridgesQueryKey,
  getListAgentSolanaDefiPositionsQueryKey,
  getListAgentTransfersQueryKey,
  getListAgentUniswapPositionsQueryKey,
  useGetAgentHyperliquidDashboard,
  useGetAgentWorkspacePortfolio,
  useGetAgentWorkspaceWallets,
  useListAgentActivity,
  useListAgentBridges,
  useListAgentSolanaDefiPositions,
  useListAgentTransfers,
  useListAgentUniswapPositions,
  type AgentActivityItem,
  type AgentBridge,
  type AgentHyperliquidDashboard,
  type AgentTransfer,
  type AgentWorkspacePortfolioAsset,
} from "@selfonom/api-client";
import { Copy, RefreshCw, ShieldCheck } from "lucide-react";
import { formatUtcDateTime } from "../lib/utc-date";
import { NetworkMark } from "./AgentIdentity";
import "./PortfolioDashboard.css";

type Tab = "Overview" | "Spot" | "Perpetuals" | "Liquidity" | "Lending & Yield" | "Transactions" | "Wallets";
const tabs: Tab[] = ["Overview", "Spot", "Perpetuals", "Liquidity", "Lending & Yield", "Transactions", "Wallets"];
const labelForNetwork: Record<string, string> = {
  ethereum: "Ethereum",
  base: "Base",
  "bnb-smart-chain": "BNB Smart Chain",
  "robinhood-chain": "Robinhood Chain",
  elysium: "Elysium",
  solana: "Solana",
  hyperliquid: "Hyperliquid",
};
const utc = (value?: string | null) => value ? formatUtcDateTime(value, "Unavailable") : "Not reported";
const amount = (value?: string | null) => value == null ? "Not reported" : value;
const compactAddress = (value?: string | null) => value ? `${value.slice(0, 7)}…${value.slice(-5)}` : "Not connected";

export function PortfolioDashboard({ agentId }: { agentId: string }) {
  const [tab, setTab] = useState<Tab>(() => {
    const candidate = new URLSearchParams(window.location.search).get("tab");
    return tabs.includes(candidate as Tab) ? candidate as Tab : "Overview";
  });
  const [network, setNetwork] = useState("all");
  const [copied, setCopied] = useState("");
  const portfolio = useGetAgentWorkspacePortfolio(agentId, {
    query: { queryKey: getGetAgentWorkspacePortfolioQueryKey(agentId), retry: false, refetchOnWindowFocus: true },
  });
  const wallets = useGetAgentWorkspaceWallets(agentId, {
    query: { queryKey: getGetAgentWorkspaceWalletsQueryKey(agentId), retry: false },
  });
  const uniswap = useListAgentUniswapPositions(agentId, {
    query: { queryKey: getListAgentUniswapPositionsQueryKey(agentId), retry: false, refetchInterval: 30_000 },
  });
  const solana = useListAgentSolanaDefiPositions(agentId, {
    query: { queryKey: getListAgentSolanaDefiPositionsQueryKey(agentId), retry: false, refetchInterval: 30_000 },
  });
  const hyperliquid = useGetAgentHyperliquidDashboard(agentId, {
    query: { queryKey: getGetAgentHyperliquidDashboardQueryKey(agentId), retry: false, refetchInterval: 30_000 },
  });
  const transfers = useListAgentTransfers(agentId, {
    query: { queryKey: getListAgentTransfersQueryKey(agentId), retry: false },
  });
  const bridges = useListAgentBridges(agentId, {
    query: { queryKey: getListAgentBridgesQueryKey(agentId), retry: false },
  });
  const activity = useListAgentActivity(agentId, {
    query: { queryKey: getListAgentActivityQueryKey(agentId), retry: false },
  });

  const assets = portfolio.data?.assets ?? [];
  const networks = useMemo(() => {
    const values = new Set(assets.map((asset) => asset.networkId));
    if (hyperliquid.data) values.add("hyperliquid");
    return [...values];
  }, [assets, hyperliquid.data]);
  const visibleAssets = assets.filter((asset) => network === "all" || network === asset.networkId);
  const lpPositions = [
    ...(uniswap.data ?? []).map((item) => ({
      id: item.id,
      networkId: item.networkId,
      protocol: `Uniswap ${item.protocol}`,
      pair: `${item.token0Address} / ${item.token1Address}`,
      status: item.status,
      detail: `Token ID ${item.tokenId} · ${item.feeTier == null ? "Fee not reported" : `${(item.feeTier / 10_000).toFixed(2)}% fee`}`,
      metric: item.liquidity ? `Liquidity ${item.liquidity}` : "Liquidity value unavailable",
      updatedAt: null as string | null,
    })),
    ...(solana.data ?? []).map((item) => ({
      id: item.id,
      networkId: "solana",
      protocol: item.protocol === "orca" ? "Orca" : "Meteora",
      pair: `${item.tokenA.symbol} / ${item.tokenB.symbol}`,
      status: item.status,
      detail: item.positionAddress,
      metric: item.liquidity ? `Liquidity ${item.liquidity}` : "Liquidity value unavailable",
      updatedAt: item.updatedAt,
    })),
  ].filter((position) => network === "all" || network === position.networkId);

  const copy = async (key: string, value?: string | null) => {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopied(key);
      window.setTimeout(() => setCopied((current) => current === key ? "" : current), 1600);
    } catch {
      setCopied("");
    }
  };
  const refresh = () => {
    void portfolio.refetch();
    void wallets.refetch();
    void uniswap.refetch();
    void solana.refetch();
    void hyperliquid.refetch();
    void transfers.refetch();
    void bridges.refetch();
    void activity.refetch();
  };

  return <section className="page fade-up portfolio-page">
    <header className="page-title">
      <div><h1 data-testid="heading-portfolio">Portfolio</h1><p>Read-only view of verified balances and positions across connected networks.</p></div>
      <div className="portfolio-controls">
        <label className="portfolio-network-filter">Network
          <select value={network} onChange={(event) => setNetwork(event.target.value)} aria-label="Filter portfolio by network" data-testid="select-portfolio-network">
            <option value="all">All networks</option>
            {networks.map((id) => <option key={id} value={id}>{labelForNetwork[id] ?? id}</option>)}
          </select>
        </label>
        <button type="button" className="btn btn-outline" onClick={refresh} disabled={portfolio.isFetching} data-testid="button-refresh-portfolio">
          <RefreshCw size={14} className={portfolio.isFetching ? "portfolio-spinning" : ""} />Refresh
        </button>
      </div>
    </header>

    <div className="portfolio-tabs" role="tablist" aria-label="Portfolio sections">
      {tabs.map((item) => <button key={item} role="tab" type="button" aria-selected={tab === item} className={tab === item ? "selected" : ""} onClick={() => setTab(item)} data-testid={`tab-portfolio-${item.toLowerCase().replaceAll(" ", "-").replace("&", "and")}`}>{item}</button>)}
    </div>

    {tab === "Overview" && <Overview
      assets={visibleAssets}
      totalUsd={portfolio.data?.totalUsd}
      valuationStatus={portfolio.data?.valuationStatus}
      perps={hyperliquid.data}
      lpCount={lpPositions.length}
      pendingTransactions={(transfers.data ?? []).filter((item) => !["confirmed", "failed", "cancelled", "expired"].includes(item.status)).length + (bridges.data ?? []).filter((item) => !["confirmed", "failed", "refunded", "cancelled", "expired"].includes(item.status)).length}
      isLoading={portfolio.isLoading}
      isError={portfolio.isError}
      onRetry={() => void portfolio.refetch()}
      network={network}
    />}
    {tab === "Spot" && <section className="portfolio-section" data-testid="portfolio-spot">
      <SectionHeading title="Spot assets" description="Verified native-asset balances. Token-account balances are not yet available from the current portfolio data source." />
      <NativeAssets assets={visibleAssets} loading={portfolio.isLoading} error={portfolio.isError} onRetry={() => void portfolio.refetch()} />
      <div className="portfolio-honesty-note"><ShieldCheck size={15} />Token balances and verified token prices are not available here yet. No USD total is inferred from unpriced amounts.</div>
    </section>}
    {tab === "Perpetuals" && <Perpetuals dashboard={hyperliquid.data} loading={hyperliquid.isLoading} error={hyperliquid.isError} onRetry={() => void hyperliquid.refetch()} network={network} />}
    {tab === "Liquidity" && <Liquidity positions={lpPositions} loading={uniswap.isLoading || solana.isLoading} error={uniswap.isError || solana.isError} onRetry={() => { void uniswap.refetch(); void solana.refetch(); }} />}
    {tab === "Lending & Yield" && <section className="portfolio-section" data-testid="portfolio-lending-yield">
      <SectionHeading title="Lending & yield" description="No verified lending or yield position source is connected to this dashboard yet." />
      <UnavailableState title="No supported data source" body="This view will populate when Selfonom can verify positions from a supported protocol. Nothing is estimated or filled with sample data." />
    </section>}
    {tab === "Transactions" && <Transactions
      transfers={transfers.data ?? []}
      bridges={bridges.data ?? []}
      events={activity.data?.items ?? []}
      loading={transfers.isLoading || bridges.isLoading || activity.isLoading}
      error={transfers.isError || bridges.isError || activity.isError}
      onRetry={() => { void transfers.refetch(); void bridges.refetch(); void activity.refetch(); }}
      network={network}
    />}
    {tab === "Wallets" && <Wallets wallets={wallets.data} assets={assets} loading={wallets.isLoading || portfolio.isLoading} error={wallets.isError || portfolio.isError} onRetry={() => { void wallets.refetch(); void portfolio.refetch(); }} copied={copied} onCopy={copy} network={network} />}
  </section>;
}

function Overview({ assets, totalUsd, valuationStatus, perps, lpCount, pendingTransactions, isLoading, isError, onRetry, network }: {
  assets: AgentWorkspacePortfolioAsset[];
  totalUsd?: number | null;
  valuationStatus?: string;
  perps?: AgentHyperliquidDashboard;
  lpCount: number;
  pendingTransactions: number;
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
  network: string;
}) {
  const displayed = assets.slice(0, 5);
  return <div className="portfolio-overview" data-testid="portfolio-overview">
    <section className="portfolio-summary-grid">
      <article className="portfolio-summary portfolio-summary-primary"><small>Verified portfolio value</small><strong>{totalUsd == null ? "Not priced" : `$${totalUsd.toLocaleString()}`}</strong><span>{valuationStatus === "complete" && totalUsd != null ? "All discovered balances have verified prices." : valuationStatus === "unpriced" ? "Balances are available, but no verified cross-chain price is connected." : "No complete valuation source is connected."}</span></article>
      <article className="portfolio-summary"><small>Perpetual account value</small><strong>{perps ? `$${Number(perps.accountValue).toLocaleString(undefined, { maximumFractionDigits: 2 })}` : "Not connected"}</strong><span>{perps ? "Hyperliquid-reported account value" : "No Hyperliquid account data"}</span></article>
      <article className="portfolio-summary"><small>Tracked liquidity positions</small><strong>{lpCount}</strong><span>Uniswap, Orca, and Meteora positions saved here</span></article>
      <article className="portfolio-summary"><small>Transactions in progress</small><strong>{pendingTransactions}</strong><span>Pending transfers and bridges</span></article>
    </section>
    <section className="portfolio-section">
      <SectionHeading title="Network balances" description={network === "all" ? "Native assets checked through the configured public RPC endpoints." : `Native asset balance on ${labelForNetwork[network] ?? network}.`} />
      <NativeAssets assets={displayed} loading={isLoading} error={isError} onRetry={onRetry} />
    </section>
    <section className="portfolio-honesty-note"><ShieldCheck size={15} />Net worth, liabilities, token prices, and cross-chain PnL are not included unless a verified source reports them.</section>
  </div>;
}

function SectionHeading({ title, description }: { title: string; description: string }) {
  return <div className="portfolio-section-heading"><div><h2>{title}</h2><p>{description}</p></div></div>;
}

function NativeAssets({ assets, loading, error, onRetry }: { assets: AgentWorkspacePortfolioAsset[]; loading: boolean; error: boolean; onRetry: () => void }) {
  if (loading) return <div className="portfolio-loading" data-testid="loading-portfolio"><i /><i /><i /></div>;
  if (error) return <UnavailableState title="Balances could not be loaded" body="Check the owner session and RPC configuration, then try again." onRetry={onRetry} />;
  if (!assets.length) return <UnavailableState title="No network balances" body="No configured network balance is available for this filter." />;
  return <div className="portfolio-asset-list">{assets.map((asset) => <article className="portfolio-asset" key={asset.networkId} data-testid={`portfolio-asset-${asset.networkId}`}>
    <NetworkMark networkId={asset.networkId} />
    <div className="portfolio-asset-main"><b>{asset.networkName}</b><small>{asset.symbol} · {asset.address ? compactAddress(asset.address) : "Wallet not provisioned"}</small></div>
    <div className="portfolio-asset-value"><b>{asset.balance === null ? asset.status === "wallet_missing" ? "Wallet unavailable" : "Balance unavailable" : `${asset.balance} ${asset.symbol}`}</b><small>{asset.usdValue == null ? "USD value not priced" : `$${asset.usdValue.toLocaleString()}`}</small></div>
  </article>)}</div>;
}

function Perpetuals({ dashboard, loading, error, onRetry, network }: {
  dashboard?: AgentHyperliquidDashboard;
  loading: boolean;
  error: boolean;
  onRetry: () => void;
  network: string;
}) {
  if (network !== "all" && network !== "hyperliquid") return <UnavailableState title="No perpetuals on this network" body={`No perpetual position source is connected for ${labelForNetwork[network] ?? network}.`} />;
  return <section className="portfolio-section" data-testid="portfolio-perpetuals">
    <SectionHeading title="Perpetual positions" description="Current Hyperliquid positions and account metrics reported by the connected account." />
    {loading ? <div className="portfolio-loading"><i /><i /></div> : error ? <UnavailableState title="Perpetual account could not load" body="The dashboard could not verify current Hyperliquid data." onRetry={onRetry} /> : !dashboard ? <UnavailableState title="No perpetual account connected" body="Connect an account through the supported setup flow to see verified perpetual positions." /> : <>
      <div className="portfolio-metric-strip"><Metric label="Account value" value={`$${Number(dashboard.accountValue).toLocaleString(undefined, { maximumFractionDigits: 2 })}`} /><Metric label="Withdrawable" value={`$${Number(dashboard.withdrawable).toLocaleString(undefined, { maximumFractionDigits: 2 })}`} /><Metric label="Position notional" value={`$${Number(dashboard.totalPositionNotional).toLocaleString(undefined, { maximumFractionDigits: 2 })}`} /><Metric label="Daily loss used" value={`$${Number(dashboard.dailyLossUsed).toLocaleString(undefined, { maximumFractionDigits: 2 })}`} /></div>
      {!dashboard.positions.length ? <UnavailableState title="No open perpetual positions" body={`Account data refreshed ${utc(dashboard.updatedAt)}.`} /> : <div className="portfolio-table-wrap"><table className="portfolio-table"><thead><tr><th>Market</th><th>Side</th><th>Size</th><th>Entry</th><th>Position value</th><th>Unrealized PnL</th><th>Liquidation</th></tr></thead><tbody>{dashboard.positions.map((position) => <tr key={`${position.coin}-${position.side}`}><td>{position.coin}</td><td className={position.side === "long" ? "portfolio-positive" : "portfolio-negative"}>{position.side}</td><td>{position.size}</td><td>${position.entryPrice}</td><td>${position.positionValue}</td><td className={Number(position.unrealizedPnl) >= 0 ? "portfolio-positive" : "portfolio-negative"}>${position.unrealizedPnl}</td><td>{position.liquidationPrice ? `$${position.liquidationPrice}` : "Not reported"}</td></tr>)}</tbody></table></div>}
      <p className="portfolio-updated">Updated {utc(dashboard.updatedAt)} · prices and PnL are supplied by Hyperliquid.</p>
    </>}
  </section>;
}

function Liquidity({ positions, loading, error, onRetry }: { positions: Array<{ id: string; networkId: string; protocol: string; pair: string; status: string; detail: string; metric: string; updatedAt: string | null }>; loading: boolean; error: boolean; onRetry: () => void }) {
  return <section className="portfolio-section" data-testid="portfolio-liquidity">
    <SectionHeading title="Liquidity positions" description="Tracked positions from Uniswap on EVM and Orca/Meteora on Solana. External positions may not be discovered." />
    {loading ? <div className="portfolio-loading"><i /><i /><i /></div> : error ? <UnavailableState title="Liquidity positions could not load" body="One or more protocol position sources could not be reached." onRetry={onRetry} /> : !positions.length ? <UnavailableState title="No tracked liquidity positions" body="Positions created through supported Selfonom flows will appear here. No unverified external positions are included." /> : <div className="portfolio-record-list">{positions.map((position) => <article className="portfolio-record" key={`${position.protocol}-${position.id}`}><NetworkMark networkId={position.networkId} /><div className="portfolio-record-main"><b>{position.pair}</b><small>{position.protocol} · {labelForNetwork[position.networkId] ?? position.networkId}</small><small>{position.detail}</small></div><div className="portfolio-record-meta"><span className={`portfolio-status ${position.status}`}>{position.status}</span><b>{position.metric}</b>{position.updatedAt && <small>Updated {utc(position.updatedAt)}</small>}</div></article>)}</div>}
  </section>;
}

function Transactions({ transfers, bridges, events, loading, error, onRetry, network }: {
  transfers: AgentTransfer[];
  bridges: AgentBridge[];
  events: AgentActivityItem[];
  loading: boolean;
  error: boolean;
  onRetry: () => void;
  network: string;
}) {
  type Row = { key: string; source: string; summary: string; state: string; when: string; networkId: string };
  const rows: Row[] = [
    ...transfers.map((item) => ({ key: `transfer-${item.id}`, source: "Native transfer", summary: `${item.amount} ${item.symbol} · ${compactAddress(item.sender)} → ${compactAddress(item.recipient)}${item.transactionHash ? ` · ${compactAddress(item.transactionHash)}` : ""}`, state: item.status, when: item.createdAt, networkId: item.networkId })),
    ...bridges.map((item) => ({ key: `bridge-${item.id}`, source: "Bridge", summary: `${item.amountIn} ${item.originAsset.symbol} · ${labelForNetwork[item.originNetworkId] ?? item.originNetworkId} → ${labelForNetwork[item.destinationNetworkId] ?? item.destinationNetworkId}${item.sourceTransactionHashes[0] ? ` · ${compactAddress(item.sourceTransactionHashes[0])}` : ""}`, state: item.status, when: item.createdAt, networkId: item.originNetworkId })),
    ...events.map((item) => ({ key: `activity-${item.id}`, source: item.category, summary: item.summary, state: "recorded", when: item.createdAt, networkId: "all" })),
  ].filter((item) => network === "all" || item.networkId === "all" || item.networkId === network).sort((a, b) => Date.parse(b.when) - Date.parse(a.when));
  return <section className="portfolio-section" data-testid="portfolio-transactions">
    <SectionHeading title="Transactions & activity" description="Saved transfers, bridge records, and the latest agent activity. Trade intent history is not included unless its protocol exposes a verified history endpoint." />
    {loading ? <div className="portfolio-loading"><i /><i /><i /></div> : error ? <UnavailableState title="Transaction history could not load" body="At least one history source is unavailable." onRetry={onRetry} /> : !rows.length ? <UnavailableState title="No saved transaction history" body="Approved transfers, bridge steps, and recorded activity will appear here." /> : <div className="portfolio-record-list">{rows.map((item) => <article className="portfolio-record" key={item.key}><span className="portfolio-transaction-mark">{item.source.slice(0, 1)}</span><div className="portfolio-record-main"><b>{item.source}</b><small>{item.summary}</small><small>{utc(item.when)}</small></div><div className="portfolio-record-meta"><span className={`portfolio-status ${item.state}`}>{item.state.replaceAll("_", " ")}</span></div></article>)}</div>}
  </section>;
}

function Wallets({ wallets, assets, loading, error, onRetry, copied, onCopy, network }: {
  wallets?: { evmAddress: string | null; solanaAddress: string | null };
  assets: AgentWorkspacePortfolioAsset[];
  loading: boolean;
  error: boolean;
  onRetry: () => void;
  copied: string;
  onCopy: (key: string, value?: string | null) => void;
  network: string;
}) {
  const addresses = [
    { id: "evm", networkId: "ethereum", title: "EVM wallet", hint: "Shared address for supported EVM networks", value: wallets?.evmAddress },
    { id: "solana", networkId: "solana", title: "Solana wallet", hint: "Solana network address", value: wallets?.solanaAddress },
  ].filter((item) => network === "all" || item.id === "evm" && network !== "solana" && network !== "hyperliquid" || item.id === "solana" && network === "solana");
  return <section className="portfolio-section" data-testid="portfolio-wallets">
    <SectionHeading title="Wallets" description="Public receive addresses and current native balances. Private keys are never displayed." />
    {loading ? <div className="portfolio-loading"><i /><i /></div> : error ? <UnavailableState title="Wallet details could not load" body="Wallet addresses or RPC balances are temporarily unavailable." onRetry={onRetry} /> : <>
      <div className="portfolio-wallet-list">{addresses.map((item) => <article className="portfolio-wallet-card" key={item.id}><NetworkMark networkId={item.networkId} /><div className="portfolio-record-main"><b>{item.title}</b><small>{item.hint}</small><code>{item.value ?? "Wallet address not provisioned"}</code></div>{item.value && <button type="button" className="btn btn-outline" onClick={() => onCopy(item.id, item.value)}><Copy size={13} />{copied === item.id ? "Copied" : "Copy"}</button>}</article>)}</div>
      <div className="portfolio-section-heading"><div><h2>Native balances</h2><p>Observed from configured public RPC endpoints.</p></div></div>
      <NativeAssets assets={assets.filter((item) => network === "all" || item.networkId === network)} loading={false} error={false} onRetry={onRetry} />
      <p className="portfolio-honesty-note"><ShieldCheck size={15} />Wallet addresses are public. Selfonom does not expose private keys in this dashboard.</p>
    </>}
  </section>;
}

function Metric({ label, value }: { label: string; value: string }) {
  return <div className="portfolio-metric"><small>{label}</small><b>{value}</b></div>;
}

function UnavailableState({ title, body, onRetry }: { title: string; body: string; onRetry?: () => void }) {
  return <div className="portfolio-unavailable"><b>{title}</b><p>{body}</p>{onRetry && <button type="button" className="btn btn-outline" onClick={onRetry}>Try again</button>}</div>;
}
