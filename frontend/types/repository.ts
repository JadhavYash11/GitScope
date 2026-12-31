export interface RepositorySummary {
  id: number;
  name: string;
  source_type: string;
  source_path: string;
  default_branch: string | null;
  status: string;
  progress: number;
  progress_message: string | null;
  error_message: string | null;
  total_commits: number;
  total_contributors: number;
  total_files: number;
  total_branches: number;
  total_tags: number;
  total_additions: number;
  total_deletions: number;
  head_commit_sha: string | null;
  first_commit_at: string | null;
  last_commit_at: string | null;
  last_analyzed_at: string | null;
  created_at: string;
  path_exists?: boolean;
}

export interface LanguageStat {
  language: string;
  files: number;
  bytes: number;
  percentage: number;
}

export interface DirectoryStat {
  directory: string;
  files: number;
  commits: number;
}

export interface BranchInfo {
  id: number;
  name: string;
  commit_sha: string;
  is_default: boolean;
  is_remote: boolean;
}

export interface TagInfo {
  id: number;
  name: string;
  commit_sha: string;
  tagged_at: string | null;
}

export interface ContributorInfo {
  id: number;
  name: string;
  email: string;
  commit_count: number;
  additions: number;
  deletions: number;
  first_commit_at: string | null;
  last_commit_at: string | null;
}

export interface FileChangeInfo {
  id: number;
  file_id: number | null;
  file_path: string;
  old_path: string | null;
  change_type: string;
  additions: number;
  deletions: number;
  is_binary: boolean;
}

export interface CommitInfo {
  id: number;
  sha: string;
  short_sha: string;
  author_id: number | null;
  author_name: string;
  author_email: string;
  subject: string;
  message: string;
  authored_at: string;
  committed_at: string;
  parent_shas: string[];
  is_merge: boolean;
  files_changed_count: number;
  additions: number;
  deletions: number;
  refs: string[];
}

export interface CommitDetail extends CommitInfo {
  file_changes: FileChangeInfo[];
}

export interface CommitListResponse {
  items: CommitInfo[];
  total: number;
  page: number;
  page_size: number;
  has_more: boolean;
}

export interface FileInfo {
  id: number;
  path: string;
  name: string;
  directory: string;
  extension: string;
  language: string;
  size_bytes: number;
  is_tracked: boolean;
  commit_count: number;
  total_additions: number;
  total_deletions: number;
  last_modified_at: string | null;
  last_commit_sha: string | null;
}

export interface FileListResponse {
  items: FileInfo[];
  total: number;
  page: number;
  page_size: number;
  has_more: boolean;
}

export interface FileHistoryEntry {
  commit_id: number;
  sha: string;
  short_sha: string;
  author_name: string;
  author_email: string;
  subject: string;
  committed_at: string;
  change_type: string;
  additions: number;
  deletions: number;
  old_path: string | null;
  is_binary: boolean;
}

export interface FileIntelligenceBasic {
  file: FileInfo;
  history: FileHistoryEntry[];
  contributors: Array<{
    name: string;
    email: string;
    commits: number;
    additions: number;
    deletions: number;
  }>;
  phase_status: Record<string, string>;
}

export interface ActivityBucket {
  date: string;
  commits: number;
  additions: number;
  deletions: number;
}

export interface RepositoryOverview {
  repository: RepositorySummary;
  languages: LanguageStat[];
  entry_points: string[];
  top_directories: DirectoryStat[];
  branches: BranchInfo[];
  tags: TagInfo[];
  top_contributors: ContributorInfo[];
  recent_commits: CommitInfo[];
  activity_timeline: ActivityBucket[];
  health: {
    has_readme: boolean;
    has_tests_directory: boolean;
    merge_commit_count: number;
    merge_ratio: number;
    avg_files_per_commit: number;
    timeline_granularity: string;
    single_contributor_warning: boolean;
  };
}

export interface GraphNode {
  id: string;
  label: string;
  data: {
    id: number;
    sha: string;
    short_sha: string;
    subject: string;
    author_name: string;
    author_email: string;
    committed_at: string;
    is_merge: boolean;
    files_changed_count: number;
    additions: number;
    deletions: number;
    refs: string[];
    parent_shas: string[];
    lane: number;
    row: number;
    color: string;
    has_refs: boolean;
    evidence_kind: string;
    directory?: string;
    path?: string;
    email?: string;
    commit_count?: number;
    [key: string]: unknown;
  };
}

export interface GraphEdge {
  id: string;
  source: string;
  target: string;
  data: {
    is_merge_edge?: boolean;
    parent_index?: number;
    color?: string;
    evidence_kind?: string;
    weight?: number;
    label?: string;
    [key: string]: unknown;
  };
}

export interface GraphResponse {
  graph_type: string;
  repository_id: number;
  nodes: GraphNode[];
  edges: GraphEdge[];
  meta: {
    total_nodes: number;
    total_edges: number;
    lane_count: number;
    truncated: boolean;
    total_repository_commits: number;
    evidence_note: string;
  };
}
