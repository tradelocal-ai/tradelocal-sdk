"""Pure-stdlib TL-E2E-v1 zero-knowledge encryption envelope for TradeLocal Sync v3.

Design guarantees:
- Pure Python 3.11+ standard library ONLY (zero pip deps, zero ctypes/OpenSSL bindings).
- Clean-room FIPS-197 AES-256 block cipher, AES-256-CTR (128-bit big-endian counter),
  RFC 5869 HKDF-SHA256, PBKDF2-HMAC-SHA256 (310,000 iterations), and Encrypt-then-MAC
  HMAC-SHA256.
- Wire format matches TradeLocal Desktop and browser WebCrypto byte-for-byte:
    b"TL-E2E-v1" (9B) || salt (16B) || iv (16B) || ciphertext (NB) || tag (32B)
- Passphrase is never stored, logged, or transmitted.
"""

from __future__ import annotations

import base64
import gzip
import hashlib
import hmac
import json
import secrets
from typing import Any

MAGIC = b"TL-E2E-v1"
SALT_LEN = 16
IV_LEN = 16
TAG_LEN = 32
HEADER_LEN = len(MAGIC) + SALT_LEN + IV_LEN
MIN_ENVELOPE_LEN = HEADER_LEN + TAG_LEN

PBKDF2_ITERATIONS = 310_000
HKDF_ENC_INFO = b"tradelocal-e2e-enc-v1"
HKDF_MAC_INFO = b"tradelocal-e2e-mac-v1"

GZIP_MAGIC = b"\x1f\x8b"
GZIP_COMPRESS_MIN_BYTES = 1024
_U128_MASK = (1 << 128) - 1


def _gf_mul(a: int, b: int) -> int:
    res = 0
    cur_a = a
    cur_b = b
    for _ in range(8):
        if cur_b & 1:
            res ^= cur_a
        carry = cur_a & 0x80
        cur_a = (cur_a << 1) & 0xFF
        if carry:
            cur_a ^= 0x1B
        cur_b >>= 1
    return res


def _gf_inv(a: int) -> int:
    if a == 0:
        return 0
    res = 1
    base = a
    exp = 254
    while exp > 0:
        if exp & 1:
            res = _gf_mul(res, base)
        base = _gf_mul(base, base)
        exp >>= 1
    return res


def _rotl8(x: int, shift: int) -> int:
    return ((x << shift) | (x >> (8 - shift))) & 0xFF


def _build_sbox() -> tuple[int, ...]:
    table: list[int] = []
    for x in range(256):
        inv = _gf_inv(x)
        table.append(
            inv ^ _rotl8(inv, 1) ^ _rotl8(inv, 2) ^ _rotl8(inv, 3) ^ _rotl8(inv, 4) ^ 0x63
        )
    return tuple(table)


_SBOX: tuple[int, ...] = _build_sbox()
_XTIME: tuple[int, ...] = tuple(
    ((x << 1) ^ 0x1B) & 0xFF if (x & 0x80) else (x << 1) for x in range(256)
)
_RCON: tuple[int, ...] = (0x00, 0x01, 0x02, 0x04, 0x08, 0x10, 0x20, 0x40)


def _aes256_expand_key(key: bytes) -> tuple[bytes, ...]:
    """Expand a 32-byte AES-256 key into 15 16-byte round keys (FIPS-197 §5.2)."""
    if len(key) != 32:
        raise ValueError("AES-256 key must be exactly 32 bytes.")
    sbox = _SBOX
    rcon = _RCON
    w = bytearray(240)
    w[:32] = key
    for i in range(8, 60):
        pos = i * 4
        t0, t1, t2, t3 = w[pos - 4], w[pos - 3], w[pos - 2], w[pos - 1]
        rem = i & 7
        if rem == 0:
            t0, t1, t2, t3 = sbox[t1] ^ rcon[i >> 3], sbox[t2], sbox[t3], sbox[t0]
        elif rem == 4:
            t0, t1, t2, t3 = sbox[t0], sbox[t1], sbox[t2], sbox[t3]
        prev = pos - 32
        w[pos] = w[prev] ^ t0
        w[pos + 1] = w[prev + 1] ^ t1
        w[pos + 2] = w[prev + 2] ^ t2
        w[pos + 3] = w[prev + 3] ^ t3
    return tuple(bytes(w[r * 16 : (r + 1) * 16]) for r in range(15))


def _aes256_encrypt_block_with_rk(block: bytes, round_keys: tuple[bytes, ...]) -> bytes:
    """Encrypt one 16-byte block using pre-expanded AES-256 round keys."""
    sbox = _SBOX
    xtime = _XTIME
    rk0 = round_keys[0]
    s0 = block[0] ^ rk0[0]
    s1 = block[1] ^ rk0[1]
    s2 = block[2] ^ rk0[2]
    s3 = block[3] ^ rk0[3]
    s4 = block[4] ^ rk0[4]
    s5 = block[5] ^ rk0[5]
    s6 = block[6] ^ rk0[6]
    s7 = block[7] ^ rk0[7]
    s8 = block[8] ^ rk0[8]
    s9 = block[9] ^ rk0[9]
    s10 = block[10] ^ rk0[10]
    s11 = block[11] ^ rk0[11]
    s12 = block[12] ^ rk0[12]
    s13 = block[13] ^ rk0[13]
    s14 = block[14] ^ rk0[14]
    s15 = block[15] ^ rk0[15]

    for rnd in range(1, 14):
        t0, t4, t8, t12 = sbox[s0], sbox[s4], sbox[s8], sbox[s12]
        t1, t5, t9, t13 = sbox[s5], sbox[s9], sbox[s13], sbox[s1]
        t2, t6, t10, t14 = sbox[s10], sbox[s14], sbox[s2], sbox[s6]
        t3, t7, t11, t15 = sbox[s15], sbox[s3], sbox[s7], sbox[s11]

        rk = round_keys[rnd]
        xt0, xt1, xt2, xt3 = xtime[t0], xtime[t1], xtime[t2], xtime[t3]
        s0 = (xt0 ^ xt1 ^ t1 ^ t2 ^ t3) ^ rk[0]
        s1 = (t0 ^ xt1 ^ xt2 ^ t2 ^ t3) ^ rk[1]
        s2 = (t0 ^ t1 ^ xt2 ^ xt3 ^ t3) ^ rk[2]
        s3 = (xt0 ^ t0 ^ t1 ^ t2 ^ xt3) ^ rk[3]

        xt4, xt5, xt6, xt7 = xtime[t4], xtime[t5], xtime[t6], xtime[t7]
        s4 = (xt4 ^ xt5 ^ t5 ^ t6 ^ t7) ^ rk[4]
        s5 = (t4 ^ xt5 ^ xt6 ^ t6 ^ t7) ^ rk[5]
        s6 = (t4 ^ t5 ^ xt6 ^ xt7 ^ t7) ^ rk[6]
        s7 = (xt4 ^ t4 ^ t5 ^ t6 ^ xt7) ^ rk[7]

        xt8, xt9, xt10, xt11 = xtime[t8], xtime[t9], xtime[t10], xtime[t11]
        s8 = (xt8 ^ xt9 ^ t9 ^ t10 ^ t11) ^ rk[8]
        s9 = (t8 ^ xt9 ^ xt10 ^ t10 ^ t11) ^ rk[9]
        s10 = (t8 ^ t9 ^ xt10 ^ xt11 ^ t11) ^ rk[10]
        s11 = (xt8 ^ t8 ^ t9 ^ t10 ^ xt11) ^ rk[11]

        xt12, xt13, xt14, xt15 = xtime[t12], xtime[t13], xtime[t14], xtime[t15]
        s12 = (xt12 ^ xt13 ^ t13 ^ t14 ^ t15) ^ rk[12]
        s13 = (t12 ^ xt13 ^ xt14 ^ t14 ^ t15) ^ rk[13]
        s14 = (t12 ^ t13 ^ xt14 ^ xt15 ^ t15) ^ rk[14]
        s15 = (xt12 ^ t12 ^ t13 ^ t14 ^ xt15) ^ rk[15]

    rk14 = round_keys[14]
    return bytes(
        (
            sbox[s0] ^ rk14[0],
            sbox[s5] ^ rk14[1],
            sbox[s10] ^ rk14[2],
            sbox[s15] ^ rk14[3],
            sbox[s4] ^ rk14[4],
            sbox[s9] ^ rk14[5],
            sbox[s14] ^ rk14[6],
            sbox[s3] ^ rk14[7],
            sbox[s8] ^ rk14[8],
            sbox[s13] ^ rk14[9],
            sbox[s2] ^ rk14[10],
            sbox[s7] ^ rk14[11],
            sbox[s12] ^ rk14[12],
            sbox[s1] ^ rk14[13],
            sbox[s6] ^ rk14[14],
            sbox[s11] ^ rk14[15],
        )
    )


def aes256_ctr_crypt(data: bytes, key: bytes, iv: bytes) -> bytes:
    """Encrypt or decrypt bytes using pure-Python FIPS-197 AES-256-CTR (128-bit BE counter)."""
    if len(key) != 32:
        raise ValueError("AES-256 key must be exactly 32 bytes.")
    if len(iv) != IV_LEN:
        raise ValueError("AES-CTR IV/counter must be exactly 16 bytes.")
    if not data:
        return b""
    round_keys = _aes256_expand_key(bytes(key))
    counter = int.from_bytes(bytes(iv), "big")
    mv = memoryview(data)
    total = len(data)
    out = bytearray(total)
    for offset in range(0, total, 16):
        ctr_block = ((counter + (offset >> 4)) & _U128_MASK).to_bytes(16, "big")
        keystream = _aes256_encrypt_block_with_rk(ctr_block, round_keys)
        end = min(offset + 16, total)
        chunk = mv[offset:end]
        for j in range(end - offset):
            out[offset + j] = chunk[j] ^ keystream[j]
    return bytes(out)


def hkdf_sha256(*, ikm: bytes, salt: bytes, info: bytes, length: int = 32) -> bytes:
    """Derive keying material via RFC 5869 HKDF-SHA256."""
    if length <= 0 or length > 255 * 32:
        raise ValueError("HKDF output length must be between 1 and 8160 bytes.")
    actual_salt = salt if salt else (b"\x00" * 32)
    prk = hmac.new(actual_salt, ikm, hashlib.sha256).digest()
    okm = bytearray()
    prev = b""
    counter = 1
    while len(okm) < length:
        prev = hmac.new(prk, prev + info + bytes((counter,)), hashlib.sha256).digest()
        okm.extend(prev)
        counter += 1
    return bytes(okm[:length])


def maybe_gzip(plaintext: bytes, *, min_bytes: int = GZIP_COMPRESS_MIN_BYTES, level: int = 6) -> bytes:
    """Compress plaintext with gzip when >= min_bytes and compression reduces size."""
    raw = bytes(plaintext)
    if len(raw) >= min_bytes:
        compressed = gzip.compress(raw, compresslevel=level)
        if len(compressed) < len(raw):
            return compressed
    return raw


def maybe_gunzip(plaintext: bytes) -> bytes:
    """Transparently gunzip bytes carrying the gzip magic header (0x1f 0x8b)."""
    raw = bytes(plaintext)
    if len(raw) >= 2 and raw[:2] == GZIP_MAGIC:
        return gzip.decompress(raw)
    return raw


def _validate_passphrase(passphrase: str) -> str:
    if not isinstance(passphrase, str) or not passphrase or not passphrase.strip():
        raise ValueError("E2E passphrase must be a non-empty string.")
    return passphrase


def _derive_envelope_keys(passphrase: str, salt: bytes) -> tuple[bytes, bytes]:
    master_key = hashlib.pbkdf2_hmac(
        "sha256",
        passphrase.encode("utf-8"),
        salt,
        PBKDF2_ITERATIONS,
        dklen=32,
    )
    enc_key = hkdf_sha256(ikm=master_key, salt=salt, info=HKDF_ENC_INFO, length=32)
    mac_key = hkdf_sha256(ikm=master_key, salt=salt, info=HKDF_MAC_INFO, length=32)
    return enc_key, mac_key


def is_valid_envelope(data: bytes) -> bool:
    """Return True if data carries a structurally valid TL-E2E-v1 envelope header and length."""
    if not isinstance(data, (bytes, bytearray, memoryview)):
        return False
    raw = bytes(data)
    if len(raw) < MIN_ENVELOPE_LEN:
        return False
    if raw[0] in (0x7B, 0x5B):
        return False
    return hmac.compare_digest(raw[: len(MAGIC)], MAGIC)


def encrypt_envelope(plaintext: bytes, passphrase: str) -> bytes:
    """Encrypt bytes into a TL-E2E-v1 Encrypt-then-MAC binary envelope."""
    pw = _validate_passphrase(passphrase)
    if not isinstance(plaintext, (bytes, bytearray, memoryview)):
        raise TypeError("plaintext must be a bytes-like object.")
    salt = secrets.token_bytes(SALT_LEN)
    iv = secrets.token_bytes(IV_LEN)
    enc_key, mac_key = _derive_envelope_keys(pw, salt)
    ciphertext = aes256_ctr_crypt(bytes(plaintext), enc_key, iv)
    body = MAGIC + salt + iv + ciphertext
    tag = hmac.new(mac_key, body, hashlib.sha256).digest()
    return body + tag


def decrypt_envelope(envelope: bytes, passphrase: str) -> bytes:
    """Verify HMAC-SHA256 tag and decrypt a TL-E2E-v1 binary envelope."""
    pw = _validate_passphrase(passphrase)
    if not isinstance(envelope, (bytes, bytearray, memoryview)):
        raise TypeError("envelope must be a bytes-like object.")
    raw = bytes(envelope)
    if len(raw) < MIN_ENVELOPE_LEN:
        raise ValueError("Invalid TL-E2E-v1 envelope: payload too short.")
    if not hmac.compare_digest(raw[: len(MAGIC)], MAGIC):
        raise ValueError("Invalid TL-E2E-v1 envelope: magic header mismatch.")

    salt_start = len(MAGIC)
    iv_start = salt_start + SALT_LEN
    ct_start = iv_start + IV_LEN
    tag_start = len(raw) - TAG_LEN

    salt = raw[salt_start:iv_start]
    iv = raw[iv_start:ct_start]
    ciphertext = raw[ct_start:tag_start]
    tag = raw[tag_start:]
    body = raw[:tag_start]

    enc_key, mac_key = _derive_envelope_keys(pw, salt)
    expected_tag = hmac.new(mac_key, body, hashlib.sha256).digest()
    if not hmac.compare_digest(expected_tag, tag):
        raise ValueError("Decryption failed: wrong passphrase or tampered envelope.")

    return aes256_ctr_crypt(ciphertext, enc_key, iv)


def encrypt_json_b64(obj: Any, passphrase: str, *, compress: bool = True) -> str:
    """Serialize JSON, optionally gzip when smaller, and return Base64 TL-E2E-v1 envelope."""
    raw = json.dumps(obj, sort_keys=True, separators=(",", ":"), default=str).encode("utf-8")
    payload = maybe_gzip(raw) if compress else raw
    env = encrypt_envelope(payload, passphrase)
    return base64.b64encode(env).decode("ascii")


def decrypt_json_b64(b64: str, passphrase: str, *, decompress: bool = True) -> Any:
    """Decode Base64, verify and decrypt TL-E2E-v1 envelope, optionally gunzip, and parse JSON."""
    if not isinstance(b64, str) or not b64.strip():
        raise ValueError("Encrypted payload must be a non-empty Base64 string.")
    raw = base64.b64decode(b64.strip().encode("ascii"), validate=True)
    plain = decrypt_envelope(raw, passphrase)
    if decompress:
        plain = maybe_gunzip(plain)
    return json.loads(plain.decode("utf-8"))
