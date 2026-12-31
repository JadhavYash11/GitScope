"use client";

import React, { useState } from "react";
import { GitBranch, Tag, GitMerge, Loader2, Info } from "lucide-react";
import { formatDate } from "@/lib/utils";

interface BranchCommit {
  sha: string;
  short_sha: string;
  subject: string;
  author_name: string;
  committed_at: string;
  is_merge: boolean;
  parent_shas: string[];
  tags: string[];
  is_tip: boolean;
  shared_branches: string[];
}

interface BranchEntry {
  name: string;
  tip_sha: string;
  is_default: boolean;
  total_commits: number;
  common_ancestor_sha: string | null;
  unique_commits_count: number;
  commits: BranchCommit[];
}

interface BranchExplorerData {
  default_branch: string | null;
  total_branches: number;
  total_tags: number;
  branches: BranchEntry[];
}

interface BranchExplorerViewProps {
  data: BranchExplorerData | null;
  loading: boolean;
  selectedSha: string | null;
  selectedBranchName: string | null;
  onSelectBranch: (name: string | null) => void;
  onSelectCommit: (sha: string) => void;
}

const BRANCH_COLORS = [
  "#0f172a",
  "#2563eb",
  "#0f766e",
  "#4f46e5",
  "#b45309",
  "#be123c",
];

export function BranchExplorerView({
  data,
  loading,
  selectedSha,
  selectedBranchName,
  onSelectBranch,
  onSelectCommit,
}: BranchExplorerViewProps) {
  const [hoveredCommit, setHoveredCommit] = useState<{
    branch: string;
    commit: BranchCommit;
  } | null>(null);

  if (loading) {
    return (
      <div className="card flex h-72 items-center justify-center gap-2 text-sm text-muted">
        <Loader2 className="h-4 w-4 animate-spin" /> Loading real Git branches…
      </div>
    );
  }

  if (!data || data.branches.length === 0) {
    return (
      <div className="card flex h-64 items-center justify-center border-dashed text-sm text-muted">
        No local Git branches found for this repository.
      </div>
    );
  }

  const visibleBranches = selectedBranchName
    ? data.branches.filter((b) => b.name === selectedBranchName)
    : data.branches;

  return (
    <div className="space-y-6">
      {/* Real branch pills */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => onSelectBranch(null)}
          className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition ${
            selectedBranchName === null
              ? "bg-cta-bg text-cta-fg"
              : "border border-border bg-surface text-muted hover:text-foreground"
          }`}
        >
          All branches ({data.total_branches})
        </button>
        {data.branches.map((b, idx) => {
          const active = selectedBranchName === b.name;
          return (
            <button
              key={b.name}
              type="button"
              onClick={() => onSelectBranch(active ? null : b.name)}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 font-mono text-xs transition ${
                active
                  ? "border-accent bg-accent/15 text-accent"
                  : "border-border bg-surface text-foreground hover:bg-surface-muted"
              }`}
            >
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: BRANCH_COLORS[idx % BRANCH_COLORS.length] }}
              />
              <span>{b.name}</span>
              {b.is_default && <span className="text-[10px] opacity-70">(default)</span>}
            </button>
          );
        })}
      </div>

      {/* Horizontal Branch Tracks */}
      <div className="card overflow-hidden">
        <div className="divide-y divide-border">
          {visibleBranches.map((branch, idx) => {
            const color = BRANCH_COLORS[idx % BRANCH_COLORS.length];
            return (
              <div key={branch.name} className="p-6">
                <div className="mb-4 flex flex-wrap items-baseline justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <GitBranch className="h-4 w-4 text-accent" />
                    <h3 className="font-mono text-sm font-semibold text-foreground">{branch.name}</h3>
                    {branch.is_default && (
                      <span className="rounded-full bg-surface-muted px-2.5 py-0.5 text-[10px] font-medium uppercase tracking-wider text-muted">
                        default
                      </span>
                    )}
                    {!branch.is_default && branch.common_ancestor_sha && (
                      <span className="text-xs text-muted">
                        diverges from{" "}
                        <button
                          type="button"
                          onClick={() => onSelectCommit(branch.common_ancestor_sha!)}
                          className="font-mono text-accent hover:underline"
                        >
                          {branch.common_ancestor_sha.slice(0, 7)}
                        </button>
                        {" · "}
                        {branch.unique_commits_count} unique commit
                        {branch.unique_commits_count === 1 ? "" : "s"}
                      </span>
                    )}
                  </div>
                  <span className="text-xs text-muted">
                    {branch.total_commits} reachable commit{branch.total_commits === 1 ? "" : "s"}
                    {branch.total_commits > branch.commits.length
                      ? ` (showing latest ${branch.commits.length})`
                      : ""}
                  </span>
                </div>

                {/* Horizontal scrollable commit path */}
                <div className="relative overflow-x-auto pb-4 pt-2">
                  <div className="relative flex min-w-max items-center gap-6 px-2">
                    {/* Track line */}
                    <div
                      className="pointer-events-none absolute left-4 right-4 top-[19px] h-[3px] rounded-full opacity-35"
                      style={{ backgroundColor: color }}
                    />

                    {branch.commits.map((c) => {
                      const isSelected = selectedSha === c.sha;
                      const isAncestor = branch.common_ancestor_sha === c.sha;
                      return (
                        <button
                          key={`${branch.name}-${c.sha}`}
                          type="button"
                          onClick={() => onSelectCommit(c.sha)}
                          onMouseEnter={() => setHoveredCommit({ branch: branch.name, commit: c })}
                          onMouseLeave={() => setHoveredCommit(null)}
                          className="group relative flex w-36 shrink-0 flex-col items-start text-left focus:outline-none"
                        >
                          <div className="relative z-10 flex h-8 items-center">
                            <span
                              className={`block transition-transform duration-150 group-hover:scale-125 ${
                                c.is_merge
                                  ? "h-4 w-4 rotate-45 rounded-[3px] border-2 border-foreground"
                                  : isAncestor
                                  ? "h-4 w-4 rounded-full border-2 border-amber-500 bg-background"
                                  : isSelected
                                  ? "h-5 w-5 rounded-full border-2 border-foreground"
                                  : c.is_tip
                                  ? "h-4 w-4 rounded-full border-2 border-foreground"
                                  : "h-3.5 w-3.5 rounded-full border-2 border-background"
                              }`}
                              style={{
                                backgroundColor: isAncestor ? undefined : isSelected ? "#2563eb" : color,
                              }}
                            />
                            {c.is_tip && (
                              <span className="ml-2 rounded-full bg-cta-bg px-2 py-0.5 text-[10px] font-medium text-cta-fg">
                                TIP
                              </span>
                            )}
                          </div>

                          <div className="mt-2 w-full">
                            <p className="font-mono text-[11px] font-semibold text-accent">
                              {c.short_sha}
                            </p>
                            <p className="mt-0.5 line-clamp-2 text-[12px] leading-snug text-foreground/90">
                              {c.subject}
                            </p>
                            <p className="mt-1 text-[10px] text-muted">{formatDate(c.committed_at)}</p>
                            {c.tags.length > 0 && (
                              <div className="mt-1 flex flex-wrap gap-1">
                                {c.tags.map((t) => (
                                  <span
                                    key={t}
                                    className="inline-flex items-center gap-0.5 rounded-full bg-amber-500/15 px-1.5 py-0.5 font-mono text-[9px] text-amber-700 dark:text-amber-300"
                                  >
                                    <Tag className="h-2 w-2" /> {t}
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Live hover preview bar */}
        {hoveredCommit && (
          <div className="border-t border-border bg-surface-muted/40 px-6 py-2.5 text-xs text-muted">
            <span className="font-mono font-semibold text-accent">
              {hoveredCommit.commit.short_sha}
            </span>
            {" on "}
            <span className="font-mono text-foreground">{hoveredCommit.branch}</span>
            {" — "}
            <span className="text-foreground">{hoveredCommit.commit.subject}</span>
            {" · "}
            {hoveredCommit.commit.author_name}
            {hoveredCommit.commit.is_merge && (
              <span className="ml-2 inline-flex items-center gap-1 rounded bg-surface px-1.5 py-0.5 text-[10px]">
                <GitMerge className="h-2.5 w-2.5" /> merge
              </span>
            )}
          </div>
        )}

        {/* Legend */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-border bg-surface-muted/20 px-6 py-3 text-xs text-muted">
          <div className="flex flex-wrap items-center gap-5">
            <span className="inline-flex items-center gap-2">
              <span className="h-3 w-3 rounded-full bg-accent" /> Commit
            </span>
            <span className="inline-flex items-center gap-2">
              <span className="h-3 w-3 rotate-45 border-2 border-foreground bg-accent" /> Merge commit
            </span>
            <span className="inline-flex items-center gap-2">
              <span className="h-3 w-3 rounded-full border-2 border-amber-500 bg-background" /> Common ancestor / divergence
            </span>
            <span className="inline-flex items-center gap-2">
              <span className="rounded-full bg-cta-bg px-1.5 py-0.5 text-[9px] font-medium text-cta-fg">TIP</span> Branch tip
            </span>
          </div>
          <span className="inline-flex items-center gap-1.5">
            <Info className="h-3.5 w-3.5" /> True Git branch membership (not synthetic lanes)
          </span>
        </div>
      </div>
    </div>
  );
}
