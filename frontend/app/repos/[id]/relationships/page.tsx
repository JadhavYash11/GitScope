"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import {
  Network,
  Link2,
  Layers,
  Users,
  Flame,
  UserCheck,
  FolderTree,
  Loader2,
  Search,
  SlidersHorizontal,
  Info,
  Maximize2,
  Minimize2,
  X,
  ArrowRight,
  EyeOff,
  Eye,
} from "lucide-react";
import { api } from "@/services/api";
import type { GraphResponse } from "@/types/repository";
import { RelationshipGraph, type GraphLayoutMode } from "@/components/graphs/RelationshipGraph";
import { DirectoryActivityView } from "@/components/graphs/DirectoryActivityView";
import { formatNumber } from "@/lib/utils";

type RelTab =
  | "static-dependencies"
  | "change-coupling"
  | "module-dependencies"
  | "contributor-network"
  | "directories"
  | "hotspots"
  | "ownership";

const TAB_META: Record<
  RelTab,
  {
    label: string;
    title: string;
    description: string;
    defaultLayout: GraphLayoutMode;
    nodeMeaning?: string;
    edgeMeaning?: string;
    sizeMeaning?: string;
    color: string;
    directed?: boolean;
  }
> = {
  "static-dependencies": {
    label: "Static Dependencies",
    title: "Static dependency graph",
    description: "Confirmed imports directly parsed from source files. Arrows show dependency direction.",
    defaultLayout: "breadthfirst",
    nodeMeaning: "Source files",
    edgeMeaning: "Solid arrow = A imports B (confirmed)",
    sizeMeaning: "Number of imports / dependents",
    color: "#2563eb",
    directed: true,
  },
  "change-coupling": {
    label: "Change Coupling",
    title: "Historical change coupling",
    description: "Files modified together in past commits. Statistical correlation — not static imports.",
    defaultLayout: "cose",
    nodeMeaning: "Tracked files",
    edgeMeaning: "Dashed line = co-changed in ≥2 commits",
    sizeMeaning: "Coupled partners count",
    color: "#d97706",
    directed: false,
  },
  "module-dependencies": {
    label: "Module Graph",
    title: "Module dependency graph",
    description: "Directory-level aggregation of confirmed static imports across the repository.",
    defaultLayout: "breadthfirst",
    nodeMeaning: "Directories / packages",
    edgeMeaning: "Solid arrow = cross-module import",
    sizeMeaning: "Module coupling degree",
    color: "#0f766e",
    directed: true,
  },
  "contributor-network": {
    label: "Contributor Network",
    title: "Contributor collaboration network",
    description: "Authors connected when they edited the same files across Git history.",
    defaultLayout: "cose",
    nodeMeaning: "Contributors",
    edgeMeaning: "Dashed line = shared edited files",
    sizeMeaning: "Collaboration breadth",
    color: "#475569",
    directed: false,
  },
  directories: {
    label: "Directory Activity",
    title: "Directory activity",
    description: "Compare repository activity across treemap, horizontal bar chart and expandable tree.",
    defaultLayout: "breadthfirst",
    color: "#2563eb",
  },
  hotspots: {
    label: "Hotspots",
    title: "Maintenance hotspots",
    description: "Files ranked by commit frequency multiplied by cyclomatic complexity.",
    defaultLayout: "breadthfirst",
    color: "#2563eb",
  },
  ownership: {
    label: "Code Ownership",
    title: "Code ownership",
    description: "Primary author share per tracked file derived from Git commit history.",
    defaultLayout: "breadthfirst",
    color: "#2563eb",
  },
};

export default function RelationshipsPage() {
  const params = useParams<{ id: string }>();
  const repoId = Number(params.id);
  const workspaceRef = useRef<HTMLDivElement | null>(null);

  const [tab, setTab] = useState<RelTab>("static-dependencies");
  const [graph, setGraph] = useState<GraphResponse | null>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [analytics, setAnalytics] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [layoutMode, setLayoutMode] = useState<GraphLayoutMode>("breadthfirst");
  const [searchQuery, setSearchQuery] = useState("");
  const [directoryFilter, setDirectoryFilter] = useState("");
  const [limit, setLimit] = useState(80);
  const [isolateNeighbors, setIsolateNeighbors] = useState(false);

  // Panels default collapsed so the graph canvas commands ~85–90% of viewport width
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const [selectedItem, setSelectedItem] = useState<{
    kind: "node" | "edge";
    id: string;
    data: Record<string, unknown>;
    inDegree?: number;
    outDegree?: number;
    neighbors?: string[];
    source?: string;
    target?: string;
  } | null>(null);

  const isGraphTab =
    tab === "static-dependencies" ||
    tab === "change-coupling" ||
    tab === "module-dependencies" ||
    tab === "contributor-network";

  // Switch to the best layout for each visualization automatically
  const handleSelectTab = (next: RelTab) => {
    setTab(next);
    setLayoutMode(TAB_META[next].defaultLayout);
    setDirectoryFilter("");
    setSearchQuery("");
    setSelectedItem(null);
    setDetailsOpen(false);
    setIsolateNeighbors(false);
  };

  useEffect(() => {
    if (!Number.isFinite(repoId)) return;
    setLoading(true);
    if (isGraphTab) {
      api
        .getGraph(repoId, tab, limit)
        .then((g) => setGraph(g))
        .finally(() => setLoading(false));
    } else {
      api
        .getAnalytics(repoId)
        .then((a) => setAnalytics(a))
        .finally(() => setLoading(false));
    }
  }, [repoId, tab, limit, isGraphTab]);

  // Unique top-level directories for filtering
  const directoryOptions = useMemo(() => {
    if (!graph) return [];
    const set = new Set<string>();
    for (const n of graph.nodes) {
      const d = String(n.data?.directory || "");
      if (d && d !== "(root)") set.add(d.split("/", 1)[0]);
    }
    return Array.from(set).sort();
  }, [graph]);

  const toggleFullscreen = () => {
    const el = workspaceRef.current;
    if (!el) return;
    if (!document.fullscreenElement) {
      el.requestFullscreen?.().then(() => setIsFullscreen(true)).catch(() => setIsFullscreen(true));
    } else {
      document.exitFullscreen?.().then(() => setIsFullscreen(false)).catch(() => setIsFullscreen(false));
    }
  };

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  const navTabs: Array<{ id: RelTab; icon: React.ComponentType<{ className?: string }> }> = [
    { id: "static-dependencies", icon: Network },
    { id: "change-coupling", icon: Link2 },
    { id: "module-dependencies", icon: Layers },
    { id: "contributor-network", icon: Users },
    { id: "directories", icon: FolderTree },
    { id: "hotspots", icon: Flame },
    { id: "ownership", icon: UserCheck },
  ];

  const meta = TAB_META[tab];
  const truncatedNote =
    isGraphTab && graph && graph.edges.length >= limit
      ? `Limited to ${limit} edges — adjust in Filters`
      : null;

  return (
    <div
      ref={workspaceRef}
      className={`space-y-4 ${isFullscreen ? "h-screen w-screen overflow-auto bg-background p-4" : "pb-8"}`}
    >
      {/* Clean Single-Row Top Header */}
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-border pb-4">
        <div className="min-w-0">
          <h1 className="font-serif text-[32px] font-normal leading-tight tracking-[-0.015em] text-foreground md:text-[38px]">
            {meta.title}
          </h1>
          <p className="mt-0.5 text-sm text-muted">{meta.description}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isGraphTab && (
            <>
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-muted" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search nodes…"
                  className="h-9 w-48 rounded-full border border-border bg-surface pl-8 pr-3 text-xs outline-none focus:border-accent"
                />
              </div>

              <select
                value={layoutMode}
                onChange={(e) => setLayoutMode(e.target.value as GraphLayoutMode)}
                className="h-9 rounded-full border border-border bg-surface px-3.5 text-xs font-medium outline-none focus:border-accent"
                aria-label="Graph layout"
              >
                <option value="breadthfirst">Layout: Hierarchical</option>
                <option value="cose">Layout: Force-directed</option>
                <option value="grid">Layout: Grid</option>
                <option value="circle">Layout: Circular</option>
              </select>
            </>
          )}

          <button
            type="button"
            onClick={() => setFiltersOpen((v) => !v)}
            className={`inline-flex h-9 items-center gap-1.5 rounded-full border px-4 text-xs font-medium transition ${
              filtersOpen ? "border-accent bg-accent/15 text-accent" : "border-border bg-surface hover:bg-surface-muted"
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            Filters
          </button>

          {isGraphTab && (
            <>
              <button
                type="button"
                onClick={() => setDetailsOpen((v) => !v)}
                className={`inline-flex h-9 items-center gap-1.5 rounded-full border px-4 text-xs font-medium transition ${
                  detailsOpen ? "border-accent bg-accent/15 text-accent" : "border-border bg-surface hover:bg-surface-muted"
                }`}
              >
                <Info className="h-3.5 w-3.5" />
                Details
              </button>

              <button
                type="button"
                onClick={toggleFullscreen}
                className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-border bg-surface text-muted transition hover:bg-surface-muted hover:text-foreground"
                title={isFullscreen ? "Exit fullscreen" : "Fullscreen"}
                aria-label={isFullscreen ? "Exit fullscreen" : "Fullscreen"}
              >
                {isFullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
              </button>
            </>
          )}
        </div>
      </header>

      {/* Lightweight View Switcher Pills */}
      <nav className="flex flex-wrap gap-1.5" aria-label="Relationship views">
        {navTabs.map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => handleSelectTab(t.id)}
              className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium transition ${
                active
                  ? "bg-cta-bg text-cta-fg"
                  : "border border-border bg-surface text-muted hover:bg-surface-muted hover:text-foreground"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {TAB_META[t.id].label}
            </button>
          );
        })}
      </nav>

      {/* Spacious Central Workspace (~85–90% width when panels collapsed) */}
      <div className="relative flex flex-col gap-4 lg:flex-row">
        {/* LEFT PANEL — Collapsible Filters & Settings */}
        {filtersOpen && (
          <aside className="card h-fit w-full shrink-0 space-y-5 p-5 lg:w-64">
            <div className="flex items-center justify-between">
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted">
                Filters &amp; Settings
              </p>
              <button
                type="button"
                onClick={() => setFiltersOpen(false)}
                className="rounded-full p-1 text-muted hover:bg-surface-muted hover:text-foreground"
                aria-label="Close filters"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            {isGraphTab && (
              <>
                <div>
                  <label className="block text-xs text-muted">Max edges loaded</label>
                  <select
                    value={limit}
                    onChange={(e) => setLimit(Number(e.target.value))}
                    className="mt-1.5 w-full rounded-xl border border-border bg-background px-3 py-2 text-xs outline-none focus:border-accent"
                  >
                    <option value={40}>40 (very clean)</option>
                    <option value={80}>80 (recommended)</option>
                    <option value={120}>120 (balanced)</option>
                    <option value={200}>200 (full detail)</option>
                  </select>
                </div>

                {directoryOptions.length > 0 && (
                  <div>
                    <label className="block text-xs text-muted">Directory filter</label>
                    <select
                      value={directoryFilter}
                      onChange={(e) => setDirectoryFilter(e.target.value)}
                      className="mt-1.5 w-full rounded-xl border border-border bg-background px-3 py-2 font-mono text-xs outline-none focus:border-accent"
                    >
                      <option value="">All directories</option>
                      {directoryOptions.map((d) => (
                        <option key={d} value={d}>
                          {d}/
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {selectedItem?.kind === "node" && (
                  <button
                    type="button"
                    onClick={() => setIsolateNeighbors((v) => !v)}
                    className={`flex w-full items-center justify-center gap-2 rounded-full border px-4 py-2 text-xs font-medium transition ${
                      isolateNeighbors
                        ? "border-accent bg-accent/15 text-accent"
                        : "border-border hover:bg-surface-muted"
                    }`}
                  >
                    {isolateNeighbors ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                    {isolateNeighbors ? "Show full graph" : "Isolate direct neighbors"}
                  </button>
                )}

                {(directoryFilter || searchQuery || isolateNeighbors) && (
                  <button
                    type="button"
                    onClick={() => {
                      setDirectoryFilter("");
                      setSearchQuery("");
                      setIsolateNeighbors(false);
                    }}
                    className="w-full text-center text-xs font-medium text-accent hover:underline"
                  >
                    Reset all filters
                  </button>
                )}
              </>
            )}

            {!isGraphTab && (
              <p className="text-xs leading-relaxed text-muted">
                Use the metric and view controls directly inside the {meta.label} canvas.
              </p>
            )}
          </aside>
        )}

        {/* CENTER — Dominant Graph Canvas */}
        <section className="min-w-0 flex-1">
          {loading ? (
            <div className="card flex h-[640px] items-center justify-center gap-2 text-sm text-muted">
              <Loader2 className="h-4 w-4 animate-spin" /> Loading {meta.label.toLowerCase()}…
            </div>
          ) : isGraphTab && graph ? (
            <RelationshipGraph
              graph={graph}
              directed={meta.directed}
              accentColor={meta.color}
              layoutMode={layoutMode}
              nodeMeaning={meta.nodeMeaning}
              edgeMeaning={meta.edgeMeaning}
              sizeMeaning={meta.sizeMeaning}
              searchQuery={searchQuery}
              directoryFilter={directoryFilter}
              selectedId={selectedItem?.kind === "node" ? selectedItem.id : null}
              isolateNeighbors={isolateNeighbors}
              onToggleIsolate={() => setIsolateNeighbors((v) => !v)}
              onSelectNode={(id, data, stats) => {
                setSelectedItem({ kind: "node", id, data, ...stats });
                setDetailsOpen(true);
              }}
              onSelectEdge={(id, data, endpoints) => {
                setSelectedItem({ kind: "edge", id, data, ...endpoints });
                setDetailsOpen(true);
              }}
              onClearSelection={() => {
                setSelectedItem(null);
                setIsolateNeighbors(false);
              }}
              isFullscreen={isFullscreen}
              onToggleFullscreen={toggleFullscreen}
              truncatedNote={truncatedNote}
            />
          ) : tab === "directories" && analytics ? (
            <DirectoryActivityView
              repoId={repoId}
              directories={analytics.directory_activity}
              files={analytics.hotspots}
            />
          ) : tab === "hotspots" && analytics ? (
            <div className="card overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-[13px]">
                  <thead className="border-b border-border bg-surface-muted/40 text-xs uppercase tracking-wider text-muted">
                    <tr>
                      <th className="px-5 py-3.5">File</th>
                      <th className="px-4 py-3.5">Language</th>
                      <th className="px-4 py-3.5 text-right">Commits</th>
                      <th className="px-4 py-3.5 text-right">Churn</th>
                      <th className="px-4 py-3.5 text-right">LOC</th>
                      <th className="px-4 py-3.5 text-right">Complexity</th>
                      <th className="px-5 py-3.5 text-right">Score</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60">
                    {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
                    {analytics.hotspots.map((h: any) => (
                      <tr key={h.path} className="hover:bg-surface-muted/40">
                        <td className="px-5 py-3 font-mono text-xs">{h.path}</td>
                        <td className="px-4 py-3 text-muted">{h.language}</td>
                        <td className="px-4 py-3 text-right font-mono">{h.commits}</td>
                        <td className="px-4 py-3 text-right font-mono">{formatNumber(h.churn)}</td>
                        <td className="px-4 py-3 text-right font-mono">{formatNumber(h.loc)}</td>
                        <td className="px-4 py-3 text-right font-mono">{h.complexity}</td>
                        <td className="px-5 py-3 text-right font-mono font-semibold text-accent">
                          {h.hotspot_score}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : tab === "ownership" && analytics ? (
            <div className="card overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-[13px]">
                  <thead className="border-b border-border bg-surface-muted/40 text-xs uppercase tracking-wider text-muted">
                    <tr>
                      <th className="px-5 py-3.5">File</th>
                      <th className="px-4 py-3.5">Primary Author</th>
                      <th className="px-4 py-3.5 text-right">Share</th>
                      <th className="px-4 py-3.5 text-right">Contributors</th>
                      <th className="px-5 py-3.5 text-right">Commits</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60">
                    {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
                    {analytics.ownership.map((o: any) => (
                      <tr key={o.path} className="hover:bg-surface-muted/40">
                        <td className="px-5 py-3 font-mono text-xs">{o.path}</td>
                        <td className="px-4 py-3">{o.primary_author}</td>
                        <td className="px-4 py-3 text-right font-mono font-semibold text-accent">
                          {o.primary_share_pct}%
                        </td>
                        <td className="px-4 py-3 text-right font-mono">{o.contributor_count}</td>
                        <td className="px-5 py-3 text-right font-mono">{o.total_commits}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : null}
        </section>

        {/* RIGHT PANEL — Hidden by default; opens on selection or Details toggle */}
        {isGraphTab && detailsOpen && (
          <aside className="card h-fit w-full shrink-0 space-y-5 p-5 lg:w-72">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted">
                {selectedItem ? (selectedItem.kind === "node" ? "Node Details" : "Edge Evidence") : "Details"}
              </p>
              <button
                type="button"
                onClick={() => setDetailsOpen(false)}
                className="rounded-full p-1 text-muted hover:bg-surface-muted hover:text-foreground"
                aria-label="Close details panel"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            {!selectedItem ? (
              <p className="text-xs leading-relaxed text-muted">
                Click any node or edge in the graph to inspect its path, connections and supporting evidence.
              </p>
            ) : selectedItem.kind === "node" ? (
              <div className="space-y-4 text-xs">
                <div>
                  <h2 className="font-serif text-xl font-normal text-foreground">
                    {String(selectedItem.data.label || selectedItem.id)}
                  </h2>
                  <p className="mt-1 break-all font-mono text-[11px] text-muted">
                    {String(selectedItem.data.path || selectedItem.data.email || selectedItem.id)}
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-3 rounded-xl bg-surface-muted/50 p-3">
                  <div>
                    <p className="text-[10px] uppercase tracking-wider text-muted">Incoming</p>
                    <p className="mt-0.5 font-serif text-2xl font-normal text-foreground">
                      {selectedItem.inDegree ?? 0}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] uppercase tracking-wider text-muted">Outgoing</p>
                    <p className="mt-0.5 font-serif text-2xl font-normal text-foreground">
                      {selectedItem.outDegree ?? 0}
                    </p>
                  </div>
                </div>

                {selectedItem.data.commit_count !== undefined && (
                  <p className="text-muted">
                    Commits: <strong className="font-mono text-foreground">{String(selectedItem.data.commit_count)}</strong>
                  </p>
                )}

                {selectedItem.neighbors && selectedItem.neighbors.length > 0 && (
                  <div>
                    <p className="mb-1.5 font-semibold uppercase tracking-wider text-muted">
                      Connected ({selectedItem.neighbors.length})
                    </p>
                    <div className="max-h-48 space-y-1 overflow-y-auto pr-1">
                      {selectedItem.neighbors.slice(0, 20).map((nb) => (
                        <p key={nb} className="truncate font-mono text-[11px] text-foreground/85" title={nb}>
                          {nb}
                        </p>
                      ))}
                    </div>
                  </div>
                )}

                <div className="space-y-2 border-t border-border pt-4">
                  <button
                    type="button"
                    onClick={() => setIsolateNeighbors((v) => !v)}
                    className="pill-secondary w-full !py-2 !text-xs"
                  >
                    {isolateNeighbors ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                    {isolateNeighbors ? "Show full graph" : "Focus connected nodes"}
                  </button>
                  <Link
                    href={`/repos/${repoId}/files?file=${encodeURIComponent(
                      String(selectedItem.data.path || selectedItem.id)
                    )}`}
                    className="pill-cta w-full !py-2 !text-xs"
                  >
                    Open File Intelligence <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </div>
            ) : (
              <div className="space-y-4 text-xs">
                <div>
                  <span className="rounded-full bg-surface-muted px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-muted">
                    {String(selectedItem.data.evidence_kind) === "confirmed"
                      ? "Confirmed dependency"
                      : "Statistical relationship"}
                  </span>
                </div>
                <div className="space-y-2 font-mono text-[11px]">
                  <div className="rounded-lg border border-border/60 bg-background/60 p-2.5">
                    <p className="text-[10px] uppercase text-muted">Source</p>
                    <p className="mt-0.5 break-all text-foreground">{selectedItem.source}</p>
                  </div>
                  <div className="rounded-lg border border-border/60 bg-background/60 p-2.5">
                    <p className="text-[10px] uppercase text-muted">Target</p>
                    <p className="mt-0.5 break-all text-foreground">{selectedItem.target}</p>
                  </div>
                </div>
                {selectedItem.data.label ? (
                  <p className="text-muted">
                    Strength / detail: <strong className="text-foreground">{String(selectedItem.data.label)}</strong>
                  </p>
                ) : null}
                <Link
                  href={`/repos/${repoId}/files`}
                  className="inline-flex items-center gap-1.5 font-medium text-accent hover:underline"
                >
                  Inspect files <ArrowRight className="h-3 w-3" />
                </Link>
              </div>
            )}
          </aside>
        )}
      </div>
    </div>
  );
}
