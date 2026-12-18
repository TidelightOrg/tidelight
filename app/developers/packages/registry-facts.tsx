"use client";

import { useEffect, useState } from "react";
import { createRegistrySnapshotClient } from "./registry-snapshot-client";
import { CopyCodeButton } from "./copyable-code";
import styles from "./package-directory.module.css";

import { PackageLanguageMark } from "./package-language-mark";
import { localizeAfterHydration, useLanguage } from "@/app/ui/language-provider";

type PackageId = "sdk" | "mcp" | "react" | "cli" | "python";
export type RegistryPackage = {
  id: PackageId;
  registry: "npm" | "pypi";
  name: string;
  url: string;
  install: string;
  version: string | null;
  summary: string | null;
  integrity: string | null;
  tarball: string | null;
  files: Array<{ filename?: string; sha256?: string; size?: number }>;
  status: "published" | "unavailable";
};

const registryClient = createRegistrySnapshotClient((input, options) => fetch(input, options));
const fallback: Record<PackageId, RegistryPackage> = {
  sdk: { id: "sdk", registry: "npm", name: "@tidelight/sdk", url: "https://www.npmjs.com/package/@tidelight/sdk", install: "npm install @tidelight/sdk@0.1.3", version: "0.1.3", summary: "Official Tidelight TypeScript SDK", integrity: null, tarball: null, files: [], status: "unavailable" },
  mcp: { id: "mcp", registry: "npm", name: "@tidelight/mcp", url: "https://www.npmjs.com/package/@tidelight/mcp", install: "npm install @tidelight/mcp@0.1.3", version: "0.1.3", summary: "Official Tidelight MCP stdio bridge", integrity: null, tarball: null, files: [], status: "unavailable" },
  react: { id: "react", registry: "npm", name: "@tidelight/react", url: "https://www.npmjs.com/package/@tidelight/react", install: "npm install @tidelight/react@0.1.3", version: "0.1.3", summary: "Official Tidelight React package", integrity: null, tarball: null, files: [], status: "unavailable" },
  cli: { id: "cli", registry: "npm", name: "@tidelight/cli", url: "https://www.npmjs.com/package/@tidelight/cli", install: "npm install @tidelight/cli@0.1.3", version: "0.1.3", summary: "Official Tidelight command line interface", integrity: null, tarball: null, files: [], status: "unavailable" },
  python: { id: "python", registry: "pypi", name: "tidelight", url: "https://pypi.org/project/tidelight/", install: "python -m pip install tidelight==0.1.3", version: "0.1.3", summary: "Official Tidelight Intelligence Cloud Python client", integrity: null, tarball: null, files: [], status: "unavailable" },
};

export function useRegistryPackage(packageId: PackageId) {
  const [current, setCurrent] = useState<{ id: PackageId; snapshot: ReturnType<typeof registryClient.get> } | null>(null);
  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const refreshView = () => {
      if (!active) return;
      if (timer) clearTimeout(timer);
      const snapshot = registryClient.get(packageId);
      setCurrent({ id: packageId, snapshot });
      if (snapshot.expiresAt !== null) timer = setTimeout(refreshView, Math.max(1, snapshot.expiresAt - Date.now()));
    };
    const unsubscribe = registryClient.subscribe(refreshView);
    void registryClient.load().then(refreshView);
    return () => { active = false; unsubscribe(); if (timer) clearTimeout(timer); };
  }, [packageId]);
  const snapshot = current?.id === packageId ? current.snapshot : null;
  const release = snapshot?.release;
  const isCurrent = snapshot?.state === "current";
  const entry: RegistryPackage = release ? { ...release,
    install: isCurrent ? (release.registry === "npm" ? `npm install ${release.name}@${release.version}` : `python -m pip install ${release.name}==${release.version}`) : "",
    status: isCurrent ? "published" : "unavailable",
    ...(isCurrent ? {} : { tarball: null, integrity: null, files: [] }),
  } : { ...fallback[packageId], install: "", version: null };
  return { entry, checking: snapshot === null, stale: snapshot?.state === "stale" };
}

function InstallCommand({ entry, className }: { entry: RegistryPackage; className: string }) {
  const { translate } = useLanguage();
  if (!entry.install) return <span className={className}>{translate("Current version not confirmed by the Tidelight registry check. Open the registry page for install instructions.")}</span>;
  return <div className={styles.install}>
    <code className={className} tabIndex={0}>{entry.install}</code>
    <CopyCodeButton key={entry.install} code={entry.install} packageName={entry.name} />
  </div>;
}

export function RegistryFacts({ packageId, compact = false }: { packageId: PackageId; compact?: boolean }) {
  const { entry, checking, stale } = useRegistryPackage(packageId);
  const { translate } = useLanguage();
  const registryName = entry.registry === "npm" ? "npm" : "PyPI";
  return <section className={`tic-registry-facts${compact ? " is-compact" : ""}`} aria-label={`${entry.name} registry release details`}>
    <div className="tic-registry-facts-head"><span className="tic-registry-live-dot" aria-hidden="true"/><strong>{translate(entry.status === "published" ? `Published on ${registryName}` : checking ? `Checking ${registryName} registry…` : stale ? `Stale registry result · ${registryName}` : "Registry check unavailable")}</strong><span className="tic-registry-version">{entry.version ? `v${entry.version}` : checking ? translate("Checking…") : translate("Version unavailable")}</span></div>
    {!compact && <p>{entry.summary ?? `Official ${entry.name} distribution.`}</p>}
    <div className="tic-registry-install-row"><span>{translate("Install")}</span><InstallCommand entry={entry} className="tic-registry-install" /></div>
    <div className="tic-registry-actions"><a href={entry.url} target="_blank" rel="noreferrer">{translate("Open registry page")} <span aria-hidden="true">↗</span></a>{entry.tarball && <a href={entry.tarball}>{translate("Download archive")} <span aria-hidden="true">↓</span></a>}{entry.integrity && <span title={entry.integrity}>{translate("npm SHA-512 integrity verified by registry")}</span>}{entry.files.find(file => file.sha256) && <span title={entry.files.find(file => file.sha256)?.sha256}>{translate("PyPI SHA-256 published")}</span>}</div>
  </section>;
}

export function PackageRegistryCard({ packageId, name, summary, href, ecosystem, index }: {
  packageId: PackageId; name: string; summary: string; href: string; glyph?: string; ecosystem: string; index: number;
}) {
  const { entry, checking, stale } = useRegistryPackage(packageId);
  const { translate } = useLanguage();
  const registryName = entry.registry === "npm" ? "npm" : "PyPI";
  return <article {...localizeAfterHydration} className={`tic-package-card ${entry.status === "published" && entry.version ? "is-published" : "is-unavailable"}`}>
    <div className="tic-package-card-top"><PackageLanguageMark packageId={packageId} /><span className="tic-package-number">0{index + 1} / {ecosystem}</span></div>
    <h3><code>{name}</code></h3><p>{translate(summary)}</p>
    <div className="tic-package-card-status" aria-busy={checking}>
      <span className="tic-package-status-mark" aria-hidden="true">{entry.status === "published" && entry.version ? "✓" : "·"}</span>
      <a className={styles.source} href={entry.url}>
        {translate(entry.status === "published" && entry.version ? `Published · ${registryName}` : checking ? `Checking ${registryName}…` : stale ? `Stale registry result · ${registryName}` : "Registry unavailable")}
      </a>
      <code>{entry.version ? `v${entry.version}` : checking ? translate("Checking…") : translate("Version unavailable")}</code>
    </div>
    <InstallCommand entry={entry} className="tic-package-card-install" />
    {packageId === "mcp" && <a className="tic-package-ghcr-link" href="https://github.com/orgs/TidelightOrg/packages/container/package/tidelight-mcp">Container · ghcr.io/tidelightorg/tidelight-mcp:0.1.3 ↗</a>}
    <a className="tic-package-card-link" href={href.startsWith("http") ? href : `https://package.tidelight.app${href}`}>{translate("Package details")} <span aria-hidden="true">→</span></a>
  </article>;
}
