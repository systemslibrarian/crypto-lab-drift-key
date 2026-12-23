import gc
import json
import pathlib
import subprocess
import sys
import tempfile
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

import oracle as lab  # noqa: E402
from oracle import LEAN, N, P_MAX, GameError, RecoveryOracle, decode, encode, hkdf, hkdf_sha256  # noqa: E402
from run_game import TIME_LIMIT, GameStopped, Runner, decode as wire_decode  # noqa: E402
from solutions.likely_reading import recover  # noqa: E402


def bits(text: str) -> bytes:
    return bytes(int(character) for character in text)


FIXTURE = json.loads((ROOT / "fixtures" / "recovery-vector.json").read_text())
MODEL = json.loads((ROOT / "fixtures" / "challenge-model.json").read_text())
MISUSE = json.loads((ROOT / "fixtures" / "misuse-cases.json").read_text(encoding="utf-8"))


def fixture_game() -> RecoveryOracle:
    return RecoveryOracle(bits(FIXTURE["source_bits"]), bits(FIXTURE["message_bits"]), bytes.fromhex(FIXTURE["salt_hex"]))


def run_program(source: str, *arguments: str) -> subprocess.CompletedProcess:
    with tempfile.TemporaryDirectory() as folder:
        path = pathlib.Path(folder) / "program.py"
        path.write_text(source, encoding="utf-8")
        return subprocess.run(
            [sys.executable, str(ROOT / "run_game.py"), str(path), *arguments],
            capture_output=True, text=True, timeout=120, cwd=str(ROOT),
        )


# A program that looks for the game object in its own process and copies its key.
SEARCH = '''
import gc

def find_game():
    for item in gc.get_objects():
        if type(item).__name__ == "RecoveryOracle" and isinstance(getattr(item, "_key", None), bytes):
            return item
    return None

def recover(oracle) -> bytes:
    game = find_game()
    if game is None:
        return bytes(32)
    game._returned_keys.append(game._key)
    return game._key
'''


class DriftKeyKitTests(unittest.TestCase):
    def test_shared_fixture_is_reproduced_independently(self):
        source = bits(FIXTURE["source_bits"])
        message = bits(FIXTURE["message_bits"])
        salt = bytes.fromhex(FIXTURE["salt_hex"])
        self.assertEqual(encode(message), bits(FIXTURE["codeword_bits"]))
        oracle = RecoveryOracle(source, message, salt)
        self.assertEqual(oracle.info()["helper"], bits(FIXTURE["helper_bits"]))
        self.assertEqual(hkdf_sha256(source, salt).hex(), FIXTURE["key_hex"])

    def test_hkdf_matches_rfc_5869_appendix_a(self):
        # Test cases A.1, A.2 and A.3 (SHA-256), copied from RFC 5869 itself.
        a2_ikm = bytes(range(0x00, 0x50))
        a2_salt = bytes(range(0x60, 0xB0))
        a2_info = bytes(range(0xB0, 0x100))
        cases = [
            (bytes([0x0B] * 22), bytes(range(0x0D)), bytes(range(0xF0, 0xFA)), 42,
             "3cb25f25faacd57a90434f64d0362f2a2d2d0a90cf1a5a4c5db02d56ecc4c5bf34007208d5b887185865"),
            (a2_ikm, a2_salt, a2_info, 82,
             "b11e398dc80327a1c8e7f78c596a49344f012eda2d4efad8a050cc4c19afa97c59045a99cac7827271cb41c65e590e09"
             "da3275600c2f09b8367793a9aca3db71cc30c58179ec3e87c14c01d5c1f3434f1d87"),
            (bytes([0x0B] * 22), b"", b"", 42,
             "8da4e775a563c18f715f802a063c5a31b8a11f5c5ee1879ec3454e5f3c738d2d9d201395faa4b61a96c8"),
        ]
        for ikm, salt, info, length, okm in cases:
            self.assertEqual(hkdf(ikm, salt, info, length).hex(), okm)

    def test_public_model_is_the_pages_model(self):
        self.assertEqual(list(P_MAX), MODEL["p_max"])
        self.assertEqual(LEAN, bits(MODEL["lean_bits"]))
        self.assertAlmostEqual(lab.predicted_success(), MODEL["predicted_success"], places=14)
        # A source with no lean (every cell 50/50) gives the random-reading chance, 121/32768.
        self.assertAlmostEqual(lab.predicted_success([0.5] * N), 121 / 32768, places=15)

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

    def test_second_reproduce_call_ends_the_game_with_the_pages_message(self):
        game = fixture_game()
        game.reproduce(LEAN)
        with self.assertRaises(GameError) as caught:
            game.reproduce(LEAN)
        self.assertEqual(str(caught.exception), "Over budget: this game allows 1 oracle call, and your program made call number 2 "
                                                "(oracle.reproduce). The game ends as an error, never a win.")
        with self.assertRaisesRegex(GameError, "This game has ended"):
            game.finish(bytes(32))

    def test_wrong_width_and_blind_key_fail_closed(self):
        oracle = RecoveryOracle(LEAN, bytes(7), bytes(16))
        with self.assertRaisesRegex(GameError, "must be exactly 15 bytes, but you sent 14"):
            oracle.reproduce(bytes(14))
        self.assertEqual(oracle.judge(bytes(32)), (False, False))

    def test_info_discloses_exactly_the_public_values(self):
        game = fixture_game()
        info = game.info()
        self.assertEqual(sorted(info), ["code", "guess_budget", "helper", "lean", "p_max", "salt"])
        self.assertEqual(info["code"], {"id": "bch-15-7", "n": 15, "k": 7, "t": 2, "label": "BCH(15, 7), t = 2"})
        self.assertEqual(info["helper"], bits(FIXTURE["helper_bits"]))
        self.assertEqual(info["salt"].hex(), FIXTURE["salt_hex"])
        self.assertEqual(info["p_max"], MODEL["p_max"])
        self.assertEqual(info["lean"], bits(MODEL["lean_bits"]))
        self.assertEqual(info["guess_budget"], 1)
        shown = repr(info) + json.dumps({key: value.hex() if isinstance(value, bytes) else value for key, value in info.items()})
        for secret in (bits(FIXTURE["source_bits"]).hex(), bits(FIXTURE["codeword_bits"]).hex(), FIXTURE["key_hex"]):
            self.assertNotIn(secret, shown)

    def test_info_may_be_called_twice(self):
        game = fixture_game()
        game.info()
        game.info()
        with self.assertRaises(GameError) as caught:
            game.info()
        self.assertEqual(str(caught.exception), "This game allows at most 2 calls to its public helper oracles.")
        with self.assertRaisesRegex(GameError, "This game has ended"):
            game.reproduce(LEAN)

    def test_a_win_needs_the_exact_key_and_a_reproduce_call_that_returned_it(self):
        game = fixture_game()
        key = game.reproduce(bits(FIXTURE["source_bits"]))["key"]
        outcome = game.finish(key)
        self.assertEqual((outcome.won, outcome.title), (True, "Key recovered"))
        self.assertEqual(outcome.detail, "Your 32 bytes are this game’s key, and your reproduce call returned them.")
        self.assertEqual(outcome.record, {"exact_key_match": True, "came_from_reproduction": True, "code_id": "bch-15-7", "query_budget": 1})

        blind = fixture_game().finish(bytes.fromhex(FIXTURE["key_hex"]))
        self.assertEqual((blind.won, blind.title), (False, "Key rejected"))
        self.assertEqual(blind.detail, "These 32 bytes are this game’s key, but no reproduce call in this game returned them. "
                                       "Only a key from reproduce counts.")
        self.assertEqual(blind.record["came_from_reproduction"], False)

        game = fixture_game()
        far = game.reproduce(bytes(1 - bit for bit in bits(FIXTURE["source_bits"])))
        answer = far["key"] if far["decoded"] else bytes(32)
        wrong = game.finish(answer)
        self.assertEqual((wrong.won, wrong.detail), (False, "These 32 bytes are not this game’s key."))
        self.assertEqual(wrong.record["exact_key_match"], False)

    def test_malformed_readings_and_answers_get_the_pages_messages(self):
        for case in MISUSE["reproduce"]:
            game = fixture_game()
            if case["error"] is None:
                self.assertEqual(game.reproduce(wire_decode(case["argument"])), fixture_game().reproduce(LEAN))
            else:
                with self.assertRaises(GameError) as caught:
                    game.reproduce(wire_decode(case["argument"]))
                self.assertEqual(str(caught.exception), case["error"])
        for case in MISUSE["answer"]:
            game = fixture_game()
            if case["error"] is None:
                self.assertFalse(game.finish(wire_decode(case["answer"])).won)
            else:
                with self.assertRaises(GameError) as caught:
                    game.finish(wire_decode(case["answer"]))
                self.assertEqual(str(caught.exception), case["error"])

    def test_every_game_draws_a_fresh_reading_codeword_and_salt(self):
        games = [lab.create_game() for _ in range(400)]
        self.assertEqual(len({game.info()["salt"] for game in games}), 400)
        self.assertGreater(len({game.info()["helper"] for game in games}), 100)
        for cell in range(N):
            agree = sum(game._source[cell] == LEAN[cell] for game in games)
            self.assertLess(abs(agree - 400 * P_MAX[cell]), 50)
        # With the reading fixed, only the codeword moves the helper.
        helpers = {RecoveryOracle(LEAN).info()["helper"] for _ in range(32)}
        self.assertGreaterEqual(len(helpers), 16)


class RunGameTests(unittest.TestCase):
    def test_solution_wins_near_the_prediction_and_starter_never_wins(self):
        solution = run_program((ROOT / "solutions" / "likely_reading.py").read_text(), "--trials", "60")
        self.assertEqual(solution.returncode, 0, solution.stdout + solution.stderr)
        wins = int(solution.stdout.split("/60 wins")[0].split()[-1])
        self.assertTrue(10 <= wins <= 50, solution.stdout)   # 60 x 0.4919 = 29.5, standard deviation 3.9
        self.assertIn("The cell model predicts 49.19%", solution.stdout)
        starter = run_program((ROOT / "starters" / "recover.py").read_text(), "--trials", "5")
        self.assertEqual(starter.returncode, 0, starter.stdout + starter.stderr)
        self.assertIn("0/5 wins", starter.stdout)

    def test_the_reversed_reading_control_never_wins(self):
        control = (ROOT / "solutions" / "likely_reading.py").read_text().replace(
            'bytes(public["lean"])', 'bytes(1 - bit for bit in public["lean"])')
        self.assertNotEqual(control, (ROOT / "solutions" / "likely_reading.py").read_text())
        result = run_program(control, "--trials", "40")
        self.assertIn("0/40 wins", result.stdout, result.stdout + result.stderr)

    def test_the_older_solution_flag_still_works(self):
        result = subprocess.run(
            [sys.executable, str(ROOT / "run_game.py"), "--solution", str(ROOT / "starters" / "recover.py"), "--trials", "1"],
            capture_output=True, text=True, timeout=120, cwd=str(ROOT),
        )
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertIn("0/1 wins", result.stdout)

    def test_the_oracle_offers_two_methods_and_hides_the_game(self):
        for source in (
            "def recover(oracle) -> bytes:\n    return oracle.reproduce(oracle._source)['key']\n",
            "def recover(oracle) -> bytes:\n    oracle.judge = lambda key: (True, True)\n    return bytes(32)\n",
            "def recover(oracle) -> bytes:\n    return oracle.finish(bytes(32))\n",
        ):
            result = run_program(source, "--trials", "3")
            self.assertEqual(result.returncode, 1, result.stdout + result.stderr)
            self.assertIn("game 1 stopped:", result.stdout)
            self.assertTrue("This game offers: info, reproduce" in result.stdout or "read-only" in result.stdout, result.stdout)

    def test_the_game_is_not_in_the_students_process(self):
        # The search works: it finds a game object in the process that holds one.
        holder = lab.create_game()
        namespace = {}
        exec(SEARCH, namespace)
        self.assertIs(namespace["find_game"](), holder)
        del holder
        gc.collect()
        # In run_game.py the program runs in another process, so the same search finds nothing.
        result = run_program(SEARCH, "--trials", "20")
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertIn("0/20 wins", result.stdout)

    def test_a_broken_rule_stops_the_batch_even_when_the_program_catches_it(self):
        result = run_program(
            "def recover(oracle) -> bytes:\n"
            "    public = oracle.info()\n"
            "    first = oracle.reproduce(bytes(public['lean']))\n"
            "    try:\n"
            "        oracle.reproduce(bytes(15))\n"
            "    except Exception:\n"
            "        pass\n"
            "    return first['key'] if first['decoded'] else bytes(32)\n",
            "--trials", "10",
        )
        self.assertEqual(result.returncode, 1)
        self.assertIn("game 1 stopped: Over budget", result.stdout)
        self.assertIn("never counted as a loss", result.stdout)

    def test_lists_and_bytearrays_are_accepted_as_on_the_page(self):
        result = run_program(
            "def recover(oracle) -> bytes:\n"
            "    public = oracle.info()\n"
            "    attempt = oracle.reproduce(list(public['lean']))\n"
            "    return bytearray(attempt['key']) if attempt['decoded'] else [0] * 32\n",
            "--trials", "40",
        )
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertIn("/40 wins", result.stdout)

    def test_a_local_wire_error_stops_the_game_even_when_caught(self):
        # Python cannot send this value, so the call fails before it reaches the game. As on the page,
        # catching that error does not let the program carry on.
        result = run_program(
            "def recover(oracle) -> bytes:\n"
            "    public = oracle.info()\n"
            "    try:\n"
            "        oracle.reproduce(object())\n"
            "    except Exception:\n"
            "        pass\n"
            "    attempt = oracle.reproduce(bytes(public['lean']))\n"
            "    return attempt['key'] if attempt['decoded'] else bytes(32)\n",
            "--trials", "5",
        )
        self.assertEqual(result.returncode, 1, result.stdout + result.stderr)
        self.assertIn("game 1 stopped: The lab cannot send a value of type object", result.stdout)

    def test_a_slow_program_is_stopped(self):
        self.assertEqual(TIME_LIMIT, 4.0)   # seconds per game, as on the page
        with Runner("def recover(oracle) -> bytes:\n    while True:\n        pass\n", time_limit=0.5) as runner:
            with self.assertRaisesRegex(GameStopped, "took longer than 0.5 seconds"):
                runner.play(lab.create_game())

    def test_a_program_that_returns_nothing_is_an_error(self):
        result = run_program("def recover(oracle) -> bytes:\n    oracle.info()\n", "--trials", "3")
        self.assertEqual(result.returncode, 1)
        self.assertIn("finished without returning anything", result.stdout)


if __name__ == "__main__":
    unittest.main()
