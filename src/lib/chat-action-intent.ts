export type ChatActionTool = "transfer" | "uniswap" | "solana" | "bridge" | "perpetuals";

export type ChatActionPrefill = {
  tool: ChatActionTool;
  requestText: string;
  networkId?: string;
  originNetworkId?: string;
  destinationNetworkId?: string;
  action?: string;
  amount?: string;
  assetSymbol?: string;
  inputAsset?: string;
  outputAsset?: string;
  tokenInAddress?: string;
  tokenOutAddress?: string;
  recipient?: string;
  coin?: string;
  side?: "buy" | "sell";
};

const networkAliases: Array<{ id: string; names: string[] }> = [
  { id: "ethereum", names: ["ethereum", "eth mainnet"] },
  { id: "base", names: ["base"] },
  { id: "bnb-smart-chain", names: ["bnb smart chain", "bnb chain", "bsc"] },
  { id: "robinhood-chain", names: ["robinhood chain", "robinhood"] },
  { id: "elysium", names: ["elysium"] },
  { id: "solana", names: ["solana"] },
  { id: "hyperliquid", names: ["hyperliquid"] },
];

const knownSymbols = [
  "USDC", "USDT", "USDBC", "DAI", "WETH", "ETH", "BNB", "HYPE", "SOL", "WSOL",
  "BTC", "WBTC", "JUP", "BONK", "RAY", "ARB", "OP", "LINK", "UNI", "AAVE",
];

function isInformationalQuestion(text: string) {
  return /^(?:what(?:'s| is| are)\b|how(?: do| does| can| would| should)\b|why\b|when\b|where\b|explain\b|describe\b|tell me about\b|can you explain\b|could you explain\b)/i.test(text.trim());
}

function mentionsChain(text: string, alias: string) {
  return new RegExp(`\\b${alias.split(/\s+/).join("\\s+")}\\b`, "i").test(text);
}

function findNetworks(text: string) {
  const matches: Array<{ id: string; index: number }> = [];
  for (const network of networkAliases) {
    for (const alias of network.names) {
      if (!mentionsChain(text, alias)) continue;
      const index = text.toLowerCase().indexOf(alias);
      if (index >= 0) matches.push({ id: network.id, index });
    }
  }
  return [...new Map(matches.sort((a, b) => a.index - b.index).map((item) => [item.id, item])).values()];
}

function tokenMention(text: string) {
  const matches = knownSymbols
    .map((symbol) => ({ symbol, index: text.toUpperCase().search(new RegExp(`\\b${symbol}\\b`)) }))
    .filter((item) => item.index >= 0)
  const ignoredWords = new Set([
    "LONG", "SHORT", "BUY", "SELL", "SWAP", "TRADE", "BRIDGE", "TRANSFER",
    "OPEN", "CLOSE", "ON", "IN", "FROM", "TO", "FOR", "WITH", "USD",
    "ROBINHOOD", "CHAIN", "BASE", "ETHEREUM", "SOLANA", "BNB", "ELYSIUM",
    "HYPERLIQUID", "PERP", "PERPS", "TOKEN", "TOKENS", "POOL", "POSITION",
    "ME", "MY", "YOU", "YOUR", "THEN", "THAT", "THE", "AND", "OR", "ALL",
  ]);
  const dynamicPatterns = [
    /\b(?:buy|sell|swap|trade|bridge|transfer|open|short|long)\s+(?:\d+(?:\.\d+)?\s+)?([A-Z][A-Z0-9.-]{0,11})\b/gi,
    /\b(?:for|into|to|with|against)\s+([A-Z][A-Z0-9.-]{0,11})\b/gi,
  ];
  for (const pattern of dynamicPatterns) {
    for (const dynamicTicker of text.matchAll(pattern)) {
      const symbol = dynamicTicker[1]?.toUpperCase();
      const index = dynamicTicker.index + dynamicTicker[0].lastIndexOf(dynamicTicker[1] ?? "");
      if (symbol && !knownSymbols.includes(symbol) && !ignoredWords.has(symbol) && index >= 0) {
        matches.push({ symbol, index });
      }
    }
  }
  matches.sort((a, b) => a.index - b.index);
  return [...new Map(matches.map((item) => [item.symbol, item])).values()];
}

function tokenAddresses(text: string) {
  const inputMatch = text.match(/\b(?:from|sell|swap|trade|buy|with)\s+(?:\d+(?:\.\d+)?\s+)?(0x[a-f\d]{40}|[1-9A-HJ-NP-Za-km-z]{32,44})\b/i);
  const outputMatch = text.match(/\b(?:for|into|to)\s+(0x[a-f\d]{40}|[1-9A-HJ-NP-Za-km-z]{32,44})\b/i);
  return {
    tokenInAddress: inputMatch?.[1],
    tokenOutAddress: outputMatch?.[1],
  };
}

function parseAction(text: string, tool: ChatActionTool) {
  const lower = text.toLowerCase();
  if (tool === "perpetuals") {
    if (/\b(cancel|remove)\b.*\b(order|perp|perpetual)\b/.test(lower)) return "cancel";
    if (/\b(close|exit)\b/.test(lower)) return "close";
    if (/\b(adjust|modify|change)\b/.test(lower)) return "modify";
    return "open";
  }
  if (/\b(claim|collect)\b/.test(lower)) return "claim_fees";
  if (/\b(rebalance|recenter)\b/.test(lower)) return "rebalance";
  if (/\b(remove|withdraw|close|decrease)\b/.test(lower)) {
    return tool === "solana" ? (/\bclose\b/.test(lower) ? "close_position" : "remove_liquidity") : "decrease";
  }
  if (/\b(add|provide|increase|deposit)\b/.test(lower)) {
    if (tool === "solana") return /\b(my|existing|current)\b.*\b(position|pool|lp)\b/.test(lower) ? "add_liquidity" : "open_position";
    return /\b(my|existing|current)\b.*\b(position|pool|lp)\b/.test(lower) ? "increase" : "create";
  }
  if (/\b(swap|trade|exchange)\b/.test(lower)) return "swap";
  return undefined;
}

export function parseChatActionIntent(content: string): ChatActionPrefill | null {
  const text = content.trim();
  const lower = text.toLowerCase();
  if (!text || isInformationalQuestion(text)) return null;
  if (/\b(?:don't|do not|never|not|without|avoid)\b.{0,28}\b(?:swap|bridge|send|transfer|buy|sell|open|close|add|remove|provide|withdraw|claim|rebalance|modify|cancel|execute|trade)\b/.test(lower)) return null;

  const directAction = /\b(swap|bridge|send|transfer|move|buy|sell|open|close|long|short|add|remove|provide|withdraw|claim|rebalance|modify|cancel|execute|trade|migrate)\b/.test(lower);
  if (!directAction) return null;

  const tool: ChatActionTool | null = /\b(bridge|cross[- ]chain)\b/.test(lower)
    ? "bridge"
    : /\b(send|transfer|move)\b/.test(lower)
      ? "transfer"
      : /\b(hyperliquid|perpetuals?|perps?|long|short|leverage)\b/.test(lower)
        ? "perpetuals"
        : /\b(solana|orca|meteora)\b/.test(lower)
          ? "solana"
          : /\b(uniswap|evm|ethereum|base|bnb|elysium|robinhood|liquidity|liquidity position|lp position|lp|swap)\b/.test(lower)
            ? "uniswap"
            : null;
  if (!tool) return null;

  const networks = findNetworks(text);
  const symbols = tokenMention(text);
  const networkId = networks[0]?.id;
  const addresses = tokenAddresses(text);
  const knownAmount = text.match(/\b(\d+(?:\.\d+)?)\s*(USDC|USDT|USDbC|DAI|WETH|ETH|BNB|HYPE|SOL|WSOL|BTC|WBTC|JUP|BONK|RAY|ARB|OP|LINK|UNI|AAVE)\b/i);
  const addressAmountCandidate = text.match(/\b(\d+(?:\.\d+)?)\s+(0x[a-f\d]{40}|[1-9A-HJ-NP-Za-km-z]{32,44})\b/i);
  const addressAmount = addressAmountCandidate?.[2].toLowerCase() === addresses.tokenInAddress?.toLowerCase()
    ? addressAmountCandidate
    : null;
  const dynamicNetworkAmount = networkId === "robinhood-chain" || networkId === "hyperliquid"
    ? text.match(/\b(\d+(?:\.\d+)?)\s+([A-Za-z][A-Za-z0-9.-]{0,11})\b/)
    : null;
  const ignoredAmountUnits = new Set(["day", "days", "hour", "hours", "week", "weeks", "month", "months", "today", "tomorrow", "token", "tokens", "dollar", "dollars", "usd"]);
  const amountMatch = knownAmount ?? addressAmount ?? (dynamicNetworkAmount && !ignoredAmountUnits.has(dynamicNetworkAmount[2].toLowerCase())
    ? dynamicNetworkAmount
    : null);
  const recipient = text.match(/\b(?:to|recipient|wallet)\s+(0x[a-f\d]{40}|[1-9A-HJ-NP-Za-km-z]{32,44})\b/i)?.[1];

  let action = parseAction(text, tool);
  if (tool === "bridge") action = "bridge";
  if (tool === "transfer") action = "transfer";

  const result: ChatActionPrefill = {
    tool,
    requestText: text,
    ...(networkId ? { networkId } : {}),
    ...(tool === "bridge" && networks[0] && networks[1]
      ? { originNetworkId: networks[0].id, destinationNetworkId: networks[1].id }
      : {}),
    ...(action ? { action } : {}),
    ...(amountMatch ? { amount: amountMatch[1] } : {}),
    ...(amountMatch?.[2] && /^[A-Za-z]/.test(amountMatch[2]) ? { assetSymbol: amountMatch[2].toUpperCase() } : {}),
    ...(symbols[0] ? { inputAsset: symbols[0].symbol } : addresses.tokenInAddress ? { inputAsset: addresses.tokenInAddress } : {}),
    ...(symbols[1] ? { outputAsset: symbols[1].symbol } : {}),
    ...(addresses.tokenInAddress ? { tokenInAddress: addresses.tokenInAddress } : {}),
    ...(addresses.tokenOutAddress ? { tokenOutAddress: addresses.tokenOutAddress } : {}),
    ...(recipient ? { recipient } : {}),
  };

  if (tool === "perpetuals") {
    const directional = /\b(short|sell)\b/.test(lower) ? "sell" : /\b(long|buy)\b/.test(lower) ? "buy" : undefined;
    const market = symbols.find((item) => !["USDC", "USDT", "USDBC", "DAI"].includes(item.symbol));
    if (directional) result.side = directional;
    if (market) result.coin = market.symbol;
  }
  return result;
}
