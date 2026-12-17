import { ArrowLeftRight, Coins, GitBranch, ShieldCheck, Wallet, X } from "lucide-react";
import { NativeTransferPanel } from "./NativeTransferPanel";
import { UniswapWorkspace } from "../pages/uniswap";
import { SolanaWorkspace } from "../pages/solana";
import { BridgePage } from "../pages/bridge";
import { HyperliquidPage } from "../pages/hyperliquid";
import type { ChatActionPrefill } from "../lib/chat-action-intent";
import "./ChatExecutionTools.css";

export type Tool = "transfer" | "uniswap" | "solana" | "bridge" | "perpetuals";
const toolDetails: Record<Tool, { label: string; icon: typeof Wallet }> = {
  transfer: { label: "Transfer", icon: Wallet },
  uniswap: { label: "Swap or manage EVM liquidity", icon: ArrowLeftRight },
  solana: { label: "Manage Solana positions", icon: Coins },
  bridge: { label: "Bridge assets", icon: GitBranch },
  perpetuals: { label: "Review a perpetual order", icon: ArrowLeftRight },
};

export function ChatExecutionTools({ agentId, wallets, intent, onClose }: {
  agentId: string;
  wallets?: { evmAddress: string | null; solanaAddress: string | null };
  intent: ChatActionPrefill;
  onClose: () => void;
}) {
  const detail = toolDetails[intent.tool];
  const Icon = detail.icon;
  return <section className="chat-action-card" aria-label={`${detail.label} review`} data-testid="card-chat-action-review">
    <header className="chat-action-header">
      <div className="chat-action-heading"><span className="chat-action-icon"><Icon size={15} /></span><div><b>{detail.label}</b><small>Continue in this conversation</small></div></div>
      <button className="btn btn-quiet" type="button" onClick={onClose} aria-label="Close action review"><X size={16} /></button>
    </header>
    <div className="chat-action-request"><small>Drafted from your message</small><p>{intent.requestText}</p><span>Only clear details are filled in. Check every field and correct anything that is missing.</span></div>
    <p className="chat-action-safety"><ShieldCheck size={14} />Review every detail. The agent cannot sign or send until you explicitly approve the verified transaction preview.</p>
    <div className="chat-action-content">
      {intent.tool === "transfer" && <NativeTransferPanel agentId={agentId} wallets={wallets} prefill={intent} requireExplicitNetwork />}
      {intent.tool === "uniswap" && <UniswapWorkspace agentId={agentId} prefill={intent} requireExplicitNetwork />}
      {intent.tool === "solana" && <SolanaWorkspace agentId={agentId} prefill={intent} requireExplicitNetwork />}
      {intent.tool === "bridge" && <BridgePage agentId={agentId} prefill={intent} requireExplicitAssets />}
      {intent.tool === "perpetuals" && <HyperliquidPage agentId={agentId} prefill={intent} />}
    </div>
  </section>;
}
