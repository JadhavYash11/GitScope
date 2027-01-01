"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  FolderGit2,
  LogOut,
  RefreshCw,
  Shield,
  Trash2,
  UserCheck,
  Users,
} from "lucide-react";
import { useAuth } from "@/components/common/AuthProvider";
import { ThemeToggle } from "@/components/common/ThemeToggle";
import { api } from "@/services/api";
import type { AdminUsersResponse } from "@/types/auth";
import { formatDate } from "@/lib/utils";

export default function AdminPage() {
  const router = useRouter();
  const { user, loading: authLoading, logout } = useAuth();
  const [data, setData] = useState<AdminUsersResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const resp = await api.listUsers();
      setData(resp);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load users.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      router.replace("/login");
      return;
    }
    if (user.role !== "admin") {
      setLoading(false);
      setError("Admin access required to view this page.");
      return;
    }
    loadUsers();
  }, [authLoading, user, router, loadUsers]);

  const handleDelete = async (userId: number, username: string) => {
    if (!window.confirm(`Delete user "${username}"? This cannot be undone.`)) {
      return;
    }
    setDeletingId(userId);
    setError(null);
    try {
      await api.deleteUser(userId);
      await loadUsers();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete user.");
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="border-b border-border bg-surface">
        <div className="mx-auto flex h-20 w-full max-w-6xl items-center justify-between px-6 sm:px-10">
          <div className="flex items-center gap-5">
            <Link
              href="/"
              className="inline-flex items-center gap-2 text-sm text-muted transition-colors hover:text-foreground"
            >
              <ArrowLeft className="h-4 w-4" />
              GitScope
            </Link>
            <span className="h-5 w-px bg-border" aria-hidden="true" />
            <div className="flex items-center gap-2 text-sm font-medium text-foreground">
              <Shield className="h-4 w-4 text-accent" />
              Admin Console
            </div>
          </div>

          <div className="flex items-center gap-4">
            {user ? <span className="hidden text-sm text-muted sm:inline">{user.username}</span> : null}
            <ThemeToggle />
            <button
              type="button"
              onClick={() => {
                logout();
                router.push("/login");
              }}
              className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface px-4 py-2 text-xs font-medium text-foreground transition-colors hover:bg-surface-muted"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign Out
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-6 py-12 sm:px-10">
        <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-medium uppercase tracking-[0.18em] text-muted">
              User Management
            </p>
            <h1 className="editorial-h2 mt-2 text-foreground">Registered Users</h1>
          </div>
          {user?.role === "admin" ? (
            <button
              type="button"
              onClick={loadUsers}
              disabled={loading}
              className="pill-secondary"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
              Refresh
            </button>
          ) : null}
        </div>

        {error ? (
          <div className="mb-6 flex items-start gap-2.5 rounded-2xl border border-red-500/30 bg-red-500/10 px-5 py-4 text-sm text-red-600 dark:text-red-300">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        ) : null}

        {user?.role === "admin" && data ? (
          <>
            <div className="mb-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="card p-6">
                <div className="flex items-center justify-between">
                  <span className="text-sm text-muted">Total Users</span>
                  <Users className="h-4 w-4 text-accent" />
                </div>
                <p className="mt-3 font-serif text-4xl text-foreground">{data.total_users}</p>
              </div>
              <div className="card p-6">
                <div className="flex items-center justify-between">
                  <span className="text-sm text-muted">Active Users</span>
                  <UserCheck className="h-4 w-4 text-emerald-500" />
                </div>
                <p className="mt-3 font-serif text-4xl text-foreground">{data.active_users}</p>
              </div>
              <div className="card p-6">
                <div className="flex items-center justify-between">
                  <span className="text-sm text-muted">Admins</span>
                  <Shield className="h-4 w-4 text-amber-500" />
                </div>
                <p className="mt-3 font-serif text-4xl text-foreground">{data.admin_count}</p>
              </div>
              <div className="card p-6">
                <div className="flex items-center justify-between">
                  <span className="text-sm text-muted">Total Repos</span>
                  <FolderGit2 className="h-4 w-4 text-accent" />
                </div>
                <p className="mt-3 font-serif text-4xl text-foreground">{data.total_repos}</p>
              </div>
            </div>

            <div className="card overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-border bg-surface-muted/60 text-xs uppercase tracking-wider text-muted">
                    <tr>
                      <th className="px-6 py-3.5 font-medium">Username</th>
                      <th className="px-6 py-3.5 font-medium">Role</th>
                      <th className="px-6 py-3.5 font-medium">Repos</th>
                      <th className="px-6 py-3.5 font-medium">Status</th>
                      <th className="px-6 py-3.5 font-medium">Created</th>
                      <th className="px-6 py-3.5 font-medium">Last Login</th>
                      <th className="px-6 py-3.5 text-right font-medium">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {data.users.map((u) => (
                      <tr key={u.id} className="transition-colors hover:bg-surface-muted/40">
                        <td className="px-6 py-4 font-medium text-foreground">{u.username}</td>
                        <td className="px-6 py-4">
                          <span
                            className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${
                              u.role === "admin"
                                ? "bg-amber-500/15 text-amber-600 dark:text-amber-300"
                                : "bg-surface-muted text-muted"
                            }`}
                          >
                            {u.role}
                          </span>
                        </td>
                        <td className="px-6 py-4 font-medium text-foreground">{u.repo_count}</td>
                        <td className="px-6 py-4">
                          <span
                            className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${
                              u.is_active
                                ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-300"
                                : "bg-red-500/15 text-red-600 dark:text-red-300"
                            }`}
                          >
                            {u.is_active ? "Active" : "Disabled"}
                          </span>
                        </td>
                        <td className="px-6 py-4 text-muted">{formatDate(u.created_at)}</td>
                        <td className="px-6 py-4 text-muted">
                          {u.last_login_at ? formatDate(u.last_login_at) : "Never"}
                        </td>
                        <td className="px-6 py-4 text-right">
                          {u.id !== user.id ? (
                            <button
                              type="button"
                              disabled={deletingId === u.id}
                              onClick={() => handleDelete(u.id, u.username)}
                              className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-red-600 transition-colors hover:bg-red-500/10 disabled:opacity-50 dark:text-red-400"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              Delete
                            </button>
                          ) : (
                            <span className="text-xs text-muted">You</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        ) : loading ? (
          <div className="card p-10 text-center text-sm text-muted">Loading users...</div>
        ) : null}
      </main>
    </div>
  );
}
