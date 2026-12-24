import re
import time
import unicodedata

import requests

USER_AGENT = ("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 "
              "(KHTML, like Gecko) Chrome/130.0 Safari/537.36 OACSoccerApp/1.0")

_session = requests.Session()
_session.headers.update({"User-Agent": USER_AGENT})


def fetch(url: str, *, params: dict | None = None, retries: int = 3, timeout: int = 30) -> requests.Response:
    """GET with retries and a polite delay between attempts."""
    last_exc: Exception | None = None
    for attempt in range(retries):
        try:
            resp = _session.get(url, params=params, timeout=timeout)
            if resp.status_code >= 500:
                raise requests.HTTPError(f"{resp.status_code} for {resp.url}")
            return resp
        except requests.RequestException as exc:
            last_exc = exc
            time.sleep(1.5 * (attempt + 1))
    raise last_exc  # type: ignore[misc]


def clean(text: str | None) -> str | None:
    if text is None:
        return None
    text = " ".join(text.split())
    return text or None


def to_int(value) -> int | None:
    if value is None:
        return None
    s = str(value).strip().replace(",", "")
    if s in ("", "-", "--", "—"):
        return None
    try:
        return int(float(s))
    except ValueError:
        return None


def to_float(value) -> float | None:
    if value is None:
        return None
    s = str(value).strip().replace(",", "")
    if s in ("", "-", "--", "—"):
        return None
    try:
        return float(s)
    except ValueError:
        return None


def split_pair(value: str | None, sep: str = "-") -> tuple[int | None, int | None]:
    """'22-1' -> (22, 1); '126-291' -> (126, 291); '10/0' with sep='/' -> (10, 0)."""
    if not value or sep not in value:
        return to_int(value), None
    a, b = value.split(sep, 1)
    return to_int(a), to_int(b)


def minutes_from_clock(value: str | None) -> float | None:
    """'929:11' -> 929.18; '1730' -> 1730.0"""
    if not value:
        return None
    if ":" in value:
        m, s = value.split(":", 1)
        mi, si = to_int(m), to_int(s)
        if mi is None:
            return None
        return round(mi + (si or 0) / 60, 2)
    return to_float(value)


def display_name(raw: str) -> str:
    """Normalise 'Skladany, Mathew' or 'Mathew   Skladany' to 'Mathew Skladany'."""
    raw = " ".join(raw.split())
    if "," in raw:
        last, first = raw.split(",", 1)
        raw = f"{first.strip()} {last.strip()}"
    return raw.strip()


def name_key(name: str) -> str:
    """Accent/punctuation-insensitive key used to match the same player across pages."""
    name = display_name(name)
    name = unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode()
    name = re.sub(r"\b(jr|sr|ii|iii|iv)\b\.?", "", name.lower())
    return re.sub(r"[^a-z]", "", name)


def parse_record(text: str | None) -> tuple[int | None, int | None, int | None]:
    """'10-4-4' -> (10, 4, 4); '6-2' -> (6, 2, 0)"""
    if not text:
        return None, None, None
    parts = [to_int(p) for p in re.findall(r"\d+", text)]
    if len(parts) < 2:
        return None, None, None
    return parts[0], parts[1], parts[2] if len(parts) > 2 else 0


def absolute(base: str, url: str | None) -> str | None:
    if not url:
        return None
    if url.startswith("//"):
        return "https:" + url
    if url.startswith("http"):
        return url
    return base.rstrip("/") + "/" + url.lstrip("/")
