"""The Drift Key Challenge game, for practice on your own computer.

It follows the page's game rule for rule: the same public model, the same
limits, the same error messages and the same way of deciding a win. Your
program does not use this file directly. run_game.py runs your program in a
separate Python process and passes only the oracle calls through, as the page
does.
"""

import hashlib
import hmac
import secrets
from collections.abc import Callable
from dataclasses import dataclass, field


EXERCISES = ("drift-key-public-helper-recovery",)
CODE_ID = "bch-15-7"
CODE_LABEL = "BCH(15, 7), t = 2"
N = 15
K = 7
T = 2
KEY_BYTES = 32
SALT_BYTES = 16
DEVICE_SEED = 2026
SKEW = 0.85
PUBLIC_LIMIT = 2   # calls to oracle.info() in one game
QUERY_BUDGET = 1   # calls to oracle.reproduce(reading) in one game
GENERATOR = (1, 0, 0, 0, 1, 0, 1, 1, 1)   # g(x) = 1 + x^4 + x^6 + x^7 + x^8, lowest power first
HKDF_INFO = f"crypto-lab-drift-key v1 | {CODE_LABEL} | key".encode()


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
    """The page's public cell model: each cell's probability of its likely bit, and that bit (the lean)."""
    draw = _xoshiro(DEVICE_SEED)
    probabilities = []
    lean = bytearray(N)
    for index in range(N):
        spread = 0.5 + draw()
        lean[index] = 1 if draw() < 0.5 else 0
        probabilities.append(min(1.0, 0.5 + (SKEW - 0.5) * spread))
    return tuple(probabilities), bytes(lean)


P_MAX, LEAN = challenge_model()


def predicted_success(p_max=P_MAX, t: int = T) -> float:
    """Exact probability that at most t independent cells differ from their lean."""
    at_most = [1.0] + [0.0] * t   # at_most[j]: probability that exactly j cells differ so far
    for probability in p_max:
        for j in range(t, 0, -1):
            at_most[j] = at_most[j] * probability + at_most[j - 1] * (1 - probability)
        at_most[0] *= probability
    return sum(at_most)


def _remainder(word: bytes) -> bytes:
    work = bytearray(word)
    degree = len(GENERATOR) - 1
    for index in range(len(word) - 1, degree - 1, -1):
        if work[index]:
            for offset, bit in enumerate(GENERATOR):
                work[index - degree + offset] ^= bit
    return bytes(work[:degree])


def encode(message: bytes) -> bytes:
    """Systematic BCH(15, 7) encoding: 8 parity bits, then the 7 message bits."""
    if len(message) != K or any(bit not in (0, 1) for bit in message):
        raise ValueError("message must contain seven bits")
    shifted = bytearray(N)
    shifted[N - K :] = message
    shifted[: N - K] = _remainder(bytes(shifted))
    return bytes(shifted)


CODEWORDS = tuple(encode(bytes((value >> index) & 1 for index in range(K))) for value in range(2**K))


def decode(received: bytes) -> tuple[bytes | None, int]:
    """The codeword at distance at most T, and that distance; (None, 0) when there is none."""
    survivors = []
    for word in CODEWORDS:
        distance = sum(left != right for left, right in zip(word, received))
        if distance <= T:
            survivors.append((word, distance))
    if len(survivors) != 1:
        return None, 0
    return survivors[0]


def hkdf(ikm: bytes, salt: bytes, info: bytes, length: int) -> bytes:
    """HKDF-SHA-256 extract and expand (RFC 5869, section 2), with the standard library's HMAC."""
    if not 0 < length <= 255 * 32:
        raise ValueError("HKDF-SHA-256 can make 1 to 8160 bytes")
    pseudo_random_key = hmac.new(salt, ikm, hashlib.sha256).digest()
    output = b""
    previous = b""
    counter = 1
    while len(output) < length:
        previous = hmac.new(pseudo_random_key, previous + info + bytes((counter,)), hashlib.sha256).digest()
        output += previous
        counter += 1
    return output[:length]


def hkdf_sha256(source_word: bytes, salt: bytes) -> bytes:
    """The lab's key: the 15 bits packed first bit high, then HKDF-SHA-256 with the public salt."""
    packed = bytearray((len(source_word) + 7) // 8)
    for index, bit in enumerate(source_word):
        packed[index // 8] |= bit << (7 - index % 8)
    return hkdf(bytes(packed), salt, HKDF_INFO, KEY_BYTES)


class GameError(RuntimeError):
    """A broken rule. As on the page, the game ends as an error: never a win, never a loss."""


def _js_type(value) -> str:
    """The name that the page's JavaScript gives to this value's type, for the same message."""
    if isinstance(value, bool):
        return "boolean"
    if isinstance(value, (int, float)):
        return "number"
    if isinstance(value, str):
        return "string"
    return "object"   # None, dict and every other value


def read_bytes(value, where: str, exact: int) -> bytes:
    """The page's check for a byte value: bytes, or a list of whole numbers 0 to 255, of one exact length."""
    if isinstance(value, (bytes, bytearray, memoryview)):
        out = bytes(value)
    elif isinstance(value, (list, tuple)):
        numbers = []
        for index, item in enumerate(value):
            whole = isinstance(item, int) or (isinstance(item, float) and item.is_integer())
            if isinstance(item, bool) or not whole or not 0 <= item <= 255:
                raise GameError(f"{where}: byte {index} is not a whole number from 0 to 255.")
            numbers.append(int(item))
        out = bytes(numbers)
    else:
        raise GameError(f"{where} must be a byte array (Uint8Array or array of numbers 0–255), but it is {_js_type(value)}.")
    if len(out) != exact:
        blocks = f" ({exact // 16} block{'' if exact == 16 else 's'})" if exact % 16 == 0 and exact > 0 else ""
        raise GameError(f"Wrong length: {where} must be exactly {exact} bytes{blocks}, but you sent {len(out)}.")
    return out


@dataclass
class Outcome:
    won: bool
    title: str
    detail: str
    record: dict = field(default_factory=dict)


def _unit_float() -> float:
    return secrets.randbits(32) / 2**32


class RecoveryOracle:
    """One fresh game. Its public methods are the oracle: info() and reproduce(reading)."""

    def __init__(
        self,
        source_word: bytes | None = None,
        message: bytes | None = None,
        salt: bytes | None = None,
        random_float: Callable[[], float] | None = None,
    ):
        draw = random_float or _unit_float
        if source_word is None:
            source_word = bytes(lean if draw() < probability else lean ^ 1 for probability, lean in zip(P_MAX, LEAN))
        if message is None:
            message = bytes(secrets.randbits(1) for _ in range(K))
        if salt is None:
            salt = secrets.token_bytes(SALT_BYTES)
        if len(source_word) != N or any(bit not in (0, 1) for bit in source_word):
            raise ValueError("source word must contain fifteen bits")
        if len(message) != K or any(bit not in (0, 1) for bit in message):
            raise ValueError("message must contain seven bits")
        if len(salt) != SALT_BYTES:
            raise ValueError("salt must contain sixteen bytes")
        self._source = bytes(source_word)
        self._message = bytes(message)
        self._salt = bytes(salt)
        codeword = encode(self._message)
        self._helper = bytes(left ^ right for left, right in zip(self._source, codeword))
        self._key = hkdf_sha256(self._source, self._salt)
        self._public_calls = 0
        self._counted_calls = 0
        self._returned_keys: list[bytes] = []
        self._ended = False

    def _open(self):
        if self._ended:
            raise GameError("This game has ended. Start a fresh game.")

    def _fail(self, error):
        self._ended = True
        raise error

    def info(self, _argument=None) -> dict:
        """The public values. At most PUBLIC_LIMIT calls in one game."""
        self._open()
        self._public_calls += 1
        if self._public_calls > PUBLIC_LIMIT:
            self._fail(GameError(f"This game allows at most {PUBLIC_LIMIT} calls to its public helper oracles."))
        return {
            "code": {"id": CODE_ID, "n": N, "k": K, "t": T, "label": CODE_LABEL},
            "helper": self._helper,
            "salt": self._salt,
            "p_max": list(P_MAX),
            "lean": LEAN,
            "guess_budget": QUERY_BUDGET,
        }

    def reproduce(self, reading) -> dict:
        """The device's ordinary Reproduce step for one reading. QUERY_BUDGET calls in one game."""
        self._open()
        self._counted_calls += 1
        if self._counted_calls > QUERY_BUDGET:
            self._fail(GameError(
                f"Over budget: this game allows {QUERY_BUDGET} oracle call, and your program made call number "
                f"{self._counted_calls} (oracle.reproduce). The game ends as an error, never a win."
            ))
        try:
            word = read_bytes(reading, "oracle.reproduce(reading)", N)
            for index, bit in enumerate(word):
                if bit > 1:
                    raise GameError(f"oracle.reproduce(reading): byte {index} must be the bit 0 or 1.")
        except GameError as error:
            self._fail(error)
        offset = bytes(left ^ right for left, right in zip(self._helper, word))
        decoded, corrected = decode(offset)
        if decoded is None:
            return {"decoded": False, "key": b"", "status": "failure", "corrected": 0}
        recovered = bytes(left ^ right for left, right in zip(self._helper, decoded))
        candidate = hkdf_sha256(recovered, self._salt)
        self._returned_keys.append(candidate)
        return {"decoded": True, "key": candidate, "status": "clean" if corrected == 0 else "corrected", "corrected": corrected}

    def judge(self, candidate) -> tuple[bool, bool]:
        """(exact key, key returned by this game's reproduce call), for a 32-byte answer."""
        key = read_bytes(candidate, "recover(oracle)", KEY_BYTES)
        return key == self._key, key in self._returned_keys

    def finish(self, answer) -> Outcome:
        """End the game and decide it as the page does: both parts of the rule must hold."""
        self._open()
        self._ended = True
        exact, reproduced = self.judge(answer)
        won = exact and reproduced
        if won:
            title, detail = "Key recovered", "Your 32 bytes are this game’s key, and your reproduce call returned them."
        elif exact:
            title = "Key rejected"
            detail = "These 32 bytes are this game’s key, but no reproduce call in this game returned them. Only a key from reproduce counts."
        else:
            title, detail = "Key rejected", "These 32 bytes are not this game’s key."
        return Outcome(won, title, detail, {
            "exact_key_match": exact,
            "came_from_reproduction": reproduced,
            "code_id": CODE_ID,
            "query_budget": QUERY_BUDGET,
        })


def create_game(exercise: str = EXERCISES[0]) -> RecoveryOracle:
    """A fresh game with a fresh reading, codeword and salt drawn with the secrets module."""
    if exercise not in EXERCISES:
        raise ValueError(f"unknown exercise {exercise!r}; this kit has {', '.join(EXERCISES)}")
    return RecoveryOracle()
