"""Backup encryption and key validation helpers."""

from __future__ import annotations

import base64
import os
import shutil
from pathlib import Path
from typing import Optional, Tuple

from cryptography.exceptions import InvalidSignature
from cryptography.hazmat.primitives import hashes, hmac, padding
from cryptography.hazmat.primitives.ciphers import Cipher, algorithms, modes

from .safe_log import debug_suppressed as _debug_suppressed

ALLOW_PLAINTEXT_BACKUPS = (os.getenv("ALLOW_PLAINTEXT_BACKUPS") or "").strip().lower() in {"1", "true", "yes", "on"}
_CHUNK_SIZE = 1024 * 1024
_MAGIC = b"BKP1"
_VERSION = b"\x01"
_IV_SIZE = 16
_MAC_SIZE = 32
_KEY_CACHE: Optional[Tuple[bytes, bytes]] = None


def _secure_path(path: Path, mode: int) -> None:
    try:
        path.chmod(mode)
    except Exception as exc:
        _debug_suppressed("suppressed exception in backup_crypto.py:secure_path", exc)


def _derive_key_material(source: bytes) -> Tuple[bytes, bytes]:
    def _derive(label: bytes) -> bytes:
        h = hashes.Hash(hashes.SHA256())
        h.update(source + label)
        return h.finalize()

    return _derive(b"enc"), _derive(b"mac")


def _get_encryption_keys(override: Optional[str] = None) -> Optional[Tuple[bytes, bytes]]:
    if override:
        try:
            decoded = base64.urlsafe_b64decode(override)
        except Exception as exc:
            raise RuntimeError("Encryption key must be base64-encoded") from exc
        if len(decoded) < 32:
            raise RuntimeError("Encryption key must decode to at least 32 bytes")
        return _derive_key_material(decoded)

    global _KEY_CACHE
    if _KEY_CACHE is not None:
        return _KEY_CACHE
    raw = (os.getenv("BACKUP_ENCRYPTION_KEY") or "").strip()
    if not raw:
        _KEY_CACHE = None
        return None
    try:
        decoded = base64.urlsafe_b64decode(raw)
    except Exception as exc:
        raise RuntimeError("BACKUP_ENCRYPTION_KEY must be base64-encoded") from exc
    if len(decoded) < 32:
        raise RuntimeError("BACKUP_ENCRYPTION_KEY must decode to at least 32 bytes")
    _KEY_CACHE = _derive_key_material(decoded)
    return _KEY_CACHE


def backup_encryption_health() -> dict:
    """
    Returns metadata about the active backup encryption key so the UI
    can warn operators when encrypted backups are required but not configured.
    """
    status = {
        "required": not ALLOW_PLAINTEXT_BACKUPS,
        "configured": False,
        "warning": None,
    }
    raw = (os.getenv("BACKUP_ENCRYPTION_KEY") or "").strip()
    if not raw:
        if status["required"]:
            status["warning"] = "Backup encryption key is not configured. Container deployments generate and persist one automatically."
        return status
    try:
        decoded = base64.urlsafe_b64decode(raw)
    except Exception:
        status["warning"] = "Backup encryption key is not valid base64."
        return status
    if len(decoded) < 32:
        status["warning"] = "Backup encryption key must decode to at least 32 bytes."
        return status
    status["configured"] = True
    return status
def _is_encrypted_file(path: Path) -> bool:
    """Return whether a file has the DiscoveryOne encrypted-backup signature."""
    try:
        with Path(path).open("rb") as source:
            return source.read(len(_MAGIC)) == _MAGIC
    except OSError:
        return False


def _required_encryption_keys(override: Optional[str] = None) -> Optional[Tuple[bytes, bytes]]:
    keys = _get_encryption_keys(override)
    if keys is None and not ALLOW_PLAINTEXT_BACKUPS:
        raise RuntimeError("Backup encryption key is not configured")
    return keys


def _encrypt_file(path: Path) -> Path:
    """Encrypt a database dump and remove its unencrypted source on success."""
    source_path = Path(path)
    if not source_path.is_file():
        raise RuntimeError(f"Backup source file does not exist: {source_path.name}")
    keys = _required_encryption_keys()
    if keys is None:
        return source_path

    encryption_key, authentication_key = keys
    destination = Path(str(source_path) + ".enc")
    temporary = destination.with_name(f"{destination.name}.{os.getpid()}.tmp")
    if destination.exists():
        raise RuntimeError(f"Encrypted backup already exists: {destination.name}")

    iv = os.urandom(_IV_SIZE)
    header = _MAGIC + _VERSION + iv
    encryptor = Cipher(algorithms.AES(encryption_key), modes.CBC(iv)).encryptor()
    padder = padding.PKCS7(algorithms.AES.block_size).padder()
    signer = hmac.HMAC(authentication_key, hashes.SHA256())
    signer.update(header)

    try:
        with source_path.open("rb") as source, temporary.open("xb") as target:
            target.write(header)
            while True:
                chunk = source.read(_CHUNK_SIZE)
                if not chunk:
                    break
                padded = padder.update(chunk)
                if padded:
                    encrypted = encryptor.update(padded)
                    target.write(encrypted)
                    signer.update(encrypted)
            final_padded = padder.finalize()
            final_encrypted = encryptor.update(final_padded) + encryptor.finalize()
            target.write(final_encrypted)
            signer.update(final_encrypted)
            target.write(signer.finalize())
        os.replace(temporary, destination)
        _secure_path(destination, 0o600)
        source_path.unlink()
        return destination
    except Exception as exc:
        temporary.unlink(missing_ok=True)
        if isinstance(exc, RuntimeError):
            raise
        raise RuntimeError(f"Unable to encrypt backup: {exc}") from exc


def _decrypt_file(path: Path, destination: Path, override: Optional[str] = None) -> Path:
    """Authenticate and decrypt a DiscoveryOne encrypted backup."""
    source_path = Path(path)
    destination_path = Path(destination)
    keys = _get_encryption_keys(override)
    if keys is None:
        raise RuntimeError("Backup encryption key is not configured")
    encryption_key, authentication_key = keys

    header_size = len(_MAGIC) + len(_VERSION) + _IV_SIZE
    try:
        file_size = source_path.stat().st_size
    except OSError as exc:
        raise RuntimeError("Encrypted backup could not be read") from exc
    ciphertext_size = file_size - header_size - _MAC_SIZE
    if ciphertext_size <= 0 or ciphertext_size % (algorithms.AES.block_size // 8) != 0:
        raise RuntimeError("Encrypted backup is truncated or malformed")

    with source_path.open("rb") as source:
        header = source.read(header_size)
        if header[: len(_MAGIC)] != _MAGIC:
            raise RuntimeError("File is not a DiscoveryOne encrypted backup")
        version_start = len(_MAGIC)
        version_end = version_start + len(_VERSION)
        if header[version_start:version_end] != _VERSION:
            raise RuntimeError("Encrypted backup version is not supported")
        iv = header[version_end:]
        signer = hmac.HMAC(authentication_key, hashes.SHA256())
        signer.update(header)
        remaining = ciphertext_size
        while remaining:
            chunk = source.read(min(_CHUNK_SIZE, remaining))
            if not chunk:
                raise RuntimeError("Encrypted backup is truncated")
            signer.update(chunk)
            remaining -= len(chunk)
        expected_mac = source.read(_MAC_SIZE)
        try:
            signer.verify(expected_mac)
        except InvalidSignature as exc:
            raise RuntimeError("Backup encryption key is incorrect or the file is corrupted") from exc

    temporary = destination_path.with_name(f"{destination_path.name}.{os.getpid()}.tmp")
    decryptor = Cipher(algorithms.AES(encryption_key), modes.CBC(iv)).decryptor()
    unpadder = padding.PKCS7(algorithms.AES.block_size).unpadder()
    try:
        with source_path.open("rb") as source, temporary.open("xb") as target:
            source.seek(header_size)
            remaining = ciphertext_size
            while remaining:
                chunk = source.read(min(_CHUNK_SIZE, remaining))
                if not chunk:
                    raise RuntimeError("Encrypted backup is truncated")
                remaining -= len(chunk)
                decrypted = decryptor.update(chunk)
                if decrypted:
                    target.write(unpadder.update(decrypted))
            final_decrypted = decryptor.finalize()
            target.write(unpadder.update(final_decrypted) + unpadder.finalize())
        os.replace(temporary, destination_path)
        _secure_path(destination_path, 0o600)
        return destination_path
    except ValueError as exc:
        temporary.unlink(missing_ok=True)
        raise RuntimeError("Backup encryption key is incorrect or the file is corrupted") from exc
    except Exception as exc:
        temporary.unlink(missing_ok=True)
        if isinstance(exc, RuntimeError):
            raise
        raise RuntimeError(f"Unable to decrypt backup: {exc}") from exc
