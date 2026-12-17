import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { QueryClient, QueryClientProvider, useQueryClient } from '@tanstack/react-query';
import { ErrorBoundary } from '@/components/error-boundary';
import { Toaster } from '@/components/ui/toaster';
import { TooltipProvider } from '@/components/ui/tooltip';
import {
  getGetAgentSettingsQueryKey,
  getGetAgentWorkspaceProfileQueryKey,
  getGetAgentWorkspaceWalletsQueryKey,
  getStartAgentWorkspaceAuthorizationQueryKey,
  setAuthTokenGetter,
  setBaseUrl,
  useGetAgentSettings,
  useGetAgentWorkspaceProfile,
  useGetAgentWorkspaceWallets,
  useStartAgentWorkspaceAuthorization,
  useRemoveAgentIntelligenceCredential,
  useRemoveAgentRpc,
  useSaveAgentRpc,
  useTestAgentIntelligence,
  useTestAgentRpc,
  useUpdateAgentIntelligence,
  useUpdateAgentSettings,
  useRevokeAgentWorkspaceSession,
  useRotateAgentWorkspaceSecrets,
  type AgentIntelligenceUpdateProvider,
  type AgentSettings,
} from '@selfonom/api-client';
import {
  Activity, Bot, BriefcaseBusiness, CircleHelp, Command, Copy,
  ExternalLink, GitBranch, KeyRound, Layers3, LockKeyhole, MessageSquare, MoreHorizontal, RefreshCw,
  Settings2, ShieldCheck, Sparkles, Wallet, Workflow, X,
} from 'lucide-react';
import { Link, Route, Router as WouterRouter, Switch, useLocation } from 'wouter';
import NotFound from '@/pages/not-found';
import {
  ActivityPanel,
  AutomationsPanel,
  McpPanel,
  StrategiesPanel,
} from '@/components/WorkspaceFeaturePanels';
import { AgentMark, workspaceAssetUrl } from '@/components/AgentIdentity';
import { PortfolioDashboard } from '@/components/PortfolioDashboard';
import { ChatPage } from '@/components/ChatPage';

type WorkspaceConfig = { agentId: string; agentName?: string; apiBaseUrl: string; logoFileName?: string | null };
const queryClient = new QueryClient();
const navItems = [
  { path: '/', label: 'AI Chat', icon: MessageSquare },
  { path: '/portfolio', label: 'Portfolio', icon: BriefcaseBusiness },
  { path: '/strategies', label: 'Strategies', icon: Layers3 },
  { path: '/automation', label: 'Automation', icon: Workflow },
  { path: '/activity', label: 'Activity', icon: Activity },
  { path: '/settings', label: 'Agent settings', icon: Settings2 },
];
const settingsSections = [
  { id: 'general', label: 'General', icon: Bot },
  { id: 'intelligence', label: 'Intelligence', icon: Sparkles },
  { id: 'permissions', label: 'Permissions', icon: ShieldCheck },
  { id: 'networks', label: 'Networks & RPC', icon: Wallet },
  { id: 'integrations', label: 'Integrations', icon: Command },
  { id: 'security', label: 'Security', icon: LockKeyhole },
  { id: 'advanced', label: 'Advanced', icon: MoreHorizontal },
];

function WorkspaceApp() {
  const [config, setConfig] = useState<WorkspaceConfig | null>(null);
  const [configState, setConfigState] = useState<'loading' | 'ready' | 'missing' | 'error'>('loading');
  const [token, setToken] = useState(() => {
    const hash = window.location.hash;
    const match = hash.match(/(?:^#|[&#])selfonom_session=([^&]*)/);
    if (match) {
      const value = decodeURIComponent(match[1]);
      window.sessionStorage.setItem('selfonom_session', value);
      window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
      return value;
    }
    return window.sessionStorage.getItem('selfonom_session');
  });
  const [loginError, setLoginError] = useState('');
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [signOutError, setSignOutError] = useState('');
  const revokeSession = useRevokeAgentWorkspaceSession();
  const clearWorkspaceSession = () => {
    window.sessionStorage.removeItem('selfonom_session');
    setToken(null);
    queryClient.clear();
  };
  const handleSignOut = async () => {
    setSignOutError('');
    if (!config) {
      clearWorkspaceSession();
      return;
    }
    try {
      await revokeSession.mutateAsync({ agentId: config.agentId });
      clearWorkspaceSession();
    } catch (error) {
      const status = (error as { status?: number }).status;
      if (status === 401) {
        clearWorkspaceSession();
        return;
      }
      setSignOutError('This session could not be revoked. It remains valid until its expiry.');
    }
  };
  useEffect(() => {
    setAuthTokenGetter(() => window.sessionStorage.getItem('selfonom_session'));
    let mounted = true;
    const configUrl = new URL(`${import.meta.env.BASE_URL.replace(/\/$/, '')}/selfonom-agent.json`, window.location.href);
    configUrl.searchParams.set("logoCheck", String(Date.now()));
    fetch(configUrl, { cache: "no-store", headers: { "Cache-Control": "no-cache" } })
      .then(async (response) => {
        if (response.status === 404) return null;
        if (!response.ok) throw new Error(`Configuration request failed (${response.status}).`);
        if (!response.headers.get('content-type')?.includes('application/json')) return null;
        return response.json() as Promise<WorkspaceConfig>;
      })
      .then((data) => {
        if (!mounted) return;
        if (!data || typeof data.agentId !== 'string' || !data.agentId.trim() || typeof data.apiBaseUrl !== 'string' || !data.apiBaseUrl.trim()) {
          setConfigState(data ? 'error' : 'missing');
          return;
        }
        const configuredApiBase = data.apiBaseUrl.replace(/\/+$/, '');
        // Generated OpenAPI routes already begin with /api; the client base must be the origin.
        setBaseUrl(configuredApiBase.endsWith('/api') ? configuredApiBase.slice(0, -4) : configuredApiBase);
        setConfig(data);
        document.title = data.agentName ? `${data.agentName} | Selfonom` : 'Selfonom Agent Dashboard';
        setConfigState('ready');
      })
      .catch(() => mounted && setConfigState('error'));
    return () => { mounted = false; };
  }, []);
  const auth = useStartAgentWorkspaceAuthorization(config?.agentId ?? '', {
    query: { enabled: Boolean(config && isSigningIn), queryKey: getStartAgentWorkspaceAuthorizationQueryKey(config?.agentId ?? '') },
  });
  useEffect(() => {
    if (!isSigningIn || !auth.data) return;
    window.location.assign(auth.data.authorizationUrl);
  }, [auth.data, isSigningIn]);
  useEffect(() => {
    if (auth.isError) {
      setLoginError('GitHub sign-in could not be started. Check your connection and try again.');
      setIsSigningIn(false);
    }
  }, [auth.isError]);

  if (configState === 'loading') return <CenteredState title="Loading dashboard" body="Checking this deployment’s agent configuration." loading />;
  if (configState === 'missing') return <CenteredState title="Dashboard not configured" body="This GitHub Pages site has no selfonom-agent.json. Add the agent ID and API base URL to connect this private dashboard." />;
  if (configState === 'error') return <CenteredState title="Configuration could not be read" body="The agent configuration is missing required fields or could not be loaded. Check selfonom-agent.json and reload this page." />;
  if (!token) return <SignIn name={config?.agentName ?? 'Agent dashboard'} logoFileName={config?.logoFileName} onSignIn={() => { setLoginError(''); setIsSigningIn(true); void auth.refetch(); }} pending={isSigningIn || auth.isFetching} error={loginError} />;
  return <PrivateWorkspace config={config!} onSignOut={handleSignOut} signOutError={signOutError} signingOut={revokeSession.isPending} />;
}

function CenteredState({ title, body, loading = false }: { title: string; body: string; loading?: boolean }) {
  return <main className="min-h-[100dvh] flex items-center justify-center px-5" data-testid="dashboard-state">
    <section className="card problem-card fade-up" style={{ width: 'min(100%, 470px)' }}>
      <div className="problem-icon">{loading ? <RefreshCw size={19} className="animate-spin" /> : <CircleHelp size={20} />}</div>
      <h3 data-testid="text-workspace-state-title">{title}</h3><p data-testid="text-workspace-state-description">{body}</p>
    </section>
  </main>;
}

function AgentBrand({ name, logoFileName }: { name: string; logoFileName?: string | null }) {
  return <Link href="/" className="brand agent-brand" title={name} data-agent-logo={logoFileName ?? 'github-placeholder'} data-testid="link-agent-brand">
    <img className="brand-mark" src={workspaceAssetUrl('selfonom-cat-mark.png?v=3')} alt="" />
    <span className="agent-brand-name">SELFONOM</span>
  </Link>;
}

function SignIn({ name, logoFileName, onSignIn, pending, error }: { name: string; logoFileName?: string | null; onSignIn: () => void; pending: boolean; error: string }) {
  return <main className="min-h-[100dvh] grid place-items-center px-5 py-10">
    <section className="card fade-up" style={{ width: 'min(100%, 460px)', padding: '34px 32px' }}>
      <AgentBrand name={name} logoFileName={logoFileName} />
      <div style={{ marginTop: 40 }}>
        <AgentMark className="signin-agent-mark" logoFileName={logoFileName} />
        <h1 className="display" style={{ margin: '19px 0 8px', fontSize: 30 }}>Your agent, in private.</h1>
        <p className="signin-helper">Sign in with the GitHub account that owns this agent repository. Only the owner of this repository can access this dashboard.</p>
        {error && <div className="error-box" style={{ marginTop: 18 }} data-testid="error-github-signin">{error}</div>}
        <button type="button" className="btn btn-primary" style={{ width: '100%', marginTop: 24 }} onClick={onSignIn} disabled={pending} data-testid="button-sign-in-github">
          <GitBranch size={15} />{pending ? 'Connecting to GitHub…' : 'Continue with GitHub'}
        </button>
        <div className="workspace-attribution">by <a href="https://selfonom.com/" target="_blank" rel="noreferrer noopener">Selfonom.com</a></div>
      </div>
    </section>
  </main>;
}

function PrivateWorkspace({ config, onSignOut, signOutError, signingOut }: { config: WorkspaceConfig; onSignOut: () => void; signOutError: string; signingOut: boolean }) {
  const profile = useGetAgentWorkspaceProfile(config.agentId, { query: { enabled: true, queryKey: getGetAgentWorkspaceProfileQueryKey(config.agentId), retry: false } });
  const wallets = useGetAgentWorkspaceWallets(config.agentId, { query: { enabled: true, queryKey: getGetAgentWorkspaceWalletsQueryKey(config.agentId), retry: false } });
  const settings = useGetAgentSettings(config.agentId, { query: { enabled: true, queryKey: getGetAgentSettingsQueryKey(config.agentId), retry: false } });
  const [path] = useLocation();
  if (profile.isLoading) return <CenteredState title="Opening your dashboard" body="Verifying the owner session and loading the agent identity." loading />;
  if (profile.isError) return <main className="min-h-[100dvh] grid place-items-center px-5"><section className="card problem-card" style={{ width: 'min(100%, 470px)' }}><div className="problem-icon"><KeyRound size={19} /></div><h3 data-testid="text-session-error-title">Could not verify this owner session</h3><p data-testid="text-session-error">Your GitHub session may have expired or may not own this agent. Sign in again to continue.</p><button type="button" className="btn btn-primary" onClick={onSignOut} data-testid="button-return-to-sign-in">Return to sign in</button></section></main>;
  const name = profile.data?.name ?? 'Agent dashboard';
  const owner = profile.data?.ownerLogin ?? 'Owner';
  const logoFileName = config.logoFileName;
  return <div className="app-shell">
    <aside className="sidebar">
      <AgentBrand name={name} logoFileName={logoFileName} />
      <div className="identity-card shell-identity-card"><AgentMark className="identity-avatar-logo" logoFileName={logoFileName} /><div style={{ minWidth: 0 }}><b data-testid="text-sidebar-agent-name">{name}</b><small data-testid="text-sidebar-owner">@{owner}</small></div></div>
      <nav className="side-nav" aria-label="Agent dashboard navigation">
        {navItems.map(({ path: href, label, icon: Icon }) => <Link href={href} key={href} className={`nav-item ${path === href ? 'selected' : ''}`} data-testid={`nav-${href === '/' ? 'chat' : href.slice(1)}`}><Icon size={16} /><span>{label}</span></Link>)}
      </nav>
        <div className="sidebar-bottom"><button className="btn btn-quiet" style={{ width: '100%', marginTop: 8 }} onClick={onSignOut} disabled={signingOut} data-testid="button-sign-out"><X size={14} />{signingOut ? "Revoking…" : "Sign out"}</button>{signOutError && <p className="feature-error" role="alert">{signOutError}</p>}</div>
    </aside>
    <div className="main-area">
        <header className="mobile-brand"><div className="mobile-brand-top"><AgentBrand name={name} logoFileName={logoFileName} /><button className="btn btn-quiet" onClick={onSignOut} disabled={signingOut} data-testid="button-mobile-sign-out" aria-label={signingOut ? "Revoking session" : "Sign out"}><X size={15} /></button></div><div className="mobile-agent-identity"><AgentMark className="mobile-agent-mark" logoFileName={logoFileName} /><span>{name}<small>@{owner}</small></span></div></header>
        <nav className="mobile-subnav" aria-label="Page sections">
          {path === '/settings' && settingsSections.map(({ id, label }) => <button key={id} className="mobile-subnav-item" onClick={() => window.dispatchEvent(new CustomEvent('selfonom-settings-section', { detail: id }))}>{label}</button>)}
          {path === '/activity' && <span>All activity · Latest 50 events</span>}
          {path === '/strategies' && <span>Saved asset rules</span>}
          {path === '/automation' && <span>Scheduled strategy reports</span>}
        </nav>
       <main className="content">{signOutError && <p className="feature-error" role="alert">{signOutError}</p>}<Switch>
         <Route path="/" component={() => <ChatPage config={config} name={name} wallets={wallets.data} />} />
          <Route path="/portfolio" component={() => <PortfolioDashboard agentId={config.agentId} />} />
          <Route path="/uniswap" component={() => <LegacyPortfolioRedirect tab="Liquidity" />} />
          <Route path="/solana" component={() => <LegacyPortfolioRedirect tab="Liquidity" />} />
          <Route path="/bridge" component={() => <LegacyPortfolioRedirect tab="Transactions" />} />
          <Route path="/hyperliquid" component={() => <LegacyPortfolioRedirect tab="Perpetuals" />} />
        <Route path="/strategies" component={() => <GenericPage title="Strategies" description="Define asset-specific take-profit, cut-loss, and position-size rules." icon={Layers3}><StrategiesPanel agentId={config.agentId} /></GenericPage>} />
        <Route path="/automation" component={() => <GenericPage title="Automation" description="Schedule strategy checks and reports using verified account data." icon={Workflow}><AutomationsPanel agentId={config.agentId} /></GenericPage>} />
        <Route path="/activity" component={() => <GenericPage title="Activity" description="Review saved agent and dashboard events." icon={Activity}><ActivityPanel agentId={config.agentId} /></GenericPage>} />
        <Route path="/mcp" component={() => <GenericPage title="MCP integration" description="Issue scoped read-only tokens for the agent’s Streamable HTTP MCP endpoint." icon={Command}><McpPanel agentId={config.agentId} apiBaseUrl={config.apiBaseUrl} /></GenericPage>} />
        <Route path="/settings" component={() => <SettingsPage config={config} profile={profile.data} wallets={wallets.data} query={settings} />} />
        <Route component={NotFound} />
      </Switch></main>
    </div>
       <nav className="mobile-nav" aria-label="Agent dashboard navigation">{navItems.map(({ path: href, label, icon: Icon }) => <Link href={href} key={href} className={path === href ? 'active' : ''} data-testid={`mobile-nav-${href === '/' ? 'chat' : href.slice(1)}`}><Icon size={16} /><span>{label}</span></Link>)}</nav>
  </div>;
}

function LegacyPortfolioRedirect({ tab }: { tab: string }) {
  const [, setLocation] = useLocation();
  useEffect(() => { setLocation(`/portfolio?tab=${encodeURIComponent(tab)}`); }, [setLocation, tab]);
  return <CenteredState title="Opening portfolio" body={`Taking you to ${tab.toLowerCase()} data.`} loading />;
}

function GenericPage({ title, description, icon: Icon, children }: { title: string; description: string; icon: typeof Wallet; children: ReactNode }) {
  return <section className="page fade-up"><header className="page-title"><div><h1 data-testid={`heading-${title.toLowerCase().replaceAll(' ', '-')}`}>{title}</h1><p>{description}</p></div></header><div className="card generic-page-card"><div className="card-head"><div style={{ display: 'flex', alignItems: 'center', gap: 9 }}><Icon size={16} color="#6948c4" /><h2>{title}</h2></div></div>{children}</div></section>;
}

function SettingsPage({ config, profile, wallets, query }: {
  config: WorkspaceConfig;
  profile?: { id: string; name: string; slug: string; ownerLogin: string; repositoryUrl: string | null; websiteUrl: string | null };
  wallets?: { evmAddress: string | null; solanaAddress: string | null };
  query: { data?: AgentSettings; isLoading: boolean; isError: boolean; refetch: () => Promise<unknown> };
}) {
  const cache = useQueryClient();
  const [activeSection, setActiveSection] = useState('general');
  const [copied, setCopied] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [mode, setMode] = useState<'managed' | 'custom'>('managed');
  const [provider, setProvider] = useState<AgentIntelligenceUpdateProvider>('openai');
  const [model, setModel] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [baseUrl, setBaseUrlInput] = useState('');
  const [language, setLanguage] = useState('English');
  const [strategyMode, setStrategyMode] = useState<'balanced' | 'conservative' | 'active'>('balanced');
  const [riskTolerance, setRiskTolerance] = useState<'low' | 'medium' | 'high'>('medium');
  const [permissions, setPermissions] = useState<AgentSettings['permissions']>([]);
  const [rpcNetwork, setRpcNetwork] = useState<'ethereum' | 'base' | 'bnb-smart-chain' | 'robinhood-chain' | 'elysium' | 'solana'>('ethereum');
  const [rpcUrl, setRpcUrl] = useState('');
  const [rpcApiKey, setRpcApiKey] = useState('');
  const intelligenceUpdate = useUpdateAgentIntelligence();
  const intelligenceRemove = useRemoveAgentIntelligenceCredential();
  const intelligenceTest = useTestAgentIntelligence();
  const settingsUpdate = useUpdateAgentSettings();
  const rpcSave = useSaveAgentRpc();
  const rpcRemove = useRemoveAgentRpc();
  const rpcTest = useTestAgentRpc();
  const secretRotation = useRotateAgentWorkspaceSecrets();
  const current = useMemo(() => settingsSections.find((section) => section.id === activeSection) ?? settingsSections[0], [activeSection]);
  const title = current.label;
  useEffect(() => {
    if (!query.data) return;
    setMode(query.data.intelligence.mode);
    setProvider(query.data.intelligence.provider ?? 'openai');
    setModel(query.data.intelligence.mode === 'custom' ? query.data.intelligence.model : '');
    setLanguage(query.data.language);
    setStrategyMode(query.data.strategyMode);
    setRiskTolerance(query.data.riskTolerance);
    setPermissions(query.data.permissions);
  }, [query.data]);
  useEffect(() => {
    const selectSection = (event: Event) => {
      const section = (event as CustomEvent<string>).detail;
      if (settingsSections.some(item => item.id === section)) setActiveSection(section);
    };
    window.addEventListener('selfonom-settings-section', selectSection);
    return () => window.removeEventListener('selfonom-settings-section', selectSection);
  }, []);

  const refreshSettings = () => {
    void cache.invalidateQueries({ queryKey: getGetAgentSettingsQueryKey(config.agentId) });
    void query.refetch();
  };
  const savePreferences = (data: { language?: string; strategyMode?: 'balanced' | 'conservative' | 'active'; riskTolerance?: 'low' | 'medium' | 'high'; permissions?: AgentSettings['permissions'] }) => {
    setNotice(''); setError('');
    settingsUpdate.mutate({ agentId: config.agentId, data }, {
      onSuccess: () => { setNotice('Preferences saved.'); refreshSettings(); },
      onError: () => setError('Preferences could not be saved.'),
    });
  };
  const saveIntelligence = () => {
    setNotice(''); setError('');
    const data = mode === 'managed'
      ? { mode: 'managed' as const }
      : { mode: 'custom' as const, provider, model: model.trim(), ...(apiKey ? { apiKey } : {}), ...(provider === 'compatible' && baseUrl ? { baseUrl } : {}) };
    intelligenceUpdate.mutate({ agentId: config.agentId, data }, {
      onSuccess: () => { setApiKey(''); setNotice('Intelligence settings saved.'); refreshSettings(); },
      onError: () => setError('Intelligence settings could not be saved. Check the provider, model, and required credentials.'),
    });
  };
  const testIntelligence = () => {
    setNotice(''); setError('');
    const data = mode === 'managed'
      ? { mode: 'managed' as const }
      : { mode: 'custom' as const, provider, model: model.trim(), ...(apiKey ? { apiKey } : {}), ...(provider === 'compatible' && baseUrl ? { baseUrl } : {}) };
    intelligenceTest.mutate({ agentId: config.agentId, data }, {
      onSuccess: (result) => result.ok ? setNotice(`Connection verified (${result.latencyMs ?? '—'} ms).`) : setError(result.error ?? 'Provider test failed.'),
      onError: () => setError('The provider could not be tested.'),
    });
  };
  const saveRpc = () => {
    setNotice(''); setError('');
    rpcSave.mutate({ agentId: config.agentId, networkId: rpcNetwork, data: { url: rpcUrl, ...(rpcApiKey ? { apiKey: rpcApiKey } : {}) } }, {
      onSuccess: () => { setRpcApiKey(''); setNotice('RPC endpoint saved and verified.'); refreshSettings(); },
      onError: () => setError('RPC endpoint could not be saved. Verify the HTTPS URL, credentials, and network identity.'),
    });
  };
  const testRpc = () => {
    setNotice(''); setError('');
    rpcTest.mutate({ agentId: config.agentId, networkId: rpcNetwork, data: { url: rpcUrl, ...(rpcApiKey ? { apiKey: rpcApiKey } : {}) } }, {
      onSuccess: (result) => result.verified ? setNotice(`Network verified (${result.latencyMs ?? '—'} ms).`) : setError(result.error ?? 'RPC network could not be verified.'),
      onError: () => setError('RPC endpoint test failed.'),
    });
  };
  const savedRpc = query.data?.networks.find((network) => network.networkId === rpcNetwork);
  const togglePermission = (permission: AgentSettings['permissions'][number]) => {
    setPermissions((currentPermissions) => currentPermissions.includes(permission)
      ? currentPermissions.filter((item) => item !== permission)
      : [...currentPermissions, permission]);
  };
  return <section className="page fade-up"><header className="page-title"><div><h1 data-testid="heading-agent-settings">Agent settings</h1><p>Inspect this agent’s identity and dashboard security boundary.</p></div></header>
    <div className="settings-layout"><nav className="settings-menu" aria-label="Agent settings sections">{settingsSections.map(({ id, label, icon: Icon }) => <button key={id} className={`settings-menu-item ${activeSection === id ? 'active' : ''}`} onClick={() => setActiveSection(id)} data-testid={`button-settings-section-${id}`}><Icon size={14} />{label}</button>)}</nav>
       <div className="settings-main"><section className="card settings-card"><header className="settings-title"><div><h2 data-testid="text-settings-section-title">{title}</h2><p>{activeSection === 'general' ? 'Public identity details verified for this deployment.' : activeSection === 'networks' ? 'Manage the verified network endpoints used by this agent.' : activeSection === 'integrations' ? 'Manage connected dashboard integrations and access.' : 'Configuration details are shown only when provided by the agent API.'}</p></div><AgentMark className="identity-avatar-logo" logoFileName={config.logoFileName} /></header>
        {query.isLoading && <div className="skeleton-stack" data-testid="loading-agent-settings"><div className="skel skel-row" /><div className="skel skel-row" /></div>}
        {query.isError && <div className="error-box" data-testid="error-agent-settings">Settings could not be loaded. <button onClick={() => void query.refetch()} data-testid="button-retry-agent-settings">Try again</button></div>}
        {notice && <div className="settings-notice" role="status" data-testid="notice-agent-settings">{notice}</div>}
        {error && <div className="error-box" role="alert" data-testid="error-agent-settings-action">{error}</div>}
        {!query.isLoading && !query.isError && activeSection === 'general' ? <div>
          <div className="wallet-row"><div><b>Agent name</b><code data-testid="text-settings-agent-name">{profile?.name ?? '—'}</code></div></div>
          <div className="wallet-row"><div><b>Owner</b><code data-testid="text-settings-owner">@{profile?.ownerLogin ?? '—'}</code></div></div>
          <div className="wallet-row"><div><b>Agent identifier</b><code data-testid="text-settings-agent-id">{config.agentId}</code></div><button className="btn btn-outline" onClick={() => { void navigator.clipboard.writeText(config.agentId); setCopied('agent'); }} data-testid="button-copy-agent-id"><Copy size={13} />{copied === 'agent' ? 'Copied' : 'Copy'}</button></div>
          <div className="wallet-row"><div><b>Repository</b><code data-testid="text-settings-repository">{profile?.repositoryUrl ?? 'Not provided'}</code></div>{profile?.repositoryUrl && <a className="btn btn-outline" href={profile.repositoryUrl} target="_blank" rel="noreferrer" data-testid="link-agent-repository">Open <ExternalLink size={13} /></a>}</div>
          <div className="wallet-row"><div><b>Agent website</b><code data-testid="text-settings-website">{profile?.websiteUrl ?? 'Not provided'}</code></div>{profile?.websiteUrl && <a className="btn btn-outline" href={profile.websiteUrl} target="_blank" rel="noreferrer" data-testid="link-agent-website">Open <ExternalLink size={13} /></a>}</div>
          <p className="section-intro" style={{ marginTop: 15 }} data-testid="text-settings-safe-wallet-note"><ShieldCheck size={14} style={{ verticalAlign: 'middle', marginRight: 5, color: '#278267' }} />Wallet addresses are public identity only. This interface never reads or reveals private keys.</p>
          <div style={{ marginTop: 12 }}>{wallets?.evmAddress && <code className="mono" data-testid="text-settings-evm-address">{wallets.evmAddress}</code>}{wallets?.solanaAddress && <code className="mono" style={{ marginLeft: 10 }} data-testid="text-settings-solana-address">{wallets.solanaAddress}</code>}</div>
        </div> : !query.isLoading && !query.isError && activeSection === 'intelligence' ? <div className="settings-form">
          <label className="form-control">Intelligence<select value={mode} onChange={(event) => setMode(event.target.value as 'managed' | 'custom')} data-testid="select-intelligence-mode"><option value="managed">Selfonom Intelligence</option><option value="custom">Use my API key</option></select></label>
          {mode === 'custom' && <>
            <label className="form-control">Provider<select value={provider} onChange={(event) => setProvider(event.target.value as AgentIntelligenceUpdateProvider)} data-testid="select-llm-provider"><option value="anthropic">Anthropic</option><option value="openai">OpenAI</option><option value="gemini">Google Gemini</option><option value="compatible">OpenAI-compatible</option></select></label>
            <label className="form-control">Model<input value={model} onChange={(event) => setModel(event.target.value)} maxLength={120} data-testid="input-llm-model" /></label>
            {provider === 'compatible' && <label className="form-control">API base URL<input value={baseUrl} onChange={(event) => setBaseUrlInput(event.target.value)} placeholder="https://api.example.com/v1" data-testid="input-llm-base-url" /></label>}
            <label className="form-control">API key<input type="password" autoComplete="new-password" value={apiKey} onChange={(event) => setApiKey(event.target.value)} placeholder={query.data?.intelligence.credentialConfigured ? 'Saved key is hidden; leave blank to keep it' : 'Enter provider API key'} data-testid="input-llm-api-key" /></label>
          </>}
          <div className="settings-inline-note" data-testid="status-llm-credential">{mode === 'managed' ? 'Selfonom Intelligence needs no personal provider key. Usage is charged to Replit credits.' : `Credential status: ${query.data?.intelligence.credentialConfigured ? 'configured; value hidden' : 'not configured'}`}</div>
          <div className="settings-actions"><button className="btn btn-outline" onClick={testIntelligence} disabled={intelligenceTest.isPending} data-testid="button-test-intelligence">{intelligenceTest.isPending ? 'Testing…' : 'Test connection'}</button><button className="btn btn-primary" onClick={saveIntelligence} disabled={intelligenceUpdate.isPending} data-testid="button-save-intelligence">{intelligenceUpdate.isPending ? 'Saving…' : 'Save intelligence'}</button>{query.data?.intelligence.credentialConfigured && <button className="btn btn-danger" onClick={() => intelligenceRemove.mutate({ agentId: config.agentId }, { onSuccess: () => { setMode('managed'); setApiKey(''); setNotice('Saved credential removed.'); refreshSettings(); }, onError: () => setError('Saved credential could not be removed.') })} data-testid="button-remove-intelligence-key">Remove key</button>}</div>
        </div> : !query.isLoading && !query.isError && activeSection === 'permissions' ? <div className="settings-form">
          {([['swap_and_bridge', 'Swap and bridge'], ['liquidity_management', 'Liquidity management'], ['perpetual_trading', 'Perpetual trading'], ['automation', 'Automation']] as const).map(([permission, label]) => <label className="permission-row" key={permission}><input type="checkbox" checked={permissions.includes(permission)} onChange={() => togglePermission(permission)} data-testid={`toggle-permission-${permission}`} /><span><b>{label}</b><small>Stored preference only; no unverified execution capability is enabled.</small></span></label>)}
          <div className="settings-actions"><button className="btn btn-primary" onClick={() => savePreferences({ permissions })} disabled={settingsUpdate.isPending} data-testid="button-save-permissions">Save permissions</button></div>
        </div> : !query.isLoading && !query.isError && activeSection === 'networks' ? <div className="settings-form">
          <label className="form-control">Network<select value={rpcNetwork} onChange={(event) => setRpcNetwork(event.target.value as typeof rpcNetwork)} data-testid="select-rpc-network">{[['ethereum','Ethereum'],['base','Base'],['bnb-smart-chain','BNB Smart Chain'],['robinhood-chain','Robinhood Chain'],['elysium','Elysium'],['solana','Solana']].map(([value,label]) => <option key={value} value={value}>{label}</option>)}</select></label>
          <div className="settings-inline-note" data-testid="status-selected-rpc">Selected RPC: {savedRpc?.source === 'custom' ? `custom endpoint (${savedRpc.endpointLabel ?? 'host hidden'})` : savedRpc?.configured ? 'Selfonom default' : 'not configured'}{savedRpc?.verified ? ' · verified' : ''}</div>
          <label className="form-control">RPC HTTPS URL<input value={rpcUrl} onChange={(event) => setRpcUrl(event.target.value)} placeholder="https://..." data-testid="input-rpc-url" /></label>
          <label className="form-control">RPC API key<input type="password" autoComplete="new-password" value={rpcApiKey} onChange={(event) => setRpcApiKey(event.target.value)} placeholder="Optional; never returned after saving" data-testid="input-rpc-api-key" /></label>
          <div className="settings-actions"><button className="btn btn-outline" onClick={testRpc} disabled={!rpcUrl || rpcTest.isPending} data-testid="button-test-rpc">{rpcTest.isPending ? 'Testing…' : 'Test endpoint'}</button><button className="btn btn-primary" onClick={saveRpc} disabled={!rpcUrl || rpcSave.isPending} data-testid="button-save-rpc">{rpcSave.isPending ? 'Saving…' : 'Save verified RPC'}</button>{savedRpc?.source === 'custom' && <button className="btn btn-danger" onClick={() => rpcRemove.mutate({ agentId: config.agentId, networkId: rpcNetwork }, { onSuccess: () => { setNotice('Selfonom default restored.'); refreshSettings(); }, onError: () => setError('RPC override could not be removed.') })} data-testid="button-remove-rpc">Restore default</button>}</div>
          <p className="section-intro">Runtime health, worker status, queue depth and resource usage are unavailable through this dashboard API. Helius is Selfonom’s Solana default. Custom endpoints are checked against the selected chain and stored encrypted; saved URLs and keys are not displayed.</p>
         </div> : !query.isLoading && !query.isError && activeSection === 'integrations' ? <div className="settings-integrations"><McpPanel agentId={config.agentId} apiBaseUrl={config.apiBaseUrl} /></div> : !query.isLoading && !query.isError && activeSection === 'advanced' ? <div className="settings-form">
          <label className="form-control">Language<input value={language} maxLength={16} onChange={(event) => setLanguage(event.target.value)} data-testid="input-agent-language" /></label>
          <label className="form-control">Strategy mode<select value={strategyMode} onChange={(event) => setStrategyMode(event.target.value as typeof strategyMode)} data-testid="select-strategy-mode"><option value="balanced">Balanced</option><option value="conservative">Conservative</option><option value="active">Active</option></select></label>
          <label className="form-control">Risk tolerance<select value={riskTolerance} onChange={(event) => setRiskTolerance(event.target.value as typeof riskTolerance)} data-testid="select-risk-tolerance"><option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option></select></label>
          <div className="settings-actions"><button className="btn btn-primary" onClick={() => savePreferences({ language, strategyMode, riskTolerance })} disabled={settingsUpdate.isPending} data-testid="button-save-advanced">Save settings</button></div>
        </div> : !query.isLoading && !query.isError && activeSection === 'security' ? <div className="settings-form">
          <p className="section-intro">Owner access is limited to the GitHub account that created this agent. Wallet private keys and saved provider credentials are never shown here.</p>
          <p className="section-intro">Credential rotation re-encrypts this agent’s saved wallet, RPC, and provider credentials under the active server key. It requires the active and previous keys to be configured. No funds move.</p>
          <div className="settings-actions">
            <button className="btn btn-outline" onClick={() => window.location.reload()} data-testid="button-refresh-session">Refresh owner session</button>
            <button
              className="btn btn-outline"
              disabled={secretRotation.isPending}
              onClick={() => {
                setNotice('');
                setError('');
                secretRotation.mutate({ agentId: config.agentId }, {
                  onSuccess: (result) => setNotice(
                    result.rotatedCount > 0
                      ? `Rotated ${result.rotatedCount} encrypted credential${result.rotatedCount === 1 ? '' : 's'}.`
                      : 'All saved credentials already use the active key.',
                  ),
                  onError: () => setError('Credential rotation did not complete. Check key configuration and retry.'),
                });
              }}
              data-testid="button-rotate-encrypted-credentials"
            >
              {secretRotation.isPending ? 'Rotating…' : 'Rotate encrypted credentials'}
            </button>
          </div>
        </div> : null}
      </section><div className="card" style={{ padding: '15px 17px', display: 'flex', alignItems: 'center', gap: 10 }}><div className="identity-avatar"><ShieldCheck size={16} /></div><div><b style={{ fontSize: 11 }}>Verified identity, protected keys</b><p style={{ margin: '4px 0 0', color: '#9691a2', fontSize: 10 }}>Only safe public profile and wallet information is shown.</p></div></div></div>
    </div>
  </section>;
}

function Router() {
  const [location] = useLocation();
  return <ErrorBoundary resetKey={location}><WorkspaceApp /></ErrorBoundary>;
}
function getWorkspaceRouteBase() {
  const configuredBase = import.meta.env.BASE_URL;
  if (configuredBase.startsWith('/')) return configuredBase.replace(/\/+$/, '');

  const staticRoutes = new Set(['portfolio', 'uniswap', 'solana', 'bridge', 'hyperliquid', 'strategies', 'automation', 'activity', 'mcp', 'settings']);
  const segments = window.location.pathname.split('/').filter(Boolean);
  if (segments.at(-1) === 'index.html') segments.pop();
  if (segments.at(-1) && staticRoutes.has(segments.at(-1)!)) segments.pop();
  return segments.length ? `/${segments.join('/')}` : '';
}
function App() {
  return <QueryClientProvider client={queryClient}><TooltipProvider><WouterRouter base={getWorkspaceRouteBase()}><Router /></WouterRouter><Toaster /></TooltipProvider></QueryClientProvider>;
}
export default App;
