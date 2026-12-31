"use client";

import React, { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { Loader2, GitCompare, Plus, Minus, Edit3 } from "lucide-react";
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from "recharts";
import { api } from "@/services/api";
import { formatDate } from "@/lib/utils";

export default function EvolutionStudioPage() {
  const params = useParams<{ id: string }>();
  const repoId = Number(params.id);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [refs, setRefs] = useState<any | null>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [timeline, setTimeline] = useState<any | null>(null);
  const [refA, setRefA] = useState("");
  const [refB, setRefB] = useState("");
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [comparison, setComparison] = useState<any | null>(null);
  const [comparing, setComparing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!Number.isFinite(repoId)) return;
    Promise.all([api.getSnapshotRefs(repoId), api.getEvolution(repoId)]).then(([r, ev]) => {
      setRefs(r);
      setTimeline(ev);
      if (r.commits?.length >= 2) {
        setRefA(r.commits[r.commits.length - 1].sha);
        setRefB(r.commits[0].sha);
      } else if (r.commits?.length === 1) {
        setRefA(r.commits[0].sha);
        setRefB(r.commits[0].sha);
      }
    });
  }, [repoId]);

  const handleCompare = async () => {
    if (!refA || !refB) return;
    setComparing(true);
    setError(null);
    try {
      const res = await api.compareSnapshots(repoId, refA, refB);
      setComparison(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to compare snapshots.");
    } finally {
      setComparing(false);
    }
  };

  const options: Array<{ label: string; value: string }> = refs
    ? [
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        ...refs.branches.map((b: any) => ({ label: `branch: ${b.name}`, value: b.commit_sha })),
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        ...refs.tags.map((t: any) => ({ label: `tag: ${t.name}`, value: t.commit_sha })),
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        ...refs.commits.map((c: any) => ({
          label: `${c.short_sha} — ${c.subject.slice(0, 48)} (${formatDate(c.committed_at)})`,
          value: c.sha,
        })),
      ]
    : [];

  return (
    <div className="mx-auto max-w-7xl space-y-10 pb-12">
      <header className="border-b border-border pb-6">
        <p className="text-xs uppercase tracking-[0.18em] text-muted">Historical Architecture</p>
        <h1 className="editorial-h2 mt-2 text-foreground">Evolution studio</h1>
        <p className="mt-1 text-sm text-muted">
          Compare two real points in repository history side by side. Read-only Git objects — your
          working tree is never touched.
        </p>
      </header>

      {/* Divided Snapshot Selector */}
      <section className="card p-6">
        <div className="grid grid-cols-1 gap-6 md:grid-cols-12 md:items-end">
          <div className="md:col-span-5">
            <label className="block text-xs uppercase tracking-[0.14em] text-muted">
              Earlier snapshot
            </label>
            <select
              value={refA}
              onChange={(e) => setRefA(e.target.value)}
              className="mt-2 w-full rounded-xl border border-border bg-background px-4 py-2.5 font-mono text-xs outline-none focus:border-accent"
            >
              {options.map((o) => (
                <option key={`a-${o.label}-${o.value}`} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </div>

          <div className="hidden h-10 items-center justify-center md:col-span-1 md:flex">
            <span className="h-full w-px bg-border" />
          </div>

          <div className="md:col-span-4">
            <label className="block text-xs uppercase tracking-[0.14em] text-muted">
              Later snapshot
            </label>
            <select
              value={refB}
              onChange={(e) => setRefB(e.target.value)}
              className="mt-2 w-full rounded-xl border border-border bg-background px-4 py-2.5 font-mono text-xs outline-none focus:border-accent"
            >
              {options.map((o) => (
                <option key={`b-${o.label}-${o.value}`} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-2">
            <button
              type="button"
              onClick={handleCompare}
              disabled={comparing || !refA || !refB}
              className="pill-cta w-full !px-5 !py-2.5"
            >
              {comparing ? <Loader2 className="h-4 w-4 animate-spin" /> : <GitCompare className="h-4 w-4" />}
              Compare
            </button>
          </div>
        </div>
        {error && <p className="mt-4 text-xs text-rose-500">{error}</p>}
      </section>

      {comparison && (
        <section className="space-y-8">
          {/* Editorial Delta Summary */}
          <div className="grid grid-cols-2 gap-8 border-b border-border pb-8 sm:grid-cols-3 lg:grid-cols-6">
            <div>
              <p className="text-xs uppercase tracking-[0.14em] text-muted">Added</p>
              <p className="mt-2 font-serif text-4xl font-normal text-emerald-600 dark:text-emerald-400">
                +{comparison.summary.files_added}
              </p>
            </div>
            <div>
              <p className="text-xs uppercase tracking-[0.14em] text-muted">Removed</p>
              <p className="mt-2 font-serif text-4xl font-normal text-rose-600 dark:text-rose-400">
                -{comparison.summary.files_removed}
              </p>
            </div>
            <div>
              <p className="text-xs uppercase tracking-[0.14em] text-muted">Modified</p>
              <p className="mt-2 font-serif text-4xl font-normal text-accent">
                {comparison.summary.files_modified}
              </p>
            </div>
            <div>
              <p className="text-xs uppercase tracking-[0.14em] text-muted">Deps Δ</p>
              <p className="mt-2 font-serif text-4xl font-normal">
                +{comparison.summary.dependencies_added} / -{comparison.summary.dependencies_removed}
              </p>
            </div>
            <div>
              <p className="text-xs uppercase tracking-[0.14em] text-muted">LOC Δ</p>
              <p className="mt-2 font-serif text-4xl font-normal">
                {comparison.summary.loc_delta >= 0 ? "+" : ""}
                {comparison.summary.loc_delta}
              </p>
            </div>
            <div>
              <p className="text-xs uppercase tracking-[0.14em] text-muted">Complexity Δ</p>
              <p className="mt-2 font-serif text-4xl font-normal">
                {comparison.summary.complexity_delta >= 0 ? "+" : ""}
                {comparison.summary.complexity_delta}
              </p>
            </div>
          </div>

          {/* Side-by-side Architecture */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {[
              { title: "Earlier snapshot", snap: comparison.snapshot_a },
              { title: "Later snapshot", snap: comparison.snapshot_b },
            ].map((side) => (
              <div key={side.title} className="card p-6">
                <div className="flex items-end justify-between border-b border-border pb-4">
                  <div>
                    <p className="text-xs uppercase tracking-[0.14em] text-muted">{side.title}</p>
                    <h2 className="mt-1 font-mono text-sm font-semibold text-accent">
                      {side.snap.commit_sha.slice(0, 7)}
                    </h2>
                  </div>
                  <p className="text-xs text-muted">
                    {side.snap.total_files} files · {side.snap.total_loc} LOC · {side.snap.dependency_count} deps
                  </p>
                </div>
                <div className="mt-4 max-h-96 space-y-2 overflow-y-auto pr-1 text-xs">
                  {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
                  {side.snap.nodes.map((n: any) => (
                    <div
                      key={n.id}
                      className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 font-mono ${
                        n.status === "added"
                          ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                          : n.status === "removed"
                          ? "border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300"
                          : n.status === "modified"
                          ? "border-blue-500/40 bg-blue-500/10 text-accent"
                          : "border-border/70 bg-background/60"
                      }`}
                    >
                      <span className="truncate">{n.id}</span>
                      <span className="ml-2 inline-flex shrink-0 items-center gap-1 text-[10px] uppercase">
                        {n.status === "added" && <Plus className="h-3 w-3" />}
                        {n.status === "removed" && <Minus className="h-3 w-3" />}
                        {n.status === "modified" && <Edit3 className="h-3 w-3" />}
                        {n.status}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>

          {/* Structured Architecture Delta Details */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            <div className="card p-5 text-xs">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-muted">
                Dependencies Added ({comparison.diff.added_dependencies.length}) / Removed ({comparison.diff.removed_dependencies.length})
              </h3>
              <div className="mt-3 max-h-56 space-y-1.5 overflow-y-auto pr-1 font-mono">
                {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
                {comparison.diff.added_dependencies.slice(0, 40).map((d: any) => (
                  <p key={`add-${d.source}-${d.target}`} className="truncate text-emerald-600 dark:text-emerald-400">
                    + {d.source} → {d.target}
                  </p>
                ))}
                {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
                {comparison.diff.removed_dependencies.slice(0, 40).map((d: any) => (
                  <p key={`rem-${d.source}-${d.target}`} className="truncate text-rose-600 dark:text-rose-400">
                    - {d.source} → {d.target}
                  </p>
                ))}
                {comparison.diff.added_dependencies.length === 0 &&
                  comparison.diff.removed_dependencies.length === 0 && (
                    <p className="font-sans text-muted">No static dependency changes between these snapshots.</p>
                  )}
              </div>
            </div>

            <div className="card p-5 text-xs">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-muted">
                Directories Added ({comparison.diff.added_directories.length}) / Removed ({comparison.diff.removed_directories.length})
              </h3>
              <div className="mt-3 max-h-56 space-y-1.5 overflow-y-auto pr-1 font-mono">
                {comparison.diff.added_directories.slice(0, 40).map((d: string) => (
                  <p key={`da-${d}`} className="truncate text-emerald-600 dark:text-emerald-400">+ {d}/</p>
                ))}
                {comparison.diff.removed_directories.slice(0, 40).map((d: string) => (
                  <p key={`dr-${d}`} className="truncate text-rose-600 dark:text-rose-400">- {d}/</p>
                ))}
                {comparison.diff.added_directories.length === 0 &&
                  comparison.diff.removed_directories.length === 0 && (
                    <p className="font-sans text-muted">No directory structure changes.</p>
                  )}
              </div>
            </div>

            <div className="card p-5 text-xs">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-muted">
                Symbols Added ({comparison.summary.entities_added}) / Removed ({comparison.summary.entities_removed})
              </h3>
              <div className="mt-3 max-h-56 space-y-1.5 overflow-y-auto pr-1 font-mono">
                {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
                {comparison.diff.added_entities.slice(0, 30).map((e: any) => (
                  <p key={`ea-${e.file_path}-${e.name}`} className="truncate text-emerald-600 dark:text-emerald-400">
                    + {e.entity_type} {e.name}
                  </p>
                ))}
                {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
                {comparison.diff.removed_entities.slice(0, 30).map((e: any) => (
                  <p key={`er-${e.file_path}-${e.name}`} className="truncate text-rose-600 dark:text-rose-400">
                    - {e.entity_type} {e.name}
                  </p>
                ))}
                {comparison.diff.added_entities.length === 0 &&
                  comparison.diff.removed_entities.length === 0 && (
                    <p className="font-sans text-muted">No function or class definition changes.</p>
                  )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 text-xs text-muted">
            <div className="flex flex-wrap gap-5">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" /> Added
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-rose-500" /> Removed
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-accent" /> Modified
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-border" /> Unchanged
              </span>
            </div>
            <span>{comparison.evidence_note}</span>
          </div>
        </section>
      )}

      {/* Evolution Timeline */}
      {timeline && timeline.events?.length > 0 && (
        <section className="card p-7">
          <div className="mb-6">
            <h2 className="editorial-h3 text-foreground">Cumulative net line growth</h2>
            <p className="mt-1 text-sm text-muted">
              Net additions minus deletions across {timeline.total_commits} commits. Note: line count reflects code volume, not architectural quality.
            </p>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart
                data={timeline.events.map((ev: { date: string; short_sha: string; net_lines: number; subject: string }) => ({
                  ...ev,
                  dateLabel: formatDate(ev.date),
                }))}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                <XAxis
                  dataKey="dateLabel"
                  minTickGap={48}
                  tick={{ fontSize: 11, fill: "var(--muted)" }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis tick={{ fontSize: 11, fill: "var(--muted)" }} width={52} axisLine={false} tickLine={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "var(--surface)",
                    borderColor: "var(--border)",
                    borderRadius: "12px",
                    fontSize: "12px",
                  }}
                />
                <Line type="monotone" dataKey="net_lines" stroke="#2563eb" strokeWidth={2.2} dot={false} name="Net Lines" />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </section>
      )}
    </div>
  );
}
