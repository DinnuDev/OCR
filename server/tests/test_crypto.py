import pytest
from app.crypto import (
    encrypt_bytes,
    decrypt_bytes,
    encrypt_text,
    decrypt_text,
    encrypt_json,
    decrypt_json,
    get_storage_key,
)

@pytest.mark.unit
class TestCryptography:
    def test_encrypt_decrypt_bytes_roundtrip(self):
        plaintext = b"Hello, World!"
        
        ciphertext = encrypt_bytes(plaintext)
        decrypted = decrypt_bytes(ciphertext)
        
        assert decrypted == plaintext

    def test_encrypt_bytes_different_outputs(self):
        import app.crypto
        if not app.crypto._STORAGE_ENCRYPTION_ENABLED:
            pytest.skip("Encryption disabled; nonce-based uniqueness not applicable")
        plaintext = b"test data"
        
        ct1 = encrypt_bytes(plaintext)
        ct2 = encrypt_bytes(plaintext)
        
        # Different nonces should produce different ciphertexts
        assert ct1 != ct2

    def test_encrypt_decrypt_text_roundtrip(self):
        plaintext = "Hello, World!"
        
        ciphertext = encrypt_text(plaintext)
        decrypted = decrypt_text(ciphertext)
        
        assert decrypted == plaintext

    def test_encrypt_decrypt_json_roundtrip(self):
        data = {"key": "value", "number": 123, "nested": {"item": "test"}}
        
        ciphertext = encrypt_json(data)
        decrypted = decrypt_json(ciphertext)
        
        assert decrypted == data

    def test_get_storage_key_returns_32_bytes(self):
        key = get_storage_key()
        assert isinstance(key, bytes)
        assert len(key) == 32

    def test_get_storage_key_is_consistent(self):
        key1 = get_storage_key()
        key2 = get_storage_key()
        assert key1 == key2

    def test_decrypt_bytes_fails_with_corrupted_data(self):
        import app.crypto
        if not app.crypto._STORAGE_ENCRYPTION_ENABLED:
            pytest.skip("Encryption disabled; corruption test not applicable")
        plaintext = b"secret"
        ciphertext = encrypt_bytes(plaintext)
        
        # Corrupt the ciphertext
        corrupted = bytearray(ciphertext)
        corrupted[10] = (corrupted[10] + 1) % 256
        
        with pytest.raises(Exception):
            decrypt_bytes(bytes(corrupted))

    def test_encrypt_text_empty_string(self):
        plaintext = ""
        ciphertext = encrypt_text(plaintext)
        decrypted = decrypt_text(ciphertext)
        assert decrypted == plaintext

    def test_encrypt_text_unicode(self):
        plaintext = "Hello 世界 🌍"
        ciphertext = encrypt_text(plaintext)
        decrypted = decrypt_text(ciphertext)
        assert decrypted == plaintext

    def test_encrypt_text_large(self):
        plaintext = "a" * 10000
        ciphertext = encrypt_text(plaintext)
        decrypted = decrypt_text(ciphertext)
        assert decrypted == plaintext

    def test_encrypt_text_special_characters(self):
        special_chars = "!@#$%^&*()_+-=[]{}|;:',.<>?/~`"
        ciphertext = encrypt_text(special_chars)
        decrypted = decrypt_text(ciphertext)
        assert decrypted == special_chars

    def test_encrypt_text_null_bytes(self):
        plaintext = "test\x00null\x00bytes"
        ciphertext = encrypt_text(plaintext)
        decrypted = decrypt_text(ciphertext)
        assert decrypted == plaintext
