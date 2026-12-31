"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { AlertCircle, Loader2 } from "lucide-react";
import { api } from "@/services/api";
import type { RepositoryOverview } from "@/types/repository";
import { OverviewView } from "@/components/dashboard/OverviewView";

export default function RepositoryOverviewPage() {
  const params = useParams<{ id: string }>();
  const repoId = Number(params.id);

  const [overview, setOverview] = useState<RepositoryOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.getRepositoryOverview(repoId);
      setOverview(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load repository overview.");
    } finally {
      setLoading(false);
    }
  }, [repoId]);

  useEffect(() => {
    if (Number.isFinite(repoId)) load();
  }, [repoId, load]);

  const handleRefresh = async () => {
    setRefreshing(true);
    setError(null);
    try {
      await api.refreshRepository(repoId);
      const data = await api.getRepositoryOverview(repoId);
      setOverview(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to refresh repository.");
    } finally {
      setRefreshing(false);
    }
  };

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center gap-2 text-sm text-muted">
        <Loader2 className="h-4 w-4 animate-spin" />
        Loading repository overview…
      </div>
    );
  }

  if (error || !overview) {
    return (
      <div className="card mx-auto mt-10 max-w-lg p-6">
        <div className="flex items-start gap-2.5 text-rose-500">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
          <div>
            <h2 className="font-semibold">Unable to load repository</h2>
            <p className="mt-1 text-xs text-muted">{error || "Repository not found."}</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <OverviewView
      overview={overview}
      onRefresh={handleRefresh}
      refreshing={refreshing}
    />
  );
}
