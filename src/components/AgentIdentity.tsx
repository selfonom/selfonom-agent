import { useEffect, useState } from "react";
import { SiEthereum, SiGithub, SiRobinhood, SiSolana } from "react-icons/si";
import type { IconType } from "react-icons";

type NetworkMarkDefinition = {
  Icon?: IconType;
  asset?: string;
  color: string;
  fallback: string;
};

const networkMarks: Record<string, NetworkMarkDefinition> = {
  "robinhood-chain": { Icon: SiRobinhood, color: "#00a86b", fallback: "R" },
  base: { asset: "network-logos/base.svg", color: "#0052ff", fallback: "B" },
  elysium: { asset: "network-logos/elysium-kinetiq.svg", color: "#2d7388", fallback: "E" },
  ethereum: { Icon: SiEthereum, color: "#627eea", fallback: "E" },
  "bnb-smart-chain": { asset: "network-logos/bnb.svg", color: "#f0b90b", fallback: "B" },
  solana: { Icon: SiSolana, color: "#9945ff", fallback: "S" },
};

export function workspaceAssetUrl(fileName: string): string {
  const baseUrl = new URL(import.meta.env.BASE_URL, window.location.href);
  return new URL(fileName, baseUrl).toString();
}

export function AgentMark({
  logoFileName,
  className,
}: {
  logoFileName?: string | null;
  className: string;
}) {
  const validFileName =
    typeof logoFileName === "string" && /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(logoFileName)
      ? logoFileName
      : null;
  const logoUrl = validFileName ? workspaceAssetUrl(validFileName) : null;
  const [failedSource, setFailedSource] = useState<string | null>(null);

  useEffect(() => setFailedSource(null), [logoUrl]);

  if (!logoUrl || failedSource === logoUrl) {
    return (
      <span className={`${className} github-logo-fallback`} role="img" aria-label="GitHub" data-testid="github-agent-logo-placeholder">
        <SiGithub aria-hidden="true" />
      </span>
    );
  }

  return (
    <img
      className={className}
      src={logoUrl}
      alt=""
      onError={() => setFailedSource(logoUrl)}
      data-testid="agent-uploaded-logo"
    />
  );
}

export function NetworkMark({ networkId }: { networkId: string }) {
  const mark = networkMarks[networkId] ?? { color: "#777288", fallback: "?" };
  const assetUrl = mark.asset?.startsWith("http")
    ? mark.asset
    : mark.asset
      ? workspaceAssetUrl(mark.asset)
      : null;
  const [assetFailed, setAssetFailed] = useState(false);

  useEffect(() => setAssetFailed(false), [assetUrl]);

  return (
    <span className="network-mark" aria-hidden="true" style={{ color: mark.color }}>
      {mark.Icon ? (
        <mark.Icon size={22} />
      ) : assetUrl && !assetFailed ? (
        <img src={assetUrl} alt="" onError={() => setAssetFailed(true)} />
      ) : (
        <span className="network-mark-fallback">{mark.fallback}</span>
      )}
    </span>
  );
}
