import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import ReactMarkdown from "react-markdown";
import rehypeSanitize from "rehype-sanitize";
import remarkGfm from "remark-gfm";
import {
  getGetAgentConversationQueryKey,
  createAgentChatAttachmentUpload,
  getStreamAgentMessageUrl,
  getListAgentConversationsQueryKey,
  customFetchResponse,
  useCreateAgentConversation,
  useDeleteAgentConversation,
  useGetAgentConversation,
  useListAgentConversations,
  useUpdateAgentConversation,
  type AgentConversation,
  type AgentChatAttachment,
  type AgentMessage,
  type AgentWorkspaceWallets,
} from "@selfonom/api-client";
import { Check, CircleStop, Copy, LoaderCircle, MessageSquare, Paperclip, Pencil, Plus, RefreshCw, Search, Send, Trash2, X } from "lucide-react";
import { formatUtcDateTime } from "../lib/utc-date";
import { parseChatActionIntent, type ChatActionPrefill } from "../lib/chat-action-intent";
import { AgentMark } from "./AgentIdentity";
import { ChatExecutionTools } from "./ChatExecutionTools";
import "./ChatPage.css";

type WorkspaceConfig = { agentId: string; logoFileName?: string | null };
type LocalRequest = { conversationId: number; requestId: string; content: string; createdAt: string; failed: boolean; stopped?: boolean; isRegeneration?: boolean; files?: File[]; attachments?: AgentChatAttachment[]; uploading?: boolean };
type StreamedReply = { conversationId: number; requestId: string; message: AgentMessage; complete: boolean };
const utcTime = (value: string) => formatUtcDateTime(value, "Time unavailable");
const promptExamples = [
  "Review my portfolio",
  "Prepare a native asset transfer",
  "Swap ETH for USDC on Base",
  "Swap tokens on Solana",
  "Bridge ETH from Base to Ethereum",
  "Add liquidity to an ETH/USDC pool on Base",
  "Remove liquidity from my pool on Base",
  "Review LP rebalancing limits on Base",
  "Open an ETH perpetual on Hyperliquid",
  "Claim fees from my Solana LP",
];

function PromptSuggestions({ onSelect }: { onSelect: (prompt: string) => void }) {
  return <div className="prompt-chips" aria-label="Example requests">
    {promptExamples.map((prompt, index) => <button className="prompt-chip" onClick={() => onSelect(prompt)} key={prompt} data-testid={`button-prompt-suggestion-${index}`}>{prompt}</button>)}
  </div>;
}

function thinkingLabel(content: string) {
  const lower = content.toLowerCase();
  if (/\b(perp|perpetual|hyperliquid|position|positions|funding|pnl|unrealized)\b/.test(lower)) return "Checking the latest perpetual account snapshot…";
  if (/\b(portfolio|balance|balances|asset|assets|wallet|allocation)\b/.test(lower)) return "Checking verified portfolio balances…";
  if (/\b(calculate|compute|risk|profit|loss|percentage)\b/.test(lower)) return "Analyzing the requested numbers…";
  return "Thinking through your question…";
}

async function streamMessage(
  agentId: string,
  conversationId: number,
  payload: { content: string; requestId: string; regenerateMessageId?: number; attachments?: AgentChatAttachment[] },
  signal: AbortSignal,
  onChunk: (text: string) => void,
): Promise<AgentMessage> {
  const response = await customFetchResponse(getStreamAgentMessageUrl(agentId, conversationId), {
    method: "POST",
    headers: { Accept: "text/event-stream", "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    signal,
  });
  if (!response.ok) {
    const body = await response.json().catch(() => null) as { error?: string } | null;
    throw new Error(body?.error || `The message request failed (${response.status}).`);
  }
  if (!response.headers.get("content-type")?.includes("text/event-stream")) {
    return await response.json() as AgentMessage;
  }
  if (!response.body) throw new Error("The agent response stream was empty.");
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let finalMessage: AgentMessage | null = null;
  const handleEvent = (eventText: string) => {
    const data = eventText.split("\n").filter((line) => line.startsWith("data:")).map((line) => line.slice(5).trim()).join("\n");
    if (!data) return;
    const event = JSON.parse(data) as { type?: string; text?: string; message?: AgentMessage };
    if (event.type === "chunk" && typeof event.text === "string") onChunk(event.text);
    if (event.type === "done" && event.message) finalMessage = event.message;
    if (event.type === "error") throw new Error("The agent could not complete this reply.");
  };
  while (true) {
    const { value, done } = await reader.read();
    buffer += decoder.decode(value, { stream: !done });
    const blocks = buffer.replace(/\r\n/g, "\n").split("\n\n");
    buffer = blocks.pop() ?? "";
    for (const block of blocks) handleEvent(block);
    if (done) break;
  }
  if (buffer.trim()) handleEvent(buffer);
  if (!finalMessage) throw new Error("The agent response ended before it was complete.");
  return finalMessage;
}

const allowedAttachmentTypes = new Set([
  "image/jpeg", "image/png", "image/webp", "text/plain", "text/markdown", "text/csv", "application/json",
]);

function chatFileContentType(file: File) {
  const extension = file.name.split(".").pop()?.toLowerCase();
  return file.type || ({
    md: "text/markdown",
    markdown: "text/markdown",
    txt: "text/plain",
    csv: "text/csv",
    json: "application/json",
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    png: "image/png",
    webp: "image/webp",
  } as Record<string, string>)[extension ?? ""] || "";
}

async function uploadChatAttachments(agentId: string, conversationId: number, files: File[], signal: AbortSignal): Promise<AgentChatAttachment[]> {
  const result: AgentChatAttachment[] = [];
  for (const file of files) {
    const contentType = chatFileContentType(file);
    if (!allowedAttachmentTypes.has(contentType) || file.size < 1 || file.size > 5_000_000) {
      throw new Error("Choose up to four supported images or text files, each no larger than 5 MB.");
    }
    const upload = await createAgentChatAttachmentUpload(agentId, conversationId, {
      name: file.name.slice(0, 180),
      contentType: contentType as AgentChatAttachment["contentType"],
      size: file.size,
    }, { signal });
    const response = await fetch(upload.uploadUrl, {
      method: "PUT",
      headers: { "Content-Type": contentType },
      body: file,
      signal,
    });
    if (!response.ok) throw new Error(`Could not upload ${file.name}. Try again.`);
    result.push({ objectPath: upload.objectPath, name: file.name.slice(0, 180), contentType: contentType as AgentChatAttachment["contentType"], size: file.size });
  }
  return result;
}

export function ChatPage({ config, name, wallets }: { config: WorkspaceConfig; name: string; wallets?: AgentWorkspaceWallets }) {
  const cache = useQueryClient();
  const conversationsQuery = useListAgentConversations(config.agentId, { query: { enabled: true, queryKey: getListAgentConversationsQueryKey(config.agentId), retry: false } });
  const [conversationId, setConversationId] = useState<number | null>(null);
  const [draft, setDraft] = useState("");
  const [search, setSearch] = useState("");
  const [localRequest, setLocalRequest] = useState<LocalRequest | null>(null);
  const [streamedReply, setStreamedReply] = useState<StreamedReply | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const [actionRequest, setActionRequest] = useState<{ conversationId: number; requestId: string; intent: ChatActionPrefill } | null>(null);
  const [renamingId, setRenamingId] = useState<number | null>(null);
  const [renameTitle, setRenameTitle] = useState("");
  const [error, setError] = useState("");
  const [copiedWallet, setCopiedWallet] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [pendingFiles, setPendingFiles] = useState<File[]>([]);
  const activeSend = useRef<AbortController | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const createConversation = useCreateAgentConversation();
  const removeConversation = useDeleteAgentConversation();
  const renameConversation = useUpdateAgentConversation();
  const conversationQuery = useGetAgentConversation(config.agentId, conversationId ?? 0, {
    query: { enabled: conversationId !== null, queryKey: getGetAgentConversationQueryKey(config.agentId, conversationId ?? 0), retry: false },
  });

  useEffect(() => {
    const list = conversationsQuery.data;
    if (list?.length && conversationId === null) setConversationId(list[0].id);
  }, [conversationsQuery.data, conversationId]);
  useEffect(() => () => activeSend.current?.abort(), []);
  const messages: AgentMessage[] = conversationQuery.data?.messages ?? [];
  useEffect(() => {
    if (streamedReply?.complete && streamedReply.conversationId === conversationId &&
      messages.some((message) => message.id === streamedReply.message.id)) {
      setStreamedReply(null);
    }
  }, [conversationId, messages, streamedReply]);
  const conversationList = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return (conversationsQuery.data ?? []).filter((item) => !needle || item.title.toLowerCase().includes(needle));
  }, [conversationsQuery.data, search]);
  const requestMessageInHistory = localRequest && localRequest.conversationId === conversationId
    ? messages.find((message) => message.requestId === localRequest.requestId)
    : undefined;
  const optimisticRequest = localRequest && localRequest.conversationId === conversationId && !requestMessageInHistory
    && !localRequest.isRegeneration
    ? localRequest
    : null;
  const savedPendingMessage = messages.find((message) => message.role === "user" && message.deliveryStatus === "pending");
  const latestMessageId = messages.at(-1)?.id;
  const streamedReplyVisible = streamedReply?.conversationId === conversationId &&
    !messages.some((message) => message.id === streamedReply.message.id);

  const doCreate = (initialDraft = "") => {
    setError("");
    createConversation.mutate({ agentId: config.agentId, data: { title: "New conversation" } }, {
      onSuccess: (conversation: AgentConversation) => {
        setConversationId(conversation.id);
        setDraft(initialDraft);
        setPendingFiles([]);
        setShowHistory(false);
        setLocalRequest(null);
        void cache.invalidateQueries({ queryKey: getListAgentConversationsQueryKey(config.agentId) });
      },
      onError: () => setError("Could not create a conversation. Try again."),
    });
  };

  const sendContent = (
    content: string,
    requestId: string = crypto.randomUUID(),
    regenerateMessageId?: number,
    files: File[] = [],
    preparedAttachments?: AgentChatAttachment[],
  ) => {
    if (!content.trim() || conversationId === null || isSending) return;
    const sentAt = new Date().toISOString();
    const sendController = new AbortController();
    activeSend.current = sendController;
    setIsSending(true);
    setError("");
    setDraft("");
    setStreamedReply(null);
    setLocalRequest({
      conversationId,
      requestId,
      content,
      createdAt: sentAt,
      failed: false,
      isRegeneration: regenerateMessageId !== undefined,
      files,
      attachments: preparedAttachments,
      uploading: files.length > 0 && !preparedAttachments,
    });
    const actionIntent = regenerateMessageId === undefined ? parseChatActionIntent(content) : null;
    setActionRequest(actionIntent ? { conversationId, requestId, intent: actionIntent } : null);
    setPendingFiles([]);
    const uploadAndStream = async () => {
      const attachments = preparedAttachments ?? (files.length ? await uploadChatAttachments(config.agentId, conversationId, files, sendController.signal) : []);
      setLocalRequest((current) => current?.requestId === requestId ? { ...current, files: [], attachments, uploading: false } : current);
      return streamMessage(config.agentId, conversationId, {
        content,
        requestId,
        ...(regenerateMessageId === undefined ? {} : { regenerateMessageId }),
        ...(attachments.length ? { attachments } : {}),
      }, sendController.signal, (chunk) => {
      setStreamedReply((current) => {
        const previous = current?.requestId === requestId ? current.message.content : "";
        const message: AgentMessage = {
          id: current?.requestId === requestId ? current.message.id : -1,
          conversationId,
          role: "assistant",
          content: previous + chunk,
          toolName: null,
          requestId,
          deliveryStatus: "pending",
          attachments: [],
          createdAt: new Date().toISOString(),
        };
        return { conversationId, requestId, message, complete: false };
      });
      });
    };
    void uploadAndStream()
      .then((message) => {
        setStreamedReply({ conversationId, requestId, message, complete: true });
        setLocalRequest((current) => current?.requestId === requestId ? null : current);
        void cache.invalidateQueries({ queryKey: getGetAgentConversationQueryKey(config.agentId, conversationId) });
        void cache.invalidateQueries({ queryKey: getListAgentConversationsQueryKey(config.agentId) });
      })
      .catch(() => {
        setStreamedReply((current) => current?.requestId === requestId ? null : current);
        setLocalRequest((current) => current?.requestId === requestId ? { ...current, failed: true, stopped: sendController.signal.aborted } : current);
        if (regenerateMessageId !== undefined) {
          setError(sendController.signal.aborted ? "Regeneration was stopped. You can try again from the last reply." : "The reply could not be regenerated. Try again from the last reply.");
        } else if (files.length && !preparedAttachments) {
          setError(sendController.signal.aborted ? "Upload stopped. Your files remain attached; retry to send them." : "The attachments could not be uploaded. Your files remain attached; retry to send them.");
        }
        void cache.invalidateQueries({ queryKey: getGetAgentConversationQueryKey(config.agentId, conversationId) });
      })
      .finally(() => {
        if (activeSend.current === sendController) {
          activeSend.current = null;
          setIsSending(false);
        }
      });
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const content = draft.trim() || (pendingFiles.length ? "Please review the attached files." : "");
    if (!content) return;
    if (conversationId === null) {
      setError("Create a conversation before sending a message.");
      return;
    }
    sendContent(content, crypto.randomUUID(), undefined, pendingFiles);
  };

  const addFiles = (fileList: FileList | null) => {
    if (!fileList?.length) return;
    const chosen = Array.from(fileList);
    const combined = [...pendingFiles, ...chosen];
    if (combined.length > 4) {
      setError("Attach up to four files per message.");
      return;
    }
    const invalid = combined.find((file) => !allowedAttachmentTypes.has(chatFileContentType(file)) || file.size < 1 || file.size > 5_000_000);
    if (invalid) {
      setError("Supported attachments are PNG/JPEG/WebP images and TXT/MD/CSV/JSON files up to 5 MB each.");
      return;
    }
    setError("");
    setPendingFiles(combined);
  };

  const deleteConversation = (id: number, title: string) => {
    if (!window.confirm(`Delete “${title || "Untitled conversation"}” and its saved messages?`)) return;
    removeConversation.mutate({ agentId: config.agentId, conversationId: id }, {
      onSuccess: () => {
        if (conversationId === id) {
          setConversationId(null);
          setLocalRequest(null);
        }
        void cache.invalidateQueries({ queryKey: getListAgentConversationsQueryKey(config.agentId) });
      },
      onError: () => setError("This conversation could not be deleted."),
    });
  };

  const saveRename = (conversation: AgentConversation) => {
    const title = renameTitle.trim();
    if (!title) return;
    renameConversation.mutate({ agentId: config.agentId, conversationId: conversation.id, data: { title } }, {
      onSuccess: () => {
        setRenamingId(null);
        setRenameTitle("");
        void cache.invalidateQueries({ queryKey: getListAgentConversationsQueryKey(config.agentId) });
      },
      onError: () => setError("The conversation title could not be changed."),
    });
  };

  const copyWallet = async (kind: string, value?: string | null) => {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopiedWallet(kind);
      window.setTimeout(() => setCopiedWallet((current) => current === kind ? "" : current), 1500);
    } catch {
      setError("Clipboard access is unavailable in this browser.");
    }
  };

  return <section className="page fade-up chat-page">
    <header className="page-title">
      <div><h1 data-testid="heading-ai-chat">AI Chat</h1><p>A private thread with {name}. Ask, plan, and work through onchain tasks.</p></div>
      <div className="chat-actions">
        <button className="btn btn-outline mobile-history-button" onClick={() => setShowHistory((value) => !value)} data-testid="button-toggle-chat-history">{showHistory ? "Back to chat" : "Conversations"}</button>
        <button className="btn btn-outline" onClick={() => void conversationsQuery.refetch()} disabled={conversationsQuery.isFetching} data-testid="button-refresh-conversations"><RefreshCw size={14} />Refresh</button>
        <button className="btn btn-primary" onClick={() => doCreate()} disabled={createConversation.isPending || conversationsQuery.isError} data-testid="button-new-conversation"><Plus size={15} />New conversation</button>
      </div>
    </header>
    <div className={`chat-layout ${showHistory ? "show-history" : ""}`}>
      <aside className="card conversation-panel">
        <div className="conversation-head"><b>Conversations</b><button className="btn btn-quiet" onClick={() => doCreate()} aria-label="Create conversation" data-testid="button-add-conversation"><Plus size={15} /></button></div>
        <label className="chat-search"><Search size={14} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search conversations…" aria-label="Search conversations" data-testid="input-search-conversations" /></label>
        {conversationsQuery.isLoading ? <div className="skeleton-stack" data-testid="loading-conversation-list"><div className="skel skel-row" /><div className="skel skel-row" /><div className="skel skel-row" /></div>
          : conversationsQuery.isError ? <div className="empty-state" style={{ minHeight: 200 }}><p data-testid="error-conversation-list">Conversation history could not be loaded.</p><button className="btn btn-outline" onClick={() => void conversationsQuery.refetch()} data-testid="button-retry-conversations">Try again</button></div>
            : !conversationList.length ? <div className="conversation-empty">{search ? "No matching conversations." : "Your saved conversations will appear here."}</div>
               : <div className="conversation-list">{conversationList.map((conversation) => <div className="conversation-row" key={conversation.id}>
                {renamingId === conversation.id
                  ? <form className="conversation-rename" onSubmit={(event) => { event.preventDefault(); saveRename(conversation); }}><input autoFocus maxLength={120} value={renameTitle} onChange={(event) => setRenameTitle(event.target.value)} aria-label="Conversation name" /><button type="submit" aria-label="Save conversation name" disabled={!renameTitle.trim() || renameConversation.isPending}><Check size={13} /></button><button type="button" aria-label="Cancel rename" onClick={() => setRenamingId(null)}><X size={13} /></button></form>
                   : <button className={`conversation-item ${conversationId === conversation.id ? "active" : ""}`} onClick={() => { setConversationId(conversation.id); setPendingFiles([]); setShowHistory(false); }} data-testid={`button-select-conversation-${conversation.id}`}><MessageSquare size={13} /><span>{conversation.title || "Untitled conversation"}</span></button>}
                <button className="conversation-icon-button" onClick={() => { setRenamingId(conversation.id); setRenameTitle(conversation.title); }} aria-label={`Rename ${conversation.title}`} title="Rename" data-testid={`button-rename-conversation-${conversation.id}`}><Pencil size={12} /></button>
                <button className="conversation-icon-button" onClick={() => deleteConversation(conversation.id, conversation.title)} aria-label={`Delete ${conversation.title}`} title="Delete" data-testid={`button-delete-conversation-${conversation.id}`}><Trash2 size={12} /></button>
              </div>)}</div>}
      </aside>

      <section className="card chat-main">
        <div className="chat-top">
          <div className="chat-identity"><AgentMark className="chat-agent-logo" logoFileName={config.logoFileName} /><div><b data-testid="text-active-agent-name">{name}</b><small>Private agent</small></div></div>
          <div className="chat-wallets">
            {wallets?.evmAddress && <button type="button" className="chat-wallet-chip" onClick={() => void copyWallet("evm", wallets.evmAddress)} title={wallets.evmAddress} data-testid="button-copy-chat-evm-wallet"><span className="chat-network-dot evm" />EVM {compact(wallets.evmAddress)}<Copy size={12} />{copiedWallet === "evm" && <span className="chat-copy-label">Copied</span>}</button>}
            {wallets?.solanaAddress && <button type="button" className="chat-wallet-chip" onClick={() => void copyWallet("solana", wallets.solanaAddress)} title={wallets.solanaAddress} data-testid="button-copy-chat-solana-wallet"><span className="chat-network-dot sol" />SOL {compact(wallets.solanaAddress)}<Copy size={12} />{copiedWallet === "solana" && <span className="chat-copy-label">Copied</span>}</button>}
          </div>
        </div>
        <div className="chat-messages" data-testid="conversation-message-area">
          {conversationId === null && <div className="chat-welcome"><div className="empty-art" style={{ margin: "0 auto" }}><MessageSquare size={20} /></div><h2>Start with a question</h2><p>Your conversations stay saved to this private agent dashboard. Describe what you want in your own words; supported actions open a review card here.</p><PromptSuggestions onSelect={(prompt) => doCreate(prompt)} /></div>}
          {conversationId !== null && conversationQuery.isLoading && <div className="skeleton-stack" data-testid="loading-conversation-messages"><div className="skel skel-row" /><div className="skel skel-row" /><div className="skel skel-row" /></div>}
          {conversationId !== null && conversationQuery.isError && <div className="empty-state"><div className="problem-icon"><MessageSquare size={18} /></div><h3>Messages could not be loaded</h3><button className="btn btn-outline" onClick={() => void conversationQuery.refetch()} data-testid="button-retry-messages">Try again</button></div>}
          {conversationId !== null && !conversationQuery.isLoading && !conversationQuery.isError && messages.length === 0 && !optimisticRequest && <div className="chat-welcome"><h2>Conversation ready</h2><p>Send a message below. Your sent message appears immediately while the agent prepares its reply.</p><PromptSuggestions onSelect={setDraft} /></div>}
          {messages.map((message, index) => {
            const failed = message.role === "user" && (message.deliveryStatus === "failed" || (localRequest?.requestId === message.requestId && localRequest.failed));
            const lastAssistantId = [...messages].reverse().find((candidate) => candidate.role === "assistant")?.id;
            const previousUser = message.role === "assistant" && message.id === lastAssistantId && message.id === latestMessageId
              ? messages.slice(0, index).reverse().find((candidate) => candidate.role === "user")
              : undefined;
            return <div key={message.id} className="chat-message-group"><MessageRow message={message} logoFileName={config.logoFileName} failed={Boolean(failed)} stopped={Boolean(localRequest?.requestId === message.requestId && localRequest.stopped)} onRetry={() => sendContent(message.content, message.requestId as `${string}-${string}-${string}-${string}-${string}` | undefined, undefined, [], message.attachments)} onRegenerate={previousUser ? () => sendContent(previousUser.content, crypto.randomUUID(), message.id) : undefined} />{message.role === "user" && actionRequest?.conversationId === conversationId && actionRequest.requestId === message.requestId && <ChatExecutionTools key={actionRequest.requestId} agentId={config.agentId} wallets={wallets} intent={actionRequest.intent} onClose={() => setActionRequest(null)} />}</div>;
          })}
          {optimisticRequest && <div data-testid="message-pending-user" className="chat-message-group">
            <MessageRow message={{ id: -1, conversationId: optimisticRequest.conversationId, role: "user", content: optimisticRequest.content, toolName: null, requestId: optimisticRequest.requestId, deliveryStatus: optimisticRequest.failed ? "failed" : "pending", attachments: optimisticRequest.attachments ?? [], createdAt: optimisticRequest.createdAt }} failed={optimisticRequest.failed} saved={false} stopped={Boolean(optimisticRequest.stopped)} optimisticFiles={optimisticRequest.files} onRetry={() => sendContent(optimisticRequest.content, optimisticRequest.requestId, undefined, optimisticRequest.files ?? [], optimisticRequest.attachments)} />
            {actionRequest?.conversationId === conversationId && actionRequest.requestId === optimisticRequest.requestId && <ChatExecutionTools key={actionRequest.requestId} agentId={config.agentId} wallets={wallets} intent={actionRequest.intent} onClose={() => setActionRequest(null)} />}
          </div>}
          {streamedReplyVisible && streamedReply && <MessageRow message={streamedReply.message} logoFileName={config.logoFileName} failed={false} stopped={false} streaming={!streamedReply.complete} onRetry={() => {}} />}
          {!streamedReplyVisible && ((localRequest && localRequest.conversationId === conversationId && !localRequest.failed) || savedPendingMessage) && <div className="agent-thinking" role="status" aria-live="polite" data-testid="status-agent-thinking"><AgentMark className="chat-agent-logo" logoFileName={config.logoFileName} /><div><span className="thinking-dots"><i /><i /><i /></span><b>{localRequest?.uploading ? "Uploading attached files…" : thinkingLabel(localRequest?.content ?? savedPendingMessage?.content ?? "")}</b><time>Started {utcTime(localRequest?.createdAt ?? savedPendingMessage?.createdAt ?? new Date().toISOString())}</time></div><LoaderCircle className="thinking-spinner" size={15} /></div>}
        </div>
        {error && <div className="chat-inline-error" role="alert">{error}<button onClick={() => setError("")} aria-label="Dismiss message"><X size={13} /></button></div>}
        <form className="composer" onSubmit={submit}>
          {pendingFiles.length > 0 && <div className="chat-attachment-pending">{pendingFiles.map((file, index) => <span key={`${file.name}-${file.lastModified}-${index}`}><Paperclip size={11} />{file.name}<button type="button" onClick={() => setPendingFiles((current) => current.filter((_, currentIndex) => currentIndex !== index))} aria-label={`Remove ${file.name}`}><X size={11} /></button></span>)}</div>}
          <textarea value={draft} onChange={(event) => setDraft(event.target.value)} placeholder={conversationId === null ? "Create a conversation to start messaging…" : "Message your agent…"} disabled={conversationId === null || isSending} data-testid="input-chat-message" />
          <input ref={fileInput} type="file" hidden multiple accept=".png,.jpg,.jpeg,.webp,.txt,.md,.markdown,.csv,.json" onChange={(event) => { addFiles(event.target.files); event.target.value = ""; }} data-testid="input-chat-attachments" />
          <div className="composer-bottom"><span>Private conversation · timestamps shown in UTC</span><div className="chat-composer-actions">{!isSending && <button type="button" className="btn btn-outline" onClick={() => fileInput.current?.click()} disabled={conversationId === null} data-testid="button-attach-chat-file"><Paperclip size={13} />Attach</button>}{isSending ? <button type="button" className="btn btn-outline" onClick={() => activeSend.current?.abort()} data-testid="button-stop-agent-response"><CircleStop size={13} />Stop</button> : <button type="submit" className="btn btn-primary" disabled={(!draft.trim() && pendingFiles.length === 0) || conversationId === null} data-testid="button-send-message"><Send size={13} />Send</button>}</div></div>
        </form>
      </section>
    </div>
  </section>;
}

function MessageRow({ message, logoFileName, failed, saved = true, stopped, streaming = false, optimisticFiles = [], onRetry, onRegenerate }: { message: AgentMessage; logoFileName?: string | null; failed: boolean; saved?: boolean; stopped: boolean; streaming?: boolean; optimisticFiles?: File[]; onRetry: () => void; onRegenerate?: () => void }) {
  const isAssistant = message.role === "assistant" || message.role === "tool";
  return <div className={`message-row ${isAssistant ? "assistant" : "user"}`} data-testid={`message-row-${message.role}-${message.id}`}>
    {isAssistant && <AgentMark className="chat-agent-logo message-avatar" logoFileName={logoFileName} />}
    <article className={`message ${message.role}`} data-testid={`message-${message.role}-${message.id}`}>
      <div className="message-bubble">{message.role === "tool" && message.toolName && <b className="message-tool-name">{message.toolName}</b>}<div className="message-markdown"><ReactMarkdown remarkPlugins={[remarkGfm]} rehypePlugins={[rehypeSanitize]} components={{
        a: ({ href, children }) => <a href={href} target="_blank" rel="noopener noreferrer">{children}</a>,
        table: ({ children }) => <div className="message-table-wrap"><table>{children}</table></div>,
      }}>{message.content}</ReactMarkdown></div>
        {(message.attachments ?? []).map((attachment) => <span className="chat-message-attachment" key={attachment.objectPath}><Paperclip size={11} />{attachment.name}<small>{formatFileSize(attachment.size)}</small></span>)}
        {optimisticFiles.map((file, index) => <span className="chat-message-attachment" key={`${file.name}-${file.lastModified}-${index}`}><Paperclip size={11} />{file.name}<small>{formatFileSize(file.size)}</small></span>)}
        <time>{utcTime(message.createdAt)} · {message.role === "user" ? "Sent" : streaming ? "Responding" : "Received"}</time></div>
      {failed && <div className="message-retry"><span>{!saved ? "This message is still on this page and was not saved yet." : stopped ? "Stopped. Your message is saved; retry uses the same request without duplicating it." : "The reply did not arrive. Retry uses the same request, so it will not duplicate your message."}</span><button type="button" className="btn btn-outline" onClick={onRetry} data-testid="button-retry-chat-message"><RefreshCw size={12} />Retry</button></div>}
      {onRegenerate && isAssistant && <button type="button" className="chat-regenerate" onClick={onRegenerate} data-testid={`button-regenerate-${message.id}`}><RefreshCw size={11} />Regenerate reply</button>}
    </article>
  </div>;
}

function compact(value: string) {
  return value.length > 15 ? `${value.slice(0, 6)}…${value.slice(-4)}` : value;
}

function formatFileSize(bytes: number) {
  return bytes < 1_000_000 ? `${Math.max(1, Math.round(bytes / 1_000))} KB` : `${(bytes / 1_000_000).toFixed(1)} MB`;
}
