import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  getGetAgentBridgeCatalogQueryKey,
  getGetAgentBridgeQueryKey,
  getGetAgentWorkspacePortfolioQueryKey,
  getGetAgentWorkspaceWalletsQueryKey,
  getListAgentActivityQueryKey,
  getListAgentBridgesQueryKey,
  useCancelAgentBridge,
  useConfirmAgentBridge,
  useCreateAgentBridge,
  useGetAgentBridge,
  useGetAgentBridgeCatalog,
  useGetAgentWorkspaceWallets,
  useListAgentBridges,
  type AgentBridge,
  type AgentBridgeCatalogChain,
  type AgentBridgeInput,
} from '@selfonom/api-client';
import { AlertCircle, ArrowDown, ArrowLeftRight, ArrowRight, Check, Clock3, LoaderCircle, RefreshCw, ShieldCheck, TriangleAlert } from 'lucide-react';
import { formatUtcDateTime } from '../lib/utc-date';
import type { ChatActionPrefill } from '../lib/chat-action-intent';

type Props = { agentId: string; prefill?: ChatActionPrefill; requireExplicitAssets?: boolean };
const displayDate = (value?: string | null) => {
  if (!value) return 'Not available';
  return formatUtcDateTime(value, 'Not available');
};
const short = (value?: string | null) => value ? (value.length > 22 ? `${value.slice(0, 9)}…${value.slice(-7)}` : value) : 'Not provided';
const statuses: Record<string, string> = {
  awaiting_approval: 'Awaiting approval', submitted: 'Source submitted', source_confirmed: 'Source confirmed',
  settling: 'Settling on destination', confirmed: 'Bridge confirmed', failed: 'Failed',
  refunded: 'Refunded', expired: 'Quote expired', cancelled: 'Cancelled', recovery_required: 'Recovery required',
};
const activeStates = ['submitted', 'source_confirmed', 'settling', 'recovery_required'];
const amountPattern = /^[0-9]+(?:\.[0-9]+)?$/;
function errorText(error: unknown): string | null {
  if (error && typeof error === 'object') {
    const response = error as { data?: { error?: unknown }; error?: unknown };
    if (typeof response.data?.error === 'string') return response.data.error;
    if (typeof response.error === 'string') return response.error;
  }
  if (error instanceof Error && error.message) return error.message;
  return null;
}

export function BridgePage({ agentId, prefill, requireExplicitAssets = false }: Props) {
  const cache = useQueryClient();
  const catalog = useGetAgentBridgeCatalog(agentId, { query: { queryKey: getGetAgentBridgeCatalogQueryKey(agentId), enabled: true, refetchInterval: 300000, retry: false } });
  const bridges = useListAgentBridges(agentId, { query: { queryKey: getListAgentBridgesQueryKey(agentId), enabled: true, refetchInterval: 12000, retry: false } });
  const wallets = useGetAgentWorkspaceWallets(agentId, { query: { queryKey: getGetAgentWorkspaceWalletsQueryKey(agentId), enabled: true, retry: false } });
  const create = useCreateAgentBridge();
  const confirm = useConfirmAgentBridge();
  const cancel = useCancelAgentBridge();
  const [originId, setOriginId] = useState(prefill?.originNetworkId ?? (requireExplicitAssets ? '' : ''));
  const [destinationId, setDestinationId] = useState(prefill?.destinationNetworkId ?? '');
  const [originCurrency, setOriginCurrency] = useState('');
  const [destinationCurrency, setDestinationCurrency] = useState('');
  const [amount, setAmount] = useState('');
  const [slippageBps, setSlippageBps] = useState('50');
  const [selectedId, setSelectedId] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [now, setNow] = useState(Date.now);
  const requestKeyRef = useRef({ fingerprint: '', key: '' });
  const chatPrefillApplied = useRef(false);
  const selected = useGetAgentBridge(agentId, selectedId, {
    query: {
      queryKey: getGetAgentBridgeQueryKey(agentId, selectedId),
      enabled: Boolean(selectedId),
      retry: false,
      refetchInterval: (query) => activeStates.includes(query.state.data?.status ?? '') ? 5000 : false,
    },
  });
  const chains = useMemo(() => (catalog.data?.chains ?? []).filter((chain) => !chain.disabled), [catalog.data?.chains]);
  const origin = chains.find((chain) => chain.networkId === originId);
  const destination = chains.find((chain) => chain.networkId === destinationId);
  const originTokens = origin?.tokens.filter((token) => token.verified) ?? [];
  const destinationTokens = destination?.tokens.filter((token) => token.verified) ?? [];
  const bridge = selected.data;
  const expired = Boolean(bridge && bridge.status === 'awaiting_approval' && new Date(bridge.quoteExpiresAt).getTime() <= now);
  const currentStep = bridge?.steps.find((step) => step.index === bridge.currentStepIndex);
  const reviewable = bridge?.status === 'awaiting_approval' && currentStep?.status === 'awaiting_approval' && !expired;
  const retryable = bridge?.status === 'submitted' && currentStep?.status === 'submitted' && Boolean(currentStep.transactionHash);
  const cancellable = Boolean(bridge && bridge.status === 'awaiting_approval' && bridge.steps.every((step) => step.status === 'awaiting_approval' && !step.transactionHash));

  useEffect(() => {
    if (!bridge || bridge.status !== 'awaiting_approval') return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [bridge?.id, bridge?.status]);

  useEffect(() => {
    if (chains.length === 0) return;
    if (!requireExplicitAssets && !chains.some((chain) => chain.networkId === originId)) {
      setOriginId(chains[0].networkId);
      setOriginCurrency('');
    }
    if (!requireExplicitAssets && (!chains.some((chain) => chain.networkId === destinationId) || destinationId === originId)) {
      const next = chains.find((chain) => chain.networkId !== originId);
      setDestinationId(next?.networkId ?? '');
      setDestinationCurrency('');
    }
    if (requireExplicitAssets) {
      if (!chains.some((chain) => chain.networkId === originId)) setOriginId('');
      if (!chains.some((chain) => chain.networkId === destinationId) || destinationId === originId) setDestinationId('');
    }
  }, [chains, originId, destinationId, requireExplicitAssets]);
  useEffect(() => {
    if (originTokens.length && !originTokens.some((token) => token.address === originCurrency) && !requireExplicitAssets) setOriginCurrency(originTokens[0].address);
    if (!originTokens.length) setOriginCurrency('');
  }, [originId, originTokens, originCurrency, requireExplicitAssets]);
  useEffect(() => {
    if (destinationTokens.length && !destinationTokens.some((token) => token.address === destinationCurrency) && !requireExplicitAssets) setDestinationCurrency(destinationTokens[0].address);
    if (!destinationTokens.length) setDestinationCurrency('');
  }, [destinationId, destinationTokens, destinationCurrency, requireExplicitAssets]);
  useEffect(() => {
    if (!requireExplicitAssets || chatPrefillApplied.current || !prefill || !chains.length) return;
    const source = chains.find((chain) => chain.networkId === prefill.originNetworkId);
    const target = chains.find((chain) => chain.networkId === prefill.destinationNetworkId && chain.networkId !== source?.networkId);
    if (!source || !target) return;
    setOriginId(source.networkId);
    setDestinationId(target.networkId);
    const sourceMatches = prefill.tokenInAddress
      ? source.tokens.filter((token) => token.verified && token.address.toLowerCase() === prefill.tokenInAddress!.toLowerCase())
      : [];
    const targetMatches = prefill.tokenOutAddress
      ? target.tokens.filter((token) => token.verified && token.address.toLowerCase() === prefill.tokenOutAddress!.toLowerCase())
      : [];
    if (sourceMatches.length === 1) {
      setOriginCurrency(sourceMatches[0]!.address);
      if (prefill.amount) setAmount(prefill.amount);
    }
    if (targetMatches.length === 1) {
      setDestinationCurrency(targetMatches[0]!.address);
    }
    chatPrefillApplied.current = true;
  }, [chains, prefill, requireExplicitAssets]);

  const invalidate = (id?: string) => {
    void cache.invalidateQueries({ queryKey: getListAgentBridgesQueryKey(agentId) });
    if (id) void cache.invalidateQueries({ queryKey: getGetAgentBridgeQueryKey(agentId, id) });
    void cache.invalidateQueries({ queryKey: getGetAgentWorkspaceWalletsQueryKey(agentId) });
    void cache.invalidateQueries({ queryKey: getGetAgentWorkspacePortfolioQueryKey(agentId) });
    void cache.invalidateQueries({ queryKey: getListAgentActivityQueryKey(agentId) });
  };
  const refresh = () => {
    void catalog.refetch();
    void bridges.refetch();
    if (selectedId) void selected.refetch();
  };
  const requestQuote = (event: FormEvent) => {
    event.preventDefault();
    setError('');
    setMessage('');
    const slippage = Number(slippageBps);
    if (!origin || !destination || originId === destinationId || !originCurrency || !destinationCurrency || !amountPattern.test(amount) || Number(amount) <= 0 || !Number.isInteger(slippage) || slippage < 1 || slippage > 200) {
      setError('Choose a supported network and verified asset pair, enter a positive amount, and set slippage from 1 to 200 bps.');
      return;
    }
    const fingerprint = JSON.stringify({
      originNetworkId: origin.networkId,
      destinationNetworkId: destination.networkId,
      originCurrency,
      destinationCurrency,
      amount: amount.trim(),
      slippageBps: slippage,
    });
    if (requestKeyRef.current.fingerprint !== fingerprint) {
      requestKeyRef.current = { fingerprint, key: crypto.randomUUID() };
    }
    const input: AgentBridgeInput = {
      requestKey: requestKeyRef.current.key,
      originNetworkId: origin.networkId as AgentBridgeInput['originNetworkId'],
      destinationNetworkId: destination.networkId as AgentBridgeInput['destinationNetworkId'],
      originCurrency,
      destinationCurrency,
      amount: amount.trim(),
      slippageBps: slippage,
    };
    create.mutate({ agentId, data: input }, {
      onSuccess: (created: AgentBridge) => {
        requestKeyRef.current = { fingerprint: '', key: '' };
        setSelectedId(created.id);
        setMessage('Live quote received. Review every field; nothing has been signed or submitted.');
        invalidate(created.id);
      },
      onError: (cause: unknown) => setError(errorText(cause) || 'Relay could not return a quote for this request. No bridge action was submitted.'),
    });
  };
  const approveStep = () => {
    if (!bridge || (!reviewable && !retryable) || confirm.isPending) return;
    setError('');
    setMessage('');
    confirm.mutate({ agentId, bridgeId: bridge.id, data: { approved: true } }, {
      onSuccess: (updated: AgentBridge) => {
        setMessage(retryable
          ? 'Rebroadcast requested for the saved signed transaction. No replacement signature was created.'
          : updated.status === 'confirmed'
          ? 'Relay reports this bridge as confirmed.'
          : updated.status === 'submitted'
            ? 'This step was approved and submitted. The bridge is not complete; any later step requires a separate approval.'
            : 'Approval recorded. Review the updated bridge state before approving another step.');
        cache.setQueryData(getGetAgentBridgeQueryKey(agentId, updated.id), updated);
        invalidate(updated.id);
      },
      onError: () => { setError('Approval could not be recorded. Refresh the saved bridge state before taking another action.'); invalidate(bridge.id); },
    });
  };
  const cancelQuote = () => {
    if (!bridge || !cancellable) return;
    if (!window.confirm('Cancel this unsigned quote? No source transaction will be submitted.')) return;
    setError('');
    cancel.mutate({ agentId, bridgeId: bridge.id }, {
      onSuccess: (updated: AgentBridge) => {
        setMessage('Unsigned quote cancelled. No transaction was submitted.');
        cache.setQueryData(getGetAgentBridgeQueryKey(agentId, updated.id), updated);
        invalidate(updated.id);
      },
      onError: () => setError('The quote could not be cancelled. Refresh its status before continuing.'),
    });
  };

  return <section className="page bridge-page fade-up">
    <header className="page-title bridge-title">
      <div><div className="bridge-eyebrow"><span className="bridge-live-dot" /> RELAY · OWNER-CONTROLLED</div><h1 data-testid="heading-bridge">Bridge</h1><p>Move assets across supported networks with a live quote and a separate approval for every transaction step.</p></div>
      <button type="button" className="btn btn-outline" onClick={refresh} disabled={catalog.isFetching || bridges.isFetching} data-testid="button-refresh-bridge"><RefreshCw size={14} />Refresh</button>
    </header>
    <div className="bridge-safety-note" data-testid="notice-bridge-approval"><ShieldCheck size={16} /><span>Relay returns the route and recipient. Each current transaction step needs your explicit approval; no later step runs until you approve it separately. Submitted is not completed.</span></div>
    <div className="bridge-grid">
      <div className="bridge-main">
        <section className="card bridge-panel" data-testid="panel-bridge-builder">
          <div className="bridge-panel-head"><div><span className="bridge-kicker">LIVE RELAY CATALOG</span><h2>Request a bridge quote</h2><p>Only enabled networks and verified assets in the current catalog can be selected.</p></div><div className="bridge-head-mark"><ArrowLeftRight size={19} /></div></div>
          {catalog.isLoading ? <div className="bridge-skeleton" data-testid="loading-bridge-catalog"><i /><i /><i /></div> :
            catalog.isError ? <div className="bridge-empty" role="alert" data-testid="error-bridge-catalog"><AlertCircle size={20} /><b>Relay catalog unavailable</b><span>Supported networks and assets could not be verified. Retry before preparing a quote.</span><button className="btn btn-outline" onClick={() => void catalog.refetch()} data-testid="button-retry-bridge-catalog">Try again</button></div> :
              <form className="bridge-form" onSubmit={requestQuote}>
                {!chains.length ? <div className="bridge-empty bridge-inline-empty" data-testid="empty-bridge-networks"><TriangleAlert size={18} /><b>No enabled Relay networks</b><span>The live catalog currently has no enabled bridge source or destination network.</span></div> : <>
                  <div className="bridge-route">
                    <label className="bridge-field">From network<select value={originId} onChange={(event) => { setOriginId(event.target.value); setOriginCurrency(''); }} data-testid="select-bridge-origin-network">{requireExplicitAssets && <option value="">Choose source</option>}{chains.map((chain) => <option key={chain.networkId} value={chain.networkId}>{chain.name} · {chain.vmType}</option>)}</select></label>
                    <div className="bridge-route-arrow"><ArrowRight size={16} /></div>
                    <label className="bridge-field">To network<select value={destinationId} onChange={(event) => { setDestinationId(event.target.value); setDestinationCurrency(''); }} data-testid="select-bridge-destination-network">{requireExplicitAssets && <option value="">Choose destination</option>}{chains.filter((chain) => chain.networkId !== originId).map((chain) => <option key={chain.networkId} value={chain.networkId}>{chain.name} · {chain.vmType}</option>)}</select></label>
                  </div>
                  {(origin?.disabled || destination?.disabled) && <div className="bridge-inline-warning">{origin?.statusMessage || destination?.statusMessage}</div>}
                  <div className="bridge-form-grid">
                    <AssetSelect label={`Send asset · ${origin?.name ?? 'source'}`} chain={origin} value={originCurrency} onChange={setOriginCurrency} test="select-bridge-origin-asset" requireExplicit={requireExplicitAssets} />
                    <AssetSelect label={`Receive asset · ${destination?.name ?? 'destination'}`} chain={destination} value={destinationCurrency} onChange={setDestinationCurrency} test="select-bridge-destination-asset" requireExplicit={requireExplicitAssets} />
                  </div>
                  <div className="bridge-form-grid bridge-amount-row">
                    <label className="bridge-field">Amount<input value={amount} onChange={(event) => setAmount(event.target.value)} inputMode="decimal" placeholder="0.00" data-testid="input-bridge-amount" /></label>
                    <label className="bridge-field">Slippage tolerance · bps<input type="number" min="1" max="200" step="1" value={slippageBps} onChange={(event) => setSlippageBps(event.target.value)} data-testid="input-bridge-slippage" /></label>
                  </div>
                  {origin && originTokens.length === 0 && <p className="bridge-inline-warning" data-testid="empty-bridge-origin-assets">{origin.statusMessage || 'No verified assets are available for this source network in the live catalog.'}</p>}
                  {destination && destinationTokens.length === 0 && <p className="bridge-inline-warning" data-testid="empty-bridge-destination-assets">{destination.statusMessage || 'No verified assets are available for this destination network in the live catalog.'}</p>}
                  <div className="bridge-form-footer"><span><ShieldCheck size={14} />Quote only · no transaction submitted</span><button className="btn btn-primary" type="submit" disabled={create.isPending || !originCurrency || !destinationCurrency || !destinationId || !chains.length} data-testid="button-request-bridge-quote">{create.isPending ? <><LoaderCircle size={14} className="bridge-spin" />Requesting…</> : 'Get live quote'}</button></div>
                </>}
              </form>}
          {catalog.data && <p className="bridge-catalog-stamp" data-testid="text-bridge-catalog-updated">Catalog checked {displayDate(catalog.data.fetchedAt)} · refreshes every 5 minutes</p>}
        </section>
        {error && <div className="bridge-alert bridge-alert-error" role="alert" data-testid="error-bridge-action"><AlertCircle size={15} />{error}</div>}
        {message && <div className="bridge-alert bridge-alert-note" role="status" data-testid="status-bridge-action"><Check size={15} />{message}</div>}
        <BridgeReview bridge={bridge} loading={Boolean(selectedId && selected.isLoading)} failed={selected.isError} expired={expired} currentStep={currentStep} reviewable={Boolean(reviewable)} retryable={Boolean(retryable)} cancellable={cancellable} confirming={confirm.isPending} cancelling={cancel.isPending} onRefresh={() => void selected.refetch()} onApprove={approveStep} onCancel={cancelQuote} />
      </div>
      <aside className="bridge-side">
        <section className="bridge-safety-card"><div className="bridge-safety-icon"><ShieldCheck size={17} /></div><span className="bridge-kicker">CONTROL BY DESIGN</span><h3>One step. One decision.</h3><p>Relay may return several transactions. Approving the current step does not approve the next one.</p>
          <div className="bridge-rule"><span>01</span><div><b>Request a live quote</b><small>Networks, assets, fees and recipient come from Relay.</small></div></div>
          <div className="bridge-rule"><span>02</span><div><b>Review the exact step</b><small>Check the amount, minimum received and destination.</small></div></div>
          <div className="bridge-rule"><span>03</span><div><b>Approve each transaction</b><small>Wait for saved status; only “confirmed” means complete.</small></div></div>
        </section>
        <section className="card bridge-panel bridge-history-panel" data-testid="panel-bridge-history">
          <div className="bridge-panel-head bridge-history-head"><div><span className="bridge-kicker">SAVED API RESPONSES</span><h2>Bridge history</h2><p>Live status refreshes while an action is in progress.</p></div><button className="btn btn-quiet" type="button" onClick={() => void bridges.refetch()} aria-label="Refresh bridge history" data-testid="button-refresh-bridge-history"><RefreshCw size={14} /></button></div>
          {bridges.isLoading ? <div className="bridge-skeleton compact" data-testid="loading-bridge-history"><i /><i /><i /></div> :
            bridges.isError ? <div className="bridge-empty bridge-list-error" role="alert" data-testid="error-bridge-history">Bridge history could not be loaded.<button className="btn btn-outline" onClick={() => void bridges.refetch()} data-testid="button-retry-bridge-history">Try again</button></div> :
              !bridges.data?.length ? <div className="bridge-empty bridge-history-empty" data-testid="empty-bridge-history"><ArrowLeftRight size={20} /><b>No bridge records</b><span>Saved quotes and their Relay status appear here after a request.</span></div> :
                <div className="bridge-history-list">{bridges.data.map((item) => <button type="button" key={item.id} className={`bridge-history-row ${selectedId === item.id ? 'selected' : ''}`} onClick={() => { setSelectedId(item.id); setError(''); setMessage(''); }} data-testid={`button-select-bridge-${item.id}`}><span className="bridge-history-icon"><ArrowLeftRight size={14} /></span><span className="bridge-history-copy"><b>{item.amountIn} {item.originAsset.symbol} <ArrowRight size={11} /> {item.destinationAsset.symbol}</b><small>{item.originNetworkId} → {item.destinationNetworkId} · {displayDate(item.createdAt)}</small></span><span className={`bridge-status bridge-status-${item.status}`}>{statuses[item.status] ?? item.status}</span></button>)}</div>}
        </section>
        <p className="bridge-side-footnote"><Clock3 size={13} />Wallet keys remain private. The destination recipient is supplied by Relay and cannot be edited here.</p>
        {wallets.isError && <p className="bridge-wallet-note" data-testid="error-bridge-wallets">Wallet metadata is unavailable. Relay’s saved quote remains the source of truth for the sender and recipient.</p>}
      </aside>
    </div>
  </section>;
}

function AssetSelect({ label, chain, value, onChange, test, requireExplicit = false }: { label: string; chain?: AgentBridgeCatalogChain; value: string; onChange: (value: string) => void; test: string; requireExplicit?: boolean }) {
  const tokens = chain?.tokens.filter((token) => token.verified) ?? [];
  return <label className="bridge-field">{label}<select value={value} onChange={(event) => onChange(event.target.value)} disabled={!tokens.length} data-testid={test}>{requireExplicit && <option value="">Choose asset</option>}{tokens.map((token) => <option key={token.address} value={token.address}>{token.symbol} · {token.name}</option>)}</select>{value && tokens.find((token) => token.address === value) && <small className="bridge-token-address">{short(value)}</small>}</label>;
}

function BridgeReview({ bridge, loading, failed, expired, currentStep, reviewable, retryable, cancellable, confirming, cancelling, onRefresh, onApprove, onCancel }: {
  bridge?: AgentBridge; loading: boolean; failed: boolean; expired: boolean; currentStep?: AgentBridge['steps'][number]; reviewable: boolean; retryable: boolean; cancellable: boolean;
  confirming: boolean; cancelling: boolean; onRefresh: () => void; onApprove: () => void; onCancel: () => void;
}) {
  if (loading) return <section className="card bridge-panel" data-testid="loading-bridge-review"><div className="bridge-panel-head"><div><span className="bridge-kicker">OWNER REVIEW</span><h2>Loading saved quote</h2></div></div><div className="bridge-skeleton"><i /><i /><i /></div></section>;
  if (failed) return <section className="card bridge-panel" data-testid="error-bridge-review"><div className="bridge-empty"><AlertCircle size={20} /><b>Saved bridge status unavailable</b><span>Last known history remains visible. Refresh this record before taking action.</span><button className="btn btn-outline" onClick={onRefresh} data-testid="button-retry-bridge-review">Refresh status</button></div></section>;
  if (!bridge) return <section className="card bridge-panel bridge-review-placeholder" data-testid="panel-bridge-review"><div className="bridge-review-mark"><ArrowDown size={17} /></div><span className="bridge-kicker">OWNER REVIEW</span><h2>Nothing to approve yet</h2><p>Request a quote or select a saved bridge to review its route, fees and current transaction step.</p></section>;
  return <section className="card bridge-panel bridge-review-panel" data-testid="panel-bridge-review">
    <div className="bridge-panel-head"><div><span className="bridge-kicker">OWNER REVIEW · {short(bridge.id)}</span><h2>{bridge.status === 'awaiting_approval' ? 'Review this bridge quote' : 'Bridge progress'}</h2><p>Relay request {short(bridge.relayRequestId)} · created {displayDate(bridge.createdAt)}</p></div><button className="btn btn-quiet" onClick={onRefresh} aria-label="Refresh selected bridge" data-testid="button-refresh-selected-bridge"><RefreshCw size={14} /></button></div>
    <div className="bridge-review-banner"><span className="bridge-review-icon"><ArrowLeftRight size={16} /></span><div className="bridge-review-route"><b>{bridge.originAsset.symbol} <ArrowRight size={13} /> {bridge.destinationAsset.symbol}</b><small>{bridge.originNetworkId} · {bridge.originChainId} → {bridge.destinationNetworkId} · {bridge.destinationChainId}</small></div><span className={`bridge-status bridge-status-${expired ? 'expired' : bridge.status}`} data-testid="status-selected-bridge">{expired ? 'Quote expired' : statuses[bridge.status] ?? bridge.status}</span></div>
    {expired && <div className="bridge-alert bridge-alert-error" role="alert" data-testid="notice-bridge-expired"><Clock3 size={15} />This quote has expired and cannot be approved. Request a new live quote.</div>}
    {bridge.status === 'recovery_required' && <div className="bridge-recovery" role="alert" data-testid="notice-bridge-recovery"><TriangleAlert size={17} /><div><b>Recovery attention required</b><p>{bridge.error || 'Relay reports that this bridge needs recovery. Do not submit another bridge; use the saved Relay request details and check status before proceeding.'}</p>{bridge.relayStatus && <small>Relay status: {bridge.relayStatus}</small>}</div></div>}
    {bridge.status === 'failed' && <div className="bridge-alert bridge-alert-error" role="alert" data-testid="notice-bridge-failed"><AlertCircle size={15} />{bridge.error || 'Relay marked this bridge as failed. No completion is implied.'}</div>}
    {bridge.status === 'refunded' && <div className="bridge-alert bridge-alert-note" role="status" data-testid="notice-bridge-refunded">Relay reports this bridge as refunded. This is not a destination completion.</div>}
    {bridge.status === 'confirmed' && <div className="bridge-confirmed" role="status" data-testid="status-bridge-confirmed"><Check size={15} />Relay reports this bridge as confirmed.</div>}
    <dl className="bridge-details">
      <Detail label="Amount sent" value={`${bridge.amountIn} ${bridge.originAsset.symbol}`} />
      <Detail label="Expected receive" value={`${bridge.amountOutExpected} ${bridge.destinationAsset.symbol}`} />
      <Detail label="Minimum receive" value={`${bridge.amountOutMinimum} ${bridge.destinationAsset.symbol}`} />
      <Detail label="Sender" value={bridge.sender} mono />
      <Detail label="Relay recipient · informational" value={bridge.recipient} mono />
      <Detail label="Quote expires" value={displayDate(bridge.quoteExpiresAt)} />
      <Detail label="Estimated time" value={bridge.timeEstimateSeconds == null ? 'Not provided by Relay' : `${Math.ceil(bridge.timeEstimateSeconds / 60)} min (estimate)`} />
      {bridge.relayStatus && <Detail label="Relay status" value={bridge.relayStatus} />}
    </dl>
    <div className="bridge-fees"><b>Fees returned by Relay</b>{bridge.fees.length ? bridge.fees.map((fee, index) => <div key={`${fee.label}-${index}`}><span>{fee.label}</span><strong>{fee.amount} {fee.currency}</strong><small>{fee.amountUsd == null ? 'USD value not provided' : `$${fee.amountUsd} USD`}</small></div>) : <p>No fee line items were returned.</p>}</div>
    <section className="bridge-steps" aria-label="Bridge transaction steps"><div className="bridge-steps-heading"><b>Transaction steps</b><span>{bridge.steps.length} saved by Relay</span></div>
      {!bridge.steps.length ? <p className="bridge-no-steps">Relay has not returned transaction steps for this record.</p> : bridge.steps.map((step) => <article className={`bridge-step ${step.index === bridge.currentStepIndex ? 'current' : ''}`} key={step.id} data-testid={`bridge-step-${step.index}`}>
        <span className={`bridge-step-index ${step.status}`} data-testid={`status-bridge-step-${step.index}`}>{step.status === 'confirmed' ? <Check size={13} /> : String(step.index + 1).padStart(2, '0')}</span>
        <div className="bridge-step-copy"><b>{step.action}</b><p>{step.description}</p><small>Chain {step.chainId} · {step.status.replaceAll('_', ' ')}</small>{step.transactionHash && <code>{step.transactionHash}</code>}</div>
        {step.index === bridge.currentStepIndex && step.status === 'awaiting_approval' && <span className="bridge-current-tag">Current step</span>}
      </article>)}
    </section>
    {bridge.sourceTransactionHashes.length > 0 && <HashList title="Source transactions" values={bridge.sourceTransactionHashes} test="source" />}
    {bridge.destinationTransactionHashes.length > 0 && <HashList title="Destination transactions" values={bridge.destinationTransactionHashes} test="destination" />}
    {bridge.status === 'submitted' || bridge.status === 'source_confirmed' || bridge.status === 'settling' ? <div className="bridge-progress" data-testid="status-bridge-progress"><LoaderCircle size={14} className="bridge-spin" /><span><b>{statuses[bridge.status]}</b> · checking saved Relay status. Source submission is not bridge completion.</span></div> : null}
    {bridge.error && bridge.status !== 'failed' && bridge.status !== 'recovery_required' && <div className="bridge-alert bridge-alert-error" role="alert" data-testid="text-bridge-error">{bridge.error}</div>}
    {reviewable ? <div className="bridge-approval"><p><ShieldCheck size={15} />This click approves only step {bridge.currentStepIndex + 1} of {bridge.steps.length}. Any later transaction will require another separate approval.</p><div>{cancellable && <button type="button" className="btn btn-outline" onClick={onCancel} disabled={cancelling || confirming} data-testid="button-cancel-bridge-quote">{cancelling ? 'Cancelling…' : 'Cancel unsigned quote'}</button>}<button type="button" className="btn btn-primary" onClick={onApprove} disabled={confirming || cancelling} data-testid="button-approve-bridge-step">{confirming ? <><LoaderCircle size={14} className="bridge-spin" />Submitting…</> : `Approve step ${bridge.currentStepIndex + 1}`}</button></div></div> :
      bridge.status === 'awaiting_approval' && !expired && currentStep?.status !== 'awaiting_approval' && <p className="bridge-step-wait" data-testid="status-bridge-step-wait">The current step is {currentStep?.status ?? 'not available'}; no approval is available until Relay saves the next step as awaiting approval.</p>}
     {retryable && <div className="bridge-approval bridge-retry-approval"><p><ShieldCheck size={15} />The signed transaction for this step is already saved. Retrying sends the exact same bytes and will not create another signature.</p><div><button type="button" className="btn btn-primary" onClick={onApprove} disabled={confirming} data-testid="button-rebroadcast-bridge-step">{confirming ? <><LoaderCircle size={14} className="bridge-spin" />Checking…</> : 'Retry saved transaction'}</button></div></div>}
    {bridge.status !== 'awaiting_approval' && bridge.status !== 'confirmed' && bridge.status !== 'recovery_required' && bridge.status !== 'failed' && bridge.status !== 'refunded' && bridge.status !== 'cancelled' && bridge.status !== 'expired' && <p className="bridge-final-note" data-testid="notice-bridge-not-complete">This bridge is still in progress. It is not complete until Relay reports “confirmed”.</p>}
  </section>;
}

function Detail({ label, value, mono = false }: { label: string; value: string; mono?: boolean }) {
  return <div><dt>{label}</dt><dd className={mono ? 'mono' : ''}>{value}</dd></div>;
}
function HashList({ title, values, test }: { title: string; values: string[]; test: string }) {
  return <div className="bridge-hashes"><b>{title}</b>{values.map((hash, index) => <div key={`${hash}-${index}`}><small>{index + 1}</small><code data-testid={`text-bridge-${test}-hash-${index}`}>{hash}</code></div>)}</div>;
}
