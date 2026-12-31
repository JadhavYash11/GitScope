"use client";

import Link from "next/link";
import {
  GitBranch,
  RefreshCw,
  ArrowRight,
  CheckCircle2,
  AlertTriangle,
  Plus,
  Minus,
} from "lucide-react";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from "recharts";
import type { RepositoryOverview } from "@/types/repository";
import { formatDate, formatNumber, formatBytes } from "@/lib/utils";

interface OverviewViewProps {
  overview: RepositoryOverview;
  onRefresh: () => void;
  refreshing: boolean;
}

const LANG_COLORS = [
  "#0f172a",
  "#2563eb",
  "#475569",
  "#60a5fa",
  "#64748b",
  "#94a3b8",
  "#1e293b",
  "#cbd5e1",
];

export function OverviewView({ overview, onRefresh, refreshing }: OverviewViewProps) {
  const { repository: repo } = overview;

  const keyMetrics = [
    {
      label: "Commits",
      value: formatNumber(repo.total_commits),
      hint: "Total Git commits recorded across all analyzed branches.",
    },
    {
      label: "Contributors",
      value: formatNumber(repo.total_contributors),
      hint: "Unique commit author identities aggregated by normalized email.",
    },
    {
      label: "Tracked Files",
      value: formatNumber(repo.total_files),
      hint: "Files currently tracked at HEAD (excludes deleted historical files).",
    },
    {
      label: "Local Branches",
      value: formatNumber(repo.total_branches),
      hint: "Local Git branch refs only (remote-tracking branches are excluded).",
    },
    {
      label: "Tags",
      value: formatNumber(repo.total_tags),
      hint: "Annotated and lightweight Git tag references.",
    },
  ];

  return (
    <div className="mx-auto max-w-6xl space-y-12 pb-12">
      {/* Editorial Header */}
      <header className="animate-fade-rise flex flex-wrap items-end justify-between gap-6 border-b border-border pb-8">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-3 text-xs uppercase tracking-[0.18em] text-muted">
            <span>Repository Overview</span>
            {repo.default_branch && (
              <>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1 font-mono normal-case tracking-normal">
                  <GitBranch className="h-3 w-3" />
                  {repo.default_branch}
                </span>
              </>
            )}
          </div>
          <h1 className="editorial-h2 mt-3 truncate text-foreground">{repo.name}</h1>
          <p className="mt-2 truncate font-mono text-xs text-muted">{repo.source_path}</p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Link href={`/repos/${repo.id}/history`} className="pill-cta">
            Explore Graph
            <ArrowRight className="h-4 w-4" />
          </Link>
          <button
            type="button"
            onClick={onRefresh}
            disabled={refreshing}
            className="pill-secondary"
          >
            <RefreshCw className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`} />
            Refresh
          </button>
        </div>
      </header>

      {/* Large Editorial Metric Strip — zero nested card clutter */}
      <section className="grid grid-cols-2 gap-8 sm:grid-cols-3 lg:grid-cols-5">
        {keyMetrics.map((m) => (
          <div key={m.label} title={m.hint} className="cursor-help">
            <p className="text-xs uppercase tracking-[0.14em] text-muted">{m.label}</p>
            <p className="mt-2 font-serif text-[44px] font-normal leading-none tracking-[-0.02em] text-foreground">
              {m.value}
            </p>
          </div>
        ))}
      </section>

      {/* Spacious Activity Timeline + Repository Indicators */}
      <section className="grid grid-cols-1 gap-10 lg:grid-cols-12">
        <div className="card p-7 lg:col-span-8">
          <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2 className="editorial-h3 text-foreground">Commit activity</h2>
              <p className="mt-1 text-sm text-muted">
                {overview.health.timeline_granularity === "daily" ? "Daily" : "Monthly"} cadence ·{" "}
                {formatDate(repo.first_commit_at)} — {formatDate(repo.last_commit_at)}
              </p>
            </div>
            <div
              className="flex items-center gap-4 text-xs font-medium"
              title="Cumulative historical lines added and deleted across all analyzed commits — not current total line count."
            >
              <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                <Plus className="h-3.5 w-3.5" /> {formatNumber(repo.total_additions)}
              </span>
              <span className="inline-flex items-center gap-1 text-rose-600 dark:text-rose-400">
                <Minus className="h-3.5 w-3.5" /> {formatNumber(repo.total_deletions)}
              </span>
            </div>
          </div>

          <div className="h-72 w-full">
            {overview.activity_timeline.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={overview.activity_timeline}>
                  <defs>
                    <linearGradient id="editorialCommitsFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#2563eb" stopOpacity={0.22} />
                      <stop offset="95%" stopColor="#2563eb" stopOpacity={0.01} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                  <XAxis dataKey="date" tick={{ fontSize: 12, fill: "var(--muted)" }} axisLine={false} tickLine={false} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: "var(--muted)" }} width={36} axisLine={false} tickLine={false} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "var(--surface)",
                      borderColor: "var(--border)",
                      borderRadius: "12px",
                      fontSize: "13px",
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="commits"
                    stroke="#2563eb"
                    strokeWidth={2}
                    fillOpacity={1}
                    fill="url(#editorialCommitsFill)"
                    name="Commits"
                  />
                </AreaChart>
              </ResponsiveContainer>
            ) : (
              <div className="flex h-full items-center justify-center text-sm text-muted">
                No commit activity recorded yet.
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-col justify-between space-y-6 lg:col-span-4">
          <div className="card p-7">
            <h2 className="editorial-h3 text-foreground">Health signals</h2>
            <p className="mt-1 text-sm text-muted">Deterministic checks from repository metadata.</p>

            <ul className="mt-6 space-y-3.5 text-[14px]">
              <li className="flex items-center justify-between border-b border-border/60 pb-3">
                <span className="flex items-center gap-2.5">
                  {overview.health.has_readme ? (
                    <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                  ) : (
                    <AlertTriangle className="h-4 w-4 text-amber-500" />
                  )}
                  Documentation
                </span>
                <span className="text-xs text-muted">
                  {overview.health.has_readme ? "README present" : "Missing"}
                </span>
              </li>
              <li className="flex items-center justify-between border-b border-border/60 pb-3">
                <span className="flex items-center gap-2.5">
                  {overview.health.has_tests_directory ? (
                    <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                  ) : (
                    <AlertTriangle className="h-4 w-4 text-amber-500" />
                  )}
                  Test files
                </span>
                <span className="text-xs text-muted" title="Indicates presence of test files only — tests are never executed by GitScope.">
                  {overview.health.has_tests_directory ? "Files detected (not run)" : "Not found"}
                </span>
              </li>
              <li className="flex items-center justify-between border-b border-border/60 pb-3">
                <span className="text-muted">Merge ratio</span>
                <span className="font-mono text-xs">{overview.health.merge_ratio}%</span>
              </li>
              <li className="flex items-center justify-between">
                <span className="text-muted">Avg files / commit</span>
                <span className="font-mono text-xs">{overview.health.avg_files_per_commit}</span>
              </li>
            </ul>

            {overview.entry_points.length > 0 && (
              <div className="mt-6 border-t border-border pt-5">
                <p className="text-xs uppercase tracking-[0.14em] text-muted">Entry points</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {overview.entry_points.map((ep) => (
                    <span
                      key={ep}
                      className="rounded-full border border-border bg-surface-muted px-3 py-1 font-mono text-[11px] text-foreground"
                    >
                      {ep}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Languages & Recent Commits */}
      <section className="grid grid-cols-1 gap-10 lg:grid-cols-12">
        <div className="lg:col-span-5">
          <h2 className="editorial-h3 text-foreground">Languages</h2>
          <p className="mt-1 text-sm text-muted">By tracked file size.</p>

          <div className="mt-5 flex h-2.5 w-full overflow-hidden rounded-full bg-surface-muted">
            {overview.languages.slice(0, 8).map((lang, idx) => (
              <div
                key={lang.language}
                style={{
                  width: `${Math.max(lang.percentage, 1)}%`,
                  backgroundColor: LANG_COLORS[idx % LANG_COLORS.length],
                }}
                title={`${lang.language}: ${lang.percentage}%`}
              />
            ))}
          </div>

          <ul className="mt-6 divide-y divide-border/70">
            {overview.languages.slice(0, 8).map((lang, idx) => (
              <li key={lang.language} className="flex items-center justify-between py-3 text-[14px]">
                <span className="flex items-center gap-2.5">
                  <span
                    className="h-2.5 w-2.5 rounded-full"
                    style={{ backgroundColor: LANG_COLORS[idx % LANG_COLORS.length] }}
                  />
                  <span>{lang.language}</span>
                </span>
                <span className="font-mono text-xs text-muted">
                  {lang.files} files · {formatBytes(lang.bytes)} · {lang.percentage}%
                </span>
              </li>
            ))}
          </ul>
        </div>

        <div className="lg:col-span-7">
          <div className="flex items-end justify-between">
            <div>
              <h2 className="editorial-h3 text-foreground">Recent commits</h2>
              <p className="mt-1 text-sm text-muted">Latest history across all branches.</p>
            </div>
            <Link
              href={`/repos/${repo.id}/history`}
              className="text-sm font-medium text-accent hover:underline"
            >
              View full history →
            </Link>
          </div>
          <div className="mt-5 divide-y divide-border/70 border-t border-border/70">
            {overview.recent_commits.slice(0, 6).map((c) => (
              <div key={c.id} className="flex items-start justify-between gap-6 py-4">
                <div className="min-w-0">
                  <p className="truncate text-[15px] font-medium text-foreground">{c.subject}</p>
                  <p className="mt-1 text-xs text-muted">
                    {c.author_name} · {formatDate(c.committed_at)} · {c.files_changed_count} file
                    {c.files_changed_count === 1 ? "" : "s"}
                  </p>
                </div>
                <span className="shrink-0 font-mono text-xs text-accent">{c.short_sha}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Top Contributors & Active Directories */}
      <section className="grid grid-cols-1 gap-10 border-t border-border pt-10 lg:grid-cols-2">
        <div>
          <h2 className="editorial-h3 text-foreground">Key contributors</h2>
          <div className="mt-5 divide-y divide-border/70">
            {overview.top_contributors.slice(0, 6).map((c) => (
              <div key={c.id} className="flex items-center justify-between py-3.5">
                <div className="min-w-0">
                  <p className="truncate text-[15px] font-medium">{c.name}</p>
                  <p className="truncate font-mono text-xs text-muted">{c.email}</p>
                </div>
                <p className="shrink-0 font-mono text-xs text-muted">
                  <span className="font-semibold text-foreground">{c.commit_count}</span> commits
                </p>
              </div>
            ))}
          </div>
        </div>

        <div>
          <div className="flex items-end justify-between">
            <h2 className="editorial-h3 text-foreground">Active directories</h2>
            <Link
              href={`/repos/${repo.id}/relationships`}
              className="text-sm font-medium text-accent hover:underline"
            >
              Open heatmap →
            </Link>
          </div>
          <div className="mt-5 divide-y divide-border/70">
            {overview.top_directories.slice(0, 6).map((d) => (
              <div key={d.directory} className="flex items-center justify-between py-3.5">
                <span className="font-mono text-sm text-foreground">{d.directory}</span>
                <span className="font-mono text-xs text-muted">
                  {d.files} files · {d.commits} touches
                </span>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
