"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import {
  Clock,
  GitBranch,
  CalendarDays,
  Search,
  RefreshCw,
  Download,
  AlertCircle,
} from "lucide-react";
import { api } from "@/services/api";
import type { CommitDetail, CommitInfo, ContributorInfo } from "@/types/repository";
import { CommitTimelineView } from "@/components/history/CommitTimelineView";
import { BranchExplorerView } from "@/components/history/BranchExplorerView";
import { ActivityExplorerView } from "@/components/history/ActivityExplorerView";
import { CommitDetailPanel } from "@/components/history/CommitDetailPanel";

type HistoryMode = "timeline" | "branches" | "activity";

export default function HistoryPage() {
  const params = useParams<{ id: string }>();
  const repoId = Number(params.id);

  // Default view is the spacious chronological Commit Timeline
  const [mode, setMode] = useState<HistoryMode>("timeline");

  // Shared filter state
  const [search, setSearch] = useState("");
  const [author, setAuthor] = useState("");
  const [commitType, setCommitType] = useState<"all" | "merge" | "normal">("all");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [selectedBranchName, setSelectedBranchName] = useState<string | null>(null);

  // Data state
  const [commits, setCommits] = useState<CommitInfo[]>([]);
  const [activityCommits, setActivityCommits] = useState<CommitInfo[]>([]);
  const [contributors, setContributors] = useState<ContributorInfo[]>([]);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [branchData, setBranchData] = useState<any | null>(null);
  const [totalCommits, setTotalCommits] = useState(0);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Contextual detail panel state
  const [selectedSha, setSelectedSha] = useState<string | null>(null);
  const [detail, setDetail] = useState<CommitDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const loadMetadata = useCallback(async () => {
    if (!Number.isFinite(repoId)) return;
    try {
      const [cList, bData] = await Promise.all([
        api.listContributors(repoId),
        api.getBranchesExplorer(repoId),
      ]);
      setContributors(cList);
      setBranchData(bData);
    } catch {
      // ignore metadata failure; primary list will surface error if backend unreachable
    }
  }, [repoId]);

  const loadCommits = useCallback(
    async (pageNum = 1, append = false) => {
      if (!Number.isFinite(repoId)) return;
      setLoading(true);
      setError(null);
      try {
        const res = await api.listCommits(repoId, {
          page: pageNum,
          pageSize: mode === "activity" ? 200 : 30,
          search: search.trim() || undefined,
          author: author || undefined,
          commitType,
          dateFrom: dateFrom || undefined,
          dateTo: dateTo || undefined,
        });
        if (mode === "activity") {
          setActivityCommits(res.items);
        } else {
          setCommits((prev) => (append ? [...prev, ...res.items] : res.items));
        }
        setTotalCommits(res.total);
        setHasMore(res.has_more);
        setPage(pageNum);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to load commit history.");
      } finally {
        setLoading(false);
      }
    },
    [repoId, mode, search, author, commitType, dateFrom, dateTo]
  );

  useEffect(() => {
    loadMetadata();
  }, [loadMetadata]);

  useEffect(() => {
    if (mode === "branches") return;
    loadCommits(1, false);
  }, [mode, loadCommits]);

  const handleSelectCommit = useCallback(
    async (sha: string) => {
      setSelectedSha(sha);
      setDetailLoading(true);
      try {
        const d = await api.getCommitDetail(repoId, sha);
        setDetail(d);
      } catch {
        setDetail(null);
      } finally {
        setDetailLoading(false);
      }
    },
    [repoId]
  );

  const handleRefresh = () => {
    loadMetadata();
    if (mode !== "branches") loadCommits(1, false);
  };

  const handleExport = () => {
    const dataset = mode === "activity" ? activityCommits : commits;
    const blob = new Blob([JSON.stringify(dataset, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `gitscope-repo-${repoId}-history.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const clearFilters = () => {
    setSearch("");
    setAuthor("");
    setCommitType("all");
    setDateFrom("");
    setDateTo("");
    setSelectedBranchName(null);
  };

  const hasActiveFilters =
    Boolean(search || author || dateFrom || dateTo || selectedBranchName) || commitType !== "all";

  return (
    <div className="mx-auto max-w-[1440px] space-y-6 pb-12">
      {/* Editorial Header & Mode Switcher */}
      <header className="flex flex-wrap items-end justify-between gap-5 border-b border-border pb-6">
        <div>
          <p className="text-xs uppercase tracking-[0.18em] text-muted">Git History</p>
          <h1 className="editorial-h2 mt-2 text-foreground">History explorer</h1>
          <p className="mt-1 text-sm text-muted">
            {totalCommits} commit{totalCommits === 1 ? "" : "s"} matching current view ·{" "}
            {branchData ? `${branchData.total_branches} branches · ${branchData.total_tags} tags` : "Loading metadata…"}
          </p>
        </div>

        <div className="inline-flex flex-wrap rounded-full border border-border bg-surface p-1 text-xs">
          <button
            type="button"
            onClick={() => setMode("timeline")}
            className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 font-medium transition ${
              mode === "timeline" ? "bg-cta-bg text-cta-fg" : "text-muted hover:text-foreground"
            }`}
          >
            <Clock className="h-3.5 w-3.5" />
            Commit Timeline
          </button>
          <button
            type="button"
            onClick={() => setMode("branches")}
            className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 font-medium transition ${
              mode === "branches" ? "bg-cta-bg text-cta-fg" : "text-muted hover:text-foreground"
            }`}
          >
            <GitBranch className="h-3.5 w-3.5" />
            Branch Explorer
          </button>
          <button
            type="button"
            onClick={() => setMode("activity")}
            className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 font-medium transition ${
              mode === "activity" ? "bg-cta-bg text-cta-fg" : "text-muted hover:text-foreground"
            }`}
          >
            <CalendarDays className="h-3.5 w-3.5" />
            Activity Explorer
          </button>
        </div>
      </header>

      {/* Shared Controls Bar */}
      <section className="card flex flex-wrap items-center justify-between gap-3 px-5 py-3.5">
        <div className="flex flex-wrap items-center gap-2.5">
          {mode !== "branches" && (
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-muted" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search message, hash, author…"
                className="h-8 w-56 rounded-full border border-border bg-background pl-8 pr-3 text-xs outline-none focus:border-accent"
              />
            </div>
          )}

          {mode !== "branches" && (
            <select
              value={author}
              onChange={(e) => setAuthor(e.target.value)}
              className="h-8 rounded-full border border-border bg-background px-3 text-xs outline-none focus:border-accent"
              aria-label="Filter by author"
            >
              <option value="">All authors</option>
              {contributors.map((c) => (
                <option key={c.email} value={c.email}>
                  {c.name} ({c.commit_count})
                </option>
              ))}
            </select>
          )}

          {branchData?.branches?.length > 0 && (
            <select
              value={selectedBranchName || ""}
              onChange={(e) => setSelectedBranchName(e.target.value || null)}
              className="h-8 rounded-full border border-border bg-background px-3 font-mono text-xs outline-none focus:border-accent"
              aria-label="Filter by branch"
            >
              <option value="">All branches</option>
              {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
              {branchData.branches.map((b: any) => (
                <option key={b.name} value={b.name}>
                  {b.name}
                </option>
              ))}
            </select>
          )}

          {mode !== "branches" && (
            <select
              value={commitType}
              onChange={(e) => setCommitType(e.target.value as "all" | "merge" | "normal")}
              className="h-8 rounded-full border border-border bg-background px-3 text-xs outline-none focus:border-accent"
              aria-label="Filter by commit type"
            >
              <option value="all">All types</option>
              <option value="normal">Standard commits</option>
              <option value="merge">Merge commits</option>
            </select>
          )}

          {mode !== "branches" && (
            <div className="flex items-center gap-1.5 text-xs text-muted">
              <input
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                className="h-8 rounded-full border border-border bg-background px-3 text-xs outline-none focus:border-accent"
                aria-label="Start date"
              />
              <span>–</span>
              <input
                type="date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                className="h-8 rounded-full border border-border bg-background px-3 text-xs outline-none focus:border-accent"
                aria-label="End date"
              />
            </div>
          )}

          {hasActiveFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className="text-xs font-medium text-accent hover:underline"
            >
              Clear filters
            </button>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleRefresh}
            className="inline-flex h-8 items-center gap-1.5 rounded-full border border-border px-3 text-xs font-medium text-foreground transition hover:bg-surface-muted"
            title="Refresh history"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Refresh
          </button>
          <button
            type="button"
            onClick={handleExport}
            className="inline-flex h-8 items-center gap-1.5 rounded-full border border-border px-3 text-xs font-medium text-foreground transition hover:bg-surface-muted"
            title="Export loaded commits as JSON"
          >
            <Download className="h-3.5 w-3.5" /> Export
          </button>
        </div>
      </section>

      {error && (
        <div className="flex items-center gap-2 rounded-2xl border border-rose-500/30 bg-rose-500/10 p-4 text-xs text-rose-500">
          <AlertCircle className="h-4 w-4 shrink-0" />
          {error}
        </div>
      )}

      {/* Main Content + Contextual Right Detail Panel */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <div className={selectedSha ? "xl:col-span-7" : "xl:col-span-12"}>
          {mode === "timeline" && (
            <CommitTimelineView
              commits={commits}
              selectedSha={selectedSha}
              loading={loading}
              hasMore={hasMore}
              onSelectCommit={handleSelectCommit}
              onLoadMore={() => loadCommits(page + 1, true)}
            />
          )}

          {mode === "branches" && (
            <BranchExplorerView
              data={branchData}
              loading={!branchData}
              selectedSha={selectedSha}
              selectedBranchName={selectedBranchName}
              onSelectBranch={setSelectedBranchName}
              onSelectCommit={handleSelectCommit}
            />
          )}

          {mode === "activity" && <ActivityExplorerView commits={activityCommits} />}
        </div>

        {selectedSha && (
          <div className="xl:col-span-5">
            <div className="xl:sticky xl:top-6">
              <CommitDetailPanel
                repoId={repoId}
                selectedSha={selectedSha}
                detail={detail}
                loading={detailLoading}
                onSelectCommit={handleSelectCommit}
                onClose={() => {
                  setSelectedSha(null);
                  setDetail(null);
                }}
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
