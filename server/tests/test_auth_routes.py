import pytest
from fastapi import HTTPException

@pytest.mark.integration
@pytest.mark.auth
class TestAuthRoutes:
    def test_auth_status_returns_unconfigured_initially(self, client):
        response = client.get("/api/auth/status")
        assert response.status_code == 200
        data = response.json()
        assert data["configured"] is False

    def test_auth_status_returns_configured_after_setup(self, client, admin_user):
        client.post("/api/auth/setup", json={
            "username": admin_user["username"],
            "password": admin_user["password"]
        })
        
        response = client.get("/api/auth/status")
        assert response.status_code == 200
        assert response.json()["configured"] is True

    def test_initial_setup_creates_admin_account(self, client, admin_user):
        response = client.post("/api/auth/setup", json={
            "username": admin_user["username"],
            "password": admin_user["password"]
        })
        
        assert response.status_code == 200
        data = response.json()
        assert "temp_token" in data

    def test_initial_setup_rejects_duplicate_setup(self, client, admin_user):
        client.post("/api/auth/setup", json={
            "username": admin_user["username"],
            "password": admin_user["password"]
        })
        
        response = client.post("/api/auth/setup", json={
            "username": "second_admin",
            "password": "password123"
        })
        
        assert response.status_code == 400

    def test_initial_setup_validates_username(self, client):
        response = client.post("/api/auth/setup", json={
            "username": "ab",
            "password": "password123"
        })
        
        assert response.status_code == 400

    def test_initial_setup_validates_password_length(self, client):
        response = client.post("/api/auth/setup", json={
            "username": "admin",
            "password": "short"
        })
        
        assert response.status_code == 400

    def test_login_with_valid_credentials(self, client, admin_user):
        client.post("/api/auth/setup", json={
            "username": admin_user["username"],
            "password": admin_user["password"]
        })
        
        response = client.post("/api/auth/login", json={
            "username": admin_user["username"],
            "password": admin_user["password"]
        })
        
        assert response.status_code == 200
        data = response.json()
        assert "temp_token" in data or "access_token" in data
        assert "step" in data

    def test_login_with_invalid_username(self, client, admin_user):
        client.post("/api/auth/setup", json={
            "username": admin_user["username"],
            "password": admin_user["password"]
        })
        
        response = client.post("/api/auth/login", json={
            "username": "wronguser",
            "password": admin_user["password"]
        })
        
        assert response.status_code == 401

    def test_login_with_invalid_password(self, client, admin_user):
        client.post("/api/auth/setup", json={
            "username": admin_user["username"],
            "password": admin_user["password"]
        })
        
        response = client.post("/api/auth/login", json={
            "username": admin_user["username"],
            "password": "wrongpassword"
        })
        
        assert response.status_code == 401

    def test_login_returns_mfa_setup_for_new_user(self, client, admin_user):
        client.post("/api/auth/setup", json={
            "username": admin_user["username"],
            "password": admin_user["password"]
        })
        
        response = client.post("/api/auth/login", json={
            "username": admin_user["username"],
            "password": admin_user["password"]
        })
        
        data = response.json()
        assert data["step"] == "mfa_setup"

    def test_mfa_setup_returns_qr_code(self, client, admin_user):
        setup_response = client.post("/api/auth/setup", json={
            "username": admin_user["username"],
            "password": admin_user["password"]
        })
        temp_token = setup_response.json()["temp_token"]
        
        response = client.get("/api/auth/mfa/setup", headers={
            "Authorization": f"Bearer {temp_token}"
        })
        
        assert response.status_code == 200
        data = response.json()
        assert "qr_uri" in data
        assert "secret" in data
        assert data["qr_uri"].startswith("otpauth://totp/")

    def test_mfa_setup_requires_temp_token(self, client):
        response = client.get("/api/auth/mfa/setup")
        assert response.status_code in [401, 403]

    def test_mfa_setup_rejects_access_token(self, client, admin_user):
        from app.auth import create_access_token
        access_token = create_access_token(admin_user["username"])
        
        response = client.get("/api/auth/mfa/setup", headers={
            "Authorization": f"Bearer {access_token}"
        })
        
        assert response.status_code == 401

    def test_mfa_confirm_with_valid_code(self, client, admin_user):
        setup_response = client.post("/api/auth/setup", json={
            "username": admin_user["username"],
            "password": admin_user["password"]
        })
        temp_token = setup_response.json()["temp_token"]
        
        qr_response = client.get("/api/auth/mfa/setup", headers={
            "Authorization": f"Bearer {temp_token}"
        })
        secret = qr_response.json()["secret"]
        
        import pyotp
        totp = pyotp.TOTP(secret)
        code = totp.now()
        
        response = client.post("/api/auth/mfa/confirm", json={
            "code": code,
            "temp_token": temp_token
        })
        
        assert response.status_code == 200
        assert "access_token" in response.json()

    def test_mfa_confirm_rejects_invalid_code(self, client, admin_user):
        setup_response = client.post("/api/auth/setup", json={
            "username": admin_user["username"],
            "password": admin_user["password"]
        })
        temp_token = setup_response.json()["temp_token"]
        
        response = client.post("/api/auth/mfa/confirm", json={
            "code": "000000",
            "temp_token": temp_token
        })
        
        assert response.status_code == 400

    def test_get_current_user_with_valid_token(self, client, admin_user):
        setup_response = client.post("/api/auth/setup", json={
            "username": admin_user["username"],
            "password": admin_user["password"]
        })
        temp_token = setup_response.json()["temp_token"]
        
        qr_response = client.get("/api/auth/mfa/setup", headers={
            "Authorization": f"Bearer {temp_token}"
        })
        secret = qr_response.json()["secret"]
        
        import pyotp
        code = pyotp.TOTP(secret).now()
        
        confirm_response = client.post("/api/auth/mfa/confirm", json={
            "code": code,
            "temp_token": temp_token
        })
        access_token = confirm_response.json()["access_token"]
        
        response = client.get("/api/auth/me", headers={
            "Authorization": f"Bearer {access_token}"
        })
        
        assert response.status_code == 200
        data = response.json()
        assert data["username"] == admin_user["username"]

    def test_get_current_user_rejects_invalid_token(self, client):
        response = client.get("/api/auth/me", headers={
            "Authorization": "Bearer invalid-token"
        })
        
        assert response.status_code == 401

    def test_get_current_user_requires_auth(self, client):
        response = client.get("/api/auth/me")
        assert response.status_code == 401

@pytest.mark.integration
@pytest.mark.auth
class TestAuthEdgeCases:
    def test_concurrent_setup_attempts(self, client, admin_user):
        import threading
        results = []
        
        def setup():
            try:
                response = client.post("/api/auth/setup", json={
                    "username": f"admin{threading.current_thread().name}",
                    "password": admin_user["password"]
                })
                results.append(response.status_code)
            except Exception as e:
                results.append(str(e))
        
        threads = [threading.Thread(target=setup) for _ in range(3)]
        for t in threads:
            t.start()
        for t in threads:
            t.join()
        
        success_count = sum(1 for r in results if r == 200)
        assert success_count == 1

    def test_login_case_sensitivity(self, client, admin_user):
        client.post("/api/auth/setup", json={
            "username": "TestUser",
            "password": admin_user["password"]
        })
        
        response = client.post("/api/auth/login", json={
            "username": "testuser",
            "password": admin_user["password"]
        })
        
        assert response.status_code == 401

    def test_special_characters_in_username(self, client):
        response = client.post("/api/auth/setup", json={
            "username": "user@example.com",
            "password": "password123"
        })
        
        assert response.status_code in [200, 400]

    def test_unicode_in_password(self, client):
        response = client.post("/api/auth/setup", json={
            "username": "admin",
            "password": "пароль123🔒"
        })
        
        if response.status_code == 200:
            temp_token = response.json()["temp_token"]
            assert temp_token is not None

    def test_very_long_password(self, client):
        long_password = "a" * 1000
        response = client.post("/api/auth/setup", json={
            "username": "admin",
            "password": long_password
        })
        
        assert response.status_code in [200, 400]

    def test_sql_injection_in_username(self, client):
        response = client.post("/api/auth/setup", json={
            "username": "admin'; DROP TABLE users; --",
            "password": "password123"
        })
        
        assert response.status_code in [200, 400]

    def test_xss_in_username(self, client):
        response = client.post("/api/auth/setup", json={
            "username": "<script>alert('xss')</script>",
            "password": "password123"
        })
        
        assert response.status_code in [200, 400]
