export interface AuthUser {
  id: number;
  username: string;
  role: "admin" | "user" | string;
  is_active: boolean;
  created_at: string;
  last_login_at: string | null;
}

export interface AuthTokenResponse {
  access_token: string;
  token_type: string;
  expires_in: number;
  user: AuthUser;
}

export interface AdminUserItem extends AuthUser {
  repo_count: number;
}

export interface AdminUsersResponse {
  total_users: number;
  active_users: number;
  admin_count: number;
  total_repos: number;
  users: AdminUserItem[];
}
