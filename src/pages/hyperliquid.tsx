import { useEffect, useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import {
  getGetAgentHyperliquidDashboardQueryKey,
  getGetAgentHyperliquidIntentQueryKey,
  getListAgentHyperliquidIntentsQueryKey,
  useConnectAgentHyperliquid,
  useConfirmAgentHyperliquidIntent,
  useCreateAgentHyperliquidIntent,
  useGetAgentHyperliquidDashboard,
  useGetAgentHyperliquidIntent,
  useListAgentHyperliquidIntents,
  useUpdateAgentHyperliquidSettings,
  type AgentHyperliquidDashboard,
  type AgentHyperliquidIntent,
  type AgentHyperliquidIntentInput,
  type AgentHyperliquidSettingsInput,
} from '@selfonom/api-client';
import { formatUtcDateTime } from '../lib/utc-date';
import type { ChatActionPrefill } from '../lib/chat-action-intent';
import { Form } from '@/components/ui/form';
import {
  Activity, AlertTriangle, ArrowUpRight, Check, ChevronDown, CircleHelp,
  Clock3, Crosshair, LockKeyhole, RefreshCw, ShieldCheck, SlidersHorizontal, Wallet,
} from 'lucide-react';

type Props = { agentId: string; prefill?: ChatActionPrefill };
type IntentFields = { action: AgentHyperliquidIntentInput['action']; coin: string; side: 'buy' | 'sell'; size: string; limitPrice: string; orderId: string };
type RiskFields = { environment: 'testnet' | 'mainnet'; maxLeverage: number; maxOrderNotionalUsd: number; maxTotalNotionalUsd: number; maxDailyLossUsd: number; maxSlippageBps: number };
const intentSchema = z.object({
  action: z.enum(['open', 'close', 'modify', 'cancel']),
  coin: z.string().trim().min(1, 'Choose a market'),
  side: z.enum(['buy', 'sell']),
  size: z.string(),
  limitPrice: z.string(),
  orderId: z.string(),
}).superRefine((value, ctx) => {
  if (value.action === 'open' || value.action === 'close') {
    if (!/^\d+(?:\.\d+)?$/.test(value.size) || Number(value.size) <= 0) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['size'], message: 'Enter a positive size' });
    if (value.action === 'open' && (!/^\d+(?:\.\d+)?$/.test(value.limitPrice) || Number(value.limitPrice) <= 0)) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['limitPrice'], message: 'Enter a positive limit price for this open intent' });
    if (value.action === 'close' && value.limitPrice && (!/^\d+(?:\.\d+)?$/.test(value.limitPrice) || Number(value.limitPrice) <= 0)) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['limitPrice'], message: 'Enter a positive limit price' });
  }
  if (value.action === 'modify') {
    if (!/^\d+$/.test(value.orderId) || Number(value.orderId) < 1) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['orderId'], message: 'Select an open order' });
    if (!/^\d+(?:\.\d+)?$/.test(value.size) || Number(value.size) <= 0) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['size'], message: 'Enter a positive size' });
    if (!/^\d+(?:\.\d+)?$/.test(value.limitPrice) || Number(value.limitPrice) <= 0) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['limitPrice'], message: 'Enter a positive limit price' });
  }
  if (value.action === 'cancel' && (!/^\d+$/.test(value.orderId) || Number(value.orderId) < 1)) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['orderId'], message: 'Select an open order' });
});
const riskSchema = z.object({
  environment: z.enum(['testnet', 'mainnet']),
  maxLeverage: z.number().min(1).max(3),
  maxOrderNotionalUsd: z.number().min(10).max(100000),
  maxTotalNotionalUsd: z.number().min(10).max(500000),
  maxDailyLossUsd: z.number().min(1).max(50000),
  maxSlippageBps: z.number().min(1).max(500),
});
const usd = (value?: string | number | null) => value == null || value === '' ? '—' : Number(value).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const compact = (value?: string | null) => value ? `${value.slice(0, 7)}…${value.slice(-5)}` : 'Not connected';
const date = (value?: string | null) => {
  if (!value) return 'Not reported';
  return formatUtcDateTime(value, 'Not reported');
};
const statusName: Record<string, string> = { preview: 'Awaiting review', submitting: 'Submitting', submitted: 'Submitted', confirmed: 'Confirmed', rejected: 'Rejected', failed: 'Failed', expired: 'Expired', cancelled: 'Cancelled' };

export function HyperliquidPage({ agentId, prefill }: Props) {
  const cache = useQueryClient();
  const dashboard = useGetAgentHyperliquidDashboard(agentId, { query: { queryKey: getGetAgentHyperliquidDashboardQueryKey(agentId), refetchInterval: 10000, retry: false } });
  const intents = useListAgentHyperliquidIntents(agentId, { query: { queryKey: getListAgentHyperliquidIntentsQueryKey(agentId), refetchInterval: 10000, retry: false } });
  const invalidateLiveData = () => {
    void cache.invalidateQueries({ queryKey: getGetAgentHyperliquidDashboardQueryKey(agentId) });
    void cache.invalidateQueries({ queryKey: getListAgentHyperliquidIntentsQueryKey(agentId) });
  };
  const updateSettings = useUpdateAgentHyperliquidSettings({ mutation: { onSuccess: invalidateLiveData } });
  const connect = useConnectAgentHyperliquid({ mutation: { onSuccess: invalidateLiveData } });
  const createIntent = useCreateAgentHyperliquidIntent({ mutation: { onSuccess: () => { void cache.invalidateQueries({ queryKey: getGetAgentHyperliquidDashboardQueryKey(agentId) }); void cache.invalidateQueries({ queryKey: getListAgentHyperliquidIntentsQueryKey(agentId) }); } } });
  const confirmIntent = useConfirmAgentHyperliquidIntent({ mutation: { onSuccess: (intent) => { void cache.invalidateQueries({ queryKey: getGetAgentHyperliquidDashboardQueryKey(agentId) }); void cache.invalidateQueries({ queryKey: getListAgentHyperliquidIntentsQueryKey(agentId) }); void cache.invalidateQueries({ queryKey: getGetAgentHyperliquidIntentQueryKey(agentId, intent.id) }); } } });
  const [selectedId, setSelectedId] = useState('');
  const [notice, setNotice] = useState('');
  const [actionError, setActionError] = useState('');
  const intent = useGetAgentHyperliquidIntent(agentId, selectedId, { query: { enabled: Boolean(selectedId), queryKey: getGetAgentHyperliquidIntentQueryKey(agentId, selectedId), retry: false } });
  const prefilledAction = ['open', 'close', 'modify', 'cancel'].includes(prefill?.action ?? '')
    ? prefill!.action as IntentFields['action']
    : 'open';
  const prefilledCoin = prefill?.coin ?? '';
  const prefilledSize = prefill?.amount && prefill.assetSymbol === prefilledCoin ? prefill.amount : '';
  const intentForm = useForm<IntentFields>({
    resolver: zodResolver(intentSchema),
    defaultValues: {
      action: prefilledAction,
      coin: prefilledCoin,
      side: prefill?.side ?? 'buy',
      size: prefilledSize,
      limitPrice: '',
      orderId: '',
    },
  });
  const riskForm = useForm<RiskFields>({ resolver: zodResolver(riskSchema), defaultValues: { environment: 'testnet', maxLeverage: 1, maxOrderNotionalUsd: 100, maxTotalNotionalUsd: 500, maxDailyLossUsd: 50, maxSlippageBps: 50 } });
  const currentAction = intentForm.watch('action');
  const currentCoin = intentForm.watch('coin');
  const currentOrderId = intentForm.watch('orderId');
  const selectedMarket = dashboard.data?.markets.find((market) => market.coin === currentCoin);
  const selectedOrder = dashboard.data?.openOrders.find((order) => String(order.orderId) === currentOrderId);
  const selectedRiskEnvironment = riskForm.watch('environment');

  useEffect(() => {
    const settings = dashboard.data?.settings;
    if (!settings) return;
    riskForm.reset({
      environment: settings.environment,
      maxLeverage: settings.maxLeverage,
      maxOrderNotionalUsd: settings.maxOrderNotionalUsd,
      maxTotalNotionalUsd: settings.maxTotalNotionalUsd,
      maxDailyLossUsd: settings.maxDailyLossUsd,
      maxSlippageBps: settings.maxSlippageBps,
    });
  }, [dashboard.data?.settings, riskForm.reset, riskForm.formState.isDirty]);
  useEffect(() => {
    if (!dashboard.data?.markets.length || intentForm.getValues('coin')) return;
    intentForm.setValue('coin', dashboard.data.markets[0].coin);
  }, [dashboard.data?.markets, intentForm]);
  useEffect(() => {
    if (!selectedOrder) return;
    intentForm.setValue('coin', selectedOrder.coin);
    intentForm.setValue('side', selectedOrder.side);
    if (currentAction === 'modify') {
      intentForm.setValue('size', selectedOrder.size);
      intentForm.setValue('limitPrice', selectedOrder.price);
    }
  }, [selectedOrder, currentAction, intentForm]);

  const saveRisk = (values: RiskFields) => {
    setNotice('');
    setActionError('');
    const data: AgentHyperliquidSettingsInput = { ...values };
    updateSettings.mutate({ agentId, data }, {
      onSuccess: () => { riskForm.reset(values); setNotice('Risk policy saved. New intents will be checked against these bounds.'); void dashboard.refetch(); },
      onError: () => setActionError('Risk settings were not saved. Review the limits and try again.'),
    });
  };
  const submitIntent = (values: IntentFields) => {
    setNotice('');
    setActionError('');
    const requestKey = crypto.randomUUID();
    const data: AgentHyperliquidIntentInput = {
      requestKey, action: values.action, coin: values.coin,
      ...(values.action === 'open' ? { side: values.side, size: values.size, limitPrice: values.limitPrice } : {}),
      ...(values.action === 'close' ? { size: values.size, ...(values.limitPrice ? { limitPrice: values.limitPrice } : {}) } : {}),
      ...(values.action === 'modify' ? { orderId: Number(values.orderId), size: values.size, limitPrice: values.limitPrice } : {}),
      ...(values.action === 'cancel' ? { orderId: Number(values.orderId) } : {}),
    };
    createIntent.mutate({ agentId, data }, {
      onSuccess: (created) => {
        setSelectedId(created.id);
        setNotice('Intent prepared. Nothing has been approved or submitted; review the exact request below.');
        void cache.invalidateQueries({ queryKey: getGetAgentHyperliquidIntentQueryKey(agentId, created.id) });
      },
      onError: () => setActionError('Intent could not be prepared. No action was approved. Check the market and policy limits.'),
    });
  };
  const approve = () => {
    if (!intent.data || !['preview', 'submitting', 'submitted'].includes(intent.data.status) || (intent.data.status === 'preview' && new Date(intent.data.expiresAt).getTime() <= Date.now()) || confirmIntent.isPending) return;
    const isRetry = intent.data.status === 'submitting' || intent.data.status === 'submitted';
    setActionError('');
    setNotice('');
    confirmIntent.mutate({ agentId, intentId: intent.data.id, data: { approved: true } }, {
      onSuccess: (updated) => {
        if (updated.status === 'rejected' || updated.status === 'failed' || updated.status === 'expired') {
          setNotice(`No action was submitted: ${updated.error || `the intent is ${updated.status}`}.`);
        } else if (updated.status === 'confirmed' || updated.status === 'cancelled') {
          setNotice(`Hyperliquid reports this intent as ${statusName[updated.status]?.toLowerCase() ?? updated.status}.`);
        } else if (isRetry) {
          setNotice('Status check requested. If still pending, this can replay only the same saved signed request; it does not create a new signature or order.');
        } else {
          setNotice('Owner confirmation recorded. Check the refreshed intent status for the exchange response.');
        }
        void intent.refetch();
      },
      onError: () => setActionError('Approval was not recorded. Refresh the intent before trying again.'),
    });
  };
  const refresh = () => { void dashboard.refetch(); void intents.refetch(); if (selectedId) void intent.refetch(); };

  return <section className="page hyper-page fade-up">
    <header className="page-title hyper-title">
      <div><div className="hyper-eyebrow"><span className="hyper-live-mark" /> PERPETUALS / OWNER CONTROL</div><h1 data-testid="heading-hyperliquid">Hyperliquid</h1><p>Live account state, bounded intent preparation, and a separate owner decision for every action.</p></div>
      <div className="hyper-header-actions"><span className={`hyper-connection ${dashboard.data?.connection.status ?? 'unknown'}`} data-testid="status-hyperliquid-connection"><i />{dashboard.data ? dashboard.data.connection.status.replaceAll('_', ' ') : 'Checking connection'}</span><button className="btn btn-outline" type="button" onClick={refresh} disabled={dashboard.isFetching || intents.isFetching} data-testid="button-refresh-hyperliquid"><RefreshCw size={14} />Refresh</button></div>
    </header>
    <div className="hyper-safety-strip" data-testid="notice-hyperliquid-approval"><ShieldCheck size={16} /><span>Preparing an intent does not trade. Review its risk checks and details, then confirm it separately. No automatic signing or submission.</span><span className="hyper-safety-lock"><LockKeyhole size={13} /> OWNER APPROVAL</span></div>
    {actionError && <div className="hyper-alert error" role="alert" data-testid="error-hyperliquid-action"><AlertTriangle size={15} />{actionError}<button type="button" onClick={() => setActionError('')} data-testid="button-dismiss-hyperliquid-error">Dismiss</button></div>}
    {notice && <div className="hyper-alert success" role="status" data-testid="status-hyperliquid-action"><Check size={15} />{notice}</div>}
    {dashboard.isLoading ? <div className="hyper-skeleton" data-testid="loading-hyperliquid-dashboard"><i /><i /><i /><i /></div> :
      dashboard.isError || !dashboard.data ? <section className="hyper-state card" data-testid="error-hyperliquid-dashboard"><CircleHelp size={23} /><h2>Account data unavailable</h2><p>Live markets and account values could not be verified. Retry before preparing an intent.</p><button type="button" className="btn btn-outline" onClick={() => void dashboard.refetch()} data-testid="button-retry-hyperliquid-dashboard">Retry account data</button></section> :
        <DashboardContent dashboard={dashboard.data} agentId={agentId} intents={intents} selectedId={selectedId} setSelectedId={setSelectedId} intent={intent} intentForm={intentForm} riskForm={riskForm} currentAction={currentAction} selectedMarket={selectedMarket} selectedOrder={selectedOrder} selectedRiskEnvironment={selectedRiskEnvironment} updateSettingsPending={updateSettings.isPending} connectPending={connect.isPending} createPending={createIntent.isPending} confirmPending={confirmIntent.isPending} onSaveRisk={saveRisk} onConnect={() => connect.mutate({ agentId }, { onSuccess: (connection) => { setNotice(connection.status === 'active' ? 'API wallet is active. Connection state is refreshing.' : connection.status === 'pending' ? 'API wallet verification is pending. Retry Connect if verification does not complete.' : `API wallet is ${connection.status}. It is not active; you can retry Connect.`); void dashboard.refetch(); }, onError: () => setActionError('The API wallet could not be connected. The account remains unchanged.') })} onSubmitIntent={submitIntent} onApprove={approve} onRefreshIntent={() => void intent.refetch()} />}
  </section>;
}

function DashboardContent({ dashboard, agentId, intents, selectedId, setSelectedId, intent, intentForm, riskForm, currentAction, selectedMarket, selectedOrder, selectedRiskEnvironment, updateSettingsPending, connectPending, createPending, confirmPending, onSaveRisk, onConnect, onSubmitIntent, onApprove, onRefreshIntent }: {
  dashboard: AgentHyperliquidDashboard; agentId: string; intents: ReturnType<typeof useListAgentHyperliquidIntents>; selectedId: string; setSelectedId: (id: string) => void;
  intent: ReturnType<typeof useGetAgentHyperliquidIntent>; intentForm: ReturnType<typeof useForm<IntentFields>>; riskForm: ReturnType<typeof useForm<RiskFields>>;
  currentAction: IntentFields['action']; selectedMarket?: AgentHyperliquidDashboard['markets'][number]; selectedOrder?: AgentHyperliquidDashboard['openOrders'][number];
  selectedRiskEnvironment: RiskFields['environment']; updateSettingsPending: boolean; connectPending: boolean; createPending: boolean; confirmPending: boolean;
  onSaveRisk: (values: RiskFields) => void; onConnect: () => void; onSubmitIntent: (values: IntentFields) => void; onApprove: () => void; onRefreshIntent: () => void;
}) {
  const account = dashboard;
  const orderOptions = account.openOrders;
  const formErrors = intentForm.formState.errors;
  const riskErrors = riskForm.formState.errors;
  return <>
    <section className="hyper-account-band" aria-label="Account overview" data-testid="panel-hyperliquid-account">
      <div className="hyper-equity"><span>ACCOUNT EQUITY <small>· {account.environment}</small></span><strong data-testid="text-hyperliquid-equity">${usd(account.accountValue)}</strong><small>Withdrawable ${usd(account.withdrawable)}</small></div>
      <div className="hyper-stat"><span>Position notional</span><b data-testid="text-hyperliquid-notional">${usd(account.totalPositionNotional)}</b></div>
      <div className="hyper-stat"><span>Daily loss used</span><b data-testid="text-hyperliquid-daily-loss">${usd(account.dailyLossUsed)}</b><small>Policy cap ${usd(account.settings.maxDailyLossUsd)}</small></div>
      <div className="hyper-stat hyper-account-address"><span>Account address</span><code data-testid="text-hyperliquid-address">{compact(account.userAddress)}</code><small>Updated {date(account.updatedAt)}</small></div>
    </section>
    <div className="hyper-layout">
      <main className="hyper-main">
        <section className="card hyper-panel hyper-builder">
          <PanelHead kicker="INTENT DESK / PREPARE" title="Prepare an action" detail="One bounded request. Review its returned simulation before deciding." icon={<Crosshair size={18} />} />
          <div className="hyper-action-switch" role="tablist" aria-label="Intent action">
            {(['open', 'close', 'modify', 'cancel'] as const).map((action) => <button key={action} type="button" role="tab" aria-selected={currentAction === action} className={currentAction === action ? 'active' : ''} onClick={() => {
              intentForm.setValue('action', action);
              intentForm.clearErrors();
              if (action === 'modify' || action === 'cancel') {
                const firstOrder = account.openOrders[0];
                intentForm.setValue('orderId', firstOrder ? String(firstOrder.orderId) : '');
              } else intentForm.setValue('orderId', '');
            }} data-testid={`tab-hyperliquid-${action}`}>{action}</button>)}
          </div>
          <Form {...intentForm}><form className="hyper-form" onSubmit={intentForm.handleSubmit(onSubmitIntent)} data-testid="form-hyperliquid-intent">
            <div className="hyper-form-grid">
              <label className="hyper-field">Market<select {...intentForm.register('coin')} data-testid="select-hyperliquid-coin">{account.markets.map((market) => <option key={market.assetId} value={market.coin}>{market.coin} · {market.maxLeverage}× max</option>)}</select>{formErrors.coin && <small className="hyper-field-error">{formErrors.coin.message}</small>}</label>
              {currentAction === 'open' && <label className="hyper-field">Direction<select {...intentForm.register('side')} data-testid="select-hyperliquid-side"><option value="buy">Buy / long</option><option value="sell">Sell / short</option></select></label>}
              {(currentAction === 'modify' || currentAction === 'cancel') && <label className="hyper-field">Open order<select {...intentForm.register('orderId')} data-testid="select-hyperliquid-order">{orderOptions.map((order) => <option value={String(order.orderId)} key={order.orderId}>{order.coin} · {order.side} · {order.orderType} · #{order.orderId}</option>)}</select>{!orderOptions.length && <small className="hyper-field-error">No open orders are available to select.</small>}{formErrors.orderId && <small className="hyper-field-error">{formErrors.orderId.message}</small>}</label>}
              {(currentAction === 'open' || currentAction === 'close' || currentAction === 'modify') && <label className="hyper-field">Size<input {...intentForm.register('size')} inputMode="decimal" placeholder="0.00" data-testid="input-hyperliquid-size" />{formErrors.size && <small className="hyper-field-error">{formErrors.size.message}</small>}</label>}
              {(currentAction === 'open' || currentAction === 'modify') && <label className="hyper-field">Limit price{currentAction === 'open' && <span className="field-optional">required for open</span>}<input {...intentForm.register('limitPrice')} inputMode="decimal" placeholder={selectedMarket ? `Mark ${usd(selectedMarket.markPrice)} · enter limit` : 'Enter limit price'} aria-required="true" data-testid="input-hyperliquid-limit-price" />{formErrors.limitPrice && <small className="hyper-field-error">{formErrors.limitPrice.message}</small>}</label>}
            </div>
            {currentAction === 'close' && <p className="hyper-inline-note" data-testid="note-hyperliquid-close">Prepare a close request. Verify the returned reduce-only flag and resulting exposure before approval.</p>}
            {(currentAction === 'modify' || currentAction === 'cancel') && selectedOrder && <div className="hyper-order-context" data-testid="text-hyperliquid-selected-order">Selected order <b>#{selectedOrder.orderId}</b> · {selectedOrder.coin} {selectedOrder.side} · {selectedOrder.size} @ ${usd(selectedOrder.price)}</div>}
            <div className="hyper-form-footer"><span><ShieldCheck size={14} />No approval is sent from preparation</span><button className="btn btn-primary" type="submit" disabled={createPending || !account.markets.length || ((currentAction === 'modify' || currentAction === 'cancel') && !orderOptions.length)} data-testid="button-prepare-hyperliquid-intent">{createPending ? 'Preparing…' : 'Prepare for review'}</button></div>
          </form></Form>
        </section>
        <IntentReview intent={intent.data as AgentHyperliquidIntent | undefined} loading={Boolean(selectedId && intent.isLoading)} failed={intent.isError} confirming={confirmPending} onConfirm={onApprove} onRefresh={onRefreshIntent} />
        <section className="card hyper-panel" data-testid="panel-hyperliquid-markets">
          <PanelHead kicker="LIVE EXCHANGE DATA" title="Markets" detail={`Observed ${account.markets.length} markets · refreshed every 10 seconds`} icon={<Activity size={18} />} />
          {!account.markets.length ? <EmptyState test="empty-hyperliquid-markets" title="No market data" detail="The account service returned no current markets." /> :
            <div className="hyper-table-wrap"><table className="hyper-table"><thead><tr><th>Market</th><th>Mark / oracle</th><th>Funding</th><th>Open interest</th><th>Leverage</th></tr></thead><tbody>{account.markets.map((market) => <tr key={market.assetId} data-testid={`row-hyperliquid-market-${market.coin}`}><td><b>{market.coin}</b><small>Asset {market.assetId}</small></td><td className="mono">${usd(market.markPrice)}<small>Oracle ${usd(market.oraclePrice)}</small></td><td className="mono">{market.fundingRate}</td><td className="mono">{market.openInterest}</td><td>{market.maxLeverage}×</td></tr>)}</tbody></table></div>}
        </section>
        <div className="hyper-lower-grid">
          <DataList title="Positions" kicker="CURRENT EXPOSURE" icon={<ArrowUpRight size={17} />} loading={false} error={false} empty={!account.positions.length} emptyTitle="No open positions" emptyDetail="Positions appear here when reported by the connected account." test="positions">
            {account.positions.map((position, index) => <article className="hyper-position-row" key={`${position.coin}-${index}`} data-testid={`row-hyperliquid-position-${position.coin}`}><div className="hyper-position-head"><b>{position.coin}</b><span className={`hyper-side-tag ${position.side}`}>{position.side}</span><small>{position.leverage}×</small></div><div className="hyper-position-stats"><span>Size <b>{position.size}</b></span><span>Value <b>${usd(position.positionValue)}</b></span><span>Entry <b>${usd(position.entryPrice)}</b></span><span>PnL <b className={Number(position.unrealizedPnl) < 0 ? 'negative' : 'positive'}>${usd(position.unrealizedPnl)}</b></span><span>Liq. <b>{position.liquidationPrice ? `$${usd(position.liquidationPrice)}` : '—'}</b></span><span>Funding <b>{position.fundingSinceOpen}</b></span></div></article>)}
          </DataList>
          <DataList title="Open orders" kicker="RESTING ON EXCHANGE" icon={<Clock3 size={17} />} loading={false} error={false} empty={!account.openOrders.length} emptyTitle="No resting orders" emptyDetail="Open orders are read from the connected account." test="orders">
            {account.openOrders.map((order) => <article className="hyper-order-row" key={order.orderId} data-testid={`row-hyperliquid-open-order-${order.orderId}`}><div><b>{order.coin} <span className={order.side}>{order.side}</span></b><small>{order.orderType} · {order.reduceOnly ? 'reduce only' : 'normal'} · #{order.orderId}</small></div><div className="hyper-order-values"><b>{order.size}</b><small>@ ${usd(order.price)}</small></div></article>)}
          </DataList>
        </div>
      </main>
      <aside className="hyper-side">
        <section className="hyper-policy-card" data-testid="panel-hyperliquid-risk-policy">
          <PanelHead kicker="BOUNDS / SAVED POLICY" title="Risk policy" detail="Every prepared request is checked against these limits." icon={<SlidersHorizontal size={18} />} />
          <Form {...riskForm}><form className="hyper-risk-form" onSubmit={riskForm.handleSubmit(onSaveRisk)}>
            <label className="hyper-field">Trading environment<select {...riskForm.register('environment')} data-testid="select-hyperliquid-environment"><option value="testnet">Testnet</option>{dashboard.mainnetAvailable && <option value="mainnet">Mainnet</option>}</select></label>
            {!dashboard.mainnetAvailable && <p className="hyper-inline-note" data-testid="note-hyperliquid-mainnet-unavailable">Mainnet is unavailable for this account. Testnet remains selected.</p>}
            {[
              ['maxLeverage', 'Max leverage', '×', 1, 3, 1],
              ['maxOrderNotionalUsd', 'Per-order notional cap', 'USD', 10, 100000, 1],
              ['maxTotalNotionalUsd', 'Total notional cap', 'USD', 10, 500000, 1],
              ['maxDailyLossUsd', 'Daily loss cap', 'USD', 1, 50000, 1],
              ['maxSlippageBps', 'Slippage ceiling', 'bps', 1, 500, 1],
            ].map(([key, label, unit, min, max, step]) => <label className="hyper-field" key={key}>{label}<div className="hyper-input-unit"><input type="number" min={Number(min)} max={Number(max)} step={Number(step)} {...riskForm.register(key as keyof RiskFields, { valueAsNumber: true })} data-testid={`input-hyperliquid-${key}`} /><span>{unit}</span></div>{riskErrors[key as keyof RiskFields] && <small className="hyper-field-error">Value is outside the allowed range.</small>}</label>)}
            {selectedRiskEnvironment === 'mainnet' && <p className="hyper-mainnet-warning" data-testid="notice-hyperliquid-mainnet">Mainnet policy applies to real funds. Review every bound carefully.</p>}
            <button className="btn btn-outline hyper-save-policy" type="submit" disabled={updateSettingsPending || !riskForm.formState.isDirty} data-testid="button-save-hyperliquid-risk">{updateSettingsPending ? 'Saving policy…' : 'Save risk policy'}</button>
          </form></Form>
          <div className="hyper-wallet-connect"><div className="hyper-wallet-icon"><Wallet size={17} /></div><div className="hyper-wallet-copy"><b>API wallet</b><small>{dashboard.connection.status === 'active' ? compact(dashboard.connection.apiWalletAddress) : dashboard.connection.status === 'pending' ? 'Verification pending' : 'Execution connection'}</small>{dashboard.connection.expiresAt && <small>Expires {date(dashboard.connection.expiresAt)}</small>}</div><button className="btn btn-primary" type="button" disabled={connectPending || dashboard.connection.status === 'active'} onClick={onConnect} data-testid="button-connect-hyperliquid-wallet">{connectPending ? 'Connecting…' : dashboard.connection.status === 'active' ? 'Connected' : dashboard.connection.status === 'pending' ? 'Retry connection' : 'Connect'}</button></div>
          <p className="hyper-wallet-footnote" data-testid="note-hyperliquid-wallet">Connecting authorizes the configured API wallet. Private keys are never displayed here.</p>
        </section>
        <section className="card hyper-panel hyper-history" data-testid="panel-hyperliquid-intent-history">
          <PanelHead kicker="RECENT REQUESTS" title="Intent history" detail="Select a saved intent to review its latest state." icon={<Clock3 size={17} />} />
          {intents.isLoading ? <div className="hyper-skeleton compact" data-testid="loading-hyperliquid-intents"><i /><i /><i /></div> :
            intents.isError ? <div className="hyper-inline-error" data-testid="error-hyperliquid-intents">Intent history unavailable.<button type="button" onClick={() => void intents.refetch()} data-testid="button-retry-hyperliquid-intents">Retry</button></div> :
              !((intents.data as AgentHyperliquidIntent[] | undefined)?.length) ? <EmptyState test="empty-hyperliquid-intents" title="No saved intents" detail="Prepared requests and their outcomes will appear here." /> :
                <div className="hyper-intent-list">{(intents.data as AgentHyperliquidIntent[]).map((item) => <button type="button" key={item.id} className={`hyper-intent-item ${selectedId === item.id ? 'selected' : ''}`} onClick={() => setSelectedId(item.id)} data-testid={`button-select-hyperliquid-intent-${item.id}`}><span className="hyper-intent-symbol"><Crosshair size={14} /></span><span className="hyper-intent-copy"><b>{item.action} · {item.coin}</b><small>{item.side ?? 'order action'} · {date(item.createdAt)}</small></span><span className={`hyper-status ${item.status}`} data-testid={`status-hyperliquid-intent-${item.id}`}>{statusName[item.status] ?? item.status}</span></button>)}</div>}
        </section>
        <div className="hyper-side-note"><ShieldCheck size={14} /><span>Account and market data are read-only. Every action requires a new intent and your explicit confirmation.</span></div>
      </aside>
    </div>
  </>;
}

function PanelHead({ kicker, title, detail, icon }: { kicker: string; title: string; detail?: string; icon: React.ReactNode }) {
  return <div className="hyper-panel-head"><div><span className="hyper-kicker">{kicker}</span><h2>{title}</h2>{detail && <p>{detail}</p>}</div><span className="hyper-panel-icon">{icon}</span></div>;
}
function EmptyState({ test, title, detail }: { test: string; title: string; detail: string }) {
  return <div className="hyper-empty" data-testid={test}><span><CircleHelp size={17} /></span><b>{title}</b><small>{detail}</small></div>;
}
function DataList({ title, kicker, icon, children, empty, emptyTitle, emptyDetail, test }: { title: string; kicker: string; icon: React.ReactNode; loading: boolean; error: boolean; empty: boolean; emptyTitle: string; emptyDetail: string; test: string; children: React.ReactNode }) {
  return <section className="card hyper-panel hyper-data-panel" data-testid={`panel-hyperliquid-${test}`}><PanelHead kicker={kicker} title={title} icon={icon} />{empty ? <EmptyState test={`empty-hyperliquid-${test}`} title={emptyTitle} detail={emptyDetail} /> : <div className="hyper-data-list" data-testid={`list-hyperliquid-${test}`}>{children}</div>}</section>;
}
function IntentReview({ intent, loading, failed, confirming, onConfirm, onRefresh }: { intent?: AgentHyperliquidIntent; loading: boolean; failed: boolean; confirming: boolean; onConfirm: () => void; onRefresh: () => void }) {
  if (loading) return <section className="card hyper-panel" data-testid="loading-hyperliquid-review"><PanelHead kicker="OWNER REVIEW" title="Loading saved intent" icon={<RefreshCw size={17} />} /><div className="hyper-skeleton compact"><i /><i /></div></section>;
  if (failed) return <section className="card hyper-panel" data-testid="error-hyperliquid-review"><div className="hyper-empty"><CircleHelp size={20} /><b>Intent state unavailable</b><small>Refresh this saved request before taking action.</small><button type="button" className="btn btn-outline" onClick={onRefresh} data-testid="button-retry-hyperliquid-review">Refresh intent</button></div></section>;
  if (!intent) return <section className="card hyper-review-placeholder" data-testid="panel-hyperliquid-review"><span className="hyper-review-mark"><Check size={17} /></span><span className="hyper-kicker">OWNER REVIEW</span><h2>Nothing prepared yet</h2><p>Prepare a request or select one from recent history. No exchange action happens until you explicitly confirm a valid preview.</p></section>;
  const expired = intent.status === 'preview' && new Date(intent.expiresAt).getTime() <= Date.now();
  const reviewable = intent.status === 'preview' && !expired && intent.riskChecks.length > 0 && intent.riskChecks.every((check) => check.passed);
  const retryable = intent.status === 'submitting' || intent.status === 'submitted';
  return <section className="card hyper-panel hyper-review" data-testid="panel-hyperliquid-review">
    <PanelHead kicker={`OWNER REVIEW · ${intent.id.slice(0, 10)}`} title="Review intent" detail={`Created ${date(intent.createdAt)} · expires ${date(intent.expiresAt)}`} icon={<ShieldCheck size={18} />} />
    <div className="hyper-review-banner"><div><b>{intent.action.toUpperCase()} · {intent.coin}</b><small>{intent.side ?? 'Order action'} · {intent.reduceOnly ? 'reduce only' : 'not reduce only'}</small></div><span className={`hyper-status ${expired ? 'expired' : intent.status}`} data-testid="status-hyperliquid-selected-intent">{expired ? 'Expired' : statusName[intent.status] ?? intent.status}</span></div>
    <dl className="hyper-review-details">
      <ReviewData label="Size" value={intent.size} />
      <ReviewData label="Limit price" value={intent.limitPrice ? `$${usd(intent.limitPrice)}` : 'Market price'} />
      <ReviewData label="Mark price" value={intent.markPrice ? `$${usd(intent.markPrice)}` : null} />
      <ReviewData label="Notional" value={intent.notionalUsd ? `$${usd(intent.notionalUsd)}` : null} />
      <ReviewData label="Intent ID" value={intent.id} mono />
    </dl>
    <div className="hyper-risk-checks" data-testid="list-hyperliquid-risk-checks"><div className="hyper-risk-check-head"><b>Risk checks</b><span>{intent.riskChecks.filter((check) => check.passed).length}/{intent.riskChecks.length} passed</span></div>{!intent.riskChecks.length ? <p>No risk checks were returned for this intent.</p> : intent.riskChecks.map((check, index) => <div className={`hyper-risk-check ${check.passed ? 'passed' : 'blocked'}`} key={`${check.name}-${index}`} data-testid={`risk-check-hyperliquid-${index}`}><span>{check.passed ? <Check size={13} /> : <AlertTriangle size={13} />}</span><div><b>{check.name}</b><small>{check.message}</small></div></div>)}</div>
    {intent.error && <p className="hyper-inline-error" data-testid="error-hyperliquid-intent-detail">{intent.error}</p>}
    {intent.exchangeResponse && <details className="hyper-response" data-testid="details-hyperliquid-exchange-response"><summary>Exchange response <ChevronDown size={13} /></summary><pre>{JSON.stringify(intent.exchangeResponse, null, 2)}</pre></details>}
    {expired && <p className="hyper-expiry-warning" data-testid="notice-hyperliquid-intent-expired"><Clock3 size={14} />This preview has expired. Prepare a fresh intent before considering approval.</p>}
    {reviewable && <div className="hyper-confirm-row"><p><AlertTriangle size={14} />Confirming authorizes this exact action. Check the market, size, price and every risk check first.</p><button type="button" className="btn btn-primary" disabled={confirming} onClick={onConfirm} data-testid="button-confirm-hyperliquid-intent">{confirming ? 'Recording approval…' : 'Confirm this intent'}</button></div>}
    {retryable && <div className="hyper-confirm-row hyper-retry-row"><p><RefreshCw size={14} />This request is already signed. Check its status; if still pending, retry can replay only the same signed request. It cannot create a new signature or change the order.</p><button type="button" className="btn btn-outline" disabled={confirming} onClick={onConfirm} data-testid="button-retry-hyperliquid-signed-intent">{confirming ? 'Checking saved request…' : 'Check status / retry same request'}</button></div>}
    {!reviewable && intent.status === 'preview' && !expired && <p className="hyper-expiry-warning" data-testid="notice-hyperliquid-risk-blocked"><AlertTriangle size={14} />Confirmation is unavailable until the API returns at least one passing risk check and every check passes.</p>}
    {!reviewable && !retryable && intent.status !== 'preview' && <p className="hyper-final-note" data-testid="notice-hyperliquid-intent-final">This intent is {intent.status}. It cannot be approved again from this review.</p>}
    <button type="button" className="hyper-refresh-intent" onClick={onRefresh} data-testid="button-refresh-selected-hyperliquid-intent"><RefreshCw size={12} />Refresh intent status</button>
  </section>;
}
function ReviewData({ label, value, mono = false }: { label: string; value?: string | null; mono?: boolean }) {
  return <div><dt>{label}</dt><dd className={mono ? 'mono' : ''} data-testid={`text-hyperliquid-review-${label.toLowerCase().replaceAll(' ', '-')}`}>{value || 'Not provided'}</dd></div>;
}
