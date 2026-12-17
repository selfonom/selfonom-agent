import { useState, type FormEvent, type KeyboardEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  getListAgentActivityQueryKey,
  getListAgentAutomationsQueryKey,
  getListAgentMcpTokensQueryKey,
  getListAgentSolanaDefiPositionsQueryKey,
  getListAgentStrategiesQueryKey,
  getListAgentUniswapPositionsQueryKey,
  useCreateAgentAutomation,
  useCreateAgentMcpToken,
  useCreateAgentStrategy,
  useDeleteAgentAutomation,
  useDeleteAgentStrategy,
  useListAgentActivity,
  useListAgentAutomations,
  useListAgentMcpTokens,
  useListAgentSolanaDefiPositions,
  useListAgentStrategies,
  useListAgentUniswapPositions,
  useRevokeAgentMcpToken,
  useRotateAgentMcpToken,
  useUpdateAgentAutomation,
  useUpdateAgentStrategy,
  type AgentMcpScope,
} from "@selfonom/api-client";
import {
  Check,
  ChevronDown,
  Copy,
  ExternalLink,
  Plus,
  RefreshCw,
  RotateCw,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { formatUtcDateTime } from "../lib/utc-date";
import "./WorkspaceFeaturePanels.css";

function formatDate(value?: string | null): string {
  return formatUtcDateTime(value, value ? "Unavailable" : "Not scheduled");
}

function ErrorMessage({ children }: { children: string }) {
  return <p className="feature-error" role="alert">{children}</p>;
}

function zoneOffsetLabel(timeZone: string): string {
  try {
    const zoneName = new Intl.DateTimeFormat("en", { timeZone, timeZoneName: "shortOffset" })
      .formatToParts(new Date())
      .find((part) => part.type === "timeZoneName")?.value ?? "GMT";
    const match = zoneName.match(/^GMT([+-])(\d{1,2})(?::(\d{2}))?$/);
    if (!match) return "UTC+00:00";
    return `UTC${match[1]}${match[2].padStart(2, "0")}:${match[3] ?? "00"}`;
  } catch {
    return "UTC offset unavailable";
  }
}

const timeZoneList = (() => {
  const intlWithTimeZones = Intl as typeof Intl & { supportedValuesOf?: (key: "timeZone") => string[] };
  const zones = intlWithTimeZones.supportedValuesOf?.("timeZone") ?? [
    "Africa/Cairo", "America/Chicago", "America/Denver", "America/Los_Angeles",
    "America/Mexico_City", "America/New_York", "America/Sao_Paulo", "Asia/Bangkok",
    "Asia/Dubai", "Asia/Jakarta", "Asia/Kolkata", "Asia/Kathmandu", "Asia/Seoul",
    "Asia/Shanghai", "Asia/Singapore", "Asia/Tokyo", "Australia/Adelaide",
    "Australia/Brisbane", "Australia/Sydney", "Europe/Berlin", "Europe/London",
    "Europe/Moscow", "Pacific/Auckland", "Pacific/Honolulu",
  ];
  return ["UTC", ...new Set(zones.filter((zone) => zone !== "UTC"))]
    .map((timeZone) => ({ timeZone, offset: zoneOffsetLabel(timeZone) }));
})();

function TimeZonePicker({ value, onChange }: { value: string; onChange: (timeZone: string) => void }) {
  const [query, setQuery] = useState(value);
  const [open, setOpen] = useState(false);
  const normalizeSearch = (text: string) => text.trim().toLowerCase().replace(/^gmt/, "utc").replace(/([+-])0(\d)(?=[:\s]|$)/g, "$1$2");
  const normalizedQuery = normalizeSearch(query);
  const matches = timeZoneList
    .filter((zone) => !normalizedQuery || normalizeSearch(`${zone.timeZone} ${zone.offset}`).includes(normalizedQuery))
    .slice(0, 40);
  const selectZone = (timeZone: string) => {
    onChange(timeZone);
    setQuery(timeZone);
    setOpen(false);
  };
  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Escape") setOpen(false);
    if (event.key === "Enter" && open && matches[0]) {
      event.preventDefault();
      selectZone(matches[0].timeZone);
    }
  };

  return <div className="feature-timezone-picker">
    <label htmlFor="automation-time-zone">Schedule time zone</label>
    <div className="timezone-search-field">
      <input id="automation-time-zone" role="combobox" aria-expanded={open} aria-controls="automation-time-zone-options" aria-autocomplete="list" value={query} onFocus={() => setOpen(true)} onChange={(event) => { setQuery(event.target.value); setOpen(true); }} onKeyDown={handleKeyDown} placeholder="Search city or UTC offset" autoComplete="off" />
      <button type="button" aria-label={open ? "Close time zone options" : "Open time zone options"} onClick={() => setOpen((current) => !current)}><ChevronDown size={15} /></button>
    </div>
    {open && <div className="timezone-options" id="automation-time-zone-options" role="listbox" aria-label="IANA time zones">
      {matches.length ? matches.map((zone) => <button type="button" role="option" aria-selected={zone.timeZone === value} key={zone.timeZone} onMouseDown={(event) => event.preventDefault()} onClick={() => selectZone(zone.timeZone)}>
        <span>{zone.timeZone}</span><small>{zone.offset}</small>
      </button>) : <p>No time zones match that search.</p>}
      {matches.length === 40 && <small className="timezone-more">Showing 40 matches. Add a city or offset to narrow the list.</small>}
    </div>}
    <small className="feature-subtle">{query !== value ? `Saved zone remains ${value} until you choose a result. ` : ""}Selected: {value} · {zoneOffsetLabel(value)} today. Daylight-saving changes are applied on the scheduled date; run history is shown in UTC.</small>
  </div>;
}

export function StrategiesPanel({ agentId }: { agentId: string }) {
  const cache = useQueryClient();
  const query = useListAgentStrategies(agentId, {
    query: { queryKey: getListAgentStrategiesQueryKey(agentId), retry: false },
  });
  const create = useCreateAgentStrategy();
  const update = useUpdateAgentStrategy();
  const remove = useDeleteAgentStrategy();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [strategyType, setStrategyType] = useState("take_profit_stop_loss");
  const [riskLevel, setRiskLevel] = useState("medium");
  const [networkId, setNetworkId] = useState("base");
  const [targetAsset, setTargetAsset] = useState("");
  const [quoteAssetAddress, setQuoteAssetAddress] = useState("");
  const [referencePrice, setReferencePrice] = useState("");
  const [positionId, setPositionId] = useState("");
  const [positionProtocol, setPositionProtocol] = useState("");
  const [takeProfitPercent, setTakeProfitPercent] = useState("15");
  const [stopLossPercent, setStopLossPercent] = useState("8");
  const [maxPositionPercent, setMaxPositionPercent] = useState("25");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const liquidityRule = strategyType === "liquidity_management";
  const uniswapPositionsQuery = useListAgentUniswapPositions(agentId, {
    query: {
      queryKey: getListAgentUniswapPositionsQueryKey(agentId),
      enabled: liquidityRule && networkId !== "solana",
      retry: false,
      refetchInterval: 30_000,
    },
  });
  const solanaPositionsQuery = useListAgentSolanaDefiPositions(agentId, {
    query: {
      queryKey: getListAgentSolanaDefiPositionsQueryKey(agentId),
      enabled: liquidityRule && networkId === "solana",
      retry: false,
      refetchInterval: 30_000,
    },
  });
  const activeUniswapPositions = (uniswapPositionsQuery.data ?? [])
    .filter((position) => position.status === "active" && position.networkId === networkId);
  const activeSolanaPositions = (solanaPositionsQuery.data ?? [])
    .filter((position) => position.status === "active");
  const lpPositionsLoading = networkId === "solana"
    ? solanaPositionsQuery.isLoading
    : uniswapPositionsQuery.isLoading;
  const lpPositionsError = networkId === "solana"
    ? solanaPositionsQuery.isError
    : uniswapPositionsQuery.isError;
  const activeLpPositionCount = networkId === "solana"
    ? activeSolanaPositions.length
    : activeUniswapPositions.length;
  const chooseLpPosition = (id: string) => {
    setPositionId(id);
    if (networkId === "solana") {
      const position = activeSolanaPositions.find((item) => item.id === id);
      setPositionProtocol(position?.protocol ?? "");
      if (position) setTargetAsset(position.positionAddress);
      return;
    }
    const position = activeUniswapPositions.find((item) => item.id === id);
    setPositionProtocol(position?.protocol ?? "");
    if (position) setTargetAsset(position.tokenId);
  };

  const resetForm = () => {
    setName("");
    setDescription("");
    setStrategyType("take_profit_stop_loss");
    setRiskLevel("medium");
    setNetworkId("base");
    setTargetAsset("");
    setQuoteAssetAddress("");
    setReferencePrice("");
    setPositionId("");
    setPositionProtocol("");
    setTakeProfitPercent("15");
    setStopLossPercent("8");
    setMaxPositionPercent("25");
    setEditingId(null);
  };
  const save = (event: FormEvent) => {
    event.preventDefault();
    setError("");
    const takeProfit = Number(takeProfitPercent);
    const stopLoss = Number(stopLossPercent);
    const maxPosition = Number(maxPositionPercent);
    const parsedReferencePrice = Number(referencePrice);
    const isSpotNetwork = networkId !== "hyperliquid";
    const isLiquidityRule = strategyType === "liquidity_management";
    const selectedTarget = isLiquidityRule
      ? targetAsset.trim() || positionId
      : targetAsset.trim();
    const isSolanaAddress = (value: string) => /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(value.trim());
    const isEvmAddress = (value: string) => /^0x[a-fA-F0-9]{40}$/.test(value.trim());
    const validTarget = isLiquidityRule
      ? Boolean(positionId && positionProtocol)
      : networkId === "hyperliquid" ||
      networkId === "robinhood-chain" ||
      (networkId === "solana" ? isSolanaAddress(targetAsset) : isEvmAddress(targetAsset));
    const needsQuoteAddress = !isLiquidityRule && isSpotNetwork && networkId !== "robinhood-chain" && networkId !== "solana";
    const validQuoteAddress = networkId === "solana" ||
      !quoteAssetAddress.trim() || isEvmAddress(quoteAssetAddress);
    if ((!isLiquidityRule && !targetAsset.trim()) || !Number.isFinite(takeProfit) || takeProfit <= 0 || takeProfit > 10000 ||
        !Number.isFinite(stopLoss) || stopLoss <= 0 || stopLoss > 100 ||
        !Number.isFinite(maxPosition) || maxPosition <= 0 || maxPosition > 100 ||
        (!isLiquidityRule && isSpotNetwork && (!Number.isFinite(parsedReferencePrice) || parsedReferencePrice <= 0)) ||
        !validTarget || (needsQuoteAddress && !quoteAssetAddress.trim()) || !validQuoteAddress) {
      setError("Use a valid target address or market, add a positive reference price, and enter a quote-token address where required. Take profit is 0–10,000%; cut loss and maximum position are 0–100%.");
      return;
    }
    const data = {
      name: name.trim(),
      description: description.trim(),
      configuration: {
        schemaVersion: 2,
        strategyType,
        riskLevel,
        networkId,
        targetAsset: selectedTarget,
        ...(isLiquidityRule ? { positionId, positionProtocol } : {}),
        ...(!isLiquidityRule && isSpotNetwork ? {
          ...(quoteAssetAddress.trim() ? { quoteAssetAddress: quoteAssetAddress.trim() } : {}),
          referencePrice: parsedReferencePrice,
        } : {}),
        takeProfitPercent: takeProfit,
        stopLossPercent: stopLoss,
        maxPositionPercent: maxPosition,
        actionMode: "owner_approval",
      },
    };
    const onSuccess = async () => {
      resetForm();
      await cache.invalidateQueries({ queryKey: getListAgentStrategiesQueryKey(agentId) });
      await cache.invalidateQueries({ queryKey: getListAgentActivityQueryKey(agentId) });
    };
    if (editingId) {
      update.mutate({ agentId, strategyId: editingId, data }, {
        onSuccess,
        onError: () => setError("The strategy draft could not be saved."),
      });
    } else {
      create.mutate({ agentId, data }, {
        onSuccess,
        onError: () => setError("The strategy draft could not be saved."),
      });
    }
  };
  const edit = (strategy: NonNullable<typeof query.data>[number]) => {
    setName(strategy.name);
    setDescription(strategy.description);
    setStrategyType(String(strategy.configuration.strategyType ?? "take_profit_stop_loss"));
    setRiskLevel(String(strategy.configuration.riskLevel ?? "medium"));
    setNetworkId(String(strategy.configuration.networkId ?? "base"));
    setTargetAsset(String(strategy.configuration.targetAsset ?? ""));
    setQuoteAssetAddress(String(strategy.configuration.quoteAssetAddress ?? ""));
    setReferencePrice(String(strategy.configuration.referencePrice ?? ""));
    setPositionId(String(strategy.configuration.positionId ?? ""));
    setPositionProtocol(String(strategy.configuration.positionProtocol ?? ""));
    setTakeProfitPercent(String(strategy.configuration.takeProfitPercent ?? 15));
    setStopLossPercent(String(strategy.configuration.stopLossPercent ?? 8));
    setMaxPositionPercent(String(strategy.configuration.maxPositionPercent ?? 25));
    setEditingId(strategy.id);
    setError("");
  };
  const deleteStrategy = (id: string) => {
    if (!window.confirm("Delete this saved strategy draft?")) return;
    remove.mutate({ agentId, strategyId: id }, {
      onSuccess: async () => {
        await cache.invalidateQueries({ queryKey: getListAgentStrategiesQueryKey(agentId) });
        await cache.invalidateQueries({ queryKey: getListAgentActivityQueryKey(agentId) });
      },
      onError: () => setError("The strategy draft could not be deleted."),
    });
  };

  return <div className="feature-panel-body strategy-panel-body">
     <p className="feature-note"><ShieldCheck size={15} /> Save take-profit and cut-loss checks for a specific token or an active LP position you own. Link the rule under Automations to receive scheduled reports. Uniswap V3 returns use token1 units and exclude fees; Solana positions without a verified entry baseline are clearly marked not evaluated. No transaction is created or sent.</p>
    <form className="feature-form" onSubmit={save}>
      <div className="feature-form-heading"><h3>{editingId ? "Edit strategy draft" : "New strategy draft"}</h3>{editingId && <button className="btn btn-quiet" type="button" onClick={resetForm}>Cancel edit</button>}</div>
      <label>Strategy name<input required maxLength={100} value={name} onChange={(event) => setName(event.target.value)} placeholder="e.g. Weekly portfolio review" /></label>
      <label>Description<textarea maxLength={2000} rows={3} value={description} onChange={(event) => setDescription(event.target.value)} placeholder="Describe the strategy’s goal and boundaries." /></label>
      <div className="feature-form-grid">
        <label>Rule type<select value={strategyType} onChange={(event) => {
          const nextType = event.target.value;
          setStrategyType(nextType);
          setPositionId("");
          setPositionProtocol("");
          setTargetAsset("");
          if (nextType === "liquidity_management" && networkId === "hyperliquid") setNetworkId("base");
        }}><option value="take_profit_stop_loss">Take profit / cut loss</option><option value="liquidity_management">Liquidity position</option><option value="perpetual_risk">Perpetual position</option><option value="allocation_plan">Portfolio allocation</option></select></label>
        <label>Network<select value={networkId} onChange={(event) => {
          setNetworkId(event.target.value);
          setPositionId("");
          setPositionProtocol("");
          setTargetAsset("");
        }}><option value="ethereum">Ethereum</option><option value="base">Base</option><option value="bnb-smart-chain">BNB Smart Chain</option><option value="robinhood-chain">Robinhood Chain</option><option value="elysium">Elysium</option><option value="solana">Solana</option>{!liquidityRule && <option value="hyperliquid">Hyperliquid</option>}</select></label>
      </div>
      {liquidityRule ? <>
        <label>Active LP position<select required value={positionId} onChange={(event) => chooseLpPosition(event.target.value)}><option value="">Choose an active position</option>{networkId === "solana"
          ? activeSolanaPositions.map((position) => <option key={position.id} value={position.id}>{position.protocol === "orca" ? "Orca" : "Meteora"} · {position.tokenA.symbol}/{position.tokenB.symbol} · {position.positionAddress.slice(0, 7)}…</option>)
          : activeUniswapPositions.map((position) => <option key={position.id} value={position.id}>{position.protocol} · #{position.tokenId} · {position.token0Address.slice(0, 7)}…/{position.token1Address.slice(0, 7)}…</option>)}</select><small className="feature-subtle">{lpPositionsLoading
            ? networkId === "solana" ? "Checking active owner positions on Solana…" : "Loading tracked Uniswap positions…"
            : lpPositionsError
              ? networkId === "solana" ? "Solana positions could not be verified. Refresh Portfolio and try again." : "Uniswap positions could not be loaded. Try again."
              : networkId === "solana"
                ? "Solana positions without a recorded entry baseline will show a clear “not evaluated” result."
                : "Uniswap V3 returns are measured in token1 units and exclude LP fees; unsupported or incomplete positions will not be evaluated."}</small></label>
        {!lpPositionsLoading && !lpPositionsError && activeLpPositionCount === 0 && <small className="feature-subtle">No active LP positions were found for this agent and network.</small>}
      </>
        : <label>{networkId === "hyperliquid" ? "Hyperliquid market" : networkId === "robinhood-chain" ? "Robinhood ticker or token address" : networkId === "solana" ? "Token mint address" : "Token contract address"}<input required maxLength={48} value={targetAsset} onChange={(event) => setTargetAsset(event.target.value)} placeholder={networkId === "hyperliquid" ? "e.g. ETH" : networkId === "robinhood-chain" ? "e.g. AAPL or 0x…" : networkId === "solana" ? "Paste the exact Solana mint" : "Paste the exact 0x contract"} /></label>}
      {!liquidityRule && networkId !== "hyperliquid" && <div className="feature-form-grid">
        {networkId !== "robinhood-chain" && networkId !== "solana" && <label>Quote token contract address<input required maxLength={48} value={quoteAssetAddress} onChange={(event) => setQuoteAssetAddress(event.target.value)} placeholder="Paste the exact 0x quote token" /></label>}
        {networkId === "robinhood-chain" && <label>Optional quote token address<input maxLength={48} value={quoteAssetAddress} onChange={(event) => setQuoteAssetAddress(event.target.value)} placeholder="Required for tokens without Robinhood stock prices" /></label>}
        <label>Reference price {networkId === "robinhood-chain" || networkId === "solana" ? "(USD per token)" : "(per quote token)"}<input type="number" min="0.00000001" step="any" required value={referencePrice} onChange={(event) => setReferencePrice(event.target.value)} placeholder="Enter your entry or reference price" /></label>
      </div>}
      <div className="feature-form-grid">
        <label>Take profit trigger (%)<input type="number" min="0.01" max="10000" step="0.01" required value={takeProfitPercent} onChange={(event) => setTakeProfitPercent(event.target.value)} /></label>
        <label>Cut loss trigger (%)<input type="number" min="0.01" max="100" step="0.01" required value={stopLossPercent} onChange={(event) => setStopLossPercent(event.target.value)} /></label>
        {!liquidityRule && <label>Maximum position (%)<input type="number" min="0.01" max="100" step="0.01" required value={maxPositionPercent} onChange={(event) => setMaxPositionPercent(event.target.value)} /></label>}
        <label>Risk preference<select value={riskLevel} onChange={(event) => setRiskLevel(event.target.value)}><option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option></select></label>
      </div>
      <small className="feature-subtle">Spot checks use verified token prices and balances; position limits require a complete priced portfolio. Liquidity checks require an active owner-verified position. Uniswap V3 returns are shown in token1 units with fees excluded; Solana LP checks remain not evaluated when an entry baseline is missing. Hyperliquid risk uses its verified position snapshot. All checks are reports only and never submit orders.</small>
      {error && <ErrorMessage>{error}</ErrorMessage>}
      <button className="btn btn-primary" type="submit" disabled={!name.trim() || create.isPending || update.isPending}>
        <Check size={14} />{create.isPending || update.isPending ? "Saving…" : editingId ? "Save changes" : "Save draft"}
      </button>
    </form>
    <section className="feature-list" aria-label="Saved strategy drafts">
      <div className="feature-list-heading"><h3>Saved strategies</h3><button className="btn btn-outline" type="button" onClick={() => void query.refetch()} disabled={query.isFetching}><RefreshCw size={13} />Refresh</button></div>
      {query.isLoading && <div className="feature-loading">Loading strategies…</div>}
      {query.isError && <div className="feature-empty"><p>Strategies could not be loaded.</p><button className="btn btn-outline" onClick={() => void query.refetch()}>Try again</button></div>}
      {!query.isLoading && !query.isError && query.data?.length === 0 && <div className="feature-empty"><p>No strategy drafts saved yet.</p></div>}
      {query.data?.map((strategy) => <article className="feature-record" key={strategy.id}>
        <div className="feature-record-main"><div className="feature-record-title"><b>{strategy.name}</b><span className="status neutral">Saved rule</span></div>
          {strategy.description && <p>{strategy.description}</p>}
          <small>{String(strategy.configuration.strategyType ?? "Rule").replaceAll("_", " ")} · {String(strategy.configuration.positionProtocol ?? strategy.configuration.targetAsset ?? "No asset")} · {String(strategy.configuration.networkId ?? "Network not set")} · TP {String(strategy.configuration.takeProfitPercent ?? "—")}% · cut loss {String(strategy.configuration.stopLossPercent ?? "—")}% · {String(strategy.configuration.riskLevel ?? "medium")} risk · owner approval · Updated {formatDate(strategy.updatedAt)}</small>
        </div>
        <div className="feature-record-actions"><button className="btn btn-outline" onClick={() => edit(strategy)}>Edit</button><button className="btn btn-quiet" aria-label={`Delete ${strategy.name}`} onClick={() => deleteStrategy(strategy.id)} disabled={remove.isPending}><Trash2 size={15} /></button></div>
      </article>)}
    </section>
  </div>;
}

export function AutomationsPanel({ agentId }: { agentId: string }) {
  const cache = useQueryClient();
  const query = useListAgentAutomations(agentId, {
    query: { queryKey: getListAgentAutomationsQueryKey(agentId), retry: false },
  });
  const strategiesQuery = useListAgentStrategies(agentId, {
    query: { queryKey: getListAgentStrategiesQueryKey(agentId), retry: false },
  });
  const create = useCreateAgentAutomation();
  const update = useUpdateAgentAutomation();
  const remove = useDeleteAgentAutomation();
  const [name, setName] = useState("");
  const [instruction, setInstruction] = useState("");
  const [strategyId, setStrategyId] = useState("");
  const [cadence, setCadence] = useState<"hourly" | "daily" | "weekly">("daily");
  const [timeZone, setTimeZone] = useState(() => {
    const local = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return timeZoneList.some((zone) => zone.timeZone === local) ? local : "UTC";
  });
  const [error, setError] = useState("");

  const save = (event: FormEvent) => {
    event.preventDefault();
    setError("");
    const strategy = strategiesQuery.data?.find((item) => item.id === strategyId);
    const strategySnapshot = strategy ? {
      name: strategy.name,
      strategyType: String(strategy.configuration.strategyType ?? "take_profit_stop_loss"),
      networkId: String(strategy.configuration.networkId ?? ""),
      targetAsset: String(strategy.configuration.targetAsset ?? ""),
      ...(typeof strategy.configuration.positionId === "string"
        ? { positionId: strategy.configuration.positionId }
        : {}),
      ...(typeof strategy.configuration.positionProtocol === "string"
        ? { positionProtocol: strategy.configuration.positionProtocol }
        : {}),
      ...(typeof strategy.configuration.quoteAssetAddress === "string"
        ? { quoteAssetAddress: strategy.configuration.quoteAssetAddress }
        : {}),
      ...(strategy.configuration.referencePrice !== undefined
        ? { referencePrice: String(strategy.configuration.referencePrice) }
        : {}),
      takeProfitPercent: Number(strategy.configuration.takeProfitPercent ?? 0),
      stopLossPercent: Number(strategy.configuration.stopLossPercent ?? 0),
      maxPositionPercent: Number(strategy.configuration.maxPositionPercent ?? 0),
    } : null;
    const scheduledInstruction = strategySnapshot
      ? `${instruction.trim()}\n\nStrategy rule snapshot: ${JSON.stringify(strategySnapshot)}\nReport whether the verified data can evaluate this rule and whether a threshold is reached. If required price or position data is unavailable, say so clearly. Do not create, sign, or send an order.`
      : instruction.trim();
    if (scheduledInstruction.length > 4000) {
      setError("Shorten the instructions or choose a shorter strategy name so the saved task stays within 4,000 characters.");
      return;
    }
    create.mutate({
      agentId,
      data: { name: name.trim(), instruction: scheduledInstruction, cadence, timeZone: timeZone.trim() },
    }, {
      onSuccess: async () => {
        setName("");
        setInstruction("");
        setStrategyId("");
        await cache.invalidateQueries({ queryKey: getListAgentAutomationsQueryKey(agentId) });
        await cache.invalidateQueries({ queryKey: getListAgentActivityQueryKey(agentId) });
      },
      onError: () => setError("The automation could not be saved."),
    });
  };
  const setStatus = (automationId: string, status: "active" | "paused") => {
    setError("");
    update.mutate({ agentId, automationId, data: { status } }, {
      onSuccess: async () => {
        await cache.invalidateQueries({ queryKey: getListAgentAutomationsQueryKey(agentId) });
        await cache.invalidateQueries({ queryKey: getListAgentActivityQueryKey(agentId) });
      },
      onError: () => setError("The automation status could not be changed."),
    });
  };
  const deleteAutomation = (automationId: string, title: string) => {
    if (!window.confirm(`Delete “${title}” and its schedule?`)) return;
    remove.mutate({ agentId, automationId }, {
      onSuccess: async () => {
        await cache.invalidateQueries({ queryKey: getListAgentAutomationsQueryKey(agentId) });
        await cache.invalidateQueries({ queryKey: getListAgentActivityQueryKey(agentId) });
      },
      onError: () => setError("The automation could not be deleted."),
    });
  };

  return <div className="feature-panel-body automation-panel-body">
    <p className="feature-note"><ShieldCheck size={15} /> Scheduled automations run on the server and save a report. They do not sign or send transactions; every action still needs a verified preview and your approval.</p>
    <form className="feature-form" onSubmit={save}>
      <div className="feature-form-heading"><h3>Create a scheduled task</h3></div>
      <label>Task name<input required maxLength={100} value={name} onChange={(event) => setName(event.target.value)} placeholder="e.g. Morning market summary" /></label>
      <label>Instructions<textarea required maxLength={4000} rows={4} value={instruction} onChange={(event) => setInstruction(event.target.value)} placeholder="What should the agent review and report?" /></label>
      <label>Link a saved strategy (optional)<select value={strategyId} onChange={(event) => setStrategyId(event.target.value)}><option value="">No linked strategy</option>{strategiesQuery.data?.map((strategy) => <option key={strategy.id} value={strategy.id}>{strategy.name} · {String(strategy.configuration.targetAsset ?? "asset not set")}</option>)}</select><small className="feature-subtle">This saves a snapshot of the current rules in the scheduled task. Update the task if you later change the strategy.</small></label>
      <label>Run interval<select value={cadence} onChange={(event) => setCadence(event.target.value as typeof cadence)}><option value="hourly">Every hour</option><option value="daily">Every 24 hours</option><option value="weekly">Every 7 days</option></select></label>
      <TimeZonePicker value={timeZone} onChange={setTimeZone} />
      {error && <ErrorMessage>{error}</ErrorMessage>}
      <button className="btn btn-primary" type="submit" disabled={!name.trim() || !instruction.trim() || create.isPending}><Plus size={14} />{create.isPending ? "Saving…" : "Save paused task"}</button>
    </form>
    <section className="feature-list" aria-label="Scheduled tasks">
      <div className="feature-list-heading"><h3>Scheduled tasks</h3><button className="btn btn-outline" type="button" onClick={() => void query.refetch()} disabled={query.isFetching}><RefreshCw size={13} />Refresh</button></div>
      {query.isLoading && <div className="feature-loading">Loading scheduled tasks…</div>}
      {query.isError && <div className="feature-empty"><p>Scheduled tasks could not be loaded.</p><button className="btn btn-outline" onClick={() => void query.refetch()}>Try again</button></div>}
      {!query.isLoading && !query.isError && query.data?.length === 0 && <div className="feature-empty"><p>No scheduled tasks saved yet.</p></div>}
      {query.data?.map((automation) => <article className="feature-record" key={automation.id}>
        <div className="feature-record-main"><div className="feature-record-title"><b>{automation.name}</b><span className={`status ${automation.status === "active" ? "green" : automation.status === "failed" ? "red" : automation.status === "running" ? "violet" : "neutral"}`}>{automation.status === "running" ? "Running" : automation.status === "active" ? "Active" : automation.status === "failed" ? "Needs attention" : "Paused"}</span></div>
          <p>{automation.instruction}</p>
           <small>{automation.cadence} · Schedule zone: {automation.timeZone} · Next run {formatDate(automation.nextRunAt)}{automation.lastRunAt ? ` · Last run ${formatDate(automation.lastRunAt)}` : ""}</small>
          {automation.lastError && <p className="feature-error">{automation.lastError}</p>}
          {automation.lastResult && <details className="automation-result"><summary>Latest report</summary><p>{automation.lastResult}</p></details>}
        </div>
        <div className="feature-record-actions"><button className="btn btn-outline" onClick={() => setStatus(automation.id, automation.status === "active" || automation.status === "running" ? "paused" : "active")} disabled={update.isPending}>{automation.status === "active" || automation.status === "running" ? "Pause" : "Activate"}</button><button className="btn btn-quiet" aria-label={`Delete ${automation.name}`} onClick={() => deleteAutomation(automation.id, automation.name)} disabled={remove.isPending}><Trash2 size={15} /></button></div>
      </article>)}
    </section>
  </div>;
}

export function ActivityPanel({ agentId }: { agentId: string }) {
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("all");
  const query = useListAgentActivity(agentId, {
    query: { queryKey: getListAgentActivityQueryKey(agentId), retry: false },
  });
  const items = query.data?.items ?? [];
  const categories = Array.from(new Set(items.map(item => item.category)));
  const filteredItems = items.filter(item => (category === "all" || item.category === category) && `${item.summary} ${item.category}`.toLowerCase().includes(search.toLowerCase()));
  return <div className="feature-panel-body">
    <div className="activity-controls"><div className="activity-tabs" role="tablist" aria-label="Activity categories"><button className={category === "all" ? "selected" : ""} onClick={() => setCategory("all")}>All activity</button>{categories.map(item => <button className={category === item ? "selected" : ""} key={item} onClick={() => setCategory(item)}>{item.replaceAll("_", " ")}</button>)}</div><label className="activity-search"><span className="sr-only">Search activity</span><input value={search} onChange={event => setSearch(event.target.value)} placeholder="Search activity…" data-testid="input-search-activity" /></label></div>
    <div className="feature-list-heading"><h3>Recent activity</h3><button className="btn btn-outline" onClick={() => void query.refetch()} disabled={query.isFetching}><RefreshCw size={13} />Refresh</button></div>
    {query.isLoading && <div className="feature-loading">Loading activity…</div>}
    {query.isError && <div className="feature-empty"><p>Activity could not be loaded.</p><button className="btn btn-outline" onClick={() => void query.refetch()}>Try again</button></div>}
    {!query.isLoading && !query.isError && items.length === 0 && <div className="feature-empty"><p>There is no recorded activity yet.</p></div>}
    {!query.isLoading && !query.isError && items.length > 0 && filteredItems.length === 0 && <div className="feature-empty"><p>No recorded events match this search.</p></div>}
    {filteredItems.map((item) => <article className="activity-record" key={item.id}>
      <span className={`activity-dot activity-${item.category}`} />
      <div><b>{item.summary}</b><small>{item.category} · {formatDate(item.createdAt)}</small></div>
    </article>)}
    {query.data?.nextCursor && <p className="feature-subtle">Showing the latest 50 events. Older activity remains stored.</p>}
  </div>;
}

const availableScopes: Array<{ value: AgentMcpScope; label: string }> = [
  { value: "profile:read", label: "Read agent identity" },
  { value: "portfolio:read", label: "Read current balances" },
  { value: "activity:read", label: "Read recent activity" },
] as const;

export function McpPanel({ agentId, apiBaseUrl }: { agentId: string; apiBaseUrl: string }) {
  const cache = useQueryClient();
  const query = useListAgentMcpTokens(agentId, {
    query: { queryKey: getListAgentMcpTokensQueryKey(agentId), retry: false },
  });
  const create = useCreateAgentMcpToken();
  const revoke = useRevokeAgentMcpToken();
  const rotate = useRotateAgentMcpToken();
  const [label, setLabel] = useState("");
  const [scopes, setScopes] = useState<AgentMcpScope[]>(availableScopes.map((scope) => scope.value));
  const [issuedToken, setIssuedToken] = useState("");
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const endpoint = `${apiBaseUrl.replace(/\/+$/, "")}/mcp/${agentId}`;

  const issue = (event: FormEvent) => {
    event.preventDefault();
    setError("");
    setIssuedToken("");
    create.mutate({ agentId, data: { label: label.trim(), scopes, expiresInDays: 30 } }, {
      onSuccess: async (result) => {
        setIssuedToken(result.token);
        setLabel("");
        await cache.invalidateQueries({ queryKey: getListAgentMcpTokensQueryKey(agentId) });
        await cache.invalidateQueries({ queryKey: getListAgentActivityQueryKey(agentId) });
      },
      onError: () => setError("The MCP token could not be created."),
    });
  };
  const revokeToken = (tokenId: string, tokenLabel: string) => {
    if (!window.confirm(`Revoke the “${tokenLabel}” MCP token?`)) return;
    revoke.mutate({ agentId, tokenId }, {
      onSuccess: async () => {
        await cache.invalidateQueries({ queryKey: getListAgentMcpTokensQueryKey(agentId) });
        await cache.invalidateQueries({ queryKey: getListAgentActivityQueryKey(agentId) });
      },
      onError: () => setError("The MCP token could not be revoked."),
    });
  };
  const rotateToken = (tokenId: string, tokenLabel: string) => {
    if (!window.confirm(`Replace “${tokenLabel}” now? Existing MCP clients will stop working until updated.`)) return;
    setError("");
    setIssuedToken("");
    rotate.mutate({ agentId, tokenId }, {
      onSuccess: async (result) => {
        setIssuedToken(result.token);
        await cache.invalidateQueries({ queryKey: getListAgentMcpTokensQueryKey(agentId) });
        await cache.invalidateQueries({ queryKey: getListAgentActivityQueryKey(agentId) });
      },
      onError: () => setError("The MCP token could not be rotated. It may already be revoked or expired."),
    });
  };
  const copy = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setError("Clipboard access was denied. Select and copy the value instead.");
    }
  };

  return <div className="feature-panel-body">
    <p className="feature-note"><ShieldCheck size={15} /> MCP tokens are shown only once, stored as hashes, expire after 30 days, and grant read-only access to selected data. Live connections, tool catalog, request logs, and usage metrics are not exposed by this dashboard API.</p>
    <section className="mcp-endpoint-card">
      <div><b>Streamable HTTP endpoint</b><code>{endpoint}</code></div>
      <button className="btn btn-outline" onClick={() => void copy(endpoint)}><Copy size={13} />{copied ? "Copied" : "Copy endpoint"}</button>
    </section>
    <div className="mcp-instructions">
      <b>Client request</b>
      <pre>{`POST ${endpoint}\nAuthorization: Bearer <token>\nMCP-Protocol-Version: 2025-03-26\nContent-Type: application/json\nAccept: application/json, text/event-stream\n\n{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"tools/list\"}`}</pre>
      <a href="https://modelcontextprotocol.io/specification/2025-03-26/basic/transports#streamable-http" target="_blank" rel="noreferrer">Streamable HTTP protocol <ExternalLink size={12} /></a>
    </div>
    <form className="feature-form" onSubmit={issue}>
      <div className="feature-form-heading"><h3>Issue a read-only token</h3></div>
      <label>Token label<input required maxLength={80} value={label} onChange={(event) => setLabel(event.target.value)} placeholder="e.g. Local MCP client" /></label>
      <fieldset className="scope-picker"><legend>Allowed data</legend>{availableScopes.map((scope) => <label key={scope.value}><input type="checkbox" checked={scopes.includes(scope.value)} onChange={(event) => setScopes((current) => event.target.checked ? [...current, scope.value] : current.filter((value) => value !== scope.value))} />{scope.label}</label>)}</fieldset>
      {error && <ErrorMessage>{error}</ErrorMessage>}
      <button className="btn btn-primary" type="submit" disabled={!label.trim() || scopes.length === 0 || create.isPending}><Plus size={14} />{create.isPending ? "Creating…" : "Create token"}</button>
    </form>
    {issuedToken && <section className="one-time-token" aria-live="polite"><div><b>Copy this token now</b><p>It cannot be viewed again after you leave this page.</p></div><code>{issuedToken}</code><button className="btn btn-outline" onClick={() => void copy(issuedToken)}><Copy size={13} />Copy token</button></section>}
    <section className="feature-list" aria-label="MCP tokens">
      <div className="feature-list-heading"><h3>Issued tokens</h3><button className="btn btn-outline" onClick={() => void query.refetch()} disabled={query.isFetching}><RefreshCw size={13} />Refresh</button></div>
      {query.isLoading && <div className="feature-loading">Loading tokens…</div>}
      {query.isError && <div className="feature-empty"><p>MCP tokens could not be loaded.</p><button className="btn btn-outline" onClick={() => void query.refetch()}>Try again</button></div>}
      {!query.isLoading && !query.isError && query.data?.length === 0 && <div className="feature-empty"><p>No MCP tokens issued yet.</p></div>}
      {query.data?.map((token) => {
        const expired = new Date(token.expiresAt).getTime() <= Date.now();
        const isActive = !token.revokedAt && !expired;
        return <article className="feature-record" key={token.id}>
          <div className="feature-record-main"><div className="feature-record-title"><b>{token.label}</b><span className={`status ${isActive ? "green" : "neutral"}`}>{isActive ? "Active" : expired ? "Expired" : "Revoked"}</span></div>
            <p>{token.scopes.join(", ")}</p><small>Expires {formatDate(token.expiresAt)}{token.lastUsedAt ? ` · Last used ${formatDate(token.lastUsedAt)}` : " · Not used yet"}</small>
          </div>
          {isActive && <div className="feature-record-actions">
            <button className="btn btn-quiet" onClick={() => rotateToken(token.id, token.label)} disabled={rotate.isPending} aria-label={`Rotate ${token.label}`} title="Replace token"><RotateCw size={15} /></button>
            <button className="btn btn-quiet" onClick={() => revokeToken(token.id, token.label)} disabled={revoke.isPending || rotate.isPending} aria-label={`Revoke ${token.label}`} title="Revoke token"><Trash2 size={15} /></button>
          </div>}
        </article>;
      })}
    </section>
  </div>;
}
