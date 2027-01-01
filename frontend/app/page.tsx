"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  FolderGit2,
  GitBranch,
  History,
  GraduationCap,
  Trash2,
  ArrowRight,
  Users,
  FileCode2,
  GitCommitHorizontal,
  AlertCircle,
  Plus,
} from "lucide-react";
import { api } from "@/services/api";
import type { RepositorySummary } from "@/types/repository";
import { ImportModal } from "@/components/common/ImportModal";
import { ThemeToggle } from "@/components/common/ThemeToggle";
import { useAuth } from "@/components/common/AuthProvider";
import { formatDate, formatNumber } from "@/lib/utils";

const HERO_VIDEO_URL =
  "https://designerstephen.github.io/public-assets/videos/serene-art-hero.mp4";

export default function LandingPage() {
  const router = useRouter();
  const { user, loading: authLoading, logout } = useAuth();
  const [repos, setRepos] = useState<RepositorySummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [backendError, setBackendError] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [videoFailed, setVideoFailed] = useState(false);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setPrefersReducedMotion(mq.matches);
    const listener = (e: MediaQueryListEvent) => setPrefersReducedMotion(e.matches);
    mq.addEventListener("change", listener);
    return () => mq.removeEventListener("change", listener);
  }, []);

  const loadRepos = async () => {
    if (!user) {
      setRepos([]);
      setBackendError(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    setBackendError(null);
    try {
      const data = await api.listRepositories();
      setRepos(data);
    } catch (err) {
      setBackendError(
        err instanceof Error
          ? err.message
          : "Cannot reach the GitScope backend at http://localhost:8000."
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (authLoading) return;
    loadRepos();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authLoading, user?.id]);

  const handleImported = (repo: RepositorySummary) => {
    setModalOpen(false);
    router.push(`/repos/${repo.id}`);
  };

  const handleDelete = async (e: React.MouseEvent, repoId: number, name: string) => {
    e.preventDefault();
    e.stopPropagation();
    if (!window.confirm(`Remove "${name}" from GitScope? Your local files will NOT be deleted.`)) {
      return;
    }
    try {
      await api.deleteRepository(repoId);
      setRepos((prev) => prev.filter((r) => r.id !== repoId));
    } catch (err) {
      window.alert(err instanceof Error ? err.message : "Failed to remove repository.");
    }
  };

  return (
    <div className="min-h-screen bg-background text-foreground">
      {/* Cinematic Full-Bleed Hero */}
      <section className="relative flex min-h-[88vh] w-full flex-col overflow-hidden bg-navy text-white">
        {/* Background Video with Graceful Fallback */}
        {!videoFailed && !prefersReducedMotion ? (
          <video
            className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-55"
            autoPlay
            loop
            muted
            playsInline
            preload="metadata"
            onError={() => setVideoFailed(true)}
            aria-hidden="true"
          >
            <source src={HERO_VIDEO_URL} type="video/mp4" />
          </video>
        ) : null}

        {/* Editorial Gradient Fallback & Contrast Scrim */}
        <div
          className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#0f172a]/75 via-[#0f172a]/55 to-[#0f172a]/90"
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgba(37,99,235,0.16),transparent_62%)]"
          aria-hidden="true"
        />

        {/* Minimal Navigation Overlay */}
        <header className="relative z-10 mx-auto flex h-20 w-full max-w-6xl items-center justify-between px-6 sm:px-10">
          <Link
            href="/"
            className="font-serif text-[28px] font-normal tracking-[-0.02em] text-white"
          >
            GitScope
          </Link>
          <nav className="flex items-center gap-6 text-[14px] text-white/85">
            <a href="#features" className="hidden transition-colors hover:text-white sm:inline">
              Approach
            </a>
            <a href="#repositories" className="hidden transition-colors hover:text-white sm:inline">
              Repositories ({repos.length})
            </a>
            {user ? (
              <>
                {user.role === "admin" ? (
                  <Link href="/admin" className="transition-colors hover:text-white">
                    Admin
                  </Link>
                ) : null}
                <button
                  type="button"
                  onClick={logout}
                  className="text-white/80 transition-colors hover:text-white"
                >
                  Sign Out
                </button>
              </>
            ) : (
              <Link href="/login" className="transition-colors hover:text-white">
                Sign In
              </Link>
            )}
            <ThemeToggle />
            <button
              type="button"
              onClick={() => (user ? setModalOpen(true) : router.push("/login"))}
              className="inline-flex items-center gap-1.5 rounded-full bg-white px-5 py-2 text-[13px] font-medium text-[#0f172a] transition-transform duration-200 hover:scale-[1.03]"
            >
              Import
            </button>
          </nav>
        </header>

        {/* Centered Editorial Hero */}
        <div className="relative z-10 mx-auto flex flex-1 max-w-4xl flex-col items-center justify-center px-6 pb-20 text-center">
          <p className="animate-fade-rise text-xs font-medium uppercase tracking-[0.22em] text-white/75">
            Local-First Software Intelligence
          </p>
          <h1 className="editorial-h1 animate-fade-rise animate-delay-1 mt-6 text-white">
            Understand the story behind your code.
          </h1>
          <p className="animate-fade-rise animate-delay-2 mt-7 max-w-2xl text-[16px] leading-[1.65] text-white/80 sm:text-[18px]">
            Explore how repositories evolve, discover hidden connections and understand the
            architecture behind the software you use.
          </p>
          <div className="animate-fade-rise animate-delay-3 mt-10 flex flex-wrap items-center justify-center gap-4">
            <button
              type="button"
              onClick={() => setModalOpen(true)}
              className="inline-flex items-center gap-2 rounded-full bg-white px-8 py-4 text-[15px] font-medium text-[#0f172a] transition-transform duration-200 ease-out hover:scale-[1.03]"
            >
              Explore your repository
              <ArrowRight className="h-4 w-4" />
            </button>
            <a
              href="#repositories"
              className="inline-flex items-center gap-2 rounded-full border border-white/30 bg-white/5 px-7 py-4 text-[15px] font-medium text-white backdrop-blur-sm transition-all duration-200 hover:scale-[1.02] hover:bg-white/15"
            >
              Browse imported
            </a>
          </div>
        </div>
      </section>

      {/* Three Differentiators — Spacious Editorial Grid */}
      <section id="features" className="mx-auto max-w-6xl px-6 py-24 sm:px-10">
        <div className="max-w-2xl">
          <p className="text-xs font-medium uppercase tracking-[0.2em] text-muted">
            One unified engine
          </p>
          <h2 className="editorial-h2 mt-3 text-foreground">
            History, architecture and learning — connected by evidence.
          </h2>
          <p className="mt-4 text-[16px] leading-[1.7] text-muted">
            Deterministic static parsing and read-only Git analysis. No LLMs, no guesswork, and no
            execution of imported repository code.
          </p>
        </div>

        <div className="mt-16 grid grid-cols-1 gap-10 border-t border-border pt-12 md:grid-cols-3">
          <div>
            <GitBranch className="h-5 w-5 stroke-[1.5] text-accent" />
            <h3 className="editorial-h3 mt-5 text-foreground">History meets architecture</h3>
            <p className="mt-3 text-[15px] leading-[1.7] text-muted">
              Select any file to view its Git commits, contributors, confirmed static imports and
              statistical co-change coupling side by side.
            </p>
          </div>
          <div>
            <History className="h-5 w-5 stroke-[1.5] text-accent" />
            <h3 className="editorial-h3 mt-5 text-foreground">Architecture evolution</h3>
            <p className="mt-3 text-[15px] leading-[1.7] text-muted">
              Compare any two commits, tags or branches from read-only Git objects to observe how
              modules, dependencies and complexity shifted over time.
            </p>
          </div>
          <div>
            <GraduationCap className="h-5 w-5 stroke-[1.5] text-accent" />
            <h3 className="editorial-h3 mt-5 text-foreground">Guided learning</h3>
            <p className="mt-3 text-[15px] leading-[1.7] text-muted">
              A calm, six-stage Beginner Mode built directly from your repository&apos;s real files
              and commits — alongside full technical depth in Developer Mode.
            </p>
          </div>
        </div>
      </section>

      {/* Imported Repositories */}
      <section id="repositories" className="border-t border-border bg-surface/50 py-24">
        <div className="mx-auto max-w-6xl px-6 sm:px-10">
          <div className="flex flex-wrap items-end justify-between gap-6">
            <div>
              <p className="text-xs font-medium uppercase tracking-[0.2em] text-muted">
                Local Workspace
              </p>
              <h2 className="editorial-h2 mt-2 text-foreground">Imported repositories</h2>
            </div>
            <button type="button" onClick={() => setModalOpen(true)} className="pill-cta">
              <Plus className="h-4 w-4" />
              Import repository
            </button>
          </div>

          {backendError && (
            <div className="mt-8 flex items-start gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-5 text-sm text-amber-700 dark:text-amber-300">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <div>
                <p className="font-medium">Backend connection issue</p>
                <p className="mt-1 text-xs opacity-90">
                  {backendError} Start the FastAPI server on port 8000 and refresh.
                </p>
              </div>
            </div>
          )}

          {loading ? (
            <div className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-2">
              {[1, 2].map((i) => (
                <div key={i} className="card h-44 animate-pulse bg-surface-muted/40" />
              ))}
            </div>
          ) : repos.length === 0 ? (
            <div className="card mt-10 flex flex-col items-center justify-center border-dashed py-20 text-center">
              <FolderGit2 className="h-10 w-10 stroke-[1.3] text-muted" />
              <h3 className="editorial-h3 mt-5 text-foreground">Begin your first exploration</h3>
              <p className="mt-2 max-w-md text-[15px] text-muted">
                Import a local Git repository, GitHub URL or ZIP archive to analyze its real
                history, dependencies and evolution.
              </p>
              <button
                type="button"
                onClick={() => setModalOpen(true)}
                className="pill-cta mt-8"
              >
                Explore your repository
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <div className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-2">
              {repos.map((repo) => (
                <Link
                  key={repo.id}
                  href={`/repos/${repo.id}`}
                  className="card group block p-7 transition-all duration-200 hover:border-foreground/30"
                >
                  <div className="flex items-start justify-between gap-4">
                    <div className="min-w-0">
                      <h3 className="truncate font-serif text-[28px] font-normal leading-tight text-foreground group-hover:text-accent">
                        {repo.name}
                      </h3>
                      <p
                        className="mt-1.5 truncate font-mono text-xs text-muted"
                        title={repo.source_path}
                      >
                        {repo.source_path}
                      </p>
                      {repo.path_exists === false && (
                        <p
                          className="mt-2 inline-flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-0.5 text-[11px] font-medium text-amber-700 dark:text-amber-300"
                          title="The local folder could not be found. Cached analysis is preserved."
                        >
                          <AlertCircle className="h-3 w-3 shrink-0" />
                          Local folder missing — cached data preserved
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={(e) => handleDelete(e, repo.id, repo.name)}
                      className="rounded-full p-2 text-muted opacity-0 transition hover:bg-rose-500/10 hover:text-rose-500 group-hover:opacity-100"
                      title="Remove from GitScope"
                      aria-label={`Remove ${repo.name}`}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>

                  <div className="mt-6 flex flex-wrap items-center gap-6 text-[13px] text-muted">
                    <span className="inline-flex items-center gap-1.5">
                      <GitCommitHorizontal className="h-3.5 w-3.5" />
                      {formatNumber(repo.total_commits)} commits
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <Users className="h-3.5 w-3.5" />
                      {formatNumber(repo.total_contributors)} contributors
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <FileCode2 className="h-3.5 w-3.5" />
                      {formatNumber(repo.total_files)} files
                    </span>
                  </div>

                  <div className="mt-6 flex items-center justify-between border-t border-border pt-4 text-xs text-muted">
                    <span>Analyzed {formatDate(repo.last_analyzed_at)}</span>
                    <span className="inline-flex items-center gap-1 font-medium text-foreground group-hover:text-accent">
                      Open workspace <ArrowRight className="h-3 w-3" />
                    </span>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>
      </section>

      <footer className="border-t border-border py-10">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-6 text-xs text-muted sm:px-10">
          <span className="font-serif text-lg text-foreground">GitScope</span>
          <span>Local-first · Deterministic static analysis · No AI models</span>
        </div>
      </footer>

      <ImportModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        onImported={handleImported}
      />
    </div>
  );
}
