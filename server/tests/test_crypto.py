import pytest
from app.crypto import (
    generate_key_pair,
    encrypt_aes_gcm,
    decrypt_aes_gcm,
    derive_shared_secret,
    encrypt_for_session,
)

@pytest.mark.unit
class TestCryptography:
    def test_generate_key_pair_returns_valid_keys(self):
        private_key, public_key = generate_key_pair()
        assert private_key is not None
        assert public_key is not None
        assert len(public_key) > 0

    def test_generate_key_pair_creates_unique_keys(self):
        priv1, pub1 = generate_key_pair()
        priv2, pub2 = generate_key_pair()
        assert pub1 != pub2

    def test_encrypt_decrypt_aes_gcm_roundtrip(self):
        key = b"0" * 32
        plaintext = "Hello, World!"
        
        ciphertext, nonce, tag = encrypt_aes_gcm(plaintext, key)
        decrypted = decrypt_aes_gcm(ciphertext, nonce, tag, key)
        
        assert decrypted == plaintext

    def test_encrypt_aes_gcm_different_outputs(self):
        key = b"0" * 32
        plaintext = "test"
        
        ct1, nonce1, tag1 = encrypt_aes_gcm(plaintext, key)
        ct2, nonce2, tag2 = encrypt_aes_gcm(plaintext, key)
        
        assert nonce1 != nonce2

    def test_decrypt_aes_gcm_fails_with_wrong_key(self):
        key1 = b"0" * 32
        key2 = b"1" * 32
        plaintext = "secret"
        
        ciphertext, nonce, tag = encrypt_aes_gcm(plaintext, key1)
        
        with pytest.raises(Exception):
            decrypt_aes_gcm(ciphertext, nonce, tag, key2)

    def test_decrypt_aes_gcm_fails_with_tampered_ciphertext(self):
        key = b"0" * 32
        plaintext = "secret"
        
        ciphertext, nonce, tag = encrypt_aes_gcm(plaintext, key)
        tampered = ciphertext[:-1] + b"x"
        
        with pytest.raises(Exception):
            decrypt_aes_gcm(tampered, nonce, tag, key)

    def test_decrypt_aes_gcm_fails_with_tampered_tag(self):
        key = b"0" * 32
        plaintext = "secret"
        
        ciphertext, nonce, tag = encrypt_aes_gcm(plaintext, key)
        tampered_tag = tag[:-1] + b"x"
        
        with pytest.raises(Exception):
            decrypt_aes_gcm(ciphertext, nonce, tampered_tag, key)

    def test_encrypt_empty_string(self):
        key = b"0" * 32
        plaintext = ""
        
        ciphertext, nonce, tag = encrypt_aes_gcm(plaintext, key)
        decrypted = decrypt_aes_gcm(ciphertext, nonce, tag, key)
        
        assert decrypted == plaintext

    def test_encrypt_unicode_text(self):
        key = b"0" * 32
        plaintext = "Hello 世界 🌍"
        
        ciphertext, nonce, tag = encrypt_aes_gcm(plaintext, key)
        decrypted = decrypt_aes_gcm(ciphertext, nonce, tag, key)
        
        assert decrypted == plaintext

    def test_encrypt_large_text(self):
        key = b"0" * 32
        plaintext = "a" * 10000
        
        ciphertext, nonce, tag = encrypt_aes_gcm(plaintext, key)
        decrypted = decrypt_aes_gcm(ciphertext, nonce, tag, key)
        
        assert decrypted == plaintext

    def test_derive_shared_secret_consistency(self):
        priv1, pub1 = generate_key_pair()
        priv2, pub2 = generate_key_pair()
        
        secret1 = derive_shared_secret(priv1, pub2)
        secret2 = derive_shared_secret(priv2, pub1)
        
        assert secret1 == secret2

    def test_derive_shared_secret_different_pairs(self):
        priv1, pub1 = generate_key_pair()
        priv2, pub2 = generate_key_pair()
        priv3, pub3 = generate_key_pair()
        
        secret1 = derive_shared_secret(priv1, pub2)
        secret2 = derive_shared_secret(priv1, pub3)
        
        assert secret1 != secret2

    def test_encrypt_for_session_returns_required_fields(self):
        plaintext = "test data"
        public_key = generate_key_pair()[1]
        
        result = encrypt_for_session(plaintext, public_key)
        
        assert "ciphertext" in result
        assert "nonce" in result
        assert "tag" in result
        assert "server_public_key" in result

    def test_encrypt_for_session_different_outputs(self):
        plaintext = "test"
        public_key = generate_key_pair()[1]
        
        result1 = encrypt_for_session(plaintext, public_key)
        result2 = encrypt_for_session(plaintext, public_key)
        
        assert result1["nonce"] != result2["nonce"]
        assert result1["server_public_key"] != result2["server_public_key"]

@pytest.mark.unit
class TestCryptoEdgeCases:
    def test_encrypt_with_invalid_key_length(self):
        key = b"short"
        with pytest.raises(Exception):
            encrypt_aes_gcm("test", key)

    def test_decrypt_with_invalid_key_length(self):
        key = b"0" * 32
        ciphertext, nonce, tag = encrypt_aes_gcm("test", key)
        
        with pytest.raises(Exception):
            decrypt_aes_gcm(ciphertext, nonce, tag, b"short")

    def test_decrypt_with_wrong_nonce_length(self):
        key = b"0" * 32
        ciphertext, nonce, tag = encrypt_aes_gcm("test", key)
        
        with pytest.raises(Exception):
            decrypt_aes_gcm(ciphertext, b"short", tag, key)

    def test_special_characters_in_plaintext(self):
        key = b"0" * 32
        special_chars = "!@#$%^&*()_+-=[]{}|;:',.<>?/~`"
        
        ciphertext, nonce, tag = encrypt_aes_gcm(special_chars, key)
        decrypted = decrypt_aes_gcm(ciphertext, nonce, tag, key)
        
        assert decrypted == special_chars

    def test_null_bytes_in_plaintext(self):
        key = b"0" * 32
        plaintext = "test\x00null\x00bytes"
        
        ciphertext, nonce, tag = encrypt_aes_gcm(plaintext, key)
        decrypted = decrypt_aes_gcm(ciphertext, nonce, tag, key)
        
        assert decrypted == plaintext
