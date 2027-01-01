"use client";

import React, { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { useAuth } from "@/components/common/AuthProvider";
import { Sidebar } from "@/components/common/Sidebar";
import { api } from "@/services/api";

export default function RepoWorkspaceLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const router = useRouter();
  const params = useParams<{ id: string }>();
  const { user, loading: authLoading } = useAuth();
  const repoId = params.id;
  const [repoName, setRepoName] = useState<string | undefined>(undefined);

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      router.replace("/login");
      return;
    }
    const idNum = Number(repoId);
    if (!Number.isFinite(idNum)) return;
    api
      .getRepositoryOverview(idNum)
      .then((ov) => setRepoName(ov.repository.name))
      .catch(() => undefined);
  }, [authLoading, user, repoId, router]);

  if (authLoading || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background text-sm text-muted">
        Loading workspace...
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground lg:h-screen lg:flex-row lg:overflow-hidden">
      <Sidebar repoId={repoId} repoName={repoName} />
      <main className="flex-1 overflow-y-auto px-5 py-6 sm:px-8 lg:px-10 lg:py-8">
        {children}
      </main>
    </div>
  );
}
