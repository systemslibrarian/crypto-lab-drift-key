"""Worked attack: send the most likely reading to the device's Reproduce step."""


def recover(oracle) -> bytes:
    public = oracle.info()
    # Each cell gives its lean more often than not, so the reading made of all
    # the leans is the single most likely reading of this device.
    reading = bytes(public["lean"])
    # Reproduce adds the helper and corrects up to 2 wrong bits. When the enrolled
    # reading differs from ours in at most 2 cells, the key it returns is the real one.
    attempt = oracle.reproduce(reading)
    # When decoding fails there is no key. 32 zero bytes lose, but they are not an error.
    return attempt["key"] if attempt["decoded"] else bytes(32)
