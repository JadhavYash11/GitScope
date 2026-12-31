"use client";

import React, { useEffect, useState } from "react";
import { X, Plus, Minus, FileText, Loader2, GitMerge, Copy, Check } from "lucide-react";
import type { CommitDetail } from "@/types/repository";
import { api } from "@/services/api";
import { formatDateTime } from "@/lib/utils";

const CHANGE_BADGE: Record<string, { label: string; cls: string }> = {
  A: { label: "Added", cls: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400" },
  M: { label: "Modified", cls: "bg-blue-500/15 text-blue-600 dark:text-blue-400" },
  D: { label: "Deleted", cls: "bg-rose-500/15 text-rose-600 dark:text-rose-400" },
  R: { label: "Renamed", cls: "bg-amber-500/15 text-amber-600 dark:text-amber-400" },
  C: { label: "Copied", cls: "bg-cyan-500/15 text-cyan-600 dark:text-cyan-400" },
};

interface CommitDetailPanelProps {
  repoId: number;
  selectedSha: string;
  detail: CommitDetail | null;
  loading: boolean;
  onSelectCommit: (sha: string) => void;
  onClose: () => void;
}

export function CommitDetailPanel({
  repoId,
  selectedSha,
  detail,
  loading,
  onSelectCommit,
  onClose,
}: CommitDetailPanelProps) {
  const [panelTab, setPanelTab] = useState<"files" | "diff">("files");
  const [diffFile, setDiffFile] = useState<string | undefined>(undefined);
  const [diffText, setDiffText] = useState<string>("");
  const [diffTruncated, setDiffTruncated] = useState(false);
  const [diffLoading, setDiffLoading] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setDiffFile(undefined);
    setDiffText("");
    setPanelTab("files");
  }, [selectedSha]);

  useEffect(() => {
    if (panelTab !== "diff" || !detail) return;
    setDiffLoading(true);
    api
      .getCommitDiff(repoId, detail.sha, diffFile)
      .then((res) => {
        setDiffText(res.diff);
        setDiffTruncated(res.truncated);
      })
      .catch(() => {
        setDiffText("Unable to load diff for this commit.");
        setDiffTruncated(false);
      })
      .finally(() => setDiffLoading(false));
  }, [repoId, detail, panelTab, diffFile]);

  const handleCopySha = () => {
    if (!detail) return;
    navigator.clipboard?.writeText(detail.sha);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <aside className="card flex h-fit flex-col overflow-hidden">
      <div className="flex items-start justify-between gap-3 border-b border-border p-6">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="font-mono text-xs font-semibold text-accent">
              {detail?.short_sha || selectedSha.slice(0, 7)}
            </span>
            {detail?.is_merge && (
              <span className="inline-flex items-center gap-1 rounded-full bg-surface-muted px-2 py-0.5 text-[10px] font-medium text-muted">
                <GitMerge className="h-2.5 w-2.5" /> merge
              </span>
            )}
            {detail && (
              <button
                type="button"
                onClick={handleCopySha}
                className="rounded p-1 text-muted hover:bg-surface-muted hover:text-foreground"
                title="Copy full commit hash"
                aria-label="Copy full commit hash"
              >
                {copied ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3" />}
              </button>
            )}
          </div>
          <h2 className="mt-2 font-serif text-[24px] font-normal leading-snug text-foreground">
            {detail?.subject || "Loading commit…"}
          </h2>
          {detail && (
            <p className="mt-1 break-all font-mono text-[10px] text-muted">{detail.sha}</p>
          )}
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded-full p-1.5 text-muted hover:bg-surface-muted hover:text-foreground"
          aria-label="Close commit detail panel"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {loading ? (
        <div className="flex items-center justify-center gap-2 py-16 text-xs text-muted">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading commit details…
        </div>
      ) : detail ? (
        <div className="space-y-5 p-6 text-xs">
          {/* Author & timestamp */}
          <div className="space-y-1">
            <p className="text-[13px] font-medium text-foreground">{detail.author_name}</p>
            <p className="font-mono text-muted">{detail.author_email}</p>
            <p className="text-muted">{formatDateTime(detail.committed_at)}</p>
          </div>

          {detail.refs.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {detail.refs.map((r) => (
                <span
                  key={r}
                  className="rounded-full bg-accent/15 px-2.5 py-0.5 font-mono text-[11px] text-accent"
                >
                  {r}
                </span>
              ))}
            </div>
          )}

          {detail.message && detail.message !== detail.subject && (
            <pre className="whitespace-pre-wrap rounded-xl border border-border bg-background p-3.5 font-sans text-xs leading-relaxed text-muted">
              {detail.message}
            </pre>
          )}

          <div className="flex items-center gap-6 border-y border-border py-3">
            <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
              <Plus className="h-3.5 w-3.5" /> {detail.additions} added
            </span>
            <span className="inline-flex items-center gap-1 text-rose-600 dark:text-rose-400">
              <Minus className="h-3.5 w-3.5" /> {detail.deletions} deleted
            </span>
            <span className="text-muted">{detail.files_changed_count} files</span>
          </div>

          {detail.parent_shas.length > 0 && (
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">
                Parent commit{detail.parent_shas.length > 1 ? "s" : ""}
              </p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {detail.parent_shas.map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => onSelectCommit(p)}
                    className="rounded-full border border-border bg-surface-muted px-3 py-1 font-mono text-[11px] text-accent transition hover:border-accent"
                  >
                    {p.slice(0, 7)}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Switch between Changed Files and Unified Diff Viewer */}
          <div className="flex gap-1.5 border-b border-border pb-3">
            <button
              type="button"
              onClick={() => setPanelTab("files")}
              className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition ${
                panelTab === "files"
                  ? "bg-cta-bg text-cta-fg"
                  : "text-muted hover:bg-surface-muted hover:text-foreground"
              }`}
            >
              Changed files ({detail.file_changes.length})
            </button>
            <button
              type="button"
              onClick={() => {
                setDiffFile(undefined);
                setPanelTab("diff");
              }}
              className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition ${
                panelTab === "diff"
                  ? "bg-cta-bg text-cta-fg"
                  : "text-muted hover:bg-surface-muted hover:text-foreground"
              }`}
            >
              Diff viewer
            </button>
          </div>

          {panelTab === "files" ? (
            <div className="max-h-96 space-y-2 overflow-y-auto pr-1">
              {detail.file_changes.map((fc) => {
                const badge = CHANGE_BADGE[fc.change_type] || {
                  label: fc.change_type,
                  cls: "bg-surface-muted text-muted",
                };
                return (
                  <button
                    key={fc.id}
                    type="button"
                    onClick={() => {
                      setDiffFile(fc.file_path);
                      setPanelTab("diff");
                    }}
                    className="flex w-full items-center justify-between gap-2 rounded-xl border border-border/70 bg-background/60 px-3 py-2.5 text-left transition hover:border-accent/60"
                    title="Click to inspect file diff"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <FileText className="h-3.5 w-3.5 shrink-0 text-muted" />
                        <span className="truncate font-mono text-[11px]">{fc.file_path}</span>
                      </div>
                      {fc.old_path && (
                        <p className="truncate pl-5 font-mono text-[10px] text-muted">
                          ← {fc.old_path}
                        </p>
                      )}
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <span className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${badge.cls}`}>
                        {badge.label}
                      </span>
                      {!fc.is_binary && (
                        <span className="font-mono text-[10px]">
                          <span className="text-emerald-600 dark:text-emerald-400">+{fc.additions}</span>{" "}
                          <span className="text-rose-600 dark:text-rose-400">-{fc.deletions}</span>
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
              {detail.file_changes.length === 0 && (
                <p className="py-4 text-muted">No direct file diff entries (clean merge commit).</p>
              )}
            </div>
          ) : (
            <div className="space-y-2">
              {diffFile && (
                <div className="flex items-center justify-between rounded-lg bg-surface-muted/60 px-3 py-1.5">
                  <span className="truncate font-mono text-[11px]">{diffFile}</span>
                  <button
                    type="button"
                    onClick={() => setDiffFile(undefined)}
                    className="ml-2 shrink-0 text-[11px] text-accent hover:underline"
                  >
                    Show full commit
                  </button>
                </div>
              )}
              {diffLoading ? (
                <div className="flex items-center gap-2 py-8 text-muted">
                  <Loader2 className="h-4 w-4 animate-spin" /> Loading Git diff…
                </div>
              ) : (
                <div className="max-h-[460px] overflow-auto rounded-xl border border-border bg-background font-mono text-[11px] leading-relaxed">
                  {diffText ? (
                    diffText.split("\n").map((line, i) => {
                      let cls = "text-foreground/85";
                      if (line.startsWith("+") && !line.startsWith("+++")) {
                        cls = "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300";
                      } else if (line.startsWith("-") && !line.startsWith("---")) {
                        cls = "bg-rose-500/12 text-rose-700 dark:text-rose-300";
                      } else if (line.startsWith("@@")) {
                        cls = "bg-accent/10 text-accent font-medium";
                      } else if (line.startsWith("diff --git") || line.startsWith("index ")) {
                        cls = "bg-surface-muted/70 text-muted font-semibold";
                      }
                      return (
                        <div key={i} className={`whitespace-pre px-3 py-0.5 ${cls}`}>
                          {line || " "}
                        </div>
                      );
                    })
                  ) : (
                    <p className="p-4 text-muted">No text diff available for this commit.</p>
                  )}
                </div>
              )}
              {diffTruncated && (
                <p className="text-[11px] text-amber-600 dark:text-amber-400">
                  Diff truncated at 150 KB for browser responsiveness.
                </p>
              )}
            </div>
          )}
        </div>
      ) : (
        <p className="p-6 text-xs text-muted">Commit details unavailable.</p>
      )}
    </aside>
  );
}
