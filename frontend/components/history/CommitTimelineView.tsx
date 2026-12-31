"use client";

import React, { useMemo } from "react";
import { GitMerge, FileText, Plus, Minus, Loader2 } from "lucide-react";
import type { CommitInfo } from "@/types/repository";
import { formatDateTime } from "@/lib/utils";

interface CommitTimelineViewProps {
  commits: CommitInfo[];
  selectedSha: string | null;
  loading: boolean;
  hasMore: boolean;
  onSelectCommit: (sha: string) => void;
  onLoadMore: () => void;
}

function getTimeGroup(iso: string): { key: string; label: string } {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return { key: "unknown", label: "Earlier" };

  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const startOfDate = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const diffDays = Math.floor((startOfToday.getTime() - startOfDate.getTime()) / 86_400_000);

  if (diffDays <= 0) return { key: "0-today", label: "Today" };
  if (diffDays <= 7) return { key: "1-week", label: "This week" };
  if (diffDays <= 30) return { key: "2-month", label: "This month" };

  const monthLabel = date.toLocaleDateString("en-US", { month: "long", year: "numeric" });
  const sortKey = `3-${9999 - date.getFullYear()}-${String(12 - date.getMonth()).padStart(2, "0")}`;
  return { key: sortKey, label: monthLabel };
}

export function CommitTimelineView({
  commits,
  selectedSha,
  loading,
  hasMore,
  onSelectCommit,
  onLoadMore,
}: CommitTimelineViewProps) {
  const groups = useMemo(() => {
    const map = new Map<string, { label: string; items: CommitInfo[] }>();
    for (const c of commits) {
      const g = getTimeGroup(c.committed_at);
      if (!map.has(g.key)) map.set(g.key, { label: g.label, items: [] });
      map.get(g.key)!.items.push(c);
    }
    return Array.from(map.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([, value]) => value);
  }, [commits]);

  if (loading && commits.length === 0) {
    return (
      <div className="card flex h-72 items-center justify-center gap-2 text-sm text-muted">
        <Loader2 className="h-4 w-4 animate-spin" /> Loading commit timeline…
      </div>
    );
  }

  if (commits.length === 0) {
    return (
      <div className="card flex h-64 items-center justify-center border-dashed text-sm text-muted">
        No commits match your current filters.
      </div>
    );
  }

  return (
    <div className="space-y-10">
      {groups.map((group) => (
        <section key={group.label}>
          <div className="mb-5 flex items-baseline justify-between border-b border-border pb-3">
            <h2 className="editorial-h3 text-foreground">{group.label}</h2>
            <span className="text-xs text-muted">
              {group.items.length} commit{group.items.length === 1 ? "" : "s"}
            </span>
          </div>

          <div className="relative space-y-3 pl-6 before:absolute before:bottom-3 before:left-[7px] before:top-3 before:w-px before:bg-border">
            {group.items.map((c) => {
              const isSelected = selectedSha === c.sha;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => onSelectCommit(c.sha)}
                  className={`group relative block w-full rounded-2xl border p-5 text-left transition-all duration-150 ${
                    isSelected
                      ? "border-accent bg-accent/[0.06] shadow-sm"
                      : "border-border bg-surface hover:border-foreground/25 hover:bg-surface-muted/30"
                  }`}
                >
                  {/* Timeline node dot */}
                  <span
                    className={`absolute -left-[22px] top-6 h-3 w-3 rounded-full border-2 border-background transition ${
                      c.is_merge
                        ? "rotate-45 rounded-[2px] bg-foreground"
                        : isSelected
                        ? "bg-accent"
                        : "bg-muted group-hover:bg-accent"
                    }`}
                  />

                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-semibold text-accent">
                          {c.short_sha}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider ${
                            c.is_merge
                              ? "bg-surface-muted text-foreground"
                              : "bg-surface-muted/70 text-muted"
                          }`}
                        >
                          {c.is_merge ? (
                            <span className="inline-flex items-center gap-1">
                              <GitMerge className="h-2.5 w-2.5" /> merge
                            </span>
                          ) : (
                            "commit"
                          )}
                        </span>
                        {c.refs.map((r) => (
                          <span
                            key={r}
                            className="rounded-full border border-accent/30 bg-accent/10 px-2 py-0.5 font-mono text-[10px] text-accent"
                          >
                            {r}
                          </span>
                        ))}
                      </div>

                      <p className="text-[16px] font-medium leading-snug text-foreground">
                        {c.subject}
                      </p>

                      <p className="text-xs text-muted">
                        <span className="font-medium text-foreground/80">{c.author_name}</span>
                        {" · "}
                        <span>{formatDateTime(c.committed_at)}</span>
                      </p>
                    </div>

                    <div className="flex shrink-0 items-center gap-4 text-xs font-mono">
                      <span className="inline-flex items-center gap-1 text-muted">
                        <FileText className="h-3.5 w-3.5" />
                        {c.files_changed_count}
                      </span>
                      <span className="inline-flex items-center gap-0.5 text-emerald-600 dark:text-emerald-400">
                        <Plus className="h-3 w-3" />
                        {c.additions}
                      </span>
                      <span className="inline-flex items-center gap-0.5 text-rose-600 dark:text-rose-400">
                        <Minus className="h-3 w-3" />
                        {c.deletions}
                      </span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      ))}

      {hasMore && (
        <div className="flex justify-center pt-2">
          <button
            type="button"
            onClick={onLoadMore}
            disabled={loading}
            className="pill-secondary"
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            Load more commits
          </button>
        </div>
      )}
    </div>
  );
}
