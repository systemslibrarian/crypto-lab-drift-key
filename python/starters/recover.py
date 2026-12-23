def recover(oracle) -> bytes:
    """Return this game's 32-byte key, using only public data."""
    public = oracle.info()
    # public["helper"]  15 bytes, each 0 or 1: the enrolled reading XOR a secret codeword
    # public["salt"]    16 bytes, the public HKDF salt
    # public["lean"]    15 bytes: the bit that each cell gives most often
    # public["p_max"]   15 numbers: how often each cell gives its lean
    # public["code"]    {"n": 15, "k": 7, "t": 2, ...}: the code corrects up to t = 2 wrong bits
    #
    # oracle.reproduce(reading) takes 15 bytes, each 0 or 1. You may call it once.
    # It returns {"decoded": True or False, "key": 32 bytes (empty when decoded is False),
    #             "status": "clean", "corrected" or "failure", "corrected": number of bits fixed}.
    #
    # TODO: choose one reading, send it to oracle.reproduce, and return the key it gives back.
    return bytes(32)
