"""Pydantic schemas for GitScope API requests and responses."""
from __future__ import annotations

from datetime import datetime
from typing import Any, Dict, List, Optional

from pydantic import BaseModel, ConfigDict, Field


class ImportRepositoryRequest(BaseModel):
    path: str = Field(..., min_length=1, description="Absolute path to a local Git repository.")
    name: Optional[str] = Field(default=None, max_length=255, description="Optional display name.")


class RepositorySummary(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    source_type: str
    source_path: str
    default_branch: Optional[str] = None
    status: str
    progress: int
    progress_message: Optional[str] = None
    error_message: Optional[str] = None
    total_commits: int
    total_contributors: int
    total_files: int
    total_branches: int
    total_tags: int
    total_additions: int
    total_deletions: int
    head_commit_sha: Optional[str] = None
    first_commit_at: Optional[datetime] = None
    last_commit_at: Optional[datetime] = None
    last_analyzed_at: Optional[datetime] = None
    created_at: datetime
    path_exists: bool = True


class LanguageStat(BaseModel):
    language: str
    files: int
    bytes: int
    percentage: float


class DirectoryStat(BaseModel):
    directory: str
    files: int
    commits: int


class BranchInfo(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    commit_sha: str
    is_default: bool
    is_remote: bool


class TagInfo(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    commit_sha: str
    tagged_at: Optional[datetime] = None


class ContributorInfo(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    email: str
    commit_count: int
    additions: int
    deletions: int
    first_commit_at: Optional[datetime] = None
    last_commit_at: Optional[datetime] = None


class FileChangeInfo(BaseModel):
    id: int
    file_id: Optional[int] = None
    file_path: str
    old_path: Optional[str] = None
    change_type: str
    additions: int
    deletions: int
    is_binary: bool


class CommitInfo(BaseModel):
    id: int
    sha: str
    short_sha: str
    author_id: Optional[int] = None
    author_name: str
    author_email: str
    subject: str
    message: str
    authored_at: datetime
    committed_at: datetime
    parent_shas: List[str]
    is_merge: bool
    files_changed_count: int
    additions: int
    deletions: int
    refs: List[str]


class CommitDetail(CommitInfo):
    file_changes: List[FileChangeInfo]


class CommitListResponse(BaseModel):
    items: List[CommitInfo]
    total: int
    page: int
    page_size: int
    has_more: bool


class FileInfo(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    path: str
    name: str
    directory: str
    extension: str
    language: str
    size_bytes: int
    is_tracked: bool
    commit_count: int
    total_additions: int
    total_deletions: int
    last_modified_at: Optional[datetime] = None
    last_commit_sha: Optional[str] = None


class FileListResponse(BaseModel):
    items: List[FileInfo]
    total: int
    page: int
    page_size: int
    has_more: bool


class FileHistoryEntry(BaseModel):
    commit_id: int
    sha: str
    short_sha: str
    author_name: str
    author_email: str
    subject: str
    committed_at: datetime
    change_type: str
    additions: int
    deletions: int
    old_path: Optional[str] = None
    is_binary: bool


class FileIntelligenceBasic(BaseModel):
    file: FileInfo
    history: List[FileHistoryEntry]
    contributors: List[Dict[str, Any]]
    phase_status: Dict[str, str]


class ActivityBucket(BaseModel):
    date: str
    commits: int
    additions: int
    deletions: int


class RepositoryOverview(BaseModel):
    repository: RepositorySummary
    languages: List[LanguageStat]
    entry_points: List[str]
    top_directories: List[DirectoryStat]
    branches: List[BranchInfo]
    tags: List[TagInfo]
    top_contributors: List[ContributorInfo]
    recent_commits: List[CommitInfo]
    activity_timeline: List[ActivityBucket]
    health: Dict[str, Any]


class GraphNode(BaseModel):
    id: str
    label: str
    data: Dict[str, Any]


class GraphEdge(BaseModel):
    id: str
    source: str
    target: str
    data: Dict[str, Any] = Field(default_factory=dict)


class GraphResponse(BaseModel):
    graph_type: str
    repository_id: int
    nodes: List[GraphNode]
    edges: List[GraphEdge]
    meta: Dict[str, Any]
