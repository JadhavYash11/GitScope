"use client";

import React, { useState } from "react";
import { FolderGit2, Loader2, X, AlertCircle, Globe, FileArchive } from "lucide-react";
import { api } from "@/services/api";
import type { RepositorySummary } from "@/types/repository";

interface ImportModalProps {
  open: boolean;
  onClose: () => void;
  onImported: (repo: RepositorySummary) => void;
}

type ImportTab = "local" | "github" | "zip";

export function ImportModal({ open, onClose, onImported }: ImportModalProps) {
  const [tab, setTab] = useState<ImportTab>("local");
  const [path, setPath] = useState("");
  const [url, setUrl] = useState("");
  const [zipFile, setZipFile] = useState<File | null>(null);
  const [name, setName] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      let repo: RepositorySummary;
      if (tab === "local") {
        if (!path.trim()) throw new Error("Please enter the absolute path to a local Git repository.");
        repo = await api.importRepository(path.trim(), name.trim() || undefined);
      } else if (tab === "github") {
        if (!url.trim()) throw new Error("Please enter an HTTPS GitHub repository URL.");
        repo = await api.importGitHubRepository(url.trim(), name.trim() || undefined);
      } else {
        if (!zipFile) throw new Error("Please select a .zip archive to import.");
        repo = await api.importZipRepository(zipFile, name.trim() || undefined);
      }
      setPath("");
      setUrl("");
      setZipFile(null);
      setName("");
      onImported(repo);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to import repository.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
      <div className="card w-full max-w-lg p-6">
        <div className="flex items-start justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-accent/10 text-accent">
              <FolderGit2 className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-lg font-semibold">Import repository</h2>
              <p className="text-xs text-muted">
                Read-only deterministic analysis. No repository code is ever executed.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1 text-muted hover:bg-surface-muted hover:text-foreground"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Source tabs */}
        <div className="mt-5 grid grid-cols-3 gap-1 rounded-lg border border-border bg-background p-1 text-xs font-medium">
          <button
            type="button"
            onClick={() => { setTab("local"); setError(null); }}
            className={`inline-flex items-center justify-center gap-1.5 rounded-md py-1.5 transition ${tab === "local" ? "bg-accent text-accent-foreground" : "text-muted hover:text-foreground"}`}
          >
            <FolderGit2 className="h-3.5 w-3.5" /> Local Path
          </button>
          <button
            type="button"
            onClick={() => { setTab("github"); setError(null); }}
            className={`inline-flex items-center justify-center gap-1.5 rounded-md py-1.5 transition ${tab === "github" ? "bg-accent text-accent-foreground" : "text-muted hover:text-foreground"}`}
          >
            <Globe className="h-3.5 w-3.5" /> GitHub URL
          </button>
          <button
            type="button"
            onClick={() => { setTab("zip"); setError(null); }}
            className={`inline-flex items-center justify-center gap-1.5 rounded-md py-1.5 transition ${tab === "zip" ? "bg-accent text-accent-foreground" : "text-muted hover:text-foreground"}`}
          >
            <FileArchive className="h-3.5 w-3.5" /> ZIP Archive
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          {tab === "local" && (
            <div>
              <label htmlFor="repo-path" className="block text-sm font-medium">
                Local repository path
              </label>
              <input
                id="repo-path"
                type="text"
                value={path}
                onChange={(e) => setPath(e.target.value)}
                placeholder="/Users/you/projects/my-repo"
                className="mt-1.5 w-full rounded-lg border border-border bg-background px-3 py-2 font-mono text-sm outline-none transition focus:border-accent"
                autoFocus
              />
            </div>
          )}

          {tab === "github" && (
            <div>
              <label htmlFor="repo-url" className="block text-sm font-medium">
                GitHub repository URL
              </label>
              <input
                id="repo-url"
                type="url"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://github.com/owner/repository"
                className="mt-1.5 w-full rounded-lg border border-border bg-background px-3 py-2 font-mono text-sm outline-none transition focus:border-accent"
                autoFocus
              />
              <p className="mt-1 text-[11px] text-muted">
                Cloned read-only into GitScope&apos;s managed local data directory.
              </p>
            </div>
          )}

          {tab === "zip" && (
            <div>
              <label htmlFor="repo-zip" className="block text-sm font-medium">
                ZIP archive (.zip)
              </label>
              <input
                id="repo-zip"
                type="file"
                accept=".zip"
                onChange={(e) => setZipFile(e.target.files?.[0] || null)}
                className="mt-1.5 w-full rounded-lg border border-border bg-background px-3 py-2 text-xs file:mr-3 file:rounded file:border-0 file:bg-accent/15 file:px-2.5 file:py-1 file:text-xs file:font-medium file:text-accent"
              />
              <p className="mt-1 text-[11px] text-muted">
                Protected against path traversal. Max 100 MB.
              </p>
            </div>
          )}

          <div>
            <label htmlFor="repo-name" className="block text-sm font-medium">
              Display name <span className="font-normal text-muted">(optional)</span>
            </label>
            <input
              id="repo-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Defaults to folder or archive name"
              className="mt-1.5 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none transition focus:border-accent"
            />
          </div>

          {error && (
            <div className="flex items-start gap-2 rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-500 dark:text-red-400">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              disabled={loading}
              className="rounded-lg border border-border px-4 py-2 text-sm font-medium text-muted transition hover:bg-surface-muted hover:text-foreground"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="inline-flex items-center gap-2 rounded-lg bg-accent px-4 py-2 text-sm font-medium text-accent-foreground transition hover:opacity-90 disabled:opacity-60"
            >
              {loading && <Loader2 className="h-4 w-4 animate-spin" />}
              {loading ? "Analyzing…" : "Import & Analyze"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
