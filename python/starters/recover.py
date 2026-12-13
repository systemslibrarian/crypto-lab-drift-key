def recover(oracle) -> bytes:
    """Return the exact 32-byte key derived for this fresh enrollment."""
    public = oracle.info()
    assert public["guess_budget"] == 1
    # Choose one 15-bit reading, call oracle.reproduce(reading), and return
    # the candidate key. This starter deliberately contains no attack logic.
    return bytes(32)
