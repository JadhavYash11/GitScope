"use client";

import React, { useMemo, useState } from "react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from "recharts";
import type { CommitInfo } from "@/types/repository";
import { formatDate } from "@/lib/utils";

interface ActivityExplorerViewProps {
  commits: CommitInfo[];
}

function heatClass(count: number): string {
  if (count === 0) return "bg-surface-muted";
  if (count === 1) return "bg-blue-200 dark:bg-blue-900/70";
  if (count <= 3) return "bg-blue-400 dark:bg-blue-700";
  if (count <= 6) return "bg-blue-600 dark:bg-blue-500";
  return "bg-[#0f172a] dark:bg-blue-300";
}

export function ActivityExplorerView({ commits }: ActivityExplorerViewProps) {
  const [granularity, setGranularity] = useState<"weekly" | "monthly">("weekly");

  const stats = useMemo(() => {
    const byDay = new Map<string, number>();
    const byWeek = new Map<string, number>();
    const byMonth = new Map<string, number>();
    const byAuthor = new Map<string, { name: string; count: number; additions: number; deletions: number }>();

    for (const c of commits) {
      const d = new Date(c.committed_at);
      if (Number.isNaN(d.getTime())) continue;
      const dayKey = d.toISOString().slice(0, 10);
      byDay.set(dayKey, (byDay.get(dayKey) || 0) + 1);

      const monthKey = dayKey.slice(0, 7);
      byMonth.set(monthKey, (byMonth.get(monthKey) || 0) + 1);

      // ISO week bucket start (Monday)
      const day = d.getUTCDay() || 7;
      const monday = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - day + 1));
      const weekKey = monday.toISOString().slice(0, 10);
      byWeek.set(weekKey, (byWeek.get(weekKey) || 0) + 1);

      const cur = byAuthor.get(c.author_email) || {
        name: c.author_name,
        count: 0,
        additions: 0,
        deletions: 0,
      };
      cur.count += 1;
      cur.additions += c.additions;
      cur.deletions += c.deletions;
      byAuthor.set(c.author_email, cur);
    }

    const activeDays = byDay.size;
    const weeklySeries = Array.from(byWeek.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([period, count]) => ({ period, commits: count }));
    const monthlySeries = Array.from(byMonth.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([period, count]) => ({ period, commits: count }));
    const authors = Array.from(byAuthor.values()).sort((a, b) => b.count - a.count);

    // Calendar grid spanning the last 16 weeks (112 days) ending at the latest commit date
    let endDate = new Date();
    if (commits.length > 0) {
      const latest = commits.reduce((max, c) =>
        new Date(c.committed_at) > new Date(max.committed_at) ? c : max
      );
      endDate = new Date(latest.committed_at);
    }
    const startDate = new Date(endDate);
    startDate.setUTCDate(startDate.getUTCDate() - 111);

    const days: Array<{ key: string; count: number; date: string }> = [];
    for (let i = 0; i < 112; i++) {
      const cur = new Date(startDate);
      cur.setUTCDate(startDate.getUTCDate() + i);
      const key = cur.toISOString().slice(0, 10);
      days.push({ key, count: byDay.get(key) || 0, date: formatDate(key) });
    }

    const inactiveDays = days.filter((d) => d.count === 0).length;
    const busiest = Array.from(byDay.entries()).sort((a, b) => b[1] - a[1])[0] || null;

    return {
      activeDays,
      inactiveDays,
      busiest,
      weeklySeries,
      monthlySeries,
      authors,
      days,
      spanStart: formatDate(startDate.toISOString()),
      spanEnd: formatDate(endDate.toISOString()),
    };
  }, [commits]);

  const chartData = granularity === "weekly" ? stats.weeklySeries : stats.monthlySeries;

  return (
    <div className="space-y-8">
      {/* Editorial Summary Strip */}
      <div className="grid grid-cols-2 gap-6 border-b border-border pb-6 sm:grid-cols-4">
        <div>
          <p className="text-xs uppercase tracking-[0.14em] text-muted">Active days</p>
          <p className="mt-2 font-serif text-4xl font-normal text-foreground">{stats.activeDays}</p>
        </div>
        <div>
          <p className="text-xs uppercase tracking-[0.14em] text-muted">Quiet days (16 wk)</p>
          <p className="mt-2 font-serif text-4xl font-normal text-foreground">{stats.inactiveDays}</p>
        </div>
        <div>
          <p className="text-xs uppercase tracking-[0.14em] text-muted">Peak day</p>
          <p className="mt-2 font-serif text-4xl font-normal text-accent">
            {stats.busiest ? stats.busiest[1] : 0}
          </p>
          {stats.busiest && (
            <p className="mt-0.5 text-[11px] text-muted">{formatDate(stats.busiest[0])}</p>
          )}
        </div>
        <div>
          <p className="text-xs uppercase tracking-[0.14em] text-muted">Contributors</p>
          <p className="mt-2 font-serif text-4xl font-normal text-foreground">
            {stats.authors.length}
          </p>
        </div>
      </div>

      {/* Calendar Heatmap */}
      <div className="card p-6">
        <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="editorial-h3 text-foreground">Contribution calendar</h2>
            <p className="mt-0.5 text-xs text-muted">
              Daily commit density · {stats.spanStart} — {stats.spanEnd}
            </p>
          </div>
          <div className="flex items-center gap-1.5 text-[11px] text-muted">
            <span>Less</span>
            {[0, 1, 2, 4, 7].map((lvl) => (
              <span key={lvl} className={`h-3 w-3 rounded-[3px] ${heatClass(lvl)}`} />
            ))}
            <span>More</span>
          </div>
        </div>

        <div className="overflow-x-auto pb-2">
          <div className="grid min-w-[600px] grid-flow-col grid-rows-7 gap-1.5">
            {stats.days.map((d) => (
              <div
                key={d.key}
                title={`${d.date}: ${d.count} commit${d.count === 1 ? "" : "s"}`}
                className={`h-4 w-4 rounded-[4px] transition-transform hover:scale-125 ${heatClass(d.count)}`}
              />
            ))}
          </div>
        </div>
      </div>

      {/* Weekly / Monthly Activity Chart */}
      <div className="card p-6">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="editorial-h3 text-foreground">
              {granularity === "weekly" ? "Weekly" : "Monthly"} cadence
            </h2>
            <p className="mt-0.5 text-xs text-muted">
              Commits grouped by {granularity === "weekly" ? "ISO week" : "calendar month"}.
            </p>
          </div>
          <div className="inline-flex rounded-full border border-border bg-background p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setGranularity("weekly")}
              className={`rounded-full px-3.5 py-1 font-medium transition ${
                granularity === "weekly" ? "bg-cta-bg text-cta-fg" : "text-muted hover:text-foreground"
              }`}
            >
              Weekly
            </button>
            <button
              type="button"
              onClick={() => setGranularity("monthly")}
              className={`rounded-full px-3.5 py-1 font-medium transition ${
                granularity === "monthly" ? "bg-cta-bg text-cta-fg" : "text-muted hover:text-foreground"
              }`}
            >
              Monthly
            </button>
          </div>
        </div>

        <div className="h-64 w-full">
          {chartData.length > 0 ? (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                <XAxis dataKey="period" tick={{ fontSize: 11, fill: "var(--muted)" }} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: "var(--muted)" }} width={34} axisLine={false} tickLine={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "var(--surface)",
                    borderColor: "var(--border)",
                    borderRadius: "12px",
                    fontSize: "12px",
                  }}
                />
                <Bar dataKey="commits" fill="#2563eb" radius={[6, 6, 0, 0]} name="Commits" />
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <div className="flex h-full items-center justify-center text-sm text-muted">
              No commit activity matching the active filters.
            </div>
          )}
        </div>
      </div>

      {/* Contributor Activity Breakdown */}
      <div className="card p-6">
        <h2 className="editorial-h3 text-foreground">Contributor activity</h2>
        <div className="mt-4 divide-y divide-border/70">
          {stats.authors.map((a) => {
            const max = Math.max(stats.authors[0]?.count || 1, 1);
            const pct = Math.round((a.count / max) * 100);
            return (
              <div key={`${a.name}-${a.count}`} className="py-3.5 space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[14px] font-medium text-foreground">{a.name}</span>
                  <span className="font-mono text-muted">
                    <strong className="text-foreground">{a.count}</strong> commits ·{" "}
                    <span className="text-emerald-600 dark:text-emerald-400">+{a.additions}</span>{" "}
                    <span className="text-rose-600 dark:text-rose-400">-{a.deletions}</span>
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-surface-muted">
                  <div className="h-full rounded-full bg-accent" style={{ width: `${Math.max(pct, 3)}%` }} />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
