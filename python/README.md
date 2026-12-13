# Drift Key Python kit

Write `recover(oracle) -> bytes` and return the exact 32-byte key behind one
fresh code-offset enrollment. `oracle.info()` returns the public BCH parameters,
helper, HKDF salt, per-cell probabilities, most-likely bits and one-guess budget.
`oracle.reproduce(reading)` accepts exactly fifteen bytes whose values are 0 or
1, runs the ordinary public reproduction path, and may be called once.

Run the starter, reference attack and tests locally:

```bash
python3 run_game.py --solution starters/recover.py --trials 1
python3 run_game.py --solution solutions/likely_reading.py --trials 40
python3 -m unittest discover -s tests -v
```

The model predicts a 49.19% success probability for the most-likely reading.
A uniformly random reading lands inside the BCH correction ball with probability
121/32768, while blind guessing the 32-byte derived key has probability 2^-256.
These numbers describe the disclosed fifteen-cell teaching model, not physical
SRAM, all fuzzy extractors, or HKDF security. The ordinary construction here is
also neither reusable across adversarial helper histories nor robust against
active helper manipulation; those are separate sourced properties.
