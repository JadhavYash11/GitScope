"use client";

import React, { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { CheckCircle2, ArrowRight, Loader2 } from "lucide-react";
import { api } from "@/services/api";

export default function LearningHubPage() {
  const params = useParams<{ id: string }>();
  const repoId = Number(params.id);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [data, setData] = useState<any | null>(null);
  const [activeIdx, setActiveIdx] = useState(0);
  const [selectedOption, setSelectedOption] = useState<string | null>(null);
  const [checked, setChecked] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!Number.isFinite(repoId)) return;
    api
      .getLearningPath(repoId)
      .then((d) => setData(d))
      .finally(() => setLoading(false));
  }, [repoId]);

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center gap-2 text-sm text-muted">
        <Loader2 className="h-4 w-4 animate-spin" /> Loading learning journey…
      </div>
    );
  }

  if (!data) {
    return <div className="card p-6 text-sm text-muted">Learning path unavailable.</div>;
  }

  const stage = data.stages[activeIdx];
  const isCorrect = selectedOption === stage.knowledge_check.correct_answer;

  const handleVerify = async () => {
    if (!selectedOption) return;
    setChecked(true);
    if (selectedOption === stage.knowledge_check.correct_answer) {
      const updated = await api.updateLearningProgress(repoId, stage.key, true, 100);
      setData(updated);
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-10 pb-12">
      <header className="flex flex-wrap items-end justify-between gap-6 border-b border-border pb-6">
        <div>
          <p className="text-xs uppercase tracking-[0.18em] text-muted">
            Beginner Mode · Deterministic
          </p>
          <h1 className="editorial-h2 mt-2 text-foreground">Learning hub</h1>
          <p className="mt-1 max-w-xl text-sm text-muted">{data.engine_note}</p>
        </div>

        <Link href={`/repos/${repoId}`} className="pill-secondary">
          Developer Mode <ArrowRight className="h-4 w-4" />
        </Link>
      </header>

      {/* Subtle Progress Line */}
      <div className="space-y-2">
        <div className="flex items-center justify-between text-xs uppercase tracking-[0.14em] text-muted">
          <span>
            {data.completed_stages} of {data.total_stages} chapters completed
          </span>
          <span className="font-mono text-foreground">{data.completion_percentage}%</span>
        </div>
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-muted">
          <div
            className="h-full rounded-full bg-accent transition-all duration-300"
            style={{ width: `${data.completion_percentage}%` }}
          />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        {/* Chapter List */}
        <aside className="space-y-1 lg:col-span-4">
          {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
          {data.stages.map((st: any, idx: number) => (
            <button
              key={st.key}
              type="button"
              onClick={() => {
                setActiveIdx(idx);
                setSelectedOption(null);
                setChecked(false);
              }}
              className={`flex w-full items-start justify-between gap-3 rounded-2xl border px-5 py-4 text-left transition ${
                idx === activeIdx
                  ? "border-foreground/25 bg-surface"
                  : "border-transparent hover:bg-surface/60"
              }`}
            >
              <div>
                <p className="text-[11px] uppercase tracking-[0.16em] text-muted">
                  Chapter 0{st.number}
                </p>
                <p className="mt-1 font-serif text-xl font-normal text-foreground">{st.title}</p>
                <p className="mt-0.5 text-xs text-muted">{st.subtitle}</p>
              </div>
              {st.completed && <CheckCircle2 className="mt-1 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />}
            </button>
          ))}
        </aside>

        {/* Editorial Lesson Canvas */}
        <section className="space-y-8 lg:col-span-8">
          <article className="card p-8 space-y-6">
            <div>
              <p className="text-xs uppercase tracking-[0.18em] text-accent">
                Chapter 0{stage.number} · {stage.subtitle}
              </p>
              <h2 className="editorial-h2 mt-2 text-foreground">{stage.title}</h2>
              <p className="mt-4 text-[17px] leading-[1.75] text-foreground/90">{stage.summary}</p>
            </div>

            <div className="rounded-2xl border border-border bg-surface-muted/40 p-5 text-sm">
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted">
                Try it in your repository
              </p>
              <p className="mt-2 leading-relaxed text-foreground/90">{stage.task}</p>
              <div className="mt-4 flex flex-wrap gap-2">
                {stage.key === "stage_1_repository" && (
                  <Link href={`/repos/${repoId}`} className="pill-secondary !px-4 !py-1.5 !text-xs">
                    Open Overview <ArrowRight className="h-3 w-3" />
                  </Link>
                )}
                {stage.key === "stage_2_contributors" && (
                  <Link href={`/repos/${repoId}/relationships`} className="pill-secondary !px-4 !py-1.5 !text-xs">
                    Open Contributor Network <ArrowRight className="h-3 w-3" />
                  </Link>
                )}
                {stage.key === "stage_3_history" && (
                  <Link href={`/repos/${repoId}/history`} className="pill-secondary !px-4 !py-1.5 !text-xs">
                    Open History Explorer <ArrowRight className="h-3 w-3" />
                  </Link>
                )}
                {stage.key === "stage_4_connections" && (
                  <>
                    <Link href={`/repos/${repoId}/files`} className="pill-secondary !px-4 !py-1.5 !text-xs">
                      Open File Intelligence <ArrowRight className="h-3 w-3" />
                    </Link>
                    {stage.evidence?.top_dependency?.source && (
                      <Link
                        href={`/repos/${repoId}/files?file=${encodeURIComponent(stage.evidence.top_dependency.source)}`}
                        className="pill-secondary !px-4 !py-1.5 !text-xs font-mono"
                      >
                        Inspect {stage.evidence.top_dependency.source.split("/").pop()} <ArrowRight className="h-3 w-3" />
                      </Link>
                    )}
                  </>
                )}
                {stage.key === "stage_5_architecture" && (
                  <Link href={`/repos/${repoId}/relationships`} className="pill-secondary !px-4 !py-1.5 !text-xs">
                    Open Graph Explorer <ArrowRight className="h-3 w-3" />
                  </Link>
                )}
                {stage.key === "stage_6_evolution" && (
                  <Link href={`/repos/${repoId}/evolution`} className="pill-secondary !px-4 !py-1.5 !text-xs">
                    Open Evolution Studio <ArrowRight className="h-3 w-3" />
                  </Link>
                )}
              </div>
            </div>

            <div className="space-y-4 border-t border-border pt-6">
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted">
                Knowledge check
              </p>
              <p className="text-[16px] font-medium text-foreground">
                {stage.knowledge_check.question}
              </p>
              <div className="space-y-2.5">
                {stage.knowledge_check.options.map((opt: string) => (
                  <label
                    key={opt}
                    className={`flex cursor-pointer items-center gap-3 rounded-xl border px-4 py-3 text-sm transition ${
                      selectedOption === opt
                        ? "border-accent bg-accent/10"
                        : "border-border hover:bg-surface-muted/50"
                    }`}
                  >
                    <input
                      type="radio"
                      name="kc"
                      checked={selectedOption === opt}
                      onChange={() => {
                        setSelectedOption(opt);
                        setChecked(false);
                      }}
                    />
                    <span>{opt}</span>
                  </label>
                ))}
              </div>
              <button
                type="button"
                onClick={handleVerify}
                disabled={!selectedOption}
                className="pill-cta !px-6 !py-2.5"
              >
                Check answer
              </button>
              {checked && (
                <div
                  className={`rounded-xl border p-4 text-sm ${
                    isCorrect
                      ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                      : "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300"
                  }`}
                >
                  <p className="font-semibold">
                    {isCorrect ? "Correct — chapter marked complete." : "Not quite — give it another try."}
                  </p>
                  <p className="mt-1 text-xs opacity-90">{stage.knowledge_check.explanation}</p>
                </div>
              )}
            </div>
          </article>

          {/* Editorial Glossary */}
          <div className="card p-7">
            <h3 className="editorial-h3 text-foreground">Glossary</h3>
            <dl className="mt-5 grid grid-cols-1 gap-x-8 gap-y-5 sm:grid-cols-2 text-sm">
              {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
              {data.glossary.map((g: any) => (
                <div key={g.term} className="border-t border-border/70 pt-3">
                  <dt className="font-medium text-foreground">{g.term}</dt>
                  <dd className="mt-1 text-xs leading-relaxed text-muted">{g.definition}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>
      </div>
    </div>
  );
}
