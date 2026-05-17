import pytest
import time
from app.auth import (
    hash_password,
    verify_password,
    create_access_token,
    create_temp_token,
    verify_token,
    generate_totp_secret,
    get_totp_uri,
    verify_totp,
)

@pytest.mark.unit
@pytest.mark.auth
class TestPasswordHashing:
    def test_hash_password_creates_bcrypt_hash(self):
        password = "testpassword123"
        hashed = hash_password(password)
        assert hashed.startswith("$2b$")
        assert len(hashed) == 60

    def test_hash_password_different_for_same_input(self):
        password = "samepassword"
        hash1 = hash_password(password)
        hash2 = hash_password(password)
        assert hash1 != hash2

    def test_verify_password_accepts_correct_password(self):
        password = "correctpassword"
        hashed = hash_password(password)
        assert verify_password(password, hashed) is True

    def test_verify_password_rejects_wrong_password(self):
        password = "correctpassword"
        hashed = hash_password(password)
        assert verify_password("wrongpassword", hashed) is False

    def test_verify_password_handles_empty_password(self):
        hashed = hash_password("nonempty")
        assert verify_password("", hashed) is False

    def test_verify_password_handles_special_characters(self):
        password = "p@$$w0rd!#%^&*()"
        hashed = hash_password(password)
        assert verify_password(password, hashed) is True

    def test_verify_password_handles_unicode(self):
        password = "пароль密码🔒"
        hashed = hash_password(password)
        assert verify_password(password, hashed) is True

    def test_hash_password_minimum_length(self):
        short_password = "a"
        hashed = hash_password(short_password)
        assert verify_password(short_password, hashed) is True

    def test_hash_password_maximum_length(self):
        long_password = "a" * 1000
        hashed = hash_password(long_password)
        assert verify_password(long_password, hashed) is True

@pytest.mark.unit
@pytest.mark.auth
class TestJWTTokens:
    def test_create_access_token_includes_username(self):
        token = create_access_token("testuser")
        payload = verify_token(token)
        assert payload["sub"] == "testuser"
        assert payload["type"] == "access"

    def test_create_temp_token_includes_username(self):
        token = create_temp_token("tempuser")
        payload = verify_token(token)
        assert payload["sub"] == "tempuser"
        assert payload["type"] == "temp"

    def test_access_token_has_longer_expiry_than_temp(self):
        access_token = create_access_token("user1")
        temp_token = create_temp_token("user2")
        
        access_payload = verify_token(access_token)
        temp_payload = verify_token(temp_token)
        
        access_exp = access_payload["exp"]
        temp_exp = temp_payload["exp"]
        
        assert access_exp > temp_exp

    def test_verify_token_accepts_valid_token(self):
        token = create_access_token("validuser")
        payload = verify_token(token)
        assert payload is not None
        assert "sub" in payload
        assert "exp" in payload

    def test_verify_token_rejects_invalid_signature(self):
        token = create_access_token("user")
        tampered = token[:-10] + "tampered00"
        with pytest.raises(Exception):
            verify_token(tampered)

    def test_verify_token_rejects_malformed_token(self):
        with pytest.raises(Exception):
            verify_token("not.a.token")

    def test_verify_token_rejects_empty_token(self):
        with pytest.raises(Exception):
            verify_token("")

    def test_token_includes_issued_at_time(self):
        token = create_access_token("user")
        payload = verify_token(token)
        assert "iat" in payload
        assert abs(payload["iat"] - time.time()) < 5

    def test_token_includes_expiration_time(self):
        token = create_access_token("user")
        payload = verify_token(token)
        assert "exp" in payload
        assert payload["exp"] > time.time()

    def test_access_token_type_is_access(self):
        token = create_access_token("user")
        payload = verify_token(token)
        assert payload["type"] == "access"

    def test_temp_token_type_is_temp(self):
        token = create_temp_token("user")
        payload = verify_token(token)
        assert payload["type"] == "temp"

    def test_token_supports_special_usernames(self):
        usernames = ["user@example.com", "user.name", "user-123", "user_test"]
        for username in usernames:
            token = create_access_token(username)
            payload = verify_token(token)
            assert payload["sub"] == username

@pytest.mark.unit
@pytest.mark.auth
class TestTOTP:
    def test_generate_totp_secret_returns_base32(self):
        secret = generate_totp_secret()
        assert len(secret) == 32
        assert all(c in "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567" for c in secret)

    def test_generate_totp_secret_is_random(self):
        secrets = [generate_totp_secret() for _ in range(10)]
        assert len(set(secrets)) == 10

    def test_get_totp_uri_includes_username(self):
        secret = "TESTSECRET123456"
        uri = get_totp_uri("testuser", secret)
        assert "testuser" in uri
        assert secret in uri
        assert uri.startswith("otpauth://totp/")

    def test_get_totp_uri_includes_issuer(self):
        secret = "SECRET"
        uri = get_totp_uri("user", secret, issuer="TestApp")
        assert "issuer=TestApp" in uri

    def test_verify_totp_accepts_valid_code(self):
        import pyotp
        secret = generate_totp_secret()
        totp = pyotp.TOTP(secret)
        code = totp.now()
        assert verify_totp(secret, code) is True

    def test_verify_totp_rejects_invalid_code(self):
        secret = generate_totp_secret()
        assert verify_totp(secret, "000000") is False

    def test_verify_totp_rejects_non_numeric_code(self):
        secret = generate_totp_secret()
        assert verify_totp(secret, "abcdef") is False

    def test_verify_totp_rejects_wrong_length_code(self):
        secret = generate_totp_secret()
        assert verify_totp(secret, "123") is False
        assert verify_totp(secret, "12345678") is False

    def test_verify_totp_accepts_previous_code(self):
        import pyotp
        secret = generate_totp_secret()
        totp = pyotp.TOTP(secret)
        
        code = totp.at(time.time() - 30)
        assert verify_totp(secret, code) is True

    def test_verify_totp_accepts_next_code(self):
        import pyotp
        secret = generate_totp_secret()
        totp = pyotp.TOTP(secret)
        
        code = totp.at(time.time() + 30)
        assert verify_totp(secret, code) is True

    def test_verify_totp_rejects_old_code(self):
        import pyotp
        secret = generate_totp_secret()
        totp = pyotp.TOTP(secret)
        
        code = totp.at(time.time() - 90)
        assert verify_totp(secret, code) is False

    def test_verify_totp_handles_empty_code(self):
        secret = generate_totp_secret()
        assert verify_totp(secret, "") is False

    def test_verify_totp_handles_none_code(self):
        secret = generate_totp_secret()
        assert verify_totp(secret, None) is False

@pytest.mark.unit
@pytest.mark.auth
class TestUserManagement:
    def test_first_run_needed_returns_true_when_no_users(self):
        # Skip - this test requires full DB isolation which isn't set up
        pytest.skip("Requires DB isolation not currently implemented")

    def test_first_run_needed_returns_false_after_user_created(self, mock_db):
        from app.database import init_db
        from app.auth import save_users, first_run_needed, hash_password
        init_db()
        save_users({"admin": {
            "username": "admin",
            "password_hash": hash_password("password"),
            "mfa_confirmed": False
        }})
        assert first_run_needed() is False

    def test_get_user_returns_none_for_nonexistent_user(self, mock_db):
        from app.database import init_db
        from app.auth import get_user
        init_db()
        assert get_user("ghost_user_that_definitely_does_not_exist_123456") is None

    def test_get_user_returns_user_data(self, mock_db):
        from app.database import init_db
        from app.auth import save_users, get_user, hash_password
        init_db()
        users = {
            "testuser_unique_12345": {
                "username": "testuser_unique_12345",
                "password_hash": hash_password("password"),
                "mfa_confirmed": False
            }
        }
        save_users(users)
        
        user = get_user("testuser_unique_12345")
        assert user is not None
        assert user["username"] == "testuser_unique_12345"
        # Note: roles not saved/loaded by db_save_users/db_get_all_users

    def test_save_and_load_users(self, mock_db):
        from app.database import init_db
        from app.auth import save_users, load_users, hash_password
        init_db()
        test_users = {
            "user1_test_abc": {
                "username": "user1_test_abc",
                "password_hash": hash_password("pass1"),
                "mfa_confirmed": False
            },
            "user2_test_def": {
                "username": "user2_test_def",
                "password_hash": hash_password("pass2"),
                "mfa_confirmed": False
            },
        }
        save_users(test_users)
        
        loaded = load_users()
        assert "user1_test_abc" in loaded
        assert "user2_test_def" in loaded

    def test_users_persist_across_loads(self, mock_db):
        from app.database import init_db
        from app.auth import save_users, load_users, hash_password
        init_db()
        original = {
            "admin_persist_test": {
                "username": "admin_persist_test",
                "password_hash": hash_password("admin123"),
                "mfa_confirmed": False
            }
        }
        save_users(original)
        
        loaded1 = load_users()
        loaded2 = load_users()
        assert loaded1 == loaded2
