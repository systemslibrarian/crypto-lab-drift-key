# Drift Key

**Fuzzy extractors · code-offset secure sketch · BCH · HKDF-SHA-256**

Recover the same key from readings within the correction radius, and measure what public
helper data costs in secrecy.

**[Live demo →](https://systemslibrarian.github.io/crypto-lab-drift-key/)**

---

## What It Is

An interactive lab for **fuzzy extractors**: the construction that turns a noisy, non-repeatable
physical measurement into a stable cryptographic key, at a cost in secrecy you can write down
before you build anything.

The exact primitives on the page:

- **The code-offset secure sketch.** Juels and Wattenberg published it in 1999 as *fuzzy
  commitment*; Dodis, Reyzin and Smith named and analysed it as a *secure sketch* in 2004.
  Enrolment picks a uniformly random codeword `c` and publishes `h = w XOR c`. Reproduction
  computes `h XOR w' = c XOR e`, decodes to `c`, and recovers `w = h XOR c`.
- **Binary primitive narrow-sense BCH codes**, hand-rolled and inspectable: GF(2^m) log/antilog
  arithmetic, the generator polynomial built from cyclotomic cosets, systematic encoding,
  syndromes, Berlekamp–Massey, and a Chien search. Five sizes from BCH(15, 7) to BCH(255, 131).
- **HKDF-SHA-256 from WebCrypto** (RFC 5869) as the key-derivation step, pinned to all three of
  the RFC's SHA-256 test vectors through the same call path the lab derives keys with.
- **A labelled noise model** standing in for an SRAM PUF, with its parameters on screen.
- **A Python Challenge** that gives student code the public helper, salt and modelled cell
  probabilities, then measures how often one call to the ordinary Reproduce step gives back the
  exact 32-byte key.

**The security model, stated plainly.** For a binary linear `[n, k]` code used in the code-offset
construction, and *any* source `W` with min-entropy `m`, the sketch leaves

```
Hinf~(W | SS(W))  >=  m - (n - k)
```

That is the *average min-entropy of the source given the helper data* — how hard `W` still is to
guess for someone holding everything that was published. It is an upper bound on the **loss**, not
an estimate of it, and it holds for non-uniform sources without modification.

In Dodis, Ostrovsky, Reyzin and Smith this is **Theorem 5.1**: an `[n, k, 2t+1]` code over `F`
gives an average-case `(F^n, m, m − (n − k)f, t)` secure sketch, and over the binary alphabet
`f = 1`. It rests on their **Lemma 2.2(b)** — a published value with at most `2^λ` possibilities
costs at most `λ` bits of average min-entropy, and the syndrome has exactly `2^(n−k)` of them.
**Construction 2** is the code-offset construction, and the paper says outright that over the
binary alphabet it *is* the Juels–Wattenberg commitment `SS(w) = w ⊕ C(x)`; **Construction 3**
publishes the syndrome directly, and the two are proved equivalent in both directions — which is
the equality the Enrol & Reproduce panel measures on screen. **Lemma 4.1** builds the fuzzy
extractor from a sketch plus an average-case strong extractor.

*These numbers were read from [eprint.iacr.org/2003/235](https://eprint.iacr.org/2003/235), the
revision dated 20 January 2008, which is the journal version — not from the printed SIAM pages.
Numbering can differ between a preprint and the copy-edited article, so every statement is given
in full here and on the page as well; check those rather than the numbers if the two disagree.*

Three things it is **not**:

- It is **not** the entropy of the derived key. The key comes from a further extraction step with
  its own loss. The security proof uses a strong randomness extractor (universal hashing and the
  leftover hash lemma) and gives an information-theoretic statement; this lab uses HKDF-SHA-256,
  a practical deterministic derivation resting on different assumptions. No bit count for the key
  itself is claimed anywhere.
- It is **not** a promise that enough is left. Bias does not make the helper leak more than
  `n − k` bits — it lowers `m`, so the same subtraction can leave nothing. The page shows the
  residual going below zero and says there is no guarantee left, which is a different statement
  from "the helper leaks more".
- It is **not** production crypto. This is a teaching demo. The code is written to be read, the
  model PRNG is not cryptographic, and nothing here has been reviewed for deployment.

**There is no physical device in this page.** A browser has no PUF and cannot acquire one, so the
cell readings come from an explicit model whose parameters are on screen. Everything downstream of
the readings — the error-correcting code, the helper data, the key derivation — is real.

## Exhibits

There are two ways in. **Guided tour** is the default: five scenes, one thing to press at a time,
each scene's result directly beneath its own action, and the whole argument in about ninety
seconds. **Explore freely** is the six-panel lab below, with every control. The numbered strip under
the Challenge link lists every exhibit in both modes; pressing a cell opens that exhibit in Explore.

A persistent **scenario bar** names the settings every exhibit is reading — `Healthy source`,
`Too noisy`, `Weak source`, or `Custom` — with the code, the re-read noise, the residual bound, and
a Reset. Before it existed, pressing the weak-source button on one panel silently re-tuned the
device for every other one, and a visitor who moved between exhibits afterwards was reading a
different experiment without being told.

### The guided tour

1. **Same device, different reading.** Read the modelled device twice; a few cells change.
2. **So hash it?** Hash both readings with real SHA-256; two completely different keys.
3. **The key comes back.** The BCH decode, one operation at a time on a single stage that changes
   rather than a column of cards that grows — `w`, `h = w ⊕ c`, `w'`, `h ⊕ w'`, the repair, the
   recovered reading, the key — ending on the two keys compared byte for byte.
4. **Reliability has a boundary.** Push the re-read past the correction radius and watch the real
   decoder refuse, or mis-correct.
5. **Correct is not secret.** A weak source. Reproduction stays green and the attacker gets the
   key from published data alone: **The device succeeded. The attacker did too.**

### The full lab

1. **Noisy Source.** Power the modelled device up twice and watch the cells disagree. Then hash
   both readings with real SHA-256 and watch the two digests diverge completely — the problem the
   rest of the lab exists to solve.
2. **Enrol & Reproduce.** The headline mechanism, stepped one line at a time: the enrolled reading
   `w`, a uniformly random codeword `c`, the published helper `h = w XOR c`, a later reading `w'`,
   the offset `h XOR w'`, the decode that finds and undoes the flips, the recovered reading, and
   the key. Every point where two things should be equal is compared byte for byte on screen.
   A three-column split keeps *secret*, *public* and *derived* apart. Push the bit-error rate past
   the code's radius and the real decoder fails, naming its own failure code; choose BCH(15, 7)
   and it will sometimes **mis-correct** instead — returning a perfectly well-formed key that is
   simply the wrong one.
3. **Measured Reliability.** Thousands of full enrol-and-reproduce cycles in a worker, plotted
   against `1 − P(Binomial(n, BER) ≤ t)` with no fitted parameter, with 95% intervals drawn and
   decode failures and mis-corrections counted separately.
4. **What the Helper Costs.** The entropy bar: `m`, minus `n − k`, equals the residual — which is
   allowed to reach zero and go below it, and is drawn below zero when it does. Beside it, a
   measured guessing attack that uses only public data, and a sweep across the whole bias range
   showing how far apart "the bound stops promising" and "the attack starts winning" really are.
   This panel holds the negative claim (below).
5. **Enrolling Twice.** Two helpers for one source. Exactly: `h1 XOR h2 = c1 XOR c2`, a codeword —
   the reading cancels. With a re-read within the correction radius, decoding the XOR exposes *which cells flipped*,
   not what they hold. The "bits of the reading the second helper added" counter is **counted, not asserted**:
   every candidate is enumerated. A deliberately broken variant — drawing the codeword from a
   16-word subcode (dimension 4 of the code's 7, one eighth of its 128 codewords) — raises the **first-helper** loss from 8 to 11 bits. The second-helper counter remains zero
   in this restricted experiment; the two counters measure different things.
6. **Why It Matters.** SRAM PUF device keys, biometric template protection, the honesty list, and
   the references.
7. **Challenge.** Write `recover(oracle) -> bytes`. The program receives `oracle.info()` (the
   helper, the salt, the code and the cell model: each cell's lean and its probability; at most 2
   calls) and may call `oracle.reproduce(reading)` once with 15 bytes, each 0 or 1. It must return
   32 bytes. A game is won when those bytes are exactly the fresh key **and** the program's one
   `reproduce` call returned them, so a key computed without the oracle never wins. The reading
   made of every cell's lean wins 49.19% of games (exact, from the model); a uniformly random
   reading wins with probability 121/32768; the same program with every lean reversed practically
   never wins. Choosing the most likely of the 128 readings that fit the helper does better (about
   60%). The `python/` kit plays the same game on a student's own computer.

## What Can Go Wrong

- **The source has less min-entropy than you assumed.** This is the failure that matters, and the
  construction cannot see it. Enrolment, decoding and reproduction behave identically whether the
  residual bound is 64 bits or 50 below zero. Characterising a real source means measuring per-cell
  behaviour across temperature, voltage and device lifetime — there is no substitute, and nothing
  in the pipeline does it for you.
- **The re-reading drifts past the code's radius.** The decoder can reject the reading or
  mis-correct toward a different codeword. The latter returns a key, but it is the wrong one.
- **Mis-correction.** Past the radius the decoder can land on a *different* codeword, correct
  towards it, and report success. The device derives a well-formed key that is not the right key —
  and a real device holds no copy of the enrolled reading to compare against, so it cannot tell
  this from a correct reproduction. Systems that need to know add a key confirmation value (a MAC
  or hash of the key, published alongside the helper data). That is an addition to this
  construction, not a property of it.
- **The random codeword is not uniform over the whole code.** Then the `n − k` bound does not
  apply, because that was its hypothesis. The Enrolling Twice panel ships this as a marked, broken
  variant: reproduction still works perfectly and the first helper costs 11 bits (15 − 4) instead
  of 8 (15 − 7).
- **Helper-data manipulation.** An attacker who can *modify* the published helper data is outside
  the model this page demonstrates. The code-offset sketch provides no integrity for it.
- **Repeated enrolment in a stronger model.** Boyen (CCS 2004) showed ordinary fuzzy-extractor
  security can fail under repeated use when an attacker can influence the perturbations between
  readings. Reusable fuzzy extractors are a separate notion for that reason. **This page does not
  demonstrate those attacks**, and the XOR exhibit in panel 5 is not evidence about them either way.

### The negative claim

Every lab here declares at least one security property its construction does **not** provide, and
backs it with a state you can reach:

> **Reproducing the key correctly is not evidence that any secrecy is left.** This construction
> raises no failure code for a source that never had enough min-entropy: enrolment, decoding and
> reproduction behave identically whether the residual bound is 64 bits or 50 bits below zero.

The **Weak-source fixture** button on panel 4 drives the page into exactly that state. Every check
the construction performs reports success — the decoder corrects, the codeword matches, the
recovered reading matches, the key matches byte for byte, the syndrome equivalence holds — and the
key has *already* been recovered from the published data by the attacker running beside it. The
headline verdict reads **KEY REPRODUCED — AND RECOVERED FROM PUBLIC DATA**.

`e2e/claims.spec.ts` asserts all three halves of that: that the state is reachable through the UI,
that every construction check in it reports pass (swept across the page, not sampled), and that the
limitation is visible on screen in that state rather than hidden behind a disclosure.

## When to Use It

**Use a fuzzy extractor when** the secret you want is a measurement rather than a stored value: an
SRAM PUF device key, a ring-oscillator or arbiter PUF, a biometric template you must not store. The
appeal is that the key need not be stored as a digital value between power-ups. The physical
source remains and still needs protection against measurement and modelling attacks.

**Do NOT use one when:**

- **You have not measured the source's min-entropy.** The `n − k` bound is arithmetic; `m` is an
  empirical fact about your hardware, and the whole guarantee is their difference. A fuzzy
  extractor over an uncharacterised source is a key derived from an unknown quantity.
- **You could just store a key in protected hardware.** A secure element with real key storage is
  simpler, faster and better understood. Fuzzy extractors earn their complexity where that option
  does not exist.
- **Your error metric is not Hamming distance.** Set difference wants a fuzzy vault (Juels–Sudan
  2002), which is a different scheme; edit distance wants something else again.
- **You need to re-enrol under an adversary's influence.** That is the reusability setting, and it
  needs a construction designed for it.

## Live Demo

**<https://systemslibrarian.github.io/crypto-lab-drift-key/>**

Power the device up twice and see the cells disagree. Step through the enrolment one line at a
time and watch the key come back byte for byte. Push the bit-error slider past the code's radius
and break it. Run a few thousand reproductions and lay the measurement over the prediction. Then
raise the cell skew, watch the residual bound cross zero, and run the attack that takes the key out
of the public helper data.

## Real-World Usage

- **SRAM PUF key generation.** The power-up pattern of an uninitialised SRAM block is a per-chip
  fingerprint. Guajardo, Kumar, Schrijen and Tuyls (CHES 2007) proposed deriving a device key from
  it with helper data, and the approach is shipped commercially. The expensive part is the decoder,
  so hardware designs put a cheap inner code — a repetition code, say — in front of the BCH stage to
  clean up the bulk of the noise before it runs; Bösch, Guajardo, Sadeghi, Shokrollahi and Tuyls
  (CHES 2008) is the reference for making helper-data key extraction efficient on an FPGA. **This
  lab implements a single BCH stage and claims no particular published parameter set** — the
  concatenated construction is named as a design idea, not as a surveyed norm.
- **Biometric template protection.** Juels and Wattenberg's original motivation. Feature extraction
  — turning a scan into a bit string whose Hamming distance means something — is its own hard
  problem and is not modelled here.
- **Anti-counterfeiting and key storage without key storage.** A device that can derive its key but
  never holds it at rest changes what an attacker must do; reading the flash gives them the helper
  data, which was public anyway.

## How to Run Locally

```bash
git clone https://github.com/systemslibrarian/crypto-lab-drift-key.git
cd crypto-lab-drift-key
npm install
npm run dev          # http://localhost:5173/crypto-lab-drift-key/
```

```bash
npm test             # 208 unit tests (Vitest); one of them runs the Python-kit tests
npm run test:python  # the 24 Python-kit tests on their own
npm run build        # reading-list check + typecheck + production build
npx playwright install chromium
npm run test:a11y    # the WCAG 2.1 AA gate, desktop and 380px
npm run test:claims  # 44 claim, Challenge and Further reading browser tests
npm run test:challenge-mutations # Tier A fail-closed mutation evidence
```

The downloadable `python/` kit plays the browser game without third-party dependencies, with the
same limits and error messages. `run_game.py` runs the student's program in a separate Python
process, as the page does, so the program sees only what the oracle returns. The kit also contains
`oracle.py`, the starter and worked solution, the shared fixtures that the page's tests and the
kit's tests both check (the cell model and every refused input with its message), the RFC 5869
HKDF vectors and its own tests. The one-helper experiment does not claim reusable-helper security or robustness
against active helper manipulation; those are separate properties in the sources below.

## Build & Verify

**278 checks: 208 unit (Vitest), 24 Python-kit tests, 44 browser claims and 2 accessibility scans.**

Known-answer and exhaustive verification:

| What | Where |
|---|---|
| RFC 5869 HKDF-SHA-256 vectors A.1, A.2, A.3, through the lab's own call path | `src/crypto/kdf.test.ts` |
| BCH `(n, k)` against the published parameter table, 16 codes | `src/crypto/bch.test.ts` |
| BCH(15, 7) over its **whole 2^15 space**: the decoder corrects exactly the words inside a ball of radius `t` and fails on exactly the words outside every ball, judged by a brute-force nearest-codeword oracle that shares no arithmetic with it | `src/crypto/bch.test.ts` |
| Every codeword × every error of weight ≤ 2 (15,488 decodes), and every weight-3 pattern (58,240) confirming a decode past the radius never returns the sent codeword | `src/crypto/bch.test.ts` |
| GF(2^m) table multiplication against carry-less multiply-and-reduce, exhaustively for m = 3…8 | `src/crypto/gf2m.test.ts` |
| `syn(h) = syn(w)`, and that a coset has exactly 2^k members, by enumeration | `src/crypto/sketch.test.ts` |
| Measured reliability within four standard errors of the binomial prediction, seeded | `src/model/trials.test.ts` |
| The attacker module's imports, parsed from its own source (invariant I5) | `src/model/attacker.test.ts` |

**The experience is tested too.** Correctness tests could not see the defect that mattered most:
every claim in the suite passed while the strongest result in the lab rendered **1003px below the
button that produced it** in a 900px viewport, with the scroll position unchanged — a visitor could
press the marquee control and watch nothing happen. So reachability is now a claim like any other.
`e2e/claims.spec.ts` asserts that the first action is visible without scrolling on desktop and
within 1.25 viewports at 390px; that guided mode never offers more than one primary action at a
time; that every guided action leaves its result inside the viewport; that the punchline arrives in
five primary actions; that the scenario bar names the shared state and Reset restores it; and that
colour tracks system integrity rather than the return value — the device reproducing its own key is
green, the attacker deriving that same key is an alarm, from the same component.

**Accessibility.** `npm run build && npm run test:a11y` must pass with **zero** violations, at
1280px and at 380px, and it gates the deploy. The gate is the honest form: it injects nothing into
the page, reveals no panel from script, asserts axe's `incomplete` bucket as well as `violations`,
and adds the three oracles axe has no rule for — arithmetic composite-aware contrast, non-text
contrast ratcheted against an **empty** baseline, and reflow. It found three real defects on its
first runs, each fixed in the source rather than baselined.

**Mutation discipline.** A green suite is not evidence until you have watched it fail. Six
mutations were applied to the source, each confirmed to build cleanly and change the shipped
bundle before its owning test was checked:

| Mutation | Result |
|---|---|
| Delete the negative-claim sentence | the §4.1d fixture fails on assertion 3, naming the missing text |
| Invert the byte-for-byte comparison | the fixture fails on assertion 2: `key-match` reports `fail` |
| Report the *promised* leak instead of the measured one in the reuse counter | `THE COUNTER MOVES` fails: "8 bits, not the 8 the construction promises" |
| `residual = m + (n − k)` instead of `m − (n − k)` | 5 unit tests and 2 claims tests fail |
| Degrade `--control-border` below 3:1 | the a11y gate fails naming every tab at 1.90:1 |
| Degrade `--text-dim` below 4.5:1 | the a11y gate fails with axe violations at every driven state |

The gate went on earning its place after that. Restructuring the page into two modes moved `<main>`
inside the container that starts hidden, and the gate failed the arrival state on
`landmark-one-main` before a human would have noticed the document had no main landmark at all.

One mutation left everything green: removing the decoder's final "is the corrected word really a
codeword?" check. Under §4.1c that is evidence about the *source*, so it was measured rather than
explained away — across the entire 32,768-word space of BCH(15, 7) and 20,000 heavy-error decodes
over all five codes, `DECODE_RESIDUAL_SYNDROME` never fires; the Chien root-count test catches every
inconsistent locator first. The check stays, because it is the last thing standing between
"corrected" and a best guess, but the finding is recorded in `bch.ts`, asserted in `bch.test.ts`,
and stated on the page's own failure-code table rather than letting the lab list a code it cannot
raise.

## Student-accuracy review (24 November 2026)

The enrolment, reproduction and public-data attack each keep the scenario that produced them.
Changing a code or device, changing the re-read error rate, or resetting the exercise immediately
retires the old result; a delayed WebCrypto completion cannot restore it. Reliability and attack
sweeps keep their own parameter snapshots. A changed source cancels the affected worker and clears
its measurements, and worker startup failures show an error with a retry instead of pending forever.
Missing measurement rows cannot support a sweep conclusion.

The helper hides the reading **within its coset**, while revealing its syndrome. The guided path
now states that same leakage as the entropy panel. The skew control is labelled as a parameter
before per-cell spread and clipping, with the actual mean shown separately. Reuse explains that the
16-word subcode raises the **first-helper** loss; the second-helper count remains zero here.
Captions distinguish successful recovery, decoder rejection and mis-correction, including a
weak-source attempt that did not reach both the device and attacker success states.

Failure probabilities are computed directly as a binomial tail. BCH(255,131), t=18 at BER=0.5%
has failure probability about **1.360700414635759 × 10^-16**, previously rounded to zero by
subtracting a rounded CDF from one. The page preserves possible versus impossible and likely
versus certain. The four-standard-error measurement check is a diagnostic, not a proof that
sampling cannot explain an outlier; any failure at zero noise violates this model.

An independent Python review verified all 32,768 received words for BCH(15,7), the five offered
code dimensions by binary parity-check rank, 100 encoding/helper/HKDF/recovery scenarios, 55 exact
rational binomial tails, four exhaustive biased-source entropy and attack distributions, and all
three SHA-256 vectors read from [RFC 5869](https://www.rfc-editor.org/rfc/rfc5869).
The source-entropy statement and extraction loss were checked against DORS's
[January 2008 paper](https://www.cs.bu.edu/~reyzin/papers/fuzzy.pdf), including Lemma 2.4's
`ℓ ≤ residual − 2 log2(1/ε) + 2` bound. These ideal-model entropy figures are not a claim about the
unpredictability of this demo's seeded model generator or a measured physical device.

## Performance

Every trial runs the whole pipeline — enrol with a fresh random codeword, derive a real
HKDF-SHA-256 key, reproduce, compare key bytes — rather than shortcutting to a Hamming-weight test
that would agree with the prediction by construction. In a worker, on a laptop: about 2,700
reproductions in 210 ms on BCH(127, 64), and about 5,400 in 1.5 s on BCH(255, 131). The exhaustive
BCH(15, 7) test suite decodes about 139,000 received words, cross-checking most of them against a
brute-force search over all 128 codewords.

## Further Reading

<!-- BEGIN GENERATED FURTHER READING -->

The research papers and specifications behind this lab: where each construction comes from, the attacks and analyses that test it, and the standards it follows. Each note says what that source adds to this lab.

- **Enrol & Reproduce.** Ari Juels and Martin Wattenberg, “A Fuzzy Commitment Scheme,” Proceedings of the 6th ACM Conference on Computer and Communications Security (CCS ’99), 1999, pp. 28–36. [doi:10.1145/319709.319714](https://doi.org/10.1145/319709.319714). Enrol & Reproduce: Introduces the fuzzy commitment scheme, which combines an error-correcting code with cryptographic techniques so that a witness close to the original, not identical to it, opens the commitment; the helper h = w XOR c in Enrol & Reproduce is this construction.
- **Noisy Source, Enrol & Reproduce, Measured Reliability, What the Helper Costs, Challenge.** Yevgeniy Dodis, Leonid Reyzin and Adam Smith, “Fuzzy Extractors: How to Generate Strong Keys from Biometrics and Other Noisy Data,” Lecture Notes in Computer Science, 2004, pp. 523–540. [doi:10.1007/978-3-540-24676-3_31](https://doi.org/10.1007/978-3-540-24676-3_31). Noisy Source: The introduction and Section 2 separate a noisy source from the metric-space recovery guarantee used by the source model. Enrol & Reproduce: Gives the code-offset sketch and composes a secure sketch with extraction; these are Construction 2 and Lemma 4.1 in the longer journal version (with Rafail Ostrovsky, SIAM Journal on Computing 38(1), 2008). Measured Reliability: The metric-space correctness definition supplies the decoding-radius boundary measured by the reliability sweep. What the Helper Costs: The secure-sketch entropy-loss theorem bounds average min-entropy loss by the binary code redundancy; it does not state this lab’s product-distribution attack rate. Challenge: The code-offset construction and its entropy-loss theorem: the helper may cost up to n − k bits of the source’s min-entropy, so a source with less min-entropy than that may keep no secret at all.
- **Enrol & Reproduce, Challenge.** H. Krawczyk and P. Eronen, “HMAC-based Extract-and-Expand Key Derivation Function (HKDF),” RFC 5869, 2010. [doi:10.17487/RFC5869](https://doi.org/10.17487/RFC5869). Enrol & Reproduce: Sections 2–3 define the extract-and-expand interface used by the lab’s practical key-derivation step. Challenge: Appendix A gives the HKDF-SHA-256 test vectors that both the page’s and the Python kit’s key derivation are checked against.
- **What the Helper Costs.** Roel Maes, Vincent van der Leest, Erik van der Sluis and Frans Willems, “Secure Key Generation from Biased PUFs,” Cryptographic Hardware and Embedded Systems – CHES 2015, Lecture Notes in Computer Science, 2015, pp. 517–534. [doi:10.1007/978-3-662-48324-4_26](https://doi.org/10.1007/978-3-662-48324-4_26). What the Helper Costs: Addresses secure key generation from biased PUFs, the weak-source case in which What the Helper Costs draws the residual m − (n − k) below zero and the Challenge recovers the key from public data alone.
- **Enrolling Twice.** Xavier Boyen, “Reusable Cryptographic Fuzzy Extractors,” Proceedings of the 11th ACM Conference on Computer and Communications Security (CCS ’04), 2004, pp. 82–91. [doi:10.1145/1030083.1030096](https://doi.org/10.1145/1030083.1030096). Enrolling Twice: Shows that several fuzzy-extractor definitions and constructions are not adequate when the same noisy secret is used more than once and proposes security models against chosen perturbation attacks, the repeated-enrolment limitation that Enrolling Twice names but does not demonstrate.
- **Enrolling Twice, Why It Matters.** Ran Canetti, Benjamin Fuller, Omer Paneth, Leonid Reyzin and Adam Smith, “Reusable Fuzzy Extractors for Low-Entropy Distributions,” Journal of Cryptology, vol. 34, no. 1, 2021. [doi:10.1007/s00145-020-09367-8](https://doi.org/10.1007/s00145-020-09367-8). Enrolling Twice: The security model and constructions explain why repeated helpers require a separate reusable-fuzzy-extractor guarantee. Why It Matters: The low-entropy reusable-helper setting marks the boundary between the one-enrolment exhibit and a reusable construction.
- **Why It Matters.** Hanwen Feng and Qiang Tang, “Computational Robust (Fuzzy) Extractors for CRS-Dependent Sources with Minimal Min-entropy,” Lecture Notes in Computer Science, 2021, pp. 689–717. [doi:10.1007/978-3-030-90453-1_24](https://doi.org/10.1007/978-3-030-90453-1_24). Why It Matters: The robustness definition treats active helper manipulation, a property the ordinary code-offset construction here does not provide.
- **What the Helper Costs.** Jeroen Delvaux, Dawu Gu, Dries Schellekens and Ingrid Verbauwhede, “Helper Data Algorithms for PUF-Based Key Generation: Overview and Analysis,” IEEE Transactions on Computer-Aided Design of Integrated Circuits and Systems, vol. 34, no. 6, 2015, pp. 889–902. [doi:10.1109/tcad.2014.2370531](https://doi.org/10.1109/tcad.2014.2370531). What the Helper Costs: A literature overview of helper data algorithms for PUF key generation that also analyses threats from helper data leakage and manipulation: the leakage What the Helper Costs measures and the manipulation this page leaves outside its model.

<!-- END GENERATED FURTHER READING -->

The list lives in `src/reading.json` and is written here and into the page by
`npm run reading:write`; `docs/doi-verification.json` holds one bibliographic record per DOI.

## Related Demos

<!-- BEGIN GENERATED RELATED DEMOS -->

- [Syndrome Drain](https://systemslibrarian.github.io/crypto-lab-syndrome-drain/)
- [KDF Chain](https://systemslibrarian.github.io/crypto-lab-kdf-chain/)
- [Entropy Collapse](https://systemslibrarian.github.io/crypto-lab-entropy-collapse/)
- [Quantum Entropy](https://systemslibrarian.github.io/crypto-lab-quantum-entropy/)
- [McEliece Gate](https://systemslibrarian.github.io/crypto-lab-mceliece-gate/)

<!-- END GENERATED RELATED DEMOS -->

### How the related labs connect to this one

- [crypto-lab-syndrome-drain](https://systemslibrarian.github.io/crypto-lab-syndrome-drain/) —
  syndrome decoding as a *hardness* assumption. The same syndrome, used for the opposite purpose:
  here it is the thing the helper reveals, there it is the thing that must stay hard.
- [crypto-lab-mceliece-gate](https://systemslibrarian.github.io/crypto-lab-mceliece-gate/) —
  error-correcting codes where knowing the decoder *is* the trapdoor.
- [crypto-lab-kdf-chain](https://systemslibrarian.github.io/crypto-lab-kdf-chain/) — what a
  key-derivation function is doing, step by step.
- [crypto-lab-entropy-collapse](https://systemslibrarian.github.io/crypto-lab-entropy-collapse/) —
  what happens to a system when its entropy source is not what it was believed to be.
- [crypto-lab-quantum-entropy](https://systemslibrarian.github.io/crypto-lab-quantum-entropy/) —
  extracting a key from a physical randomness source.

---

*One of the browser demos in the [Crypto Lab](https://crypto-lab.systemslibrarian.dev/) suite.*

*"So whether you eat or drink or whatever you do, do it all for the glory of God." — 1 Corinthians 10:31*
