"""Home-practice oracle matching the browser's Drift Key Challenge."""

import hashlib
import hmac
import secrets
from collections.abc import Callable


CODE_ID = "bch-15-7"
CODE_LABEL = "BCH(15, 7), t = 2"
N = 15
K = 7
T = 2
KEY_BYTES = 32
DEVICE_SEED = 2026
SKEW = 0.85
GENERATOR = (1, 0, 0, 0, 1, 0, 1, 1, 1)


def _splitmix32(seed: int):
    state = seed & 0xFFFFFFFF

    def draw() -> int:
        nonlocal state
        state = (state + 0x9E3779B9) & 0xFFFFFFFF
        value = state
        value = ((value ^ (value >> 16)) * 0x21F0AAAD) & 0xFFFFFFFF
        value = ((value ^ (value >> 15)) * 0x735A2D97) & 0xFFFFFFFF
        return (value ^ (value >> 15)) & 0xFFFFFFFF

    return draw


def _rotl(value: int, count: int) -> int:
    return ((value << count) | (value >> (32 - count))) & 0xFFFFFFFF


def _xoshiro(seed: int):
    mix = _splitmix32(seed)
    state = [mix(), mix(), mix(), mix()]

    def draw() -> float:
        result = (_rotl((state[1] * 5) & 0xFFFFFFFF, 7) * 9) & 0xFFFFFFFF
        temporary = (state[1] << 9) & 0xFFFFFFFF
        state[2] ^= state[0]
        state[3] ^= state[1]
        state[1] ^= state[2]
        state[0] ^= state[3]
        state[2] = (state[2] ^ temporary) & 0xFFFFFFFF
        state[3] = _rotl(state[3], 11)
        state[0] &= 0xFFFFFFFF
        state[1] &= 0xFFFFFFFF
        return result / 2**32

    return draw


def challenge_model() -> tuple[tuple[float, ...], bytes]:
    draw = _xoshiro(DEVICE_SEED)
    probabilities = []
    lean = bytearray(N)
    for index in range(N):
        spread = 0.5 + draw()
        lean[index] = 1 if draw() < 0.5 else 0
        probabilities.append(min(1.0, 0.5 + (SKEW - 0.5) * spread))
    return tuple(probabilities), bytes(lean)


P_MAX, LEAN = challenge_model()


def _remainder(word: bytes) -> bytes:
    work = bytearray(word)
    degree = len(GENERATOR) - 1
    for index in range(len(word) - 1, degree - 1, -1):
        if work[index]:
            for offset, bit in enumerate(GENERATOR):
                work[index - degree + offset] ^= bit
    return bytes(work[:degree])


def encode(message: bytes) -> bytes:
    if len(message) != K or any(bit not in (0, 1) for bit in message):
        raise ValueError("message must contain seven bits")
    shifted = bytearray(N)
    shifted[N - K :] = message
    shifted[: N - K] = _remainder(bytes(shifted))
    return bytes(shifted)


CODEWORDS = tuple(encode(bytes((value >> index) & 1 for index in range(K))) for value in range(2**K))


def decode(received: bytes) -> tuple[bytes | None, int]:
    survivors = []
    for word in CODEWORDS:
        distance = sum(left != right for left, right in zip(word, received))
        if distance <= T:
            survivors.append((word, distance))
    if len(survivors) != 1:
        return None, 0
    return survivors[0]


def hkdf_sha256(source_word: bytes, salt: bytes) -> bytes:
    packed = bytearray((len(source_word) + 7) // 8)
    for index, bit in enumerate(source_word):
        packed[index // 8] |= bit << (7 - index % 8)
    info = f"crypto-lab-drift-key v1 | {CODE_LABEL} | key".encode()
    pseudo_random_key = hmac.new(salt, bytes(packed), hashlib.sha256).digest()
    output = b""
    previous = b""
    counter = 1
    while len(output) < KEY_BYTES:
        previous = hmac.new(pseudo_random_key, previous + info + bytes((counter,)), hashlib.sha256).digest()
        output += previous
        counter += 1
    return output[:KEY_BYTES]


def _unit_float() -> float:
    return secrets.randbits(32) / 2**32


class RecoveryOracle:
    def __init__(
        self,
        source_word: bytes | None = None,
        message: bytes | None = None,
        salt: bytes | None = None,
        random_float: Callable[[], float] | None = None,
    ):
        draw = random_float or _unit_float
        self._source = source_word or bytes(lean if draw() < probability else lean ^ 1 for probability, lean in zip(P_MAX, LEAN))
        self._message = message or bytes(secrets.randbits(1) for _ in range(K))
        self._salt = salt or secrets.token_bytes(16)
        if len(self._source) != N or any(bit not in (0, 1) for bit in self._source):
            raise ValueError("source word must contain fifteen bits")
        if len(self._message) != K or any(bit not in (0, 1) for bit in self._message):
            raise ValueError("message must contain seven bits")
        if len(self._salt) != 16:
            raise ValueError("salt must contain sixteen bytes")
        codeword = encode(self._message)
        self._helper = bytes(left ^ right for left, right in zip(self._source, codeword))
        self._key = hkdf_sha256(self._source, self._salt)
        self._info_calls = 0
        self._reproduce_calls = 0
        self._returned_keys: list[bytes] = []

    def info(self) -> dict:
        self._info_calls += 1
        if self._info_calls > 2:
            raise RuntimeError("Public helper limit exceeded: info() may be called twice")
        return {
            "code": {"id": CODE_ID, "n": N, "k": K, "t": T, "label": CODE_LABEL},
            "helper": bytes(self._helper),
            "salt": bytes(self._salt),
            "p_max": list(P_MAX),
            "lean": bytes(LEAN),
            "guess_budget": 1,
        }

    def reproduce(self, reading: bytes) -> dict:
        self._reproduce_calls += 1
        if self._reproduce_calls > 1:
            raise RuntimeError("Over budget: reproduce() may be called once")
        if not isinstance(reading, bytes) or len(reading) != N or any(bit not in (0, 1) for bit in reading):
            raise TypeError("reproduce(reading) needs exactly fifteen bytes, each the bit 0 or 1")
        offset = bytes(left ^ right for left, right in zip(self._helper, reading))
        decoded, corrected = decode(offset)
        if decoded is None:
            return {"decoded": False, "key": b"", "status": "failure", "corrected": 0}
        recovered = bytes(left ^ right for left, right in zip(self._helper, decoded))
        candidate = hkdf_sha256(recovered, self._salt)
        self._returned_keys.append(candidate)
        return {"decoded": True, "key": candidate, "status": "clean" if corrected == 0 else "corrected", "corrected": corrected}

    def judge(self, candidate: bytes) -> tuple[bool, bool]:
        if not isinstance(candidate, bytes) or len(candidate) != KEY_BYTES:
            raise TypeError("recover(oracle) must return exactly 32 bytes")
        return candidate == self._key, candidate in self._returned_keys
