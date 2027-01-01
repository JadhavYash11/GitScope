"""Tests for authentication and admin user management endpoints."""
from __future__ import annotations

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.database.session import get_db
from app.main import app
from app.models.entities import User
from app.services.auth import hash_password, verify_password


def test_password_hashing_roundtrip() -> None:
    hashed = hash_password("Secret@123")
    assert hashed.startswith("scrypt$")
    assert verify_password("Secret@123", hashed) is True
    assert verify_password("wrong", hashed) is False


def test_register_login_me_flow(client: TestClient) -> None:
    # Register a new user
    reg = client.post(
        "/api/auth/register",
        json={"username": "Alice_01", "password": "password123"},
    )
    assert reg.status_code == 201, reg.text
    data = reg.json()
    assert data["token_type"] == "bearer"
    assert data["user"]["username"] == "alice_01"
    assert data["user"]["role"] == "user"
    token = data["access_token"]

    # Duplicate username rejected (case-insensitive)
    dup = client.post(
        "/api/auth/register",
        json={"username": "ALICE_01", "password": "password123"},
    )
    assert dup.status_code == 409

    # /api/auth/me works with valid bearer token
    me = client.get("/api/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert me.status_code == 200
    assert me.json()["username"] == "alice_01"

    # /api/auth/me rejects missing/invalid token
    assert client.get("/api/auth/me").status_code == 401
    assert client.get("/api/auth/me", headers={"Authorization": "Bearer invalid"}).status_code == 401

    # Login succeeds with valid credentials and fails with wrong password
    login_ok = client.post(
        "/api/auth/login",
        json={"username": "alice_01", "password": "password123"},
    )
    assert login_ok.status_code == 200
    login_bad = client.post(
        "/api/auth/login",
        json={"username": "alice_01", "password": "wrongpassword"},
    )
    assert login_bad.status_code == 401


def test_admin_endpoints_enforce_role_and_manage_users(client: TestClient) -> None:
    # Create a regular user first
    reg = client.post(
        "/api/auth/register",
        json={"username": "regular_user", "password": "password123"},
    )
    assert reg.status_code == 201
    user_token = reg.json()["access_token"]
    user_id = reg.json()["user"]["id"]

    # Regular user cannot access admin endpoints
    forbidden = client.get("/api/admin/users", headers={"Authorization": f"Bearer {user_token}"})
    assert forbidden.status_code == 403

    # Insert an admin user directly into the overridden test DB session
    db_gen = app.dependency_overrides[get_db]()
    db: Session = next(db_gen)
    try:
        admin = User(
            username="admin",
            password_hash=hash_password("admin@123"),
            role="admin",
            is_active=True,
        )
        db.add(admin)
        db.commit()
        db.refresh(admin)
        admin_id = admin.id
    finally:
        db.close()

    admin_login = client.post(
        "/api/auth/login",
        json={"username": "admin", "password": "admin@123"},
    )
    assert admin_login.status_code == 200
    admin_token = admin_login.json()["access_token"]
    admin_headers = {"Authorization": f"Bearer {admin_token}"}

    listing = client.get("/api/admin/users", headers=admin_headers)
    assert listing.status_code == 200
    body = listing.json()
    assert body["total_users"] == 2
    assert body["active_users"] == 2
    assert body["admin_count"] == 1
    assert {u["username"] for u in body["users"]} == {"admin", "regular_user"}

    # Admin cannot delete themselves
    self_del = client.delete(f"/api/admin/users/{admin_id}", headers=admin_headers)
    assert self_del.status_code == 400

    # Admin can delete another user
    del_resp = client.delete(f"/api/admin/users/{user_id}", headers=admin_headers)
    assert del_resp.status_code == 204

    after = client.get("/api/admin/users", headers=admin_headers).json()
    assert after["total_users"] == 1


def test_repository_isolation_and_admin_repo_counts(client: TestClient, sample_repo) -> None:
    # Unauthenticated access rejected
    assert client.get("/api/repositories").status_code == 401

    # Register two normal users and create an admin
    u1 = client.post("/api/auth/register", json={"username": "owner_one", "password": "password123"})
    assert u1.status_code == 201
    u1_headers = {"Authorization": f"Bearer {u1.json()['access_token']}"}

    u2 = client.post("/api/auth/register", json={"username": "owner_two", "password": "password123"})
    assert u2.status_code == 201
    u2_headers = {"Authorization": f"Bearer {u2.json()['access_token']}"}

    # User 1 imports a repository
    imp = client.post(
        "/api/repositories/import",
        json={"path": str(sample_repo), "name": "Private Repo"},
        headers=u1_headers,
    )
    assert imp.status_code == 201, imp.text
    repo_id = imp.json()["id"]

    # User 1 sees their own repo
    u1_repos = client.get("/api/repositories", headers=u1_headers)
    assert u1_repos.status_code == 200
    assert len(u1_repos.json()) == 1

    # User 2 sees zero repos and cannot read/delete User 1's repo
    u2_repos = client.get("/api/repositories", headers=u2_headers)
    assert u2_repos.status_code == 200
    assert u2_repos.json() == []
    assert client.get(f"/api/repositories/{repo_id}", headers=u2_headers).status_code == 404
    assert client.delete(f"/api/repositories/{repo_id}", headers=u2_headers).status_code == 404

    # Admin sees repo counts per user (NOT repo contents)
    db_gen = app.dependency_overrides[get_db]()
    db: Session = next(db_gen)
    try:
        db.add(
            User(
                username="admin_counter",
                password_hash=hash_password("admin@123"),
                role="admin",
                is_active=True,
            )
        )
        db.commit()
    finally:
        db.close()

    admin_token = client.post(
        "/api/auth/login",
        json={"username": "admin_counter", "password": "admin@123"},
    ).json()["access_token"]
    admin_headers = {"Authorization": f"Bearer {admin_token}"}

    # Admin's own /api/repositories is empty because the repo belongs to owner_one
    assert client.get("/api/repositories", headers=admin_headers).json() == []

    stats = client.get("/api/admin/users", headers=admin_headers).json()
    assert stats["total_repos"] == 1
    counts = {u["username"]: u["repo_count"] for u in stats["users"]}
    assert counts["owner_one"] == 1
    assert counts["owner_two"] == 0
    assert counts["admin_counter"] == 0


def test_cross_user_subresource_isolation_and_jwt_header_validation(
    client: TestClient, sample_repo
) -> None:
    import base64
    import hashlib
    import hmac
    import json
    from datetime import datetime, timedelta, timezone

    from app.config import get_auth_secret
    from app.services.auth import decode_access_token

    # Reject forged HS256 token with alg="none" header
    secret = get_auth_secret().encode("utf-8")
    b64 = lambda d: base64.urlsafe_b64encode(d).rstrip(b"=").decode("ascii")
    bad_header = b64(json.dumps({"alg": "none", "typ": "JWT"}).encode("utf-8"))
    exp = int((datetime.now(timezone.utc) + timedelta(hours=1)).timestamp())
    payload = b64(json.dumps({"sub": "1", "role": "admin", "exp": exp}).encode("utf-8"))
    sig = b64(hmac.new(secret, f"{bad_header}.{payload}".encode("ascii"), hashlib.sha256).digest())
    assert decode_access_token(f"{bad_header}.{payload}.{sig}") is None

    # Reject token with boolean exp
    ok_header = b64(json.dumps({"alg": "HS256", "typ": "JWT"}).encode("utf-8"))
    bool_payload = b64(json.dumps({"sub": "1", "role": "admin", "exp": True}).encode("utf-8"))
    bool_sig = b64(hmac.new(secret, f"{ok_header}.{bool_payload}".encode("ascii"), hashlib.sha256).digest())
    assert decode_access_token(f"{ok_header}.{bool_payload}.{bool_sig}") is None

    # Cross-user sub-resource isolation
    u1 = client.post("/api/auth/register", json={"username": "sub_owner", "password": "password123"})
    u2 = client.post("/api/auth/register", json={"username": "sub_other", "password": "password123"})
    u1_h = {"Authorization": f"Bearer {u1.json()['access_token']}"}
    u2_h = {"Authorization": f"Bearer {u2.json()['access_token']}"}

    imp = client.post(
        "/api/repositories/import",
        json={"path": str(sample_repo), "name": "Isolated Repo"},
        headers=u1_h,
    )
    assert imp.status_code == 201
    repo_id = imp.json()["id"]

    for endpoint in (
        f"/api/repositories/{repo_id}/overview",
        f"/api/repositories/{repo_id}/commits",
        f"/api/repositories/{repo_id}/contributors",
        f"/api/repositories/{repo_id}/files",
        f"/api/repositories/{repo_id}/graphs/commit-history",
        f"/api/repositories/{repo_id}/dependencies",
        f"/api/repositories/{repo_id}/coupling",
        f"/api/repositories/{repo_id}/analytics",
        f"/api/repositories/{repo_id}/evolution",
        f"/api/repositories/{repo_id}/learning-path",
        f"/api/repositories/{repo_id}/branches-explorer",
        f"/api/repositories/{repo_id}/snapshots/refs",
    ):
        assert client.get(endpoint, headers=u1_h).status_code == 200, endpoint
        assert client.get(endpoint, headers=u2_h).status_code == 404, endpoint
        assert client.get(endpoint).status_code == 401, endpoint
