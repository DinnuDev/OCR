import pytest

@pytest.mark.integration
@pytest.mark.admin
class TestAdminUserManagement:
    def test_list_users_requires_admin(self, client, regular_user):
        from app.auth import create_access_token
        from app.database import db_create_user_rbac
        # Ensure regular user exists in DB so auth check reaches role check
        db_create_user_rbac(
            username=regular_user["username"],
            password_hash="hash",
            roles=["user"],
            permissions=[],
            mfa_enabled=False,
        )
        token = create_access_token(regular_user["username"])
        
        response = client.get("/admin/users", headers={
            "Authorization": f"Bearer {token}"
        })
        
        assert response.status_code == 403

    def test_list_users_returns_all_users(self, client, admin_user):
        setup_response = client.post("/auth/setup", json={
            "username": admin_user["username"],
            "password": admin_user["password"]
        })
        
        from app.auth import save_users, load_users
        users = load_users()
        users["user2"] = {
            "username": "user2",
            "password_hash": "hash",
            "roles": ["user"]
        }
        save_users(users)
        
        from app.auth import create_access_token
        token = create_access_token(admin_user["username"])
        
        response = client.get("/admin/users", headers={
            "Authorization": f"Bearer {token}"
        })
        
        assert response.status_code == 200
        data = response.json()
        assert len(data) >= 2

    def test_create_user_with_valid_data(self, client, admin_user):
        client.post("/auth/setup", json={
            "username": admin_user["username"],
            "password": admin_user["password"]
        })
        
        from app.auth import create_access_token
        token = create_access_token(admin_user["username"])
        
        response = client.post("/admin/users", headers={
            "Authorization": f"Bearer {token}"
        }, json={
            "username": "newuser",
            "password": "password123",
            "roles": ["user"],
            "permissions": ["dashboard"]
        })
        
        assert response.status_code == 201

    def test_create_user_rejects_duplicate_username(self, client, admin_user):
        client.post("/auth/setup", json={
            "username": admin_user["username"],
            "password": admin_user["password"]
        })
        
        from app.auth import create_access_token
        token = create_access_token(admin_user["username"])
        
        response = client.post("/admin/users", headers={
            "Authorization": f"Bearer {token}"
        }, json={
            "username": admin_user["username"],
            "password": "password123"
        })
        
        assert response.status_code == 409

    def test_create_user_validates_password_length(self, client, admin_user):
        client.post("/auth/setup", json={
            "username": admin_user["username"],
            "password": admin_user["password"]
        })
        
        from app.auth import create_access_token
        token = create_access_token(admin_user["username"])
        
        response = client.post("/admin/users", headers={
            "Authorization": f"Bearer {token}"
        }, json={
            "username": "newuser",
            "password": "short"
        })
        
        assert response.status_code == 400

    def test_update_user_profile(self, client, admin_user):
        client.post("/auth/setup", json={
            "username": admin_user["username"],
            "password": admin_user["password"]
        })
        
        from app.auth import create_access_token
        token = create_access_token(admin_user["username"])
        
        response = client.put(f"/admin/users/{admin_user['username']}", headers={
            "Authorization": f"Bearer {token}"
        }, json={
            "display_name": "Admin User",
            "email": "admin@example.com"
        })
        
        assert response.status_code == 200

    def test_update_user_password(self, client, admin_user):
        client.post("/auth/setup", json={
            "username": admin_user["username"],
            "password": admin_user["password"]
        })
        
        from app.auth import create_access_token
        token = create_access_token(admin_user["username"])
        
        response = client.put(f"/admin/users/{admin_user['username']}", headers={
            "Authorization": f"Bearer {token}"
        }, json={
            "password": "newpassword123"
        })
        
        assert response.status_code == 200

    def test_update_user_roles(self, client, admin_user):
        client.post("/auth/setup", json={
            "username": admin_user["username"],
            "password": admin_user["password"]
        })
        
        from app.auth import create_access_token, save_users, load_users
        users = load_users()
        users["testuser"] = {
            "username": "testuser",
            "password_hash": "hash",
            "roles": ["user"]
        }
        save_users(users)
        
        token = create_access_token(admin_user["username"])
        
        response = client.put("/admin/users/testuser", headers={
            "Authorization": f"Bearer {token}"
        }, json={
            "roles": ["admin", "user"]
        })
        
        assert response.status_code == 200

    def test_update_nonexistent_user(self, client, admin_user):
        client.post("/auth/setup", json={
            "username": admin_user["username"],
            "password": admin_user["password"]
        })
        
        from app.auth import create_access_token
        token = create_access_token(admin_user["username"])
        
        response = client.put("/admin/users/ghost", headers={
            "Authorization": f"Bearer {token}"
        }, json={
            "display_name": "Ghost User"
        })
        
        assert response.status_code == 404

    def test_delete_user(self, client, admin_user):
        client.post("/auth/setup", json={
            "username": admin_user["username"],
            "password": admin_user["password"]
        })
        
        from app.auth import create_access_token, save_users, load_users
        users = load_users()
        users["deleteuser"] = {
            "username": "deleteuser",
            "password_hash": "hash",
            "roles": ["user"]
        }
        save_users(users)
        
        token = create_access_token(admin_user["username"])
        
        response = client.delete("/admin/users/deleteuser", headers={
            "Authorization": f"Bearer {token}"
        })
        
        assert response.status_code == 200

    def test_delete_nonexistent_user(self, client, admin_user):
        client.post("/auth/setup", json={
            "username": admin_user["username"],
            "password": admin_user["password"]
        })
        
        from app.auth import create_access_token
        token = create_access_token(admin_user["username"])
        
        response = client.delete("/admin/users/ghost", headers={
            "Authorization": f"Bearer {token}"
        })
        
        assert response.status_code == 404

    def test_prevent_self_deletion(self, client, admin_user):
        client.post("/auth/setup", json={
            "username": admin_user["username"],
            "password": admin_user["password"]
        })
        
        from app.auth import create_access_token
        token = create_access_token(admin_user["username"])
        
        response = client.delete(f"/admin/users/{admin_user['username']}", headers={
            "Authorization": f"Bearer {token}"
        })
        
        assert response.status_code == 400

@pytest.mark.integration
@pytest.mark.admin
class TestAdminRBAC:
    def test_update_user_permissions(self, client, admin_user):
        client.post("/auth/setup", json={
            "username": admin_user["username"],
            "password": admin_user["password"]
        })
        
        from app.auth import create_access_token
        token = create_access_token(admin_user["username"])
        
        response = client.put(f"/admin/users/{admin_user['username']}", headers={
            "Authorization": f"Bearer {token}"
        }, json={
            "permissions": ["dashboard", "upload", "documents"]
        })
        
        assert response.status_code == 200

    def test_toggle_user_active_status(self, client, admin_user):
        client.post("/auth/setup", json={
            "username": admin_user["username"],
            "password": admin_user["password"]
        })
        
        from app.auth import create_access_token, save_users, load_users
        users = load_users()
        users["inactiveuser"] = {
            "username": "inactiveuser",
            "password_hash": "hash",
            "roles": ["user"],
            "is_active": True
        }
        save_users(users)
        
        token = create_access_token(admin_user["username"])
        
        response = client.put("/admin/users/inactiveuser", headers={
            "Authorization": f"Bearer {token}"
        }, json={
            "is_active": False
        })
        
        assert response.status_code == 200

    def test_toggle_mfa_requirement(self, client, admin_user):
        client.post("/auth/setup", json={
            "username": admin_user["username"],
            "password": admin_user["password"]
        })
        
        from app.auth import create_access_token
        token = create_access_token(admin_user["username"])
        
        response = client.put(f"/admin/users/{admin_user['username']}", headers={
            "Authorization": f"Bearer {token}"
        }, json={
            "mfa_enabled": False
        })
        
        assert response.status_code == 200

@pytest.mark.integration
@pytest.mark.admin
class TestAdminDataSync:
    def test_sync_from_files_returns_stats(self, client, admin_user):
        client.post("/auth/setup", json={
            "username": admin_user["username"],
            "password": admin_user["password"]
        })
        
        from app.auth import create_access_token
        token = create_access_token(admin_user["username"])
        
        response = client.post("/admin/sync-from-files", headers={
            "Authorization": f"Bearer {token}"
        })
        
        assert response.status_code == 200
        data = response.json()
        assert "stats" in data
        assert "schemas_synced" in data["stats"]
        assert "rules_synced" in data["stats"]
        assert "workflows_synced" in data["stats"]

    def test_sync_requires_admin_access(self, client, regular_user):
        from app.auth import create_access_token
        from app.database import db_create_user_rbac
        # Ensure regular user exists in DB so auth check reaches role check
        db_create_user_rbac(
            username=regular_user["username"],
            password_hash="hash",
            roles=["user"],
            permissions=[],
            mfa_enabled=False,
        )
        token = create_access_token(regular_user["username"])
        
        response = client.post("/admin/sync-from-files", headers={
            "Authorization": f"Bearer {token}"
        })
        
        assert response.status_code == 403
