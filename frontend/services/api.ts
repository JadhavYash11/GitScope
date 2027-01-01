import type {
  CommitDetail,
  CommitListResponse,
  ContributorInfo,
  FileListResponse,
  GraphResponse,
  RepositoryOverview,
  RepositorySummary,
} from "@/types/repository";
import type { AdminUsersResponse, AuthTokenResponse, AuthUser } from "@/types/auth";

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";
const AUTH_TOKEN_KEY = "gitscope_auth_token";

export function getStoredAuthToken(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(AUTH_TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setStoredAuthToken(token: string | null): void {
  if (typeof window === "undefined") return;
  try {
    if (token) {
      window.localStorage.setItem(AUTH_TOKEN_KEY, token);
    } else {
      window.localStorage.removeItem(AUTH_TOKEN_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const isFormData = init?.body instanceof FormData;
  const token = getStoredAuthToken();
  const authHeader: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: isFormData
      ? { ...authHeader, ...(init?.headers || {}) }
      : {
          "Content-Type": "application/json",
          ...authHeader,
          ...(init?.headers || {}),
        },
    cache: "no-store",
  });

  if (!res.ok) {
    let detail = `Request failed (${res.status})`;
    try {
      const data = await res.json();
      if (data && typeof data.detail === "string") {
        detail = data.detail;
      }
    } catch {
      // ignore non-JSON error body
    }
    throw new Error(detail);
  }

  if (res.status === 204) {
    return undefined as unknown as T;
  }
  return res.json() as Promise<T>;
}

export const api = {
  health: () =>
    request<{ status: string; service: string; version: string; phase: number; database: string }>(
      "/api/health"
    ),

  register: (username: string, password: string) =>
    request<AuthTokenResponse>("/api/auth/register", {
      method: "POST",
      body: JSON.stringify({ username, password }),
    }),

  login: (username: string, password: string) =>
    request<AuthTokenResponse>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ username, password }),
    }),

  getMe: () => request<AuthUser>("/api/auth/me"),

  listUsers: () => request<AdminUsersResponse>("/api/admin/users"),

  deleteUser: (userId: number) =>
    request<void>(`/api/admin/users/${userId}`, { method: "DELETE" }),

  listRepositories: () => request<RepositorySummary[]>("/api/repositories"),

  importRepository: (path: string, name?: string) =>
    request<RepositorySummary>("/api/repositories/import", {
      method: "POST",
      body: JSON.stringify({ path, name: name || undefined }),
    }),

  importGitHubRepository: (url: string, name?: string) =>
    request<RepositorySummary>("/api/repositories/import/github", {
      method: "POST",
      body: JSON.stringify({ url, name: name || undefined }),
    }),

  importZipRepository: (file: File, name?: string) => {
    const fd = new FormData();
    fd.append("file", file);
    if (name) fd.append("name", name);
    return request<RepositorySummary>("/api/repositories/import/zip", {
      method: "POST",
      body: fd,
    });
  },

  getRepositoryOverview: (repoId: number) =>
    request<RepositoryOverview>(`/api/repositories/${repoId}/overview`),

  refreshRepository: (repoId: number) =>
    request<RepositorySummary>(`/api/repositories/${repoId}/refresh`, { method: "POST" }),

  deleteRepository: (repoId: number) =>
    request<void>(`/api/repositories/${repoId}`, { method: "DELETE" }),

  listCommits: (
    repoId: number,
    params: {
      page?: number;
      pageSize?: number;
      search?: string;
      author?: string;
      mergesOnly?: boolean;
      commitType?: "all" | "merge" | "normal";
      dateFrom?: string;
      dateTo?: string;
    } = {}
  ) => {
    const qs = new URLSearchParams();
    if (params.page) qs.set("page", String(params.page));
    if (params.pageSize) qs.set("page_size", String(params.pageSize));
    if (params.search) qs.set("search", params.search);
    if (params.author) qs.set("author", params.author);
    if (params.mergesOnly) qs.set("merges_only", "true");
    if (params.commitType && params.commitType !== "all") qs.set("commit_type", params.commitType);
    if (params.dateFrom) qs.set("date_from", params.dateFrom);
    if (params.dateTo) qs.set("date_to", params.dateTo);
    const q = qs.toString();
    return request<CommitListResponse>(`/api/repositories/${repoId}/commits${q ? `?${q}` : ""}`);
  },

  getCommitDetail: (repoId: number, commitRef: string) =>
    request<CommitDetail>(`/api/repositories/${repoId}/commits/${encodeURIComponent(commitRef)}`),

  getCommitDiff: (repoId: number, commitRef: string, filePath?: string) => {
    const qs = filePath ? `?file_path=${encodeURIComponent(filePath)}` : "";
    return request<{ sha: string; short_sha: string; file_path: string | null; diff: string; truncated: boolean }>(
      `/api/repositories/${repoId}/commits/${encodeURIComponent(commitRef)}/diff${qs}`
    );
  },

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  getBranchesExplorer: (repoId: number) =>
    request<any>(`/api/repositories/${repoId}/branches-explorer`),

  listContributors: (repoId: number) =>
    request<ContributorInfo[]>(`/api/repositories/${repoId}/contributors`),

  listFiles: (
    repoId: number,
    params: {
      page?: number;
      pageSize?: number;
      search?: string;
      language?: string;
      sortBy?: "commits" | "path" | "size" | "churn";
      includeDeleted?: boolean;
    } = {}
  ) => {
    const qs = new URLSearchParams();
    if (params.page) qs.set("page", String(params.page));
    if (params.pageSize) qs.set("page_size", String(params.pageSize));
    if (params.search) qs.set("search", params.search);
    if (params.language) qs.set("language", params.language);
    if (params.sortBy) qs.set("sort_by", params.sortBy);
    if (params.includeDeleted) qs.set("include_deleted", "true");
    const q = qs.toString();
    return request<FileListResponse>(`/api/repositories/${repoId}/files${q ? `?${q}` : ""}`);
  },

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  getFileIntelligence: (repoId: number, fileId: number) =>
    request<any>(`/api/repositories/${repoId}/files/${fileId}/intelligence`),

  getCommitHistoryGraph: (repoId: number, limit = 250, branchSha?: string) => {
    const qs = new URLSearchParams({ limit: String(limit) });
    if (branchSha) qs.set("branch_sha", branchSha);
    return request<GraphResponse>(`/api/repositories/${repoId}/graphs/commit-history?${qs.toString()}`);
  },

  getGraph: (
    repoId: number,
    graphType: "static-dependencies" | "change-coupling" | "module-dependencies" | "contributor-network",
    limit = 120
  ) =>
    request<GraphResponse>(`/api/repositories/${repoId}/graphs/${graphType}?limit=${limit}`),

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  getDependencies: (repoId: number) => request<any>(`/api/repositories/${repoId}/dependencies`),
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  getCoupling: (repoId: number) => request<any>(`/api/repositories/${repoId}/coupling`),
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  getAnalytics: (repoId: number) => request<any>(`/api/repositories/${repoId}/analytics`),
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  getSnapshotRefs: (repoId: number) => request<any>(`/api/repositories/${repoId}/snapshots/refs`),
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  compareSnapshots: (repoId: number, refA: string, refB: string) =>
    request<any>(`/api/repositories/${repoId}/snapshots/compare`, {
      method: "POST",
      body: JSON.stringify({ ref_a: refA, ref_b: refB }),
    }),
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  getEvolution: (repoId: number) => request<any>(`/api/repositories/${repoId}/evolution`),
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  getLearningPath: (repoId: number) => request<any>(`/api/repositories/${repoId}/learning-path`),
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  updateLearningProgress: (repoId: number, stageKey: string, completed: boolean, score?: number) =>
    request<any>(`/api/repositories/${repoId}/learning-path/progress`, {
      method: "POST",
      body: JSON.stringify({ stage_key: stageKey, completed, score }),
    }),
};
