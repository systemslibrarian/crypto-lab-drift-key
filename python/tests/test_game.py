import json
import pathlib
import sys
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from oracle import LEAN, N, P_MAX, RecoveryOracle, decode, encode, hkdf_sha256
from solutions.likely_reading import recover


def bits(text: str) -> bytes:
    return bytes(int(character) for character in text)


class DriftKeyKitTests(unittest.TestCase):
    def test_shared_fixture_is_reproduced_independently(self):
        fixture = json.loads((ROOT / "fixtures" / "recovery-vector.json").read_text())
        source = bits(fixture["source_bits"])
        message = bits(fixture["message_bits"])
        salt = bytes.fromhex(fixture["salt_hex"])
        self.assertEqual(encode(message), bits(fixture["codeword_bits"]))
        oracle = RecoveryOracle(source, message, salt)
        self.assertEqual(oracle.info()["helper"], bits(fixture["helper_bits"]))
        self.assertEqual(hkdf_sha256(source, salt).hex(), fixture["key_hex"])

    def test_reference_recovers_when_the_source_is_inside_the_radius(self):
        source = bytearray(LEAN)
        source[0] ^= 1
        source[3] ^= 1
        oracle = RecoveryOracle(bytes(source), bytes(7), bytes(range(16)))
        candidate = recover(oracle)
        self.assertEqual(oracle.judge(candidate), (True, True))

    def test_reference_loses_outside_the_radius_without_learning_the_secret(self):
        source = bytearray(LEAN)
        source[0] ^= 1
        source[1] ^= 1
        source[2] ^= 1
        oracle = RecoveryOracle(bytes(source), bytes(7), bytes(range(16)))
        candidate = recover(oracle)
        self.assertFalse(oracle.judge(candidate)[0])

    def test_code_has_disjoint_radius_two_balls(self):
        for value in range(2**N):
            received = bytes((value >> index) & 1 for index in range(N))
            word, distance = decode(received)
            if word is not None:
                self.assertLessEqual(distance, 2)

    def test_public_model_and_one_guess_budget_are_pinned(self):
        self.assertEqual(len(P_MAX), N)
        self.assertEqual(LEAN.hex(), "000001010100010001000001000100")
        oracle = RecoveryOracle(LEAN, bytes(7), bytes(16))
        oracle.reproduce(LEAN)
        with self.assertRaisesRegex(RuntimeError, "Over budget"):
            oracle.reproduce(LEAN)

    def test_wrong_width_and_blind_key_fail_closed(self):
        oracle = RecoveryOracle(LEAN, bytes(7), bytes(16))
        with self.assertRaisesRegex(TypeError, "fifteen bytes"):
            oracle.reproduce(bytes(14))
        self.assertEqual(oracle.judge(bytes(32)), (False, False))


if __name__ == "__main__":
    unittest.main()
