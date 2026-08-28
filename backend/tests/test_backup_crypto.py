import base64
import secrets
from pathlib import Path

import pytest

from app import backup_crypto


def _key() -> str:
    return base64.urlsafe_b64encode(secrets.token_bytes(32)).decode("ascii")


def _configure_key(monkeypatch, value: str) -> None:
    monkeypatch.setenv("BACKUP_ENCRYPTION_KEY", value)
    monkeypatch.setattr(backup_crypto, "ALLOW_PLAINTEXT_BACKUPS", False)
    monkeypatch.setattr(backup_crypto, "_KEY_CACHE", None)


def test_backup_encryption_round_trip_removes_plaintext(monkeypatch, tmp_path: Path):
    key = _key()
    _configure_key(monkeypatch, key)
    payload = (b"DiscoveryOne backup payload\n" * 60000) + secrets.token_bytes(257)
    source = tmp_path / "backup.dump"
    source.write_bytes(payload)

    encrypted = backup_crypto._encrypt_file(source)

    assert encrypted.name == "backup.dump.enc"
    assert encrypted.read_bytes().startswith(b"BKP1\x01")
    assert not source.exists()
    restored = tmp_path / "restored.dump"
    assert backup_crypto._decrypt_file(encrypted, restored) == restored
    assert restored.read_bytes() == payload


def test_backup_decryption_accepts_restore_key_override(monkeypatch, tmp_path: Path):
    original_key = _key()
    _configure_key(monkeypatch, original_key)
    source = tmp_path / "backup.dump"
    source.write_bytes(b"backup contents")
    encrypted = backup_crypto._encrypt_file(source)

    monkeypatch.delenv("BACKUP_ENCRYPTION_KEY", raising=False)
    monkeypatch.setattr(backup_crypto, "_KEY_CACHE", None)
    restored = tmp_path / "restored.dump"
    backup_crypto._decrypt_file(encrypted, restored, original_key)

    assert restored.read_bytes() == b"backup contents"


def test_tampered_backup_is_rejected_without_plaintext_output(monkeypatch, tmp_path: Path):
    _configure_key(monkeypatch, _key())
    source = tmp_path / "backup.dump"
    source.write_bytes(b"sensitive database dump")
    encrypted = backup_crypto._encrypt_file(source)
    payload = bytearray(encrypted.read_bytes())
    payload[-backup_crypto._MAC_SIZE - 1] ^= 1
    encrypted.write_bytes(payload)
    restored = tmp_path / "restored.dump"

    with pytest.raises(RuntimeError, match="incorrect or the file is corrupted"):
        backup_crypto._decrypt_file(encrypted, restored)

    assert not restored.exists()


def test_wrong_restore_key_is_rejected(monkeypatch, tmp_path: Path):
    _configure_key(monkeypatch, _key())
    source = tmp_path / "backup.dump"
    source.write_bytes(b"sensitive database dump")
    encrypted = backup_crypto._encrypt_file(source)

    with pytest.raises(RuntimeError, match="incorrect or the file is corrupted"):
        backup_crypto._decrypt_file(encrypted, tmp_path / "restored.dump", _key())


def test_encryption_requires_key_when_plaintext_is_disabled(monkeypatch, tmp_path: Path):
    monkeypatch.delenv("BACKUP_ENCRYPTION_KEY", raising=False)
    monkeypatch.setattr(backup_crypto, "ALLOW_PLAINTEXT_BACKUPS", False)
    monkeypatch.setattr(backup_crypto, "_KEY_CACHE", None)
    source = tmp_path / "backup.dump"
    source.write_bytes(b"database dump")

    with pytest.raises(RuntimeError, match="key is not configured"):
        backup_crypto._encrypt_file(source)

    assert source.exists()
    assert not (tmp_path / "backup.dump.enc").exists()


def test_explicit_plaintext_policy_keeps_original_dump(monkeypatch, tmp_path: Path):
    monkeypatch.delenv("BACKUP_ENCRYPTION_KEY", raising=False)
    monkeypatch.setattr(backup_crypto, "ALLOW_PLAINTEXT_BACKUPS", True)
    monkeypatch.setattr(backup_crypto, "_KEY_CACHE", None)
    source = tmp_path / "backup.dump"
    source.write_bytes(b"database dump")

    assert backup_crypto._encrypt_file(source) == source
    assert source.read_bytes() == b"database dump"
