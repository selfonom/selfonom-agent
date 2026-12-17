import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  getGetAgentSolanaDefiIntentQueryKey,
  getListAgentSolanaDefiIntentsQueryKey,
  getListAgentSolanaDefiPositionsQueryKey,
  useCancelAgentSolanaDefiIntent,
  useConfirmAgentSolanaDefiIntent,
  useGetAgentSolanaDefiIntent,
  useListAgentSolanaDefiIntents,
  useListAgentSolanaDefiPositions,
  usePrepareAgentSolanaDefiIntent,
  useSearchAgentSolanaDefiPools,
  useSearchAgentSolanaDefiTokens,
  type SolanaDefiIntent,
  type SolanaDefiIntentInput,
  type SolanaDefiPool,
  type SolanaDefiPosition,
  type SolanaDefiToken,
} from '@selfonom/api-client';
import { formatUtcDateTime } from '../lib/utc-date';
import type { ChatActionPrefill } from '../lib/chat-action-intent';
import { ArrowDownUp, BadgeCheck, Check, CircleHelp, Clock3, Coins, LoaderCircle, RefreshCw, Search, ShieldCheck, Sparkles, WalletCards, X } from 'lucide-react';

type Props = { agentId: string; prefill?: ChatActionPrefill; requireExplicitNetwork?: boolean };
type Action = SolanaDefiIntentInput['action'];
type Protocol = 'orca' | 'meteora';
type TokenSide = 'in' | 'out';
const actionOptions: { id: Action; label: string }[] = [
  { id: 'swap', label: 'Swap' }, { id: 'open_position', label: 'Open LP' },
  { id: 'add_liquidity', label: 'Add liquidity' }, { id: 'remove_liquidity', label: 'Remove' },
  { id: 'claim_fees', label: 'Claim fees' }, { id: 'close_position', label: 'Close' },
];
const actionLabels: Record<Action, string> = {
  swap: 'Swap', open_position: 'Open position', add_liquidity: 'Add liquidity',
  remove_liquidity: 'Remove liquidity', claim_fees: 'Claim fees', close_position: 'Close position',
};
const statusLabels: Record<string, string> = {
  preview: 'Needs approval', signed: 'Signed', submitted: 'Confirming', confirmed: 'Finalized',
  failed: 'Failed', expired: 'Expired', cancelled: 'Cancelled', pending: 'Pending', active: 'Active', closed: 'Closed',
};
const displayDate = (value?: string | null) => {
  if (!value) return 'Not provided';
  return formatUtcDateTime(value, 'Not provided');
};
const short = (value?: string | null) => value ? (value.length > 20 ? `${value.slice(0, 8)}…${value.slice(-6)}` : value) : '—';
const fmtNumber = (value?: number | null) => value == null ? 'Not provided' : new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(value);
const previewExpiry = (intent: SolanaDefiIntent) => {
  const values = [Date.parse(intent.expiresAt)];
  const quoteExpiry = intent.context?.quoteExpiresAt;
  if (typeof quoteExpiry === 'string') values.push(Date.parse(quoteExpiry));
  const valid = values.filter(Number.isFinite);
  const fallback = Date.parse(intent.expiresAt);
  return new Date(valid.length ? Math.min(...valid) : Number.isFinite(fallback) ? fallback : 0).toISOString();
};
const isExpired = (intent: SolanaDefiIntent) => intent.status === 'expired' || (intent.status === 'preview' && Date.parse(previewExpiry(intent)) <= Date.now());

export function SolanaWorkspace({ agentId, prefill, requireExplicitNetwork = false }: Props) {
  const cache = useQueryClient();
  const positions = useListAgentSolanaDefiPositions(agentId, { query: { queryKey: getListAgentSolanaDefiPositionsQueryKey(agentId), enabled: true, refetchInterval: 30000 } });
  const intents = useListAgentSolanaDefiIntents(agentId, { query: { queryKey: getListAgentSolanaDefiIntentsQueryKey(agentId), enabled: true, refetchInterval: 8000 } });
  const tokenSearch = useSearchAgentSolanaDefiTokens();
  const poolSearch = useSearchAgentSolanaDefiPools();
  const prepare = usePrepareAgentSolanaDefiIntent();
  const confirm = useConfirmAgentSolanaDefiIntent();
  const cancel = useCancelAgentSolanaDefiIntent();
  const prefilledAction = actionOptions.some((item) => item.id === prefill?.action) ? prefill!.action as Action : undefined;
  const exactMint = (value?: string) => Boolean(value && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(value));
  const initialInputMint = exactMint(prefill?.tokenInAddress) ? prefill!.tokenInAddress : undefined;
  const initialOutputMint = exactMint(prefill?.tokenOutAddress) ? prefill!.tokenOutAddress : undefined;
  const [action, setAction] = useState<Action>(prefilledAction ?? 'swap');
  const [protocol, setProtocol] = useState<Protocol>('orca');
  const [queryIn, setQueryIn] = useState(initialInputMint ?? '');
  const [queryOut, setQueryOut] = useState(initialOutputMint ?? '');
  const [queryPool, setQueryPool] = useState('');
  const [tokensIn, setTokensIn] = useState<SolanaDefiToken[]>([]);
  const [tokensOut, setTokensOut] = useState<SolanaDefiToken[]>([]);
  const [pools, setPools] = useState<SolanaDefiPool[]>([]);
  const [tokenIn, setTokenIn] = useState<SolanaDefiToken | null>(null);
  const [tokenOut, setTokenOut] = useState<SolanaDefiToken | null>(null);
  const [pool, setPool] = useState<SolanaDefiPool | null>(null);
  const [selectedPosition, setSelectedPosition] = useState<SolanaDefiPosition | null>(null);
  const [amount, setAmount] = useState(prefill?.amount && (initialInputMint || !requireExplicitNetwork) ? prefill.amount : '');
  const [amountA, setAmountA] = useState('');
  const [amountB, setAmountB] = useState('');
  const [tickLower, setTickLower] = useState('');
  const [tickUpper, setTickUpper] = useState('');
  const [binRange, setBinRange] = useState('10');
  const [reduceBps, setReduceBps] = useState('10000');
  const [slippageBps, setSlippageBps] = useState('50');
  const [selectedIntentId, setSelectedIntentId] = useState('');
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');
  const selectedIntent = useGetAgentSolanaDefiIntent(agentId, selectedIntentId, {
    query: {
      queryKey: getGetAgentSolanaDefiIntentQueryKey(agentId, selectedIntentId),
      enabled: Boolean(selectedIntentId),
      refetchInterval: (query) => {
        const status = query.state.data?.status;
        return status === 'submitted' || status === 'signed' ? 4000 : false;
      },
    },
  });
  const refresh = () => {
    void positions.refetch();
    void intents.refetch();
  };
  const refreshLists = () => {
    void cache.invalidateQueries({ queryKey: getListAgentSolanaDefiPositionsQueryKey(agentId) });
    void cache.invalidateQueries({ queryKey: getListAgentSolanaDefiIntentsQueryKey(agentId) });
  };
  useEffect(() => {
    if (selectedIntent.data?.status === 'confirmed') refreshLists();
  }, [selectedIntent.data?.status, agentId]);

  useEffect(() => {
    if (!requireExplicitNetwork) return;
    if (initialInputMint) {
      tokenSearch.mutate({ agentId, data: { query: initialInputMint } }, {
        onSuccess: (data) => {
          const exact = data.filter((token) => token.mint === initialInputMint);
          setTokensIn(exact);
          if (exact[0]) setTokenIn(exact[0]);
        },
        onError: () => setError('The exact input mint could not be verified. Search it again before preparing the swap.'),
      });
    }
    if (initialOutputMint) {
      tokenSearch.mutate({ agentId, data: { query: initialOutputMint } }, {
        onSuccess: (data) => {
          const exact = data.filter((token) => token.mint === initialOutputMint);
          setTokensOut(exact);
          if (exact[0]) setTokenOut(exact[0]);
        },
        onError: () => setError('The exact output mint could not be verified. Search it again before preparing the swap.'),
      });
    }
  }, [agentId, initialInputMint, initialOutputMint, requireExplicitNetwork]);

  const findTokens = (side: TokenSide) => {
    const query = side === 'in' ? queryIn.trim() : queryOut.trim();
    if (!query) return;
    if (!exactMint(query)) {
      setError('Enter the exact Solana token mint address. Token names and symbols are not auto-resolved.');
      return;
    }
    setError('');
    tokenSearch.mutate({ agentId, data: { query } }, {
      onSuccess: (data) => {
        const exact = data.filter((token) => token.mint === query);
        if (!exact.length) {
          setError('That exact mint was not found in the verified token catalog.');
          if (side === 'in') setTokensIn([]);
          else setTokensOut([]);
          return;
        }
        if (side === 'in') setTokensIn(exact);
        else setTokensOut(exact);
      },
      onError: () => setError(`Verified token search failed for ${side === 'in' ? 'input' : 'output'} token. Try again.`),
    });
  };
  const findPools = () => {
    const query = queryPool.trim();
    if (!query) return;
    if (!exactMint(query)) {
      setError('Enter the exact Solana pool address. Pool names and token pairs are not auto-resolved.');
      return;
    }
    setError('');
    poolSearch.mutate({ agentId, data: { protocol, query } }, {
      onSuccess: (data) => {
        const exact = data.filter((item) => item.address === query);
        if (!exact.length) {
          setError('That exact pool address was not found in the verified catalog.');
          setPools([]);
          return;
        }
        setPools(exact);
      },
      onError: () => setError(`Verified ${protocol === 'orca' ? 'Orca' : 'Meteora'} pool search failed. Check the query and retry.`),
    });
  };
  const chooseAction = (next: Action) => {
    setAction(next);
    setFeedback('');
    setError('');
    if (next === 'swap') { setProtocol('orca'); setSelectedPosition(null); }
    if (next === 'open_position' || next === 'add_liquidity') setSelectedPosition(null);
  };
  const usePositionAction = (position: SolanaDefiPosition, next: Action) => {
    setSelectedPosition(position);
    setProtocol(position.protocol);
    setPool(null);
    chooseAction(next);
    setSelectedPosition(position);
  };
  const formReady = useMemo(() => {
    if (action === 'swap') return Boolean(tokenIn && tokenOut && amount.trim());
    if (action === 'open_position') return Boolean(pool && amountA.trim() && amountB.trim());
    if (action === 'add_liquidity') return Boolean((selectedPosition || pool) && amountA.trim() && amountB.trim());
    return Boolean(selectedPosition);
  }, [action, tokenIn, tokenOut, amount, pool, amountA, amountB, selectedPosition]);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    setFeedback('');
    setError('');
    const parsedSlippage = Number(slippageBps);
    const data: SolanaDefiIntentInput = {
      protocol: action === 'swap' ? 'jupiter' : protocol,
      action,
      slippageBps: parsedSlippage,
      ...(action === 'swap' ? { tokenInMint: tokenIn?.mint, tokenOutMint: tokenOut?.mint, amount: amount.trim() } : {}),
      ...(action === 'open_position' ? { poolAddress: pool?.address, tokenAAmount: amountA.trim(), tokenBAmount: amountB.trim() } : {}),
      ...(action === 'add_liquidity' ? { poolAddress: pool?.address ?? selectedPosition?.poolAddress, positionAddress: selectedPosition?.positionAddress, tokenAAmount: amountA.trim(), tokenBAmount: amountB.trim() } : {}),
      ...(action === 'remove_liquidity' ? { poolAddress: selectedPosition?.poolAddress, positionAddress: selectedPosition?.positionAddress, reduceBps: Number(reduceBps) } : {}),
      ...(action === 'claim_fees' || action === 'close_position' ? { poolAddress: selectedPosition?.poolAddress, positionAddress: selectedPosition?.positionAddress } : {}),
      ...(action === 'open_position' && protocol === 'orca' && tickLower !== '' && tickUpper !== '' ? { tickLower: Number(tickLower), tickUpper: Number(tickUpper) } : {}),
      ...(action === 'open_position' && protocol === 'meteora' ? { binRange: Number(binRange) } : {}),
    };
    if (!formReady || !Number.isFinite(parsedSlippage) || parsedSlippage < 1 || parsedSlippage > 200) {
      setError('Complete the required fields and use slippage between 1 and 200 basis points.');
      return;
    }
    prepare.mutate({ agentId, data }, {
      onSuccess: (intent) => {
        setSelectedIntentId(intent.id);
        setFeedback('Simulation ready. Inspect the exact action, owner, expiry and maximum fee before approving.');
        refreshLists();
      },
      onError: () => setError('Simulation could not be prepared. Verify the verified token or pool and try again.'),
    });
  };
  const approve = () => {
    const intent = selectedIntent.data;
    if (!intent || intent.status !== 'preview' || isExpired(intent)) return;
    setFeedback('');
    setError('');
    confirm.mutate({ agentId, intentId: intent.id, data: { approved: true } }, {
      onSuccess: (updated) => {
        setFeedback(updated.status === 'confirmed' ? 'RPC finalized this transaction.' : 'Approval recorded. Tracking the transaction until RPC finalization.');
        void cache.invalidateQueries({ queryKey: getGetAgentSolanaDefiIntentQueryKey(agentId, intent.id) });
        refreshLists();
      },
      onError: () => setError('The transaction was not approved. The preview remains available until it expires.'),
    });
  };
  const cancelPreview = () => {
    const intent = selectedIntent.data;
    if (!intent || intent.status !== 'preview') return;
    cancel.mutate({ agentId, intentId: intent.id }, {
      onSuccess: () => {
        setFeedback('Unsigned preview cancelled. No transaction was sent.');
        void cache.invalidateQueries({ queryKey: getGetAgentSolanaDefiIntentQueryKey(agentId, intent.id) });
        refreshLists();
      },
      onError: () => setError('This unsigned preview could not be cancelled. Refresh its status and retry.'),
    });
  };
  const activePositions = positions.data ?? [];

  return <section className="page sol-page fade-up">
     <header className="page-title sol-page-title">
       <div><div className="sol-eyebrow"><span className="sol-live-dot" /> SOLANA · OWNER-CONTROLLED</div><h1 data-testid="heading-solana">Solana</h1><p>Enter exact token mint and pool addresses, verify the market, then approve each transaction yourself.</p></div>
      <button className="btn btn-outline" onClick={refresh} data-testid="button-refresh-solana"><RefreshCw size={14} />Refresh data</button>
    </header>
    <div className="sol-owner-note" data-testid="notice-solana-approval"><ShieldCheck size={15} /><span>Nothing signs automatically. Every action needs a separate owner approval, and submitted transactions remain in review until RPC reports finalization.</span></div>
    <div className="sol-grid">
      <div className="sol-main">
        <section className="card sol-panel" data-testid="panel-solana-builder">
          <div className="sol-head"><div><span className="sol-kicker">TRANSACTION BUILDER</span><h2>Prepare an action</h2><p>Simulation only. No wallet signature is requested until you approve the preview.</p></div><div className="sol-head-mark"><ArrowDownUp size={18} /></div></div>
          <div className="sol-tabs" role="tablist" aria-label="Solana transaction action">
            {actionOptions.map((option) => <button type="button" role="tab" aria-selected={action === option.id} className={action === option.id ? 'active' : ''} key={option.id} onClick={() => chooseAction(option.id)} data-testid={`tab-solana-${option.id}`}>{option.label}</button>)}
          </div>
          <form className="sol-form" onSubmit={submit}>
            {action !== 'swap' && <div className="sol-form-grid">
              <label className="sol-field">Protocol<select value={protocol} onChange={(event) => { setProtocol(event.target.value as Protocol); setPool(null); setPools([]); }} data-testid="select-solana-protocol"><option value="orca">Orca</option><option value="meteora">Meteora</option></select></label>
              {action === 'open_position' && <label className="sol-field">Verified pool address<div className="sol-search-row"><input value={queryPool} onChange={(event) => setQueryPool(event.target.value)} placeholder="Paste exact pool address" data-testid="input-solana-pool-search" /><button className="btn btn-outline" type="button" onClick={findPools} disabled={!queryPool.trim() || poolSearch.isPending} data-testid="button-search-solana-pools">{poolSearch.isPending ? <LoaderCircle size={13} /> : <Search size={13} />}Verify</button></div></label>}
            </div>}
            {(action === 'swap') && <>
              <TokenSearch side="in" query={queryIn} setQuery={setQueryIn} results={tokensIn} selected={tokenIn} pending={tokenSearch.isPending} onSearch={() => findTokens('in')} onSelect={setTokenIn} />
              <TokenSearch side="out" query={queryOut} setQuery={setQueryOut} results={tokensOut} selected={tokenOut} pending={tokenSearch.isPending} onSearch={() => findTokens('out')} onSelect={setTokenOut} />
              <label className="sol-field">Amount to swap<input value={amount} onChange={(event) => setAmount(event.target.value)} inputMode="decimal" placeholder="0.00" data-testid="input-solana-swap-amount" /></label>
            </>}
            {(action === 'open_position' || action === 'add_liquidity') && <>
              {action === 'open_position' && <PoolResults pools={pools} selected={pool} onSelect={(next) => { setPool(next); setSelectedPosition(null); }} />}
              {action === 'add_liquidity' && <PositionPicker positions={activePositions.filter((item) => item.status === 'active')} selected={selectedPosition} onSelect={setSelectedPosition} />}
              <div className="sol-form-grid">
                <label className="sol-field">Token A amount<input value={amountA} onChange={(event) => setAmountA(event.target.value)} inputMode="decimal" placeholder="0.00" data-testid="input-solana-token-a-amount" /></label>
                <label className="sol-field">Token B amount<input value={amountB} onChange={(event) => setAmountB(event.target.value)} inputMode="decimal" placeholder="0.00" data-testid="input-solana-token-b-amount" /></label>
              </div>
              {action === 'open_position' && protocol === 'orca' && <div className="sol-form-grid"><label className="sol-field">Lower tick (optional)<input type="number" value={tickLower} onChange={(event) => setTickLower(event.target.value)} placeholder="Pool lower bound" data-testid="input-solana-tick-lower" /></label><label className="sol-field">Upper tick (optional)<input type="number" value={tickUpper} onChange={(event) => setTickUpper(event.target.value)} placeholder="Pool upper bound" data-testid="input-solana-tick-upper" /></label></div>}
              {action === 'open_position' && protocol === 'meteora' && <label className="sol-field">Bin range<input type="number" min="1" max="30" value={binRange} onChange={(event) => setBinRange(event.target.value)} data-testid="input-solana-bin-range" /></label>}
            </>}
            {(action === 'remove_liquidity' || action === 'claim_fees' || action === 'close_position') && <>
              <PositionPicker positions={activePositions.filter((item) => item.status === 'active')} selected={selectedPosition} onSelect={setSelectedPosition} />
              {action === 'remove_liquidity' && <label className="sol-field">Reduce amount · basis points<input type="number" min="1" max="10000" value={reduceBps} onChange={(event) => setReduceBps(event.target.value)} data-testid="input-solana-reduce-bps" /></label>}
            </>}
            <div className="sol-form-grid sol-form-limits"><label className="sol-field">Slippage tolerance · bps<input type="number" min="1" max="200" value={slippageBps} onChange={(event) => setSlippageBps(event.target.value)} data-testid="input-solana-slippage" /></label><div className="sol-selected-line"><ShieldCheck size={14} /><b>Owner signature required</b><span>One action only</span></div></div>
            {error && <div className="sol-alert" role="alert" data-testid="error-solana-action"><CircleHelp size={14} />{error}</div>}
            {feedback && <div className="sol-selected-line" role="status" data-testid="status-solana-action"><Check size={14} /><b>{feedback}</b></div>}
            <div className="sol-form-footer"><span><ShieldCheck size={14} />Preparation never signs or submits.</span><button className="btn btn-primary" type="submit" disabled={prepare.isPending || !formReady} data-testid="button-prepare-solana">{prepare.isPending ? <><LoaderCircle size={14} />Simulating…</> : <><Sparkles size={14} />Simulate for review</>}</button></div>
          </form>
        </section>
        <IntentReview intent={selectedIntent.data} loading={selectedIntent.isLoading} failed={selectedIntent.isError} confirming={confirm.isPending} cancelling={cancel.isPending} error={error} onApprove={approve} onCancel={cancelPreview} onRefresh={() => void selectedIntent.refetch()} onClose={() => setSelectedIntentId('')} />
        <section className="card sol-panel" data-testid="panel-solana-positions">
          <div className="sol-head"><div><span className="sol-kicker">TRACKED LIQUIDITY</span><h2>Positions</h2><p>Orca and Meteora positions recorded for this agent.</p></div><span className="sol-count" data-testid="text-solana-position-count">{activePositions.length} tracked</span></div>
          {positions.isLoading ? <div className="sol-skeleton" data-testid="loading-solana-positions"><i /><i /><i /></div> :
            positions.isError ? <Empty title="Positions unavailable" detail="The position list could not be refreshed." retry={() => void positions.refetch()} test="error-solana-positions" /> :
              !activePositions.length ? <Empty title="No tracked positions yet" detail="An LP opened through this dashboard will appear here after RPC confirmation." test="empty-solana-positions" /> :
                <div className="sol-position-list">{activePositions.map((position) => <PositionCard key={position.id} position={position} onAction={usePositionAction} />)}</div>}
        </section>
      </div>
      <aside className="sol-aside">
        <section className="card sol-aside-card">
          <div className="sol-safety-icon"><ShieldCheck size={17} /></div><span className="sol-kicker">CONTROL BY DESIGN</span><h3>Your click is the checkpoint.</h3><p>Review every amount, pool, owner address and fee ceiling before a transaction is signed.</p>
          <div className="sol-safety-step"><span>01</span><div><b>Find verified markets</b><small>Token and pool results are provider-verified.</small></div></div>
          <div className="sol-safety-step"><span>02</span><div><b>Simulate the intent</b><small>Inspect action context and its expiry.</small></div></div>
          <div className="sol-safety-step"><span>03</span><div><b>Approve one transaction</b><small>Submitted is not success; wait for finalization.</small></div></div>
        </section>
        <section className="card sol-panel" data-testid="panel-solana-history">
          <div className="sol-head"><div><span className="sol-kicker">INTENT STATE</span><h2>Recent activity</h2><p>Updates every 8 seconds</p></div><button className="btn btn-quiet sol-mini-button" onClick={() => void intents.refetch()} aria-label="Refresh Solana intents" data-testid="button-refresh-solana-intents"><RefreshCw size={14} /></button></div>
          {intents.isLoading ? <div className="sol-skeleton" data-testid="loading-solana-intents"><i /><i /><i /></div> :
            intents.isError ? <Empty title="Intent history unavailable" detail="Retry to check your transaction state." retry={() => void intents.refetch()} test="error-solana-intents" /> :
              !intents.data?.length ? <div className="sol-empty" data-testid="empty-solana-intents"><div className="sol-empty-icon"><Clock3 size={17} /></div><b>No recent intents</b><span>Simulated and submitted actions appear here with their current RPC state.</span></div> :
                <div className="sol-intent-list">{intents.data.map((intent) => <button key={intent.id} className={`sol-intent-row ${selectedIntentId === intent.id ? 'selected' : ''}`} onClick={() => setSelectedIntentId(intent.id)} data-testid={`button-select-solana-intent-${intent.id}`}><span className="sol-intent-mark"><ArrowDownUp size={14} /></span><span className="sol-intent-copy"><b>{actionLabels[intent.action]} · {intent.protocol}</b><small>{displayDate(intent.createdAt)}</small></span><span className={`sol-status sol-status-${intent.status}`}>{statusLabels[intent.status] ?? intent.status}</span></button>)}</div>}
        </section>
        <p className="sol-side-footnote"><WalletCards size={13} />Wallet keys are never displayed. No automatic signing or rebalance is enabled.</p>
      </aside>
    </div>
  </section>;
}

function TokenSearch({ side, query, setQuery, results, selected, pending, onSearch, onSelect }: {
  side: TokenSide; query: string; setQuery: (value: string) => void; results: SolanaDefiToken[]; selected: SolanaDefiToken | null; pending: boolean; onSearch: () => void; onSelect: (token: SolanaDefiToken | null) => void;
}) {
  return <div className="sol-token-search">
    <label className="sol-field">Verified {side === 'in' ? 'input' : 'output'} token mint<div className="sol-search-row"><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Paste exact mint address" data-testid={`input-solana-token-${side}-search`} /><button className="btn btn-outline" type="button" onClick={onSearch} disabled={!query.trim() || pending} data-testid={`button-search-solana-token-${side}`}>{pending ? <LoaderCircle size={13} /> : <Search size={13} />}Verify</button></div></label>
    {selected && <div className="sol-selected-line"><TokenMark token={selected} /><b>{selected.symbol}</b><span>{short(selected.mint)}</span><button className="btn btn-quiet sol-mini-button" type="button" onClick={() => onSelect(null)} aria-label={`Clear ${selected.symbol}`} data-testid={`button-clear-solana-token-${side}`}><X size={13} /></button></div>}
    {results.length > 0 && <div className="sol-search-results" role="listbox" aria-label={`${side} token results`}>{results.map((token) => <button key={token.mint} type="button" disabled={token.suspicious} className={`sol-result ${selected?.mint === token.mint ? 'selected' : ''}`} onClick={() => onSelect(token)} data-testid={`button-select-solana-token-${side}-${token.symbol}`}><TokenMark token={token} /><span className="sol-result-copy"><b>{token.name} · {token.symbol}</b><small>{short(token.mint)} · {token.decimals} decimals{token.organicScore !== null ? ` · score ${token.organicScore}` : ''}</small></span>{token.suspicious ? <span className="sol-suspicious">Flagged</span> : <span className="sol-verified"><BadgeCheck size={12} />Verified</span>}</button>)}</div>}
    {!results.length && query.trim() && !pending && <div className="sol-search-empty">Run a provider search to see verified matches. Unverified assets are not selectable.</div>}
  </div>;
}

function PoolResults({ pools, selected, onSelect }: { pools: SolanaDefiPool[]; selected: SolanaDefiPool | null; onSelect: (pool: SolanaDefiPool) => void }) {
  if (!pools.length) return <div className="sol-search-empty">Search provider-verified pools to choose the exact liquidity market.</div>;
  return <div className="sol-search-results" role="listbox" aria-label="Verified liquidity pools">{pools.map((item) => <button type="button" key={item.address} className={`sol-result ${selected?.address === item.address ? 'selected' : ''}`} onClick={() => onSelect(item)} data-testid={`button-select-solana-pool-${short(item.address)}`}><span className="sol-pair-mark"><TokenMark token={item.tokenA} /><TokenMark token={item.tokenB} /></span><span className="sol-result-copy"><b>{item.tokenA.symbol} / {item.tokenB.symbol}</b><small>{item.protocol} · {short(item.address)} · fee {item.feeRate ?? 'n/a'}</small></span><span className="sol-verified">${fmtNumber(item.tvlUsd)} TVL</span></button>)}</div>;
}

function PositionPicker({ positions, selected, onSelect }: { positions: SolanaDefiPosition[]; selected: SolanaDefiPosition | null; onSelect: (position: SolanaDefiPosition | null) => void }) {
  if (!positions.length) return <div className="sol-search-empty">No eligible tracked positions. Only active positions are available for this action.</div>;
  return <label className="sol-field">Tracked position<select value={selected?.id ?? ''} onChange={(event) => onSelect(positions.find((item) => item.id === event.target.value) ?? null)} data-testid="select-solana-position"><option value="">Choose a position</option>{positions.map((position) => <option key={position.id} value={position.id}>{position.protocol} · {position.tokenA.symbol}/{position.tokenB.symbol} · {short(position.positionAddress)}</option>)}</select></label>;
}

function IntentReview({ intent, loading, failed, confirming, cancelling, error, onApprove, onCancel, onRefresh, onClose }: {
  intent?: SolanaDefiIntent; loading: boolean; failed: boolean; confirming: boolean; cancelling: boolean; error: string; onApprove: () => void; onCancel: () => void; onRefresh: () => void; onClose: () => void;
}) {
  if (loading) return <section className="card sol-panel"><div className="sol-head"><div><span className="sol-kicker">OWNER REVIEW</span><h2>Loading transaction</h2></div></div><div className="sol-skeleton"><i /><i /></div></section>;
  if (failed) return <section className="card sol-panel"><Empty title="Intent status unavailable" detail="Refresh this intent or choose another from recent activity." retry={onRefresh} test="error-solana-intent-review" /></section>;
  if (!intent) return <section className="card sol-panel sol-review-placeholder" data-testid="panel-solana-intent-review"><div className="sol-head"><div><span className="sol-kicker">OWNER REVIEW</span><h2>Transaction review</h2></div></div><div className="sol-review-mark"><Check size={18} /></div><b>Nothing to approve yet</b><p>Prepare an action or select a recent intent to inspect the transaction state and fee ceiling.</p></section>;
  const expired = isExpired(intent);
  const reviewable = intent.status === 'preview' && !expired;
  const contextEntries = Object.entries(intent.context ?? {});
  const maximumFeeSol = (() => {
    try { return `${(Number(BigInt(intent.maximumFeeLamports)) / 1_000_000_000).toFixed(9)} SOL`; } catch { return 'Not available'; }
  })();
  return <section className="card sol-panel" data-testid="panel-solana-intent-review">
    <div className="sol-head"><div><span className="sol-kicker">OWNER REVIEW · {short(intent.id)}</span><h2>Transaction review</h2><p>Compare the exact intent and fee ceiling before approving.</p></div><button className="btn btn-quiet sol-mini-button" onClick={onRefresh} aria-label="Refresh selected intent" data-testid="button-refresh-solana-selected-intent"><RefreshCw size={14} /></button></div>
    <div className="sol-review-banner"><span><ArrowDownUp size={15} /></span><div style={{ flex: 1, minWidth: 0 }}><b>{actionLabels[intent.action]} · {intent.protocol}</b><small>Owner-controlled · {short(intent.sender)}</small></div><span className={`sol-status sol-status-${expired ? 'expired' : intent.status}`} data-testid="status-solana-selected-intent">{expired ? 'Expired' : statusLabels[intent.status] ?? intent.status}</span></div>
    {expired && <div className="sol-review-warning"><Clock3 size={14} /><span>This preview has expired and cannot be approved. Prepare the action again for a current simulation.</span></div>}
    <dl className="sol-review-details">
      <ReviewValue label="Protocol / action" value={`${intent.protocol} · ${actionLabels[intent.action]}`} />
      <ReviewValue label="Owner / sender" value={intent.sender} mono />
      {intent.poolAddress && <ReviewValue label="Pool address" value={intent.poolAddress} mono />}
      {intent.positionAddress && <ReviewValue label="Position address" value={intent.positionAddress} mono />}
      <ReviewValue label="Maximum fee" value={`${intent.maximumFeeLamports} lamports · ${maximumFeeSol}`} />
      <ReviewValue label="Preview expires" value={displayDate(previewExpiry(intent))} />
      {intent.transactionHash && <ReviewValue label="Transaction hash" value={intent.transactionHash} mono />}
      {contextEntries.map(([key, value]) => <ReviewValue key={key} label={key.replaceAll(/([A-Z])/g, ' $1')} value={typeof value === 'string' ? value : JSON.stringify(value)} />)}
    </dl>
    {intent.error && <div className="sol-alert" style={{ margin: '12px 17px 0' }} role="alert" data-testid="error-solana-intent">{intent.error}</div>}
    {error && <div className="sol-alert" style={{ margin: '12px 17px 0' }} role="alert">{error}</div>}
    {intent.status === 'signed' || intent.status === 'submitted' ? <div className="sol-review-warning" data-testid="status-solana-polling"><LoaderCircle size={14} /><span><b>{intent.status === 'submitted' ? 'Submitted — not finalized.' : 'Signed — awaiting submission confirmation.'}</b> Checking RPC status until finalization. This is not a success state.</span></div> : null}
    {intent.status === 'confirmed' && <div className="sol-selected-line" style={{ margin: '12px 17px 0' }} role="status" data-testid="status-solana-finalized"><Check size={14} /><b>RPC finalized this transaction.</b></div>}
    {reviewable ? <div className="sol-confirm-row"><p><ShieldCheck size={14} />This click authorizes signing and submission of this one reviewed transaction. Maximum fee: <b>{maximumFeeSol}</b>.</p><button className="btn btn-primary" onClick={onApprove} disabled={confirming} data-testid="button-approve-solana-intent">{confirming ? <><LoaderCircle size={14} />Submitting…</> : 'Approve this transaction'}</button></div> :
      intent.status !== 'preview' && !expired && <div className="sol-final-note" data-testid="notice-solana-intent-final">This intent is {statusLabels[intent.status]?.toLowerCase() ?? intent.status}. It cannot be approved again.</div>}
    {intent.status === 'preview' && !expired && <div className="sol-cancel-row"><button className="btn btn-quiet sol-mini-button" onClick={onCancel} disabled={cancelling} data-testid="button-cancel-solana-intent">{cancelling ? 'Cancelling…' : 'Cancel unsigned preview'}</button></div>}
    <div className="sol-review-actions"><button className="btn btn-quiet sol-mini-button" onClick={onClose} data-testid="button-close-solana-review"><X size={13} />Close review</button></div>
  </section>;
}

function ReviewValue({ label, value, mono = false }: { label: string; value?: string; mono?: boolean }) {
  return <div><dt>{label}</dt><dd className={mono ? 'mono' : ''}>{value || 'Not provided'}</dd></div>;
}

function PositionCard({ position, onAction }: { position: SolanaDefiPosition; onAction: (position: SolanaDefiPosition, action: Action) => void }) {
  return <article className="sol-position" data-testid={`card-solana-position-${position.id}`}>
    <div className="sol-position-top"><div className="sol-pair"><span className="sol-pair-mark"><TokenMark token={position.tokenA} /><TokenMark token={position.tokenB} /></span><span className="sol-pair-copy"><b>{position.tokenA.symbol} / {position.tokenB.symbol}</b><small>{position.protocol} · pool {short(position.poolAddress)}</small></span></div><span className={`sol-status sol-status-${position.status}`}>{statusLabels[position.status] ?? position.status}</span></div>
    <div className="sol-position-data"><div><small>Liquidity</small><b>{position.liquidity ?? 'Not reported'}</b></div><div><small>{position.protocol === 'orca' ? 'Tick range' : 'Bin range'}</small><b>{position.protocol === 'orca' ? `${position.tickLower ?? '—'} – ${position.tickUpper ?? '—'}` : `${position.minBinId ?? '—'} – ${position.maxBinId ?? '—'}`}</b></div><div><small>Accrued fees</small><b>{position.fees.length ? position.fees.map((fee) => `${fee.amount} ${short(fee.mint)}`).join(' · ') : 'None reported'}</b></div></div>
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 11 }}>
      {position.status === 'active' && <>
        <button className="btn btn-outline sol-mini-button" onClick={() => onAction(position, 'add_liquidity')} data-testid={`button-add-solana-liquidity-${position.id}`}>Add liquidity</button>
        <button className="btn btn-outline sol-mini-button" onClick={() => onAction(position, 'remove_liquidity')} data-testid={`button-remove-solana-liquidity-${position.id}`}>Remove</button>
        <button className="btn btn-outline sol-mini-button" onClick={() => onAction(position, 'claim_fees')} data-testid={`button-claim-solana-fees-${position.id}`}>Claim fees</button>
        <button className="btn btn-outline sol-mini-button" onClick={() => onAction(position, 'close_position')} data-testid={`button-close-solana-position-${position.id}`}>Close position</button>
      </>}
    </div>
  </article>;
}

function TokenMark({ token }: { token: SolanaDefiToken }) {
  return <span className="sol-token-mark">{token.logoUrl ? <img src={token.logoUrl} alt="" /> : token.symbol.slice(0, 3)}</span>;
}

function Empty({ title, detail, retry, test }: { title: string; detail: string; retry?: () => void; test: string }) {
  return <div className="sol-empty" data-testid={test}><div className="sol-empty-icon"><Coins size={17} /></div><b>{title}</b><span>{detail}</span>{retry && <button className="btn btn-outline sol-mini-button" onClick={retry} data-testid={`button-retry-${test}`}>Try again</button>}</div>;
}
