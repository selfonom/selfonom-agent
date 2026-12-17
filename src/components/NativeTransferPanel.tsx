import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  getGetAgentTransferQueryKey,
  getGetAgentWorkspacePortfolioQueryKey,
  getListAgentActivityQueryKey,
  getListAgentTransfersQueryKey,
  useConfirmAgentTransfer,
  useGetAgentTransfer,
  useListAgentTransfers,
  usePreviewAgentTransfer,
  type AgentTransfer,
  type NativeTransferInputNetworkId,
} from "@selfonom/api-client";
import { AlertCircle, Check, Clock3, Copy, LoaderCircle, RefreshCw, ShieldCheck, TriangleAlert } from "lucide-react";
import { NetworkMark } from "./AgentIdentity";
import { formatUtcDateTime } from "../lib/utc-date";
import type { ChatActionPrefill } from "../lib/chat-action-intent";

const networks: { id: NativeTransferInputNetworkId; name: string; symbol: string }[] = [
  { id: "ethereum", name: "Ethereum", symbol: "ETH" },
  { id: "base", name: "Base", symbol: "ETH" },
  { id: "bnb-smart-chain", name: "BNB Smart Chain", symbol: "BNB" },
  { id: "robinhood-chain", name: "Robinhood Chain", symbol: "ETH" },
  { id: "elysium", name: "Elysium", symbol: "HYPE" },
  { id: "solana", name: "Solana", symbol: "SOL" },
];

function expiryLabel(value: string) {
  return formatUtcDateTime(value, "Unavailable");
}

function isExpired(transfer: AgentTransfer) {
  return transfer.status === "expired" || new Date(transfer.expiresAt).getTime() <= Date.now();
}

function statusLabel(status: AgentTransfer["status"]) {
  return status === "preview" ? "Awaiting your approval" : status.charAt(0).toUpperCase() + status.slice(1);
}

function transactionError(error: unknown, fallback: string) {
  if (error instanceof Error && error.message) return error.message;
  return fallback;
}

export function NativeTransferPanel({ agentId, wallets, prefill, requireExplicitNetwork = false }: {
  agentId: string;
  wallets?: { evmAddress: string | null; solanaAddress: string | null };
  prefill?: ChatActionPrefill;
  requireExplicitNetwork?: boolean;
}) {
  const cache = useQueryClient();
  const transferList = useListAgentTransfers(agentId, {
    query: { queryKey: getListAgentTransfersQueryKey(agentId), enabled: !!agentId, retry: false },
  });
  const previewRequest = usePreviewAgentTransfer();
  const confirmation = useConfirmAgentTransfer();
  const initialNetwork = networks.find((network) => network.id === prefill?.networkId);
  const parsedRecipient = prefill?.recipient;
  const recipientMatchesNetwork = initialNetwork?.id === "solana"
    ? Boolean(parsedRecipient && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(parsedRecipient))
    : Boolean(parsedRecipient && /^0x[a-fA-F0-9]{40}$/.test(parsedRecipient));
  const [networkId, setNetworkId] = useState<NativeTransferInputNetworkId | "">(
    initialNetwork?.id ?? (requireExplicitNetwork ? "" : "ethereum"),
  );
  const [recipient, setRecipient] = useState(recipientMatchesNetwork ? parsedRecipient! : "");
  const [amount, setAmount] = useState(
    initialNetwork && prefill?.assetSymbol === initialNetwork.symbol ? prefill.amount ?? "" : "",
  );
  const [activeId, setActiveId] = useState("");
  const [localPreview, setLocalPreview] = useState<AgentTransfer | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [copyError, setCopyError] = useState("");
  const [copied, setCopied] = useState("");
  const [confirmAttempted, setConfirmAttempted] = useState(false);
  const [now, setNow] = useState(Date.now);

  const activeFromList = useMemo(
    () => (transferList.data ?? []).find((item) => item.id === activeId),
    [activeId, transferList.data],
  );
  const activeRecord = activeId ? localPreview?.id === activeId ? localPreview : activeFromList : null;
  const statusQuery = useGetAgentTransfer(agentId, activeId, {
    query: {
      queryKey: getGetAgentTransferQueryKey(agentId, activeId),
      enabled: Boolean(activeId && activeRecord && (activeRecord.status === "signed" || activeRecord.status === "submitted")),
      refetchInterval: query => ["confirmed", "failed", "expired"].includes(query.state.data?.status ?? "") ? false : 5000,
      retry: false,
    },
  });
  const transfer = statusQuery.data ?? activeRecord;
  const selectedNetwork = networks.find((network) => network.id === (transfer?.networkId ?? networkId)) ?? networks[0];
  const previewExpired = transfer?.status === "preview" && (isExpired(transfer) || new Date(transfer.expiresAt).getTime() <= now);
  useEffect(() => {
    if (transfer?.status !== "preview") return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [transfer?.id, transfer?.status]);
  useEffect(() => {
    if (!statusQuery.data || !["confirmed", "failed"].includes(statusQuery.data.status)) return;
    void cache.invalidateQueries({ queryKey: getListAgentTransfersQueryKey(agentId) });
    void cache.invalidateQueries({ queryKey: getGetAgentWorkspacePortfolioQueryKey(agentId) });
    void cache.invalidateQueries({ queryKey: getListAgentActivityQueryKey(agentId) });
  }, [statusQuery.data?.status, agentId, cache]);
  const isUncertainSigned = transfer?.status === "signed";
  const senderAddress = transfer?.sender ?? (networkId === "solana" ? wallets?.solanaAddress : wallets?.evmAddress);

  const invalidateRelated = () => {
    void cache.invalidateQueries({ queryKey: getListAgentTransfersQueryKey(agentId) });
    void cache.invalidateQueries({ queryKey: getGetAgentWorkspacePortfolioQueryKey(agentId) });
    void cache.invalidateQueries({ queryKey: getListAgentActivityQueryKey(agentId) });
    if (activeId) void cache.invalidateQueries({ queryKey: getGetAgentTransferQueryKey(agentId, activeId) });
  };

  const discardPreviewForEdit = () => {
    setLocalPreview(null);
    setActiveId("");
    setError("");
    setNotice("");
    setConfirmAttempted(false);
  };

  const preview = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    setNotice("");
    setLocalPreview(null);
    setActiveId("");
    setConfirmAttempted(false);
    const cleanRecipient = recipient.trim();
    const cleanAmount = amount.trim();
    if (!networkId || !cleanRecipient || !/^[0-9]+(?:\.[0-9]+)?$/.test(cleanAmount) || Number(cleanAmount) <= 0) {
      setError("Choose a network, enter a wallet recipient, and enter a positive amount.");
      return;
    }
    try {
      const created = await previewRequest.mutateAsync({
        agentId,
        data: { networkId, recipient: cleanRecipient, amount: cleanAmount },
      });
      setLocalPreview(created);
      setActiveId(created.id);
      invalidateRelated();
      setNotice("Simulation ready. Nothing has been signed or sent.");
    } catch (requestError) {
      setError(transactionError(requestError, "The transfer could not be simulated. No transfer was sent."));
    }
  };

  const approve = async (retry = false) => {
    if (!transfer || confirmation.isPending || (previewExpired && !retry) || (!retry && transfer.status !== "preview")) return;
    if (!retry && confirmAttempted) return;
    setError("");
    setNotice("");
    setConfirmAttempted(true);
    try {
      const updated = await confirmation.mutateAsync({
        agentId,
        transferId: transfer.id,
        data: { approved: true },
      });
      setLocalPreview(updated);
      setActiveId(updated.id);
      cache.setQueryData(getGetAgentTransferQueryKey(agentId, updated.id), updated);
      cache.setQueryData<AgentTransfer[]>(getListAgentTransfersQueryKey(agentId), rows =>
        rows?.map(row => row.id === updated.id ? updated : row));
      invalidateRelated();
      setNotice(updated.status === "confirmed"
        ? "The network reports this transfer as confirmed."
        : updated.status === "failed"
          ? "The transfer failed. Review the status and error below."
          : "Owner approval was recorded. The transfer is not confirmed; status is being checked.");
    } catch (requestError) {
      setError(transactionError(requestError, "Approval could not be confirmed. Check the transfer status before retrying."));
      invalidateRelated();
    }
  };

  const copyValue = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(key);
      setCopyError("");
    } catch {
      setCopyError("Clipboard access failed. Select and copy the value manually.");
    }
  };

  const chooseTransfer = (item: AgentTransfer) => {
    setActiveId(item.id);
    setLocalPreview(item);
    setConfirmAttempted(item.status !== "preview");
    setError("");
    setNotice("");
  };

  const cancelPreview = () => {
    setActiveId("");
    setLocalPreview(null);
    setConfirmAttempted(false);
    setError("");
    setNotice("Preview discarded. No network action was taken.");
  };

  return (
    <section className="native-transfer" aria-labelledby="native-transfer-title" data-testid="native-transfer-panel">
      <div className="native-transfer-heading">
        <div>
          <h3 id="native-transfer-title">Send native asset</h3>
          <p>Prepare a single native-asset transfer to an ordinary wallet address. Every transfer requires your explicit approval.</p>
        </div>
        <span className="transfer-owner-mark"><ShieldCheck size={16} />Owner controlled</span>
      </div>

      <form className="native-transfer-form" onSubmit={preview}>
        <label className="form-control">Network
          <span className="transfer-network-select">
            <NetworkMark networkId={networkId || "ethereum"} />
            <select disabled={previewRequest.isPending || confirmation.isPending} value={networkId} onChange={(event) => { discardPreviewForEdit(); setNetworkId(event.target.value as NativeTransferInputNetworkId | ""); }} data-testid="select-transfer-network">
              {requireExplicitNetwork && <option value="">Choose a network</option>}
              {networks.map((network) => <option key={network.id} value={network.id}>{network.name} · {network.symbol}</option>)}
            </select>
          </span>
        </label>
        <label className="form-control">Recipient wallet
          <input disabled={previewRequest.isPending || confirmation.isPending} value={recipient} onChange={(event) => { discardPreviewForEdit(); setRecipient(event.target.value); }} placeholder={networkId === "solana" ? "Solana wallet address" : "0x… wallet address"} autoComplete="off" spellCheck={false} data-testid="input-transfer-recipient" />
        </label>
        <label className="form-control">Amount
          <span className="transfer-amount-control"><input disabled={previewRequest.isPending || confirmation.isPending} inputMode="decimal" value={amount} onChange={(event) => { discardPreviewForEdit(); setAmount(event.target.value); }} placeholder="0.00" data-testid="input-transfer-amount" /><span>{networks.find((network) => network.id === networkId)?.symbol ?? "Asset"}</span></span>
        </label>
        <button className="btn btn-primary" type="submit" disabled={previewRequest.isPending || confirmation.isPending || transfer?.status === "signed" || transfer?.status === "submitted"} data-testid="button-preview-transfer">
          {previewRequest.isPending ? <LoaderCircle size={14} className="transfer-spin" /> : <RefreshCw size={14} />}
          {previewRequest.isPending ? "Simulating…" : "Preview & simulate"}
        </button>
      </form>

      <p className="transfer-expiry-note"><Clock3 size={14} />Previews expire within two minutes. Solana blockhashes may expire sooner. Review the exact details before approving.</p>

      {error && <div className="transfer-alert transfer-alert-error" role="alert" data-testid="error-native-transfer"><AlertCircle size={15} /><span>{error}</span></div>}
      {notice && <div className="transfer-alert transfer-alert-note" role="status" data-testid="status-native-transfer">{notice}</div>}
      {statusQuery.isError && <div className="transfer-alert transfer-alert-error" role="alert">Live transfer status could not be refreshed. The last known status is shown; try refreshing the transfer history.</div>}

      {transfer && <article className="transfer-review" aria-labelledby="transfer-review-title" data-testid="transfer-review">
        <div className="transfer-review-top">
          <div className="transfer-chain"><NetworkMark networkId={transfer.networkId} /><div><b>{transfer.networkName}</b><small>Native {transfer.symbol} transfer</small></div></div>
          <span className={`transfer-status transfer-status-${transfer.status}`}>{statusLabel(transfer.status)}</span>
        </div>
        <h4 id="transfer-review-title">{transfer.status === "preview" ? "Review this exact transfer" : "Transfer record"}</h4>
        <dl className="transfer-details">
          <div><dt>From</dt><dd><code>{transfer.sender}</code><button type="button" className="transfer-copy" onClick={() => void copyValue("sender", transfer.sender)} aria-label="Copy sender address" data-testid="button-copy-transfer-sender"><Copy size={13} />{copied === "sender" ? "Copied" : "Copy"}</button></dd></div>
          <div><dt>To</dt><dd><code>{transfer.recipient}</code><button type="button" className="transfer-copy" onClick={() => void copyValue("recipient", transfer.recipient)} aria-label="Copy recipient address" data-testid="button-copy-transfer-recipient"><Copy size={13} />{copied === "recipient" ? "Copied" : "Copy"}</button></dd></div>
          <div><dt>Amount</dt><dd><strong>{transfer.amount} {transfer.symbol}</strong></dd></div>
          <div><dt>Maximum network fee</dt><dd><strong>{transfer.maximumFee} {transfer.symbol}</strong></dd></div>
          <div><dt>Preview expires</dt><dd>{expiryLabel(transfer.expiresAt)}</dd></div>
        </dl>

        {transfer.transactionHash && <div className="transfer-hash"><span>Transaction hash</span><code>{transfer.transactionHash}</code><button type="button" className="transfer-copy" onClick={() => void copyValue("hash", transfer.transactionHash!)} data-testid="button-copy-transfer-hash"><Copy size={13} />{copied === "hash" ? "Copied" : "Copy"}</button></div>}
        {transfer.error && <div className="transfer-alert transfer-alert-error" role="alert"><TriangleAlert size={15} /><span>{transfer.error}</span></div>}
        {copyError && <p className="transfer-copy-error" role="alert">{copyError}</p>}
        {transfer.status === "preview" && (previewExpired
          ? <div className="transfer-expired" role="alert">This preview has expired. Create a new simulation before approval.</div>
          : <div className="transfer-approval">
            <p><ShieldCheck size={15} />Approving authorizes this exact amount, recipient, network, and maximum fee. Editing any field discards this preview.</p>
            <div>
              <button type="button" className="btn btn-outline" onClick={cancelPreview} disabled={confirmation.isPending} data-testid="button-discard-transfer-preview">Discard preview</button>
              <button type="button" className="btn btn-primary" onClick={() => void approve()} disabled={confirmation.isPending || confirmAttempted} data-testid="button-approve-transfer">
                {confirmation.isPending ? <LoaderCircle size={14} className="transfer-spin" /> : <Check size={14} />}
                {confirmation.isPending ? "Submitting approval…" : "Approve & submit transfer"}
              </button>
            </div>
          </div>
        )}
        {isUncertainSigned && <div className="transfer-uncertain" role="alert">
          <TriangleAlert size={16} /><div><b>Broadcast status is uncertain</b><p>This transaction is signed but not confirmed. Do not create another transfer. Check status before choosing to retry this same transaction.</p>
            <button type="button" className="btn btn-outline" onClick={() => void approve(true)} disabled={confirmation.isPending} data-testid="button-retry-signed-transfer">{confirmation.isPending ? "Checking…" : "Retry same transaction"}</button>
          </div>
        </div>}
        {(transfer.status === "submitted" || transfer.status === "signed") && <p className="transfer-polling"><LoaderCircle size={13} className="transfer-spin" />Checking network status every five seconds. This is not yet confirmed.</p>}
        {transfer.status === "confirmed" && <div className="transfer-confirmed" role="status"><Check size={15} />Confirmed by the network</div>}
      </article>}

      <section className="transfer-history" aria-labelledby="transfer-history-title">
        <div className="transfer-history-heading"><div><h4 id="transfer-history-title">Transfer history</h4><p>Records remain available after reloading this dashboard.</p></div><button type="button" className="btn btn-outline" onClick={() => void transferList.refetch()} disabled={transferList.isFetching} data-testid="button-refresh-transfer-history"><RefreshCw size={13} />Refresh</button></div>
        {transferList.isLoading ? <div className="skeleton-stack" data-testid="loading-transfer-history"><div className="skel skel-row" /><div className="skel skel-row" /></div>
          : transferList.isError ? <div className="transfer-empty transfer-error-state" role="alert">Transfer history could not be loaded.<button type="button" className="btn btn-outline" onClick={() => void transferList.refetch()} data-testid="button-retry-transfer-history">Try again</button></div>
            : (transferList.data ?? []).length === 0 ? <div className="transfer-empty"><ShieldCheck size={20} /><b>No transfers yet</b><span>Simulated transfers and their network status will appear here.</span></div>
              : <div className="transfer-history-list">{(transferList.data ?? []).map((item) => <button type="button" className={`transfer-history-item ${activeId === item.id ? "selected" : ""}`} key={item.id} onClick={() => chooseTransfer(item)} data-testid={`button-open-transfer-${item.id}`}>
                <NetworkMark networkId={item.networkId} /><span className="transfer-history-main"><b>{item.amount} {item.symbol}</b><small>{item.networkName} · {item.recipient}</small></span><span className={`transfer-status transfer-status-${item.status}`}>{statusLabel(item.status)}</span>
              </button>)}</div>}
      </section>
    </section>
  );
}
