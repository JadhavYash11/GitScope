"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useParams, useSearchParams } from "next/navigation";
import {
  Search,
  Loader2,
  GitCommitHorizontal,
  Users,
  Network,
  Link2,
  Braces,
  Gauge,
  AlertTriangle,
  Info,
} from "lucide-react";
import { api } from "@/services/api";
import type { FileInfo } from "@/types/repository";
import { formatBytes, formatDate, formatNumber } from "@/lib/utils";

type IntelTab = "overview" | "history" | "contributors" | "dependencies" | "coupling" | "symbols" | "impact";

export default function FileIntelligencePage() {
  const params = useParams<{ id: string }>();
  const searchParams = useSearchParams();
  const repoId = Number(params.id);
  const initialFileQuery = searchParams.get("file");

  const [files, setFiles] = useState<FileInfo[]>([]);
  const [total, setTotal] = useState(0);
  const [search, setSearch] = useState("");
  const [symbolSearch, setSymbolSearch] = useState("");
  const [sortBy, setSortBy] = useState<"commits" | "path" | "size" | "churn">("commits");
  const [loading, setLoading] = useState(true);

  const [selectedFileId, setSelectedFileId] = useState<number | null>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [intel, setIntel] = useState<any | null>(null);
  const [intelLoading, setIntelLoading] = useState(false);
  const [tab, setTab] = useState<IntelTab>("overview");

  const jumpToPath = useCallback(
    async (targetPath: string) => {
      const localMatch = files.find((f) => f.path === targetPath);
      if (localMatch) {
        setSelectedFileId(localMatch.id);
        return;
      }
      try {
        const res = await api.listFiles(repoId, { page: 1, pageSize: 20, search: targetPath });
        const exact = res.items.find((f) => f.path === targetPath) || res.items[0];
        if (exact) setSelectedFileId(exact.id);
      } catch {
        // ignore missing historical/deleted target
      }
    },
    [files, repoId]
  );

  const loadFiles = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.listFiles(repoId, {
        page: 1,
        pageSize: 150,
        search: search.trim() || undefined,
        sortBy,
      });
      setFiles(res.items);
      setTotal(res.total);
      if (selectedFileId === null) {
        if (initialFileQuery) {
          const hit = res.items.find((f) => f.path === initialFileQuery);
          if (hit) {
            setSelectedFileId(hit.id);
            return;
          }
          const qRes = await api.listFiles(repoId, { page: 1, pageSize: 10, search: initialFileQuery });
          const exact = qRes.items.find((f) => f.path === initialFileQuery) || qRes.items[0];
          if (exact) {
            setSelectedFileId(exact.id);
            return;
          }
        }
        if (res.items.length > 0) {
          setSelectedFileId(res.items[0].id);
        }
      }
    } finally {
      setLoading(false);
    }
  }, [repoId, search, sortBy, selectedFileId, initialFileQuery]);

  useEffect(() => {
    if (Number.isFinite(repoId)) loadFiles();
  }, [repoId, search, sortBy]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!Number.isFinite(repoId) || selectedFileId === null) return;
    setIntelLoading(true);
    api
      .getFileIntelligence(repoId, selectedFileId)
      .then((d) => setIntel(d))
      .catch(() => setIntel(null))
      .finally(() => setIntelLoading(false));
  }, [repoId, selectedFileId]);

  const tabs: Array<{ id: IntelTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: "overview", label: "Overview", icon: Gauge },
    { id: "history", label: "History", icon: GitCommitHorizontal },
    { id: "contributors", label: "Contributors", icon: Users },
    { id: "dependencies", label: "Dependencies", icon: Network },
    { id: "coupling", label: "Co-Changes", icon: Link2 },
    { id: "symbols", label: "Symbols", icon: Braces },
    { id: "impact", label: "Impact", icon: AlertTriangle },
  ];

  return (
    <div className="mx-auto max-w-7xl space-y-6 pb-10">
      <header className="border-b border-border pb-6">
        <p className="text-xs uppercase tracking-[0.18em] text-muted">Unified Explorer</p>
        <h1 className="editorial-h2 mt-2 text-foreground">File intelligence</h1>
        <p className="mt-1 text-sm text-muted">
          History, contributors, confirmed static dependencies, statistical co-changes, symbols and
          potential change impact for any file.
        </p>
      </header>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* File List */}
        <aside className="card flex flex-col overflow-hidden lg:col-span-4">
          <div className="space-y-3 border-b border-border p-4">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-muted" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search tracked files…"
                className="h-9 w-full rounded-full border border-border bg-background pl-9 pr-4 text-xs outline-none focus:border-accent"
              />
            </div>
            <div className="flex items-center justify-between text-xs text-muted">
              <span>{total} tracked files</span>
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
                className="rounded-full border border-border bg-background px-3 py-1 text-[11px] outline-none"
              >
                <option value="commits">Most commits</option>
                <option value="churn">Most churn</option>
                <option value="size">Largest size</option>
                <option value="path">Path A–Z</option>
              </select>
            </div>
          </div>

          <div className="max-h-[660px] divide-y divide-border/60 overflow-y-auto">
            {loading && files.length === 0 ? (
              <div className="flex items-center justify-center gap-2 py-12 text-xs text-muted">
                <Loader2 className="h-4 w-4 animate-spin" /> Loading files…
              </div>
            ) : (
              files.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setSelectedFileId(f.id)}
                  className={`flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition hover:bg-surface-muted/60 ${
                    selectedFileId === f.id ? "bg-surface-muted font-medium" : ""
                  }`}
                >
                  <div className="min-w-0">
                    <p className="truncate font-mono text-xs text-foreground" title={f.path}>
                      {f.path}
                    </p>
                    <p className="mt-0.5 text-[11px] text-muted">
                      {f.language} · {formatBytes(f.size_bytes)}
                    </p>
                  </div>
                  <span className="shrink-0 font-mono text-[11px] text-muted">
                    {f.commit_count}c
                  </span>
                </button>
              ))
            )}
          </div>
        </aside>

        {/* File Detail */}
        <section className="space-y-5 lg:col-span-8">
          {intelLoading ? (
            <div className="card flex h-72 items-center justify-center gap-2 text-sm text-muted">
              <Loader2 className="h-4 w-4 animate-spin" /> Loading intelligence…
            </div>
          ) : intel ? (
            <>
              <div className="card p-6">
                <h2 className="truncate font-serif text-[28px] font-normal text-foreground">
                  {intel.file.name}
                </h2>
                <p className="mt-1 truncate font-mono text-xs text-muted">{intel.file.path}</p>
                <p className="mt-2 text-xs text-muted">
                  {intel.file.language} · {formatBytes(intel.file.size_bytes)} ·{" "}
                  {intel.file.commit_count} commits ·{" "}
                  <span className="text-emerald-600 dark:text-emerald-400">
                    +{formatNumber(intel.file.total_additions)}
                  </span>{" "}
                  <span className="text-rose-600 dark:text-rose-400">
                    -{formatNumber(intel.file.total_deletions)}
                  </span>
                </p>

                <div className="mt-5 flex flex-wrap gap-1.5 border-t border-border pt-4">
                  {tabs.map((t) => {
                    const Icon = t.icon;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setTab(t.id)}
                        className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium transition ${
                          tab === t.id
                            ? "bg-cta-bg text-cta-fg"
                            : "text-muted hover:bg-surface-muted hover:text-foreground"
                        }`}
                      >
                        <Icon className="h-3.5 w-3.5" />
                        {t.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {tab === "overview" && (
                <div className="card grid grid-cols-2 gap-8 p-7 sm:grid-cols-3">
                  <div>
                    <p className="text-xs uppercase tracking-[0.14em] text-muted">Lines of code</p>
                    <p className="mt-2 font-serif text-4xl font-normal">{intel.complexity.lines_of_code}</p>
                  </div>
                  <div>
                    <p className="text-xs uppercase tracking-[0.14em] text-muted">Complexity</p>
                    <p className="mt-2 font-serif text-4xl font-normal">
                      {intel.complexity.supported ? intel.complexity.cyclomatic_complexity : "N/A"}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs uppercase tracking-[0.14em] text-muted">Symbols</p>
                    <p className="mt-2 font-serif text-4xl font-normal">
                      {intel.complexity.function_count + intel.complexity.class_count}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs uppercase tracking-[0.14em] text-muted">Imports</p>
                    <p className="mt-2 font-serif text-4xl font-normal text-accent">
                      {intel.static_dependencies.imports.length}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs uppercase tracking-[0.14em] text-muted">Imported by</p>
                    <p className="mt-2 font-serif text-4xl font-normal">
                      {intel.static_dependencies.imported_by.length}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs uppercase tracking-[0.14em] text-muted">Co-changes</p>
                    <p className="mt-2 font-serif text-4xl font-normal">
                      {intel.change_coupling.items.length}
                    </p>
                  </div>
                </div>
              )}

              {tab === "history" && (
                <div className="card p-6">
                  <h3 className="editorial-h3">File history</h3>
                  <div className="mt-4 divide-y divide-border/70">
                    {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
                    {intel.history.map((h: any, idx: number) => (
                      <div key={`${h.commit_id}-${h.sha}-${h.change_type}-${idx}`} className="py-3.5 first:pt-0 last:pb-0 text-sm">
                        <div className="flex items-center justify-between gap-3">
                          <p className="truncate font-medium">{h.subject}</p>
                          <span className="shrink-0 font-mono text-xs text-accent">{h.short_sha}</span>
                        </div>
                        <p className="mt-1 text-xs text-muted">
                          {h.author_name} · {formatDate(h.committed_at)} ·{" "}
                          <span className="font-mono">
                            +{h.additions} / -{h.deletions}
                          </span>
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {tab === "contributors" && (
                <div className="card p-6">
                  <h3 className="editorial-h3">Contributors</h3>
                  <div className="mt-4 divide-y divide-border/70">
                    {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
                    {intel.contributors.map((c: any) => (
                      <div key={c.email} className="flex items-center justify-between py-3.5 text-sm">
                        <div>
                          <p className="font-medium">{c.name}</p>
                          <p className="font-mono text-xs text-muted">{c.email}</p>
                        </div>
                        <p className="font-mono text-xs text-muted">
                          <strong className="text-foreground">{c.commits}</strong> commits
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {tab === "dependencies" && (
                <div className="space-y-4">
                  <div className="flex items-center gap-2 rounded-xl border border-border bg-surface-muted/40 px-4 py-2.5 text-xs text-muted">
                    <Info className="h-3.5 w-3.5 shrink-0 text-accent" />
                    Confirmed static imports directly parsed from source code.
                  </div>
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    <div className="card p-5">
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-muted">
                        Imports ({intel.static_dependencies.imports.length})
                      </h3>
                      <div className="mt-3 space-y-2 text-xs">
                        {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
                        {intel.static_dependencies.imports.map((d: any) => (
                          <button
                            key={d.target_path}
                            type="button"
                            onClick={() => jumpToPath(d.target_path)}
                            className="block w-full truncate rounded-lg border border-border/60 bg-background/60 px-3 py-2 text-left font-mono transition hover:border-accent hover:text-accent"
                            title="Open file intelligence"
                          >
                            {d.target_path}
                          </button>
                        ))}
                        {intel.static_dependencies.imports.length === 0 && (
                          <p className="text-muted">No internal imports detected.</p>
                        )}
                      </div>
                    </div>
                    <div className="card p-5">
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-muted">
                        Imported by ({intel.static_dependencies.imported_by.length})
                      </h3>
                      <div className="mt-3 space-y-2 text-xs">
                        {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
                        {intel.static_dependencies.imported_by.map((d: any) => (
                          <button
                            key={d.source_path}
                            type="button"
                            onClick={() => jumpToPath(d.source_path)}
                            className="block w-full truncate rounded-lg border border-border/60 bg-background/60 px-3 py-2 text-left font-mono transition hover:border-accent hover:text-accent"
                            title="Open file intelligence"
                          >
                            {d.source_path}
                          </button>
                        ))}
                        {intel.static_dependencies.imported_by.length === 0 && (
                          <p className="text-muted">No tracked files import this file.</p>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {tab === "coupling" && (
                <div className="card p-6 space-y-4">
                  <div className="flex items-center gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-700 dark:text-amber-300">
                    <Info className="h-3.5 w-3.5 shrink-0" />
                    Statistical historical co-change coupling — does NOT prove one file imports the other.
                  </div>
                  <div className="divide-y divide-border/60 text-xs">
                    {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
                    {intel.change_coupling.items.map((c: any) => (
                      <button
                        key={c.path}
                        type="button"
                        onClick={() => jumpToPath(c.path)}
                        className="flex w-full items-center justify-between py-3 text-left transition hover:text-accent"
                      >
                        <span className="truncate font-mono">{c.path}</span>
                        <span className="shrink-0 font-mono text-muted">
                          {c.shared_commits} shared · {Math.round(c.coupling_ratio * 100)}%
                        </span>
                      </button>
                    ))}
                    {intel.change_coupling.items.length === 0 && (
                      <p className="py-6 text-center text-muted">
                        No recurring co-change pairs detected for this file.
                      </p>
                    )}
                  </div>
                </div>
              )}

              {tab === "symbols" && (
                <div className="card p-6 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <h3 className="editorial-h3">Functions &amp; classes</h3>
                    <input
                      type="text"
                      value={symbolSearch}
                      onChange={(e) => setSymbolSearch(e.target.value)}
                      placeholder="Filter symbols…"
                      className="h-8 w-48 rounded-full border border-border bg-background px-3.5 text-xs outline-none focus:border-accent"
                    />
                  </div>
                  <div className="divide-y divide-border/60 text-xs">
                    {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
                    {intel.entities
                      .filter((e: { qualified_name: string }) =>
                        e.qualified_name.toLowerCase().includes(symbolSearch.trim().toLowerCase())
                      )
                      .map((e: any) => (
                        <div key={e.id} className="flex items-center justify-between py-3">
                          <div className="flex items-center gap-2.5">
                            <span className="rounded-full bg-surface-muted px-2 py-0.5 font-mono text-[10px] uppercase text-muted">
                              {e.entity_type}
                            </span>
                            <span className="font-mono font-medium">{e.qualified_name}</span>
                          </div>
                          <span className="font-mono text-muted">
                            L{e.start_line}–{e.end_line} · CC {e.complexity}
                          </span>
                        </div>
                      ))}
                    {intel.entities.length === 0 && (
                      <p className="py-6 text-center text-muted">
                        {intel.complexity.supported
                          ? "No top-level symbols detected."
                          : `Static parsing unavailable for ${intel.file.language}.`}
                      </p>
                    )}
                  </div>
                </div>
              )}

              {tab === "impact" && (
                <div className="space-y-4">
                  <p className="text-xs text-muted">{intel.impact.disclaimer}</p>
                  {[
                    { title: "Direct structural dependencies (confirmed)", items: intel.impact.categories.direct_structural_dependencies },
                    { title: "Reverse structural dependencies (confirmed)", items: intel.impact.categories.reverse_structural_dependencies },
                    { title: "Historical co-change relationships (statistical)", items: intel.impact.categories.historical_co_changes },
                    { title: "Same-module / directory peers", items: intel.impact.categories.same_module_relationships },
                  ].map((group) => (
                    <div key={group.title} className="card p-5">
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-muted">
                        {group.title} ({group.items.length})
                      </h3>
                      <div className="mt-3 divide-y divide-border/60 text-xs">
                        {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
                        {group.items.map((item: any) => (
                          <div key={item.path} className="py-2.5">
                            <p className="font-mono font-medium text-foreground">{item.path}</p>
                            <p className="mt-0.5 text-muted">{item.reason}</p>
                          </div>
                        ))}
                        {group.items.length === 0 && <p className="py-2 text-muted">None identified.</p>}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
          ) : (
            <div className="card flex h-72 items-center justify-center text-sm text-muted">
              Select a file to inspect its intelligence.
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
