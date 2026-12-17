import { cloneElement, isValidElement, useEffect, useMemo, useState, type ReactElement, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import {
  getGetAgentUniswapIntentQueryKey,
  getListAgentUniswapIntentsQueryKey,
  getListAgentUniswapPositionsQueryKey,
  useConfirmAgentUniswapIntent,
  useGetAgentUniswapIntent,
  useListAgentUniswapIntents,
  useListAgentUniswapPositions,
  usePrepareAgentUniswapIntent,
  useUpdateAgentUniswapAutomation,
  type AgentUniswapAutomationInput,
  type AgentUniswapIntent,
  type AgentUniswapIntentInput,
  type AgentUniswapPosition,
} from '@selfonom/api-client';
import { formatUtcDateTime } from '../lib/utc-date';
import type { ChatActionPrefill } from '../lib/chat-action-intent';
import { AlertTriangle, ArrowDownUp, Check, ChevronDown, CircleHelp, Clock3, Coins, Gauge, LoaderCircle, Plus, RefreshCw, ShieldCheck, SlidersHorizontal, Sparkles, WalletCards } from 'lucide-react';
import { Form } from '@/components/ui/form';

type Props = { agentId: string; prefill?: ChatActionPrefill; requireExplicitNetwork?: boolean };
type Action = AgentUniswapIntentInput['action'];
type AutomationFields = {
  enabled: boolean;
  takeProfitPercent: string;
  stopLossPercent: string;
  maxSlippagePercent: string;
  maxGasFee: string;
  maxRebalanceValue: string;
  rangeWidthBps: string;
  cooldownHours: string;
  dailyRebalanceLimit: string;
};
const networks: Record<string, string> = {
  ethereum: 'Ethereum', base: 'Base', 'bnb-smart-chain': 'BNB Smart Chain',
  'robinhood-chain': 'Robinhood Chain', elysium: 'Elysium',
};
const actionLabels: Record<string, string> = {
  swap: 'Swap', create: 'Create position', increase: 'Increase liquidity',
  decrease: 'Decrease liquidity', claim_fees: 'Collect fees', approval: 'Token approval', rebalance: 'Automatic rebalance',
};
const actionChoices: { id: Action; label: string }[] = [
  { id: 'swap', label: 'Swap' }, { id: 'create', label: 'Create LP' },
  { id: 'increase', label: 'Add liquidity' }, { id: 'decrease', label: 'Remove liquidity' },
  { id: 'claim_fees', label: 'Collect fees' },
];

function displayDate(value?: string | null) {
  if (!value) return 'Not observed';
  return formatUtcDateTime(value, 'Not observed');
}
function shortAddress(value?: string | null) {
  if (!value) return '—';
  return value.length > 18 ? `${value.slice(0, 8)}…${value.slice(-6)}` : value;
}
function statusClass(status: string) {
  return `uniswap-status uniswap-status-${status}`;
}
function isExpired(intent: AgentUniswapIntent) {
  return intent.status === 'expired' || (intent.status === 'preview' && new Date(intent.expiresAt).getTime() <= Date.now());
}

export function UniswapWorkspace({ agentId, prefill, requireExplicitNetwork = false }: Props) {
  const cache = useQueryClient();
  const positions = useListAgentUniswapPositions(agentId, { query: { enabled: true, queryKey: getListAgentUniswapPositionsQueryKey(agentId), retry: false, refetchInterval: 15_000 } });
  const intents = useListAgentUniswapIntents(agentId, { query: { enabled: true, queryKey: getListAgentUniswapIntentsQueryKey(agentId), retry: false, refetchInterval: 15_000 } });
  const prepare = usePrepareAgentUniswapIntent();
  const confirm = useConfirmAgentUniswapIntent();
  const [selectedIntentId, setSelectedIntentId] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const initialNetwork = Object.hasOwn(networks, prefill?.networkId ?? '') ? prefill!.networkId as AgentUniswapIntentInput['networkId'] : undefined;
  const prefilledAction = actionChoices.some((item) => item.id === prefill?.action) ? prefill!.action as Action : undefined;
  const inputToken = prefill?.tokenInAddress ?? (initialNetwork === 'robinhood-chain' ? prefill?.inputAsset : undefined);
  const outputToken = prefill?.tokenOutAddress ?? (initialNetwork === 'robinhood-chain' ? prefill?.outputAsset : undefined);
  const prefilledAmount = prefill?.amount &&
    (prefill.assetSymbol === prefill.inputAsset || Boolean(prefill.tokenInAddress))
    ? prefill.amount
    : undefined;
  const [selectedAction, setSelectedAction] = useState<Action>(prefilledAction ?? 'swap');
  const selectedIntent = useGetAgentUniswapIntent(agentId, selectedIntentId, {
    query: {
      enabled: Boolean(selectedIntentId),
      queryKey: getGetAgentUniswapIntentQueryKey(agentId, selectedIntentId),
      retry: false,
      refetchInterval: (query) => {
        const status = query.state.data?.status;
        return status === 'submitted' || status === 'signed' ? 7000 : false;
      },
    },
  });
  const form = useForm<AgentUniswapIntentInput>({
    defaultValues: {
      networkId: initialNetwork ?? (requireExplicitNetwork ? '' as AgentUniswapIntentInput['networkId'] : 'ethereum'),
      protocol: 'V3',
      action: prefilledAction ?? 'swap',
      ...(inputToken ? { tokenIn: inputToken } : {}),
      ...(outputToken ? { tokenOut: outputToken } : {}),
      ...(prefilledAmount ? { amount: prefilledAmount } : {}),
      slippagePercent: 0.5,
      maxPriceImpactPercent: 1,
    },
  });
  const action = form.watch('action') ?? selectedAction;
  const robinhoodNetwork = form.watch('networkId') === 'robinhood-chain';

  const refreshLists = () => {
    void cache.invalidateQueries({ queryKey: getListAgentUniswapPositionsQueryKey(agentId) });
    void cache.invalidateQueries({ queryKey: getListAgentUniswapIntentsQueryKey(agentId) });
  };
  useEffect(() => {
    if (selectedIntent.data?.status !== 'confirmed') return;
    void cache.invalidateQueries({ queryKey: getListAgentUniswapPositionsQueryKey(agentId) });
    void cache.invalidateQueries({ queryKey: getListAgentUniswapIntentsQueryKey(agentId) });
  }, [agentId, cache, selectedIntent.data?.status]);
  const prepareIntent = (values: AgentUniswapIntentInput) => {
    setMessage('');
    setError('');
    if (!values.networkId || !Object.hasOwn(networks, values.networkId)) {
      setError('Choose the network explicitly before preparing this action.');
      return;
    }
    const data = Object.fromEntries(Object.entries(values).filter(([, value]) => value !== '' && value !== undefined)) as AgentUniswapIntentInput;
    prepare.mutate({ agentId, data }, {
      onSuccess: (intent) => {
        setSelectedIntentId(intent.id);
        setMessage('Simulation ready. Review the exact transaction below before approving it.');
        refreshLists();
      },
      onError: () => setError('The transaction could not be prepared. Check the inputs, network support, and try again.'),
    });
  };
  const confirmIntent = () => {
    const intent = selectedIntent.data;
    if (!intent || intent.action === 'rebalance' || intent.status !== 'preview' || isExpired(intent)) return;
    setMessage('');
    setError('');
    confirm.mutate({ agentId, intentId: intent.id, data: { approved: true } }, {
      onSuccess: (updated) => {
        setMessage(updated.action === 'approval'
          ? 'Approval submitted. Prepare the original swap or liquidity action again; approval does not execute it.'
          : 'Owner approval recorded. Transaction status will refresh here.');
        void cache.invalidateQueries({ queryKey: getGetAgentUniswapIntentQueryKey(agentId, intent.id) });
        refreshLists();
      },
      onError: () => setError('The transaction was not confirmed. The preview remains available while it is valid.'),
    });
  };
  const chooseAction = (next: Action) => {
    setSelectedAction(next);
    (['tokenIn', 'tokenOut', 'amount', 'token0Address', 'token1Address', 'amount0', 'amount1', 'tokenId', 'minPrice', 'maxPrice', 'independentTokenAddress', 'independentAmount', 'decreasePercent'] as const).forEach((key) => {
      form.setValue(key, undefined);
    });
    form.setValue('action', next);
    setMessage('');
    setError('');
  };
  const usePositionAction = (position: AgentUniswapPosition, next: Action) => {
    chooseAction(next);
    form.setValue('networkId', position.networkId as AgentUniswapIntentInput['networkId']);
    form.setValue('protocol', position.protocol);
    form.setValue('tokenId', position.tokenId);
  };
  const actionContent = useMemo(() => {
    if (action === 'swap') return <div className="uni-form-grid">
      <Field label={robinhoodNetwork ? "Token in ticker or address" : "Token in contract address"} test="input-swap-token-in"><input {...form.register('tokenIn', { required: true })} placeholder={robinhoodNetwork ? "e.g. AAPL or 0x…" : "0x…"} /></Field>
      <Field label={robinhoodNetwork ? "Token out ticker or address" : "Token out contract address"} test="input-swap-token-out"><input {...form.register('tokenOut', { required: true })} placeholder={robinhoodNetwork ? "e.g. USDG or 0x…" : "0x…"} /></Field>
      <Field label="Amount to swap" test="input-swap-amount"><input {...form.register('amount', { required: true, pattern: /^[0-9]+(\.[0-9]+)?$/ })} inputMode="decimal" placeholder="0.00" /></Field>
    </div>;
    if (action === 'create') return <div className="uni-form-grid">
      <Field label={robinhoodNetwork ? "Token 0 ticker or address" : "Token 0 contract address"} test="input-create-token0"><input {...form.register('token0Address', { required: true })} placeholder={robinhoodNetwork ? "e.g. AAPL or 0x…" : "0x…"} /></Field>
      <Field label={robinhoodNetwork ? "Token 1 ticker or address" : "Token 1 contract address"} test="input-create-token1"><input {...form.register('token1Address', { required: true })} placeholder={robinhoodNetwork ? "e.g. USDG or 0x…" : "0x…"} /></Field>
      <Field label="Amount 0" test="input-create-amount0"><input {...form.register('amount0', { required: true })} inputMode="decimal" placeholder="0.00" /></Field>
      <Field label="Amount 1" test="input-create-amount1"><input {...form.register('amount1', { required: true })} inputMode="decimal" placeholder="0.00" /></Field>
       <Field label="Fee tier" test="select-create-fee-tier"><select {...form.register('feeTier', { required: true, valueAsNumber: true })}><option value="0">0.00%</option><option value="100">0.01%</option><option value="500">0.05%</option><option value="2500">0.25%</option><option value="3000">0.30%</option><option value="10000">1.00%</option></select></Field>
      <Field label="Minimum price" test="input-create-min-price"><input {...form.register('minPrice', { required: true })} inputMode="decimal" placeholder="Price lower bound" /></Field>
      <Field label="Maximum price" test="input-create-max-price"><input {...form.register('maxPrice', { required: true })} inputMode="decimal" placeholder="Price upper bound" /></Field>
      <Field label="Independent token address" test="input-create-independent-token"><input {...form.register('independentTokenAddress', { required: true })} placeholder="0x…" /></Field>
      <Field label="Independent amount" test="input-create-independent-amount"><input {...form.register('independentAmount', { required: true })} inputMode="decimal" placeholder="0.00" /></Field>
    </div>;
    if (action === 'increase') return <div className="uni-form-grid">
      <Field label="Position token ID" test="input-increase-token-id"><input {...form.register('tokenId', { required: true })} placeholder="NFT token ID" /></Field>
      <Field label="Independent token address" test="input-increase-independent-token"><input {...form.register('independentTokenAddress', { required: true })} placeholder="0x…" /></Field>
      <Field label="Independent amount" test="input-increase-independent-amount"><input {...form.register('independentAmount', { required: true })} inputMode="decimal" placeholder="0.00" /></Field>
    </div>;
    if (action === 'decrease') return <div className="uni-form-grid">
      <Field label="Position token ID" test="input-decrease-token-id"><input {...form.register('tokenId', { required: true })} placeholder="NFT token ID" /></Field>
      <Field label="Decrease percentage" test="input-decrease-percent"><input {...form.register('decreasePercent', { required: true, valueAsNumber: true, min: 1, max: 100 })} inputMode="decimal" type="number" min="1" max="100" placeholder="25" /></Field>
    </div>;
    return <div className="uni-form-grid"><Field label="Position token ID" test="input-claim-token-id"><input {...form.register('tokenId', { required: true })} placeholder="NFT token ID" /></Field></div>;
  }, [action, form, robinhoodNetwork]);

  return <section className="page uniswap-page fade-up">
    <header className="page-title uni-page-title">
      <div><div className="uni-eyebrow"><span className="uni-pulse" /> OWNER CONTROL · EVM</div><h1 data-testid="heading-uniswap">Uniswap</h1><p>Manual actions require approval. Enabled policies can trade within your configured limits.</p></div>
      <button className="btn btn-outline" onClick={() => { void positions.refetch(); void intents.refetch(); }} data-testid="button-refresh-uniswap"><RefreshCw size={14} />Refresh data</button>
    </header>
    <div className="uni-notice" data-testid="notice-uniswap-scope"><ShieldCheck size={16} /><span>Only NFTs opened through this dashboard are tracked. Externally-created Uniswap NFTs are not discovered yet.</span></div>
    <div className="uni-workspace-grid">
      <div className="uni-main-column">
        <section className="card uni-panel uni-prepare-panel">
          <div className="uni-panel-head"><div><span className="uni-kicker">TRANSACTION BUILDER</span><h2>Prepare an action</h2><p>Preparation simulates an intent. It does not sign or submit it.</p></div><div className="uni-head-mark"><ArrowDownUp size={19} /></div></div>
          <div className="uni-action-tabs" role="tablist" aria-label="Uniswap action">
            {actionChoices.map((item) => <button key={item.id} type="button" role="tab" aria-selected={action === item.id} className={action === item.id ? 'active' : ''} onClick={() => chooseAction(item.id)} data-testid={`tab-uniswap-${item.id}`}><span>{item.label}</span></button>)}
          </div>
          <Form {...form}>
            <form className="uni-form" onSubmit={form.handleSubmit(prepareIntent)}>
              <div className="uni-form-grid uni-form-top">
                <Field label="Network" test="select-uniswap-network"><select {...form.register('networkId')}>{requireExplicitNetwork && <option value="">Choose network</option>}<option value="ethereum">Ethereum</option><option value="base">Base</option><option value="bnb-smart-chain">BNB Smart Chain</option><option value="robinhood-chain">Robinhood Chain</option><option value="elysium">Elysium</option></select></Field>
                <Field label="Protocol" test="select-uniswap-protocol"><select {...form.register('protocol')}><option value="V3">Uniswap V3</option><option value="V4">Uniswap V4 · hook-free pools only</option></select></Field>
              </div>
              {form.register('action') && <input type="hidden" {...form.register('action')} />}
              {form.watch('networkId') === 'robinhood-chain' && <p className="uni-inline-note">Robinhood Chain accepts a listed ticker or the exact contract address. Other networks require contract addresses.</p>}
              {actionContent}
              {action === 'create' && <p className="uni-inline-note" data-testid="note-uniswap-price-units">Price is token 1 per token 0. Token 0 must have the lower contract address.</p>}
              <details className="uni-advanced" data-testid="details-uniswap-limits">
                <summary><SlidersHorizontal size={14} />Execution limits <ChevronDown size={13} /></summary>
                <div className="uni-form-grid">
                  <Field label="Slippage tolerance (%)" test="input-uniswap-slippage"><input {...form.register('slippagePercent', { valueAsNumber: true, min: 0.1, max: 2 })} type="number" min="0.1" max="2" step="0.1" /></Field>
                  <Field label="Maximum price impact (%)" test="input-uniswap-max-impact"><input {...form.register('maxPriceImpactPercent', { valueAsNumber: true, min: 0.1, max: 5 })} type="number" min="0.1" max="5" step="0.1" /></Field>
                </div>
              </details>
              {action === 'create' && form.watch('protocol') === 'V4' && <p className="uni-inline-warning" data-testid="notice-v4-hooks"><AlertTriangle size={14} />V4 custom-hook pools and routes are not supported. This API accepts hook-free V4 pools only.</p>}
              {error && <p className="uni-error" role="alert" data-testid="error-uniswap-action">{error}</p>}
              {message && <p className="uni-success" role="status" data-testid="status-uniswap-action">{message}</p>}
              <div className="uni-form-footer"><span><ShieldCheck size={14} />Manual actions need approval; enabled policies can execute within limits</span><button className="btn btn-primary" type="submit" disabled={prepare.isPending} data-testid="button-prepare-uniswap">{prepare.isPending ? <><LoaderCircle className="uni-spin" size={14} />Simulating</> : <><Sparkles size={14} />Prepare for review</>}</button></div>
            </form>
          </Form>
        </section>
        <IntentReview
          intent={selectedIntent.data}
          loading={selectedIntent.isLoading}
          failed={selectedIntent.isError}
          confirming={confirm.isPending}
          onRefresh={() => void selectedIntent.refetch()}
          onConfirm={confirmIntent}
          onSelect={(id) => setSelectedIntentId(id)}
        />
        <section className="card uni-panel uni-positions-panel">
          <div className="uni-panel-head"><div><span className="uni-kicker">TRACKED LIQUIDITY</span><h2>Positions</h2><p>Manage LP NFTs created and recorded here.</p></div><span className="uni-count" data-testid="text-uniswap-position-count">{positions.data?.length ?? 0} tracked</span></div>
          {positions.isLoading ? <div className="uni-skeleton-stack" data-testid="loading-uniswap-positions"><i /><i /><i /></div> :
            positions.isError ? <div className="uni-empty"><CircleHelp size={20} /><b>Positions could not load</b><span>Try refreshing the position list.</span><button className="btn btn-outline" onClick={() => void positions.refetch()} data-testid="button-retry-uniswap-positions">Retry</button></div> :
              !positions.data?.length ? <div className="uni-empty" data-testid="empty-uniswap-positions"><div className="uni-empty-icon"><Coins size={20} /></div><b>No tracked positions</b><span>Create a position above to start managing liquidity. External Uniswap NFTs are not discovered yet.</span></div> :
                <div className="uni-position-list">{positions.data.map((position) => <PositionCard key={position.id} agentId={agentId} position={position} onAction={usePositionAction} />)}</div>}
        </section>
      </div>
      <aside className="uni-side-column">
        <section className="uni-safety-card">
          <div className="uni-safety-icon"><ShieldCheck size={17} /></div><span className="uni-kicker">CONTROL BY DESIGN</span>
          <h3>Review before signing.</h3><p>Each preview shows the encoded call, fee ceiling and expiry. You make the final decision.</p>
          <div className="uni-safety-rule"><span>01</span><b>Simulate</b><small>Build a transaction intent.</small></div>
          <div className="uni-safety-rule"><span>02</span><b>Inspect</b><small>Confirm tokens, route, fee and destination.</small></div>
          <div className="uni-safety-rule"><span>03</span><b>Execute</b><small>Manual approval or an enabled policy within its limits.</small></div>
        </section>
        <section className="card uni-panel uni-history-panel">
          <div className="uni-panel-head"><div><span className="uni-kicker">RECENT INTENTS</span><h2>Transaction history</h2></div><button className="btn btn-quiet" onClick={() => void intents.refetch()} aria-label="Refresh transaction history" data-testid="button-refresh-uniswap-intents"><RefreshCw size={14} /></button></div>
          {intents.isLoading ? <div className="uni-skeleton-stack compact" data-testid="loading-uniswap-intents"><i /><i /><i /></div> :
            intents.isError ? <div className="uni-list-error" data-testid="error-uniswap-intents">History unavailable.<button onClick={() => void intents.refetch()} data-testid="button-retry-uniswap-intents">Retry</button></div> :
              !intents.data?.length ? <div className="uni-history-empty" data-testid="empty-uniswap-intents">Prepared and autonomous intents will appear here.</div> :
                <div className="uni-intent-list">{intents.data.map((intent) => {
                  const expired = isExpired(intent);
                  return <button key={intent.id} className={`uni-intent-row ${selectedIntentId === intent.id ? 'selected' : ''}`} onClick={() => setSelectedIntentId(intent.id)} data-testid={`button-select-intent-${intent.id}`}>
                    <span className={`uni-intent-symbol ${intent.action === 'rebalance' ? 'auto' : ''}`}>{intent.action === 'rebalance' ? <Sparkles size={14} /> : <ArrowDownUp size={14} />}</span>
                    <span className="uni-intent-copy"><b>{actionLabels[intent.action] ?? intent.action}</b><small>{networks[intent.networkId] ?? intent.networkId} · {intent.protocol}</small></span>
                    <span className={statusClass(expired ? 'expired' : intent.status)} data-testid={`status-intent-${intent.id}`}>{expired ? 'expired' : intent.status}</span>
                    {intent.action === 'rebalance' && <small className="uni-auto-note">Policy dispatched</small>}
                  </button>;
                })}</div>}
        </section>
        <p className="uni-footnote"><WalletCards size={13} />Wallet keys remain private. Automatic execution is off until enabled per position.</p>
      </aside>
    </div>
  </section>;
}

function Field({ label, test, children }: { label: string; test: string; children: ReactNode }) {
  return <label className="uni-field"><span>{label}</span>{isValidElement(children) ? cloneElement(children as ReactElement<{ 'data-testid'?: string }>, { 'data-testid': test }) : children}</label>;
}

function IntentReview({ intent, loading, failed, confirming, onRefresh, onConfirm, onSelect }: {
  intent?: AgentUniswapIntent; loading: boolean; failed: boolean; confirming: boolean; onRefresh: () => void; onConfirm: () => void; onSelect: (id: string) => void;
}) {
  if (loading) return <section className="card uni-panel uni-review-panel"><div className="uni-panel-head"><div><span className="uni-kicker">OWNER REVIEW</span><h2>Preparing review</h2></div></div><div className="uni-skeleton-stack"><i /><i /><i /></div></section>;
  if (failed) return <section className="card uni-panel uni-review-panel"><div className="uni-empty"><CircleHelp size={20} /><b>Intent status unavailable</b><span>Refresh the status or select it again from history.</span><button className="btn btn-outline" onClick={onRefresh} data-testid="button-retry-intent-status">Refresh status</button></div></section>;
  if (!intent) return <section className="card uni-panel uni-review-panel uni-review-placeholder"><div className="uni-review-placeholder-mark"><Check size={18} /></div><span className="uni-kicker">OWNER REVIEW</span><h2>Nothing to approve yet</h2><p>Prepare an action or select a recent intent to inspect its status and transaction details.</p></section>;
  const expired = isExpired(intent);
  const reviewable = intent.status === 'preview' && !expired && intent.action !== 'rebalance';
  const context = Object.entries(intent.context ?? {}).filter(([key]) => !['route', 'priceImpact', 'priceImpactPercent', 'tokenIn', 'tokenOut', 'amount', 'amountIn', 'amountOut'].includes(key));
  const detail = (...keys: string[]) => {
    const entry = Object.entries(intent.context ?? {}).find(([key]) => keys.includes(key));
    return entry ? String(entry[1]) : '';
  };
  const route = detail('route') || [detail('tokenIn'), detail('tokenOut')].filter(Boolean).join(' → ');
  const priceImpact = detail('priceImpactPercent') || detail('priceImpact');
  return <section className="card uni-panel uni-review-panel" data-testid="panel-uniswap-intent-review">
    <div className="uni-panel-head"><div><span className="uni-kicker">OWNER REVIEW · {intent.id.slice(0, 10)}</span><h2>Transaction review</h2><p>Manual intents need owner approval; automatic steps follow the saved policy.</p></div><button className="btn btn-quiet" onClick={onRefresh} aria-label="Refresh selected intent status" data-testid="button-refresh-selected-intent"><RefreshCw size={14} /></button></div>
    <div className="uni-review-banner"><span className="uni-review-icon"><ArrowDownUp size={16} /></span><div><b>{actionLabels[intent.action] ?? intent.action}</b><small>{networks[intent.networkId] ?? intent.networkId} · Uniswap {intent.protocol}</small></div><span className={statusClass(expired ? 'expired' : intent.status)} data-testid="status-selected-intent">{expired ? 'expired' : intent.status}</span></div>
    {expired && <div className="uni-expiry-warning" data-testid="notice-intent-expired"><Clock3 size={15} /><span>This preview has expired. Prepare the action again to get a current simulation; expired intents cannot be approved.</span></div>}
    {intent.action === 'rebalance' && <div className="uni-auto-explain" data-testid="notice-autonomous-intent"><Sparkles size={15} /><span>Autonomous rebalance step — dispatched under the saved position policy. Manual confirmation is intentionally unavailable.</span></div>}
    <dl className="uni-review-data">
      <ReviewValue label="Sender" value={intent.sender} mono />
      <ReviewValue label="Transaction from" value={intent.transaction.from} mono />
      <ReviewValue label="Transaction to" value={intent.transaction.to} mono />
      <ReviewValue label="Chain ID" value={intent.transaction.chainId} mono />
      <ReviewValue label="Value" value={intent.transaction.value || '0'} mono />
      <ReviewValue label="Maximum network fee" value={intent.maximumFee} />
      <ReviewValue label="Preview expires" value={displayDate(intent.expiresAt)} />
      {route && <ReviewValue label="Route / tokens" value={route} />}
      {priceImpact && <ReviewValue label="Price impact" value={priceImpact} />}
      {detail('amount', 'amountIn', 'independentAmount') && <ReviewValue label="Input amount" value={detail('amount', 'amountIn', 'independentAmount')} />}
      {detail('amountOut', 'expectedAmountOut') && <ReviewValue label="Expected output" value={detail('amountOut', 'expectedAmountOut')} />}
      {context.map(([key, value]) => <ReviewValue key={key} label={key.replaceAll(/([A-Z])/g, ' $1')} value={typeof value === 'string' ? value : JSON.stringify(value)} />)}
      <ReviewValue label="Calldata" value={intent.transaction.data} mono />
    </dl>
    {intent.error && <p className="uni-error" data-testid="error-intent-detail">{intent.error}</p>}
    {intent.transactionHash && <div className="uni-txhash"><span>Transaction hash</span><code>{intent.transactionHash}</code></div>}
    {intent.action === 'approval' && intent.status === 'confirmed' && <div className="uni-approval-followup" data-testid="notice-approval-followup"><Check size={15} /><span>Approval succeeded. Prepare your original action again; the approval will not execute it silently.</span></div>}
    {intent.status === 'submitted' || intent.status === 'signed' ? <p className="uni-polling"><LoaderCircle className="uni-spin" size={14} />Refreshing transaction status</p> : null}
    {reviewable ? <div className="uni-confirm-row"><p><AlertTriangle size={15} />This owner click authorizes signing and submission of the reviewed transaction.</p><button className="btn btn-primary" onClick={onConfirm} disabled={confirming} data-testid="button-confirm-uniswap-intent">{confirming ? 'Submitting…' : 'Approve & submit'}</button></div> :
      intent.action !== 'rebalance' && !expired && intent.status !== 'preview' && <p className="uni-final-state" data-testid="notice-intent-final">This intent is {intent.status}. It cannot be confirmed again from this preview.</p>}
    <button className="uni-clear-review" onClick={() => onSelect('')} data-testid="button-clear-uniswap-review">Close review</button>
  </section>;
}

function ReviewValue({ label, value, mono = false }: { label: string; value?: string; mono?: boolean }) {
  return <div><dt>{label}</dt><dd className={mono ? 'mono' : ''}>{value || 'Not provided'}</dd></div>;
}

function PositionCard({ agentId, position, onAction }: { agentId: string; position: AgentUniswapPosition; onAction: (position: AgentUniswapPosition, action: Action) => void }) {
  const [showPolicy, setShowPolicy] = useState(false);
  const cache = useQueryClient();
  const update = useUpdateAgentUniswapAutomation();
  const automationForm = useForm<AutomationFields>({
    defaultValues: {
      enabled: position.autoRebalanceEnabled,
      takeProfitPercent: position.takeProfitPercent?.toString() ?? '',
      stopLossPercent: position.stopLossPercent?.toString() ?? '',
      maxSlippagePercent: position.maxSlippagePercent?.toString() ?? '',
      maxGasFee: position.maxGasFee ?? '',
      maxRebalanceValue: position.maxRebalanceValue ?? '',
      rangeWidthBps: position.rangeWidthBps?.toString() ?? '',
      cooldownHours: position.cooldownHours?.toString() ?? '',
      dailyRebalanceLimit: position.dailyRebalanceLimit?.toString() ?? '',
    },
  });
  const resetAutomation = automationForm.reset;
  useEffect(() => {
    resetAutomation({
      enabled: position.autoRebalanceEnabled,
      takeProfitPercent: position.takeProfitPercent?.toString() ?? '',
      stopLossPercent: position.stopLossPercent?.toString() ?? '',
      maxSlippagePercent: position.maxSlippagePercent?.toString() ?? '',
      maxGasFee: position.maxGasFee ?? '',
      maxRebalanceValue: position.maxRebalanceValue ?? '',
      rangeWidthBps: position.rangeWidthBps?.toString() ?? '',
      cooldownHours: position.cooldownHours?.toString() ?? '',
      dailyRebalanceLimit: position.dailyRebalanceLimit?.toString() ?? '',
    });
  }, [position, resetAutomation]);
  const enabled = automationForm.watch('enabled');
  const savePolicy = (values: AutomationFields) => {
    const existing = position;
    const numberOrExisting = (value: string, fallback: number | null, defaultValue: number) => value.trim() ? Number(value) : fallback ?? defaultValue;
    const stringOrExisting = (value: string, fallback: string | null, defaultValue: string) => value.trim() || fallback || defaultValue;
    const input: AgentUniswapAutomationInput = {
      enabled: values.enabled,
      takeProfitPercent: numberOrExisting(values.takeProfitPercent, existing.takeProfitPercent, 5),
      stopLossPercent: numberOrExisting(values.stopLossPercent, existing.stopLossPercent, 5),
      maxSlippagePercent: numberOrExisting(values.maxSlippagePercent, existing.maxSlippagePercent, 0.5),
      maxGasFee: stringOrExisting(values.maxGasFee, existing.maxGasFee, '0.01'),
      maxRebalanceValue: stringOrExisting(values.maxRebalanceValue, existing.maxRebalanceValue, '0.1'),
      rangeWidthBps: numberOrExisting(values.rangeWidthBps, existing.rangeWidthBps, 800),
      cooldownHours: numberOrExisting(values.cooldownHours, existing.cooldownHours, 12),
      dailyRebalanceLimit: numberOrExisting(values.dailyRebalanceLimit, existing.dailyRebalanceLimit, 2),
    };
    if (values.enabled && Object.values(values).some((value) => value === '' || value === undefined)) return;
    update.mutate({ agentId, positionId: position.id, data: input }, {
      onSuccess: () => {
        void cache.invalidateQueries({ queryKey: getListAgentUniswapPositionsQueryKey(agentId) });
        void cache.invalidateQueries({ queryKey: getListAgentUniswapIntentsQueryKey(agentId) });
      },
    });
  };
  const tokenPair = `${shortAddress(position.token0Address)} / ${shortAddress(position.token1Address)}`;
  const pnl = position.lastObservedPnlPercent;
  return <article className="uni-position-card" data-testid={`card-uniswap-position-${position.id}`}>
    <div className="uni-position-top"><div className="uni-token-pair"><div className="uni-token-stack"><span /><span /></div><div><b>{tokenPair}</b><small>{networks[position.networkId] ?? position.networkId} · {position.protocol}{position.feeTier ? ` · ${position.feeTier / 10000}% fee` : ''}</small></div></div><span className={`uni-position-state ${position.status}`} data-testid={`status-position-${position.id}`}>{position.status}</span></div>
    <div className="uni-position-stats">
      <div><small>Token ID</small><b className="mono">{position.tokenId}</b></div>
      <div><small>Tick range</small><b className="mono">{position.tickLower ?? '—'} <span>to</span> {position.tickUpper ?? '—'}</b></div>
      <div><small>Estimated PnL</small><b className={pnl !== null && pnl !== undefined ? pnl >= 0 ? 'pnl-positive' : 'pnl-negative' : ''} data-testid={`text-position-pnl-${position.id}`}>{pnl === null || pnl === undefined ? '—' : `${pnl > 0 ? '+' : ''}${pnl.toFixed(2)}%`}</b></div>
      <div><small>Observed</small><b>{displayDate(position.lastObservedAt)}</b></div>
    </div>
    <p className="uni-pnl-note">PnL is an estimate; excludes unclaimed fees and gas.</p>
    {position.lastAutomationError && <p className="uni-inline-warning" data-testid={`error-position-automation-${position.id}`}><AlertTriangle size={14} />{position.lastAutomationError}</p>}
    {position.status === 'active' && <div className="uni-position-actions">
      <button className="btn btn-outline" onClick={() => onAction(position, 'increase')} data-testid={`button-increase-position-${position.id}`}><Plus size={13} />Increase</button>
      <button className="btn btn-outline" onClick={() => onAction(position, 'decrease')} data-testid={`button-decrease-position-${position.id}`}>Decrease</button>
      <button className="btn btn-outline" onClick={() => onAction(position, 'claim_fees')} data-testid={`button-claim-fees-${position.id}`}>Collect fees</button>
      <button type="button" className="btn btn-quiet uni-policy-toggle" onClick={() => setShowPolicy((current) => !current)} aria-expanded={showPolicy} data-testid={`button-toggle-automation-${position.id}`}><Gauge size={14} />{position.autoRebalanceEnabled ? 'Automation on' : 'Automation off'}</button>
    </div>}
    {showPolicy && position.status === 'active' && <div className="uni-policy-editor">
      <div className="uni-policy-heading"><div><b>Automatic rebalancing</b><small>Explicit per-position policy. Off by default.</small></div><span className={`uni-policy-pill ${position.autoRebalanceEnabled ? 'on' : ''}`} data-testid={`status-automation-${position.id}`}>{position.autoRebalanceEnabled ? 'Enabled' : 'Disabled'}</span></div>
      <Form {...automationForm}>
        <form onSubmit={automationForm.handleSubmit(savePolicy)}>
          <label className="uni-toggle-line"><input type="checkbox" {...automationForm.register('enabled')} data-testid={`toggle-automation-enabled-${position.id}`} /><span><b>Enable automatic rebalancing</b><small>Policy can trigger rebalance transactions within the limits below.</small></span></label>
          <div className="uni-form-grid uni-policy-grid">
            <Field label="Take profit (%)" test={`input-policy-profit-${position.id}`}><input {...automationForm.register('takeProfitPercent', { required: enabled, min: 0.1, max: 100 })} type="number" min="0.1" max="100" step="0.1" placeholder="Required" /></Field>
            <Field label="Stop loss (%)" test={`input-policy-loss-${position.id}`}><input {...automationForm.register('stopLossPercent', { required: enabled, min: 0.1, max: 100 })} type="number" min="0.1" max="100" step="0.1" placeholder="Required" /></Field>
            <Field label="Max slippage (%)" test={`input-policy-slippage-${position.id}`}><input {...automationForm.register('maxSlippagePercent', { required: enabled, min: 0.1, max: 2 })} type="number" min="0.1" max="2" step="0.1" placeholder="Required" /></Field>
            <Field label="Maximum gas fee" test={`input-policy-gas-${position.id}`}><input {...automationForm.register('maxGasFee', { required: enabled, pattern: /^[0-9]+(\.[0-9]+)?$/ })} inputMode="decimal" placeholder="Native token amount" /></Field>
            <Field label="Per-rebalance cap · token 0" test={`input-policy-value-${position.id}`}><input {...automationForm.register('maxRebalanceValue', { required: enabled, pattern: /^[0-9]+(\.[0-9]+)?$/ })} inputMode="decimal" placeholder="Token 0 amount" /></Field>
            <Field label="Range width (bps)" test={`input-policy-width-${position.id}`}><input {...automationForm.register('rangeWidthBps', { required: enabled, min: 20, max: 5000 })} type="number" min="20" max="5000" placeholder="Required" /></Field>
            <Field label="Cooldown (hours)" test={`input-policy-cooldown-${position.id}`}><input {...automationForm.register('cooldownHours', { required: enabled, min: 1, max: 168 })} type="number" min="1" max="168" placeholder="Required" /></Field>
            <Field label="Daily rebalance limit" test={`input-policy-daily-limit-${position.id}`}><input {...automationForm.register('dailyRebalanceLimit', { required: enabled, min: 1, max: 5 })} type="number" min="1" max="5" placeholder="Required" /></Field>
          </div>
          <p className="uni-policy-cap-note"><Coins size={13} />Maximum rebalance value is a per-rebalance cap denominated in token 0.</p>
          <p className="uni-policy-warning"><AlertTriangle size={14} />If you disable automation mid-run, subsequent steps stop and the position may need manual review.</p>
          {position.lastAutomationError && <p className="uni-error" role="alert">{position.lastAutomationError}</p>}
          {update.isError && <p className="uni-error" role="alert" data-testid={`error-save-policy-${position.id}`}>Automation settings could not be saved. Try again.</p>}
          <div className="uni-policy-actions"><button className="btn btn-primary" type="submit" disabled={update.isPending} data-testid={`button-save-policy-${position.id}`}>{update.isPending ? 'Saving policy…' : enabled ? 'Save & enable policy' : 'Save policy'}</button></div>
        </form>
      </Form>
    </div>}
  </article>;
}
