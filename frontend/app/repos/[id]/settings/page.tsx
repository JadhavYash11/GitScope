"use client";

import React, { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { RefreshCw, Trash2, ShieldCheck, Database, Loader2, AlertCircle } from "lucide-react";
import { api } from "@/services/api";
import type { RepositorySummary } from "@/types/repository";
import { ThemeToggle } from "@/components/common/ThemeToggle";
import { formatDateTime } from "@/lib/utils";

export default function SettingsPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const repoId = Number(params.id);

  const [repo, setRepo] = useState<RepositorySummary | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!Number.isFinite(repoId)) return;
    api
      .getRepositoryOverview(repoId)
      .then((ov) => setRepo(ov.repository))
      .catch(() => undefined);
  }, [repoId]);

  const handleRefresh = async () => {
    setRefreshing(true);
    setMessage(null);
    try {
      const updated = await api.refreshRepository(repoId);
      setRepo(updated);
      setMessage("Repository analysis refreshed successfully.");
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Refresh failed.");
    } finally {
      setRefreshing(false);
    }
  };

  const handleDelete = async () => {
    if (!window.confirm("Remove this repository from GitScope's local SQLite database?")) return;
    await api.deleteRepository(repoId);
    router.push("/");
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <header className="border-b border-border pb-6">
        <p className="text-xs uppercase tracking-[0.18em] text-muted">Workspace</p>
        <h1 className="editorial-h2 mt-2 text-foreground">Settings</h1>
        <p className="mt-1 text-sm text-muted">
          Manage local repository analysis, cache state, and interface preferences.
        </p>
      </header>

      <div className="card p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold">Appearance</h2>
            <p className="text-xs text-muted">Switch between dark and light developer themes.</p>
          </div>
          <ThemeToggle />
        </div>
      </div>

      <div className="card p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Database className="h-4 w-4 text-accent" />
          <h2 className="text-sm font-semibold">Analysis &amp; Data Management</h2>
        </div>

        {repo && (
          <div className="rounded-lg border border-border bg-background p-3 text-xs space-y-1">
            <p>
              <span className="text-muted">Source path:</span>{" "}
              <span className="font-mono">{repo.source_path}</span>
            </p>
            <p>
              <span className="text-muted">Status:</span>{" "}
              <span className="font-medium capitalize">{repo.status}</span>
            </p>
            <p>
              <span className="text-muted">Last analyzed:</span>{" "}
              {formatDateTime(repo.last_analyzed_at)}
            </p>
            {repo.path_exists === false && (
              <div className="mt-2 flex items-start gap-2 rounded-md border border-amber-500/30 bg-amber-500/10 p-2.5 text-amber-700 dark:text-amber-300">
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>
                  The repository directory was not found on disk. All previously analyzed metadata
                  and history are preserved. Restore the folder or re-import it to run a fresh
                  analysis.
                </span>
              </div>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={handleRefresh}
            disabled={refreshing}
            className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-4 py-2 text-sm font-medium text-accent-foreground transition hover:opacity-90 disabled:opacity-60"
          >
            {refreshing ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <RefreshCw className="h-4 w-4" />
            )}
            Re-run deterministic analysis
          </button>

          <button
            type="button"
            onClick={handleDelete}
            className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-2 text-sm font-medium text-rose-500 transition hover:bg-rose-500/20"
          >
            <Trash2 className="h-4 w-4" />
            Remove from GitScope
          </button>
        </div>

        {message && <p className="text-xs text-muted">{message}</p>}
      </div>

      <div className="card p-5">
        <div className="flex items-start gap-2.5">
          <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-emerald-500" />
          <div className="text-xs leading-relaxed text-muted">
            <p className="font-semibold text-foreground">Local-first &amp; read-only guarantees</p>
            <p className="mt-1">
              GitScope executes read-only native Git commands with argument arrays (`shell=False`),
              never executes imported repository code, never installs repository dependencies, and
              stores all extracted metadata locally in SQLite.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
