# Drift Key Python kit

The same game as the Challenge on the Drift Key page, for your own computer.
You need Python 3.10 or newer and nothing else.

## Start here

```bash
python3 run_game.py starters/recover.py --trials 1
```

Open `starters/recover.py`, write your attack where it says `TODO`, and run it
again with more games, for example `--trials 100`.

## The game

A simulated device has 15 cells. Each cell gives one bit, its *lean*, most of
the time: with a probability between 0.68 and 0.99, depending on the cell.
Every game enrols a new 15-bit reading drawn from this model. Enrolment adds a
random BCH(15, 7) codeword to the reading and publishes the sum as the
*helper*. The key is HKDF-SHA-256 of the reading, with a public 16-byte salt.
The code corrects up to 2 wrong bits.

Write `def recover(oracle) -> bytes:`. Your program gets an `oracle` with two
methods and nothing else:

- `oracle.info()` returns the public values: `helper` (15 bytes, each 0 or 1),
  `salt` (16 bytes), `lean` (15 bytes, the likely bit of each cell), `p_max`
  (15 numbers, how often each cell gives its lean), `code` (`n` = 15, `k` = 7,
  `t` = 2) and `guess_budget` (1). You may call it at most 2 times in one game.
- `oracle.reproduce(reading)` runs the device's ordinary Reproduce step on a
  reading of 15 bytes, each 0 or 1 (bytes or a list of numbers). You may call it
  once in one game. It returns a dict: `decoded` (True or False), `key`
  (32 bytes, or empty bytes when `decoded` is False), `status` (`clean`,
  `corrected` or `failure`) and `corrected` (how many bits it fixed).

Return exactly 32 bytes.

## How you win

You win a game when both are true:

1. the 32 bytes are exactly this game's key, and
2. your `oracle.reproduce` call in this game returned those bytes.

A key that you compute yourself, without `reproduce`, never wins.

A wrong argument, a third `info` call, a second `reproduce` call, a wrong
return value, an exception, or more than 4 seconds in one game stops the batch
as an error. It is never counted as a win or as a loss, even when your program
catches the error.

## What to expect

- The reading made of every cell's lean wins 49.19% of games (exact, from the
  model). `solutions/likely_reading.py` does this.
- A uniformly random reading wins with probability 121/32768, about 0.37%.
- The same program with every lean reversed practically never wins.

These numbers describe this lab's 15-cell teaching model only. They say
nothing about physical SRAM, about fuzzy extractors in general, or about HKDF.
The construction here is also not meant to be reused with many helpers or to
resist an attacker who changes the helper; those are separate properties.

## What is in the kit

- `run_game.py`: plays fresh games and counts the wins. As on the page, your
  program runs in a separate Python process: the enrolled reading, the codeword
  and the key stay in the game's process, and you see only what the oracle
  returns. The helpers `hex`, `xor`, `blocks`, `concat`, `equal`, `complement`
  and `fill` are in scope, as on the page.
- `oracle.py`: the game itself, with the same limits and messages as the page.
- `starters/recover.py`: the starter. `solutions/likely_reading.py`: a worked attack.
- `fixtures/`: values that the page's tests and this kit's tests both check.
- `labkit/helpers.py`: the byte helpers.
- `tests/`: the kit's tests. Run them with `python3 -m unittest discover -s tests -v`.
