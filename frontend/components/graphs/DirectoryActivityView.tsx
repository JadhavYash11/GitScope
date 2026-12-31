"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { LayoutGrid, BarChart3, FolderTree, ChevronRight, ChevronDown, FileCode2 } from "lucide-react";
import { formatNumber } from "@/lib/utils";

interface DirectoryMetric {
  directory: string;
  files: number;
  commits: number;
  churn: number;
  complexity: number;
}

interface HotspotFile {
  file_id: number;
  path: string;
  language: string;
  directory: string;
  commits: number;
  churn: number;
  loc: number;
  complexity: number;
}

interface DirectoryActivityViewProps {
  repoId: number;
  directories: DirectoryMetric[];
  files: HotspotFile[];
}

type ViewMode = "treemap" | "bars" | "tree";
type MetricKey = "commits" | "churn" | "complexity" | "files";

const METRIC_LABELS: Record<MetricKey, string> = {
  commits: "Commit activity",
  churn: "Code churn (lines)",
  complexity: "Cyclomatic complexity",
  files: "Tracked files",
};

function intensityColor(ratio: number): string {
  // Restrained editorial navy-to-blue ramp
  if (ratio >= 0.8) return "bg-[#0f172a] text-white dark:bg-[#2563eb] dark:text-white";
  if (ratio >= 0.55) return "bg-[#1e293b] text-white dark:bg-[#1d4ed8] dark:text-white";
  if (ratio >= 0.35) return "bg-[#334155] text-white dark:bg-[#1e3a8a] dark:text-white";
  if (ratio >= 0.18) return "bg-[#64748b] text-white dark:bg-[#1e2d45] dark:text-slate-100";
  return "bg-[#e2e8f0] text-[#0f172a] dark:bg-[#162235] dark:text-slate-200";
}

export function DirectoryActivityView({ repoId, directories, files }: DirectoryActivityViewProps) {
  const [mode, setMode] = useState<ViewMode>("treemap");
  const [metric, setMetric] = useState<MetricKey>("commits");
  const [selectedDir, setSelectedDir] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

  const sorted = useMemo(
    () => [...directories].sort((a, b) => b[metric] - a[metric]),
    [directories, metric]
  );
  const totalMetric = useMemo(
    () => Math.max(sorted.reduce((acc, d) => acc + d[metric], 0), 1),
    [sorted, metric]
  );
  const maxMetric = useMemo(
    () => Math.max(...sorted.map((d) => d[metric]), 1),
    [sorted, metric]
  );

  const drilledFiles = useMemo(() => {
    if (!selectedDir) return [];
    return files
      .filter((f) => {
        const top = f.directory === "(root)" ? "(root)" : f.directory.split("/", 1)[0];
        return top === selectedDir;
      })
      .sort((a, b) => b.commits - a.commits);
  }, [files, selectedDir]);

  const toggleExpand = (dir: string) => {
    setExpanded((prev) => ({ ...prev, [dir]: !prev[dir] }));
  };

  return (
    <div className="card overflow-hidden">
      {/* Header & Controls */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border px-6 py-4">
        <div>
          <h2 className="editorial-h3 text-foreground">Directory activity</h2>
          <p className="mt-0.5 text-xs text-muted">
            Sized and shaded by <strong>{METRIC_LABELS[metric].toLowerCase()}</strong>.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <select
            value={metric}
            onChange={(e) => setMetric(e.target.value as MetricKey)}
            className="h-9 rounded-full border border-border bg-background px-4 text-xs font-medium outline-none focus:border-accent"
            aria-label="Select activity metric"
          >
            <option value="commits">Metric: Commit activity</option>
            <option value="churn">Metric: Code churn</option>
            <option value="complexity">Metric: Complexity</option>
            <option value="files">Metric: Tracked files</option>
          </select>

          <div className="inline-flex rounded-full border border-border bg-background p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setMode("treemap")}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 font-medium transition ${
                mode === "treemap" ? "bg-cta-bg text-cta-fg" : "text-muted hover:text-foreground"
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" /> Treemap
            </button>
            <button
              type="button"
              onClick={() => setMode("bars")}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 font-medium transition ${
                mode === "bars" ? "bg-cta-bg text-cta-fg" : "text-muted hover:text-foreground"
              }`}
            >
              <BarChart3 className="h-3.5 w-3.5" /> Bars
            </button>
            <button
              type="button"
              onClick={() => setMode("tree")}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 font-medium transition ${
                mode === "tree" ? "bg-cta-bg text-cta-fg" : "text-muted hover:text-foreground"
              }`}
            >
              <FolderTree className="h-3.5 w-3.5" /> Tree
            </button>
          </div>
        </div>
      </div>

      {/* Mode Content */}
      <div className="p-6">
        {mode === "treemap" && (
          <div className="space-y-4">
            <div className="flex min-h-[380px] flex-wrap gap-2">
              {sorted.map((d) => {
                const share = d[metric] / totalMetric;
                const ratio = d[metric] / maxMetric;
                const basis = Math.max(share * 100, 14);
                const isSelected = selectedDir === d.directory;
                return (
                  <button
                    key={d.directory}
                    type="button"
                    onClick={() => setSelectedDir(isSelected ? null : d.directory)}
                    style={{ flexGrow: Math.max(Math.round(share * 100), 1), flexBasis: `${Math.min(basis, 48)}%` }}
                    className={`flex min-h-[120px] flex-col justify-between rounded-xl p-4 text-left transition-transform duration-200 hover:scale-[1.01] ${intensityColor(
                      ratio
                    )} ${isSelected ? "ring-2 ring-accent ring-offset-2 ring-offset-background" : ""}`}
                    title={`${d.directory} — ${METRIC_LABELS[metric]}: ${formatNumber(d[metric])}`}
                  >
                    <span className="truncate font-mono text-sm font-medium">{d.directory}</span>
                    <div>
                      <p className="font-serif text-3xl font-normal leading-none">
                        {formatNumber(d[metric])}
                      </p>
                      <p className="mt-1 text-[11px] opacity-80">
                        {Math.round(share * 100)}% of total · {d.files} files
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>

            {selectedDir && (
              <div className="rounded-xl border border-border bg-surface-muted/40 p-4">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold uppercase tracking-wider text-muted">
                    Top files in <span className="font-mono normal-case text-foreground">{selectedDir}</span>
                  </p>
                  <button
                    type="button"
                    onClick={() => setSelectedDir(null)}
                    className="text-xs text-accent hover:underline"
                  >
                    Clear drill-down
                  </button>
                </div>
                <div className="mt-3 divide-y divide-border/60 text-xs">
                  {drilledFiles.slice(0, 8).map((f) => (
                    <Link
                      key={f.file_id}
                      href={`/repos/${repoId}/files`}
                      className="flex items-center justify-between py-2 hover:text-accent"
                    >
                      <span className="inline-flex items-center gap-2 truncate font-mono">
                        <FileCode2 className="h-3.5 w-3.5 shrink-0 text-muted" />
                        {f.path}
                      </span>
                      <span className="shrink-0 font-mono text-muted">
                        {f.commits} commits · {formatNumber(f.churn)} churn
                      </span>
                    </Link>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {mode === "bars" && (
          <div className="space-y-4">
            {sorted.map((d) => {
              const pct = Math.max((d[metric] / maxMetric) * 100, 2);
              return (
                <div key={d.directory} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-mono font-medium text-foreground">{d.directory}</span>
                    <span className="font-mono text-muted">
                      <strong className="text-foreground">{formatNumber(d[metric])}</strong>{" "}
                      · {d.files} files
                    </span>
                  </div>
                  <div className="h-3 w-full overflow-hidden rounded-full bg-surface-muted">
                    <div
                      className="h-full rounded-full bg-accent transition-all duration-300"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {mode === "tree" && (
          <div className="divide-y divide-border/60">
            {sorted.map((d) => {
              const isOpen = Boolean(expanded[d.directory]);
              const dirFiles = files.filter((f) => {
                const top = f.directory === "(root)" ? "(root)" : f.directory.split("/", 1)[0];
                return top === d.directory;
              });
              const pct = Math.round((d[metric] / maxMetric) * 100);
              return (
                <div key={d.directory} className="py-2">
                  <button
                    type="button"
                    onClick={() => toggleExpand(d.directory)}
                    className="flex w-full items-center justify-between rounded-lg px-2 py-2 text-left transition hover:bg-surface-muted/60"
                  >
                    <span className="flex items-center gap-2 font-mono text-sm font-medium">
                      {isOpen ? (
                        <ChevronDown className="h-4 w-4 text-muted" />
                      ) : (
                        <ChevronRight className="h-4 w-4 text-muted" />
                      )}
                      {d.directory}
                    </span>
                    <span className="flex items-center gap-3 text-xs text-muted">
                      <span className="hidden h-2 w-24 overflow-hidden rounded-full bg-surface-muted sm:block">
                        <span className="block h-full bg-accent" style={{ width: `${Math.max(pct, 4)}%` }} />
                      </span>
                      <span className="font-mono">{formatNumber(d[metric])}</span>
                    </span>
                  </button>
                  {isOpen && (
                    <div className="ml-8 mt-1 space-y-1 border-l border-border pl-4 text-xs">
                      {dirFiles.map((f) => (
                        <Link
                          key={f.file_id}
                          href={`/repos/${repoId}/files`}
                          className="flex items-center justify-between rounded px-2 py-1.5 hover:bg-surface-muted/50 hover:text-accent"
                        >
                          <span className="inline-flex items-center gap-2 truncate font-mono">
                            <FileCode2 className="h-3.5 w-3.5 text-muted" />
                            {f.path}
                          </span>
                          <span className="shrink-0 font-mono text-muted">
                            {f.commits}c · CC {f.complexity}
                          </span>
                        </Link>
                      ))}
                      {dirFiles.length === 0 && (
                        <p className="py-1 text-muted">No files loaded in top hotspot list.</p>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Legend */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border bg-surface-muted/30 px-6 py-3 text-xs text-muted">
        <span>Click any directory tile in Treemap mode to inspect its top files.</span>
        <span>Darker shade indicates higher {METRIC_LABELS[metric].toLowerCase()}.</span>
      </div>
    </div>
  );
}
