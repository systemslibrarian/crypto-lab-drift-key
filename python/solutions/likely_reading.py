"""Reference one-guess attack for the disclosed product distribution."""


def recover(oracle) -> bytes:
    public = oracle.info()
    reading = bytes(public["lean"])
    attempt = oracle.reproduce(reading)
    return attempt["key"] if attempt["decoded"] else bytes(32)
