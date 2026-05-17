import jwt as pyjwt
from fastapi import Request

from app.rate_limiter import get_rate_limit, get_user_from_request, rate_limit_error_handler


def _make_request(headers=None, client_host="127.0.0.1"):
    raw_headers = []
    for key, value in (headers or {}).items():
        raw_headers.append((key.lower().encode(), value.encode()))
    scope = {
        "type": "http",
        "headers": raw_headers,
        "client": (client_host, 12345),
    }
    return Request(scope)


class _DummyRateLimitError(Exception):
    def __init__(self, detail="Too many requests", headers=None):
        self.detail = detail
        self.headers = headers or {}


def test_get_user_from_request_falls_back_to_remote_address_without_bearer():
    request = _make_request()
    assert get_user_from_request(request) == "127.0.0.1"


def test_get_user_from_request_falls_back_to_remote_address_without_secret(monkeypatch):
    monkeypatch.delenv("JWT_SECRET", raising=False)
    token = pyjwt.encode({"sub": "alice"}, "unused", algorithm="HS256")
    request = _make_request(headers={"Authorization": f"Bearer {token}"}, client_host="10.0.0.8")
    assert get_user_from_request(request) == "10.0.0.8"


def test_get_user_from_request_uses_sub_claim_when_secret_present(monkeypatch):
    monkeypatch.setenv("JWT_SECRET", "test-secret")
    token = pyjwt.encode({"sub": "alice"}, "test-secret", algorithm="HS256")
    request = _make_request(headers={"Authorization": f"Bearer {token}"})
    assert get_user_from_request(request) == "user:alice"


def test_get_user_from_request_uses_username_claim_when_sub_missing(monkeypatch):
    monkeypatch.setenv("JWT_SECRET", "test-secret")
    token = pyjwt.encode({"username": "bob"}, "test-secret", algorithm="HS256")
    request = _make_request(headers={"Authorization": f"Bearer {token}"})
    assert get_user_from_request(request) == "user:bob"


def test_get_user_from_request_falls_back_to_remote_address_on_decode_error(monkeypatch):
    monkeypatch.setenv("JWT_SECRET", "test-secret")
    request = _make_request(headers={"Authorization": "Bearer not.a.jwt"}, client_host="192.168.1.50")
    assert get_user_from_request(request) == "192.168.1.50"


def test_get_rate_limit_returns_specific_endpoint_limit():
    assert get_rate_limit("documents_upload", method="POST") == "30/minute"


def test_get_rate_limit_returns_read_default_for_unknown_get():
    assert get_rate_limit("unknown_endpoint", method="GET") == "100/minute"


def test_get_rate_limit_returns_write_default_for_unknown_non_get():
    assert get_rate_limit("unknown_endpoint", method="POST") == "20/minute"


def test_rate_limit_error_handler_uses_retry_after_header_when_present():
    request = _make_request()
    response = rate_limit_error_handler(
        request,
        _DummyRateLimitError(detail="Limit hit", headers={"retry-after": "120"}),
    )
    assert response.status_code == 429
    assert response.body == (
        b'{"status":"error","code":"RATE_LIMIT_EXCEEDED","message":"Limit hit","retry_after":"120"}'
    )


def test_rate_limit_error_handler_defaults_retry_after_when_missing():
    request = _make_request()
    response = rate_limit_error_handler(request, _DummyRateLimitError(detail="Limit hit"))
    assert response.status_code == 429
    assert response.body == (
        b'{"status":"error","code":"RATE_LIMIT_EXCEEDED","message":"Limit hit","retry_after":"60"}'
    )
