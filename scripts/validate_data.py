#!/usr/bin/env python3
"""Validate data/holidays_2027.json (stdlib only, no network).

Checks:
 1. schema, year 2027, no duplicate dates per country, sorted order;
 2. independent recomputation of Easter 2027 and every 'computed' date (and
    every 'fixed' date) from its rule text;
 3. every country has a source with a legal_reference;
 4. src/holidays-data.js (HOLIDAYS) equals the JSON, minus source URLs.

Usage: python3 scripts/validate_data.py [repo_root]
Exit code is non-zero on any failure.
"""
import datetime as dt
import json
import os
import re
import sys

YEAR = 2027
COUNTRIES = ["US", "GB", "MX", "AR", "CO", "CL", "PE", "ES", "BR", "PT"]
LANGS = {"en", "es", "pt"}
BASES = {"fixed", "computed", "published"}
STATUSES = {"confirmed", "pending_official_publication"}
MONTHS = ["January", "February", "March", "April", "May", "June", "July",
          "August", "September", "October", "November", "December"]
WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday",
            "Saturday", "Sunday"]
ORDINALS = {"first": 1, "second": 2, "third": 3, "fourth": 4, "last": -1}
MON = "|".join(MONTHS)
WD = "|".join(WEEKDAYS)
ORD = "|".join(ORDINALS)
ISO = re.compile(r"^\d{4}-\d{2}-\d{2}$")

R_NTH = re.compile(r"^(%s) (%s) of (%s)$" % (ORD, WD, MON))
R_EASTER = re.compile(r"^Easter([+-]\d+)$")
R_EASTER_MON = re.compile(r"^Easter([+-]\d+), moved to next Monday( \(.*\))?$")
R_FIXED = re.compile(r"^(%s) (\d{1,2})$" % MON)
R_NEXT_MON = re.compile(r"^(%s) (\d{1,2}), moved to next Monday( \(.*\))?$" % MON)
R_NEAREST = re.compile(
    r"^(%s) (\d{1,2}), moved by nearest-Monday rule "
    r"\(Tue/Wed to previous Monday, Thu/Fri to next Monday\)$" % MON)
R_LEY19668 = re.compile(
    r"^(%s) (\d{1,2}), moved by Ley 19\.668 "
    r"\(Tue/Wed/Thu to the Monday of the same week, Fri to the Monday of the next week\)$" % MON)
R_SUBST = re.compile(
    r"^Substitute day for (%s) (\d{1,2}) falling on a weekend \(\+2 days\)$" % MON)


def easter(year):
    """Gregorian computus (Meeus/Jones/Butcher), independent of any library."""
    a = year % 19
    b, c = divmod(year, 100)
    d, e = divmod(b, 4)
    f = (b + 8) // 25
    g = (b - f + 1) // 3
    h = (19 * a + b - d - g + 15) % 30
    i, k = divmod(c, 4)
    l = (32 + 2 * e + 2 * i - h - k) % 7
    m = (a + 11 * h + 22 * l) // 451
    month = (h + l - 7 * m + 114) // 31
    day = (h + l - 7 * m + 114) % 31 + 1
    return dt.date(year, month, day)


def nth_weekday(year, month, weekday, n):
    if n > 0:
        first = dt.date(year, month, 1)
        offset = (weekday - first.weekday()) % 7
        return first + dt.timedelta(days=offset + 7 * (n - 1))
    nxt = dt.date(year + (month == 12), month % 12 + 1, 1)
    last = nxt - dt.timedelta(days=1)
    return last - dt.timedelta(days=(last.weekday() - weekday) % 7)


def next_monday(d):
    return d + dt.timedelta(days=(7 - d.weekday()) % 7)


def nearest_monday(d):
    wd = d.weekday()
    if wd in (1, 2):
        return d - dt.timedelta(days=wd)
    if wd in (3, 4):
        return d + dt.timedelta(days=7 - wd)
    return d


def compute(rule, year):
    """Return a date for a machine-readable rule, or None if unparseable."""
    e = easter(year)
    m = R_NTH.match(rule)
    if m:
        return nth_weekday(year, MONTHS.index(m.group(3)) + 1,
                           WEEKDAYS.index(m.group(2)), ORDINALS[m.group(1)])
    m = R_EASTER.match(rule)
    if m:
        return e + dt.timedelta(days=int(m.group(1)))
    m = R_EASTER_MON.match(rule)
    if m:
        return next_monday(e + dt.timedelta(days=int(m.group(1))))
    m = R_FIXED.match(rule)
    if m:
        return dt.date(year, MONTHS.index(m.group(1)) + 1, int(m.group(2)))
    m = R_NEXT_MON.match(rule)
    if m:
        return next_monday(dt.date(year, MONTHS.index(m.group(1)) + 1, int(m.group(2))))
    m = R_NEAREST.match(rule)
    if m:
        return nearest_monday(dt.date(year, MONTHS.index(m.group(1)) + 1, int(m.group(2))))
    m = R_LEY19668.match(rule)
    if m:
        d = dt.date(year, MONTHS.index(m.group(1)) + 1, int(m.group(2)))
        wd = d.weekday()
        if wd in (1, 2, 3):
            return d - dt.timedelta(days=wd)
        if wd == 4:
            return d + dt.timedelta(days=3)
        return d
    m = R_SUBST.match(rule)
    if m:
        d = dt.date(year, MONTHS.index(m.group(1)) + 1, int(m.group(2)))
        return d + dt.timedelta(days=2) if d.weekday() >= 5 else d
    return None


def main():
    root = sys.argv[1] if len(sys.argv) > 1 else os.path.dirname(
        os.path.dirname(os.path.abspath(__file__)))
    errors = []

    def err(msg):
        errors.append(msg)

    path = os.path.join(root, "data", "holidays_2027.json")
    try:
        with open(path, encoding="utf-8") as fh:
            data = json.load(fh)
    except (OSError, ValueError) as exc:
        print("FAIL cannot parse %s: %s" % (path, exc))
        return 1

    # Check 2 prerequisite: Easter 2027 itself.
    if easter(2027) != dt.date(2027, 3, 28):
        err("computus bug: Easter 2027 computed as %s, expected 2027-03-28" % easter(2027))

    if data.get("year") != YEAR:
        err("top-level year must be %d" % YEAR)
    countries = data.get("countries")
    if not isinstance(countries, list):
        print("FAIL 'countries' must be a list")
        return 1
    codes = [c.get("code") for c in countries]
    if sorted(codes) != sorted(COUNTRIES):
        err("country codes %s != expected %s" % (sorted(map(str, codes)), sorted(COUNTRIES)))

    summaries = []
    for c in countries:
        code = c.get("code", "?")
        tag = "[%s]" % code
        for key in ("code", "name", "language", "last_updated", "sources", "holidays"):
            if key not in c:
                err("%s missing field %s" % (tag, key))
        if c.get("language") not in LANGS:
            err("%s language must be one of %s" % (tag, sorted(LANGS)))
        lu = c.get("last_updated", "")
        try:
            dt.date.fromisoformat(lu)
        except (ValueError, TypeError):
            err("%s last_updated not an ISO date: %r" % (tag, lu))

        # Check 3: sources with legal_reference.
        sources = c.get("sources") or []
        if not sources:
            err("%s no sources" % tag)
        with_legal = 0
        for s in sources:
            for key in ("name", "publisher", "legal_reference", "url"):
                if not isinstance(s.get(key), str) or not s.get(key).strip():
                    err("%s source missing %s: %r" % (tag, key, s.get("name")))
            if str(s.get("url", "")).startswith(("http://", "https://")) is False:
                err("%s source url must be http(s): %r" % (tag, s.get("url")))
            if isinstance(s.get("legal_reference"), str) and s["legal_reference"].strip():
                with_legal += 1
        if sources and not with_legal:
            err("%s no source carries a legal_reference" % tag)

        # Check 1 and 2: holidays.
        holidays = c.get("holidays") or []
        if not holidays:
            err("%s no holidays" % tag)
        seen = set()
        prev = None
        pending = 0
        for h in holidays:
            ds = h.get("date", "")
            hid = "%s %s" % (tag, ds)
            for key in ("date", "local_name", "english_name", "basis", "rule", "status"):
                if not isinstance(h.get(key), str) or not h.get(key).strip():
                    err("%s missing or empty %s" % (hid, key))
            if not ISO.match(ds):
                err("%s date is not YYYY-MM-DD" % hid)
                continue
            try:
                d = dt.date.fromisoformat(ds)
            except ValueError:
                err("%s invalid calendar date" % hid)
                continue
            if d.year != YEAR:
                err("%s not in %d" % (hid, YEAR))
            if ds in seen:
                err("%s duplicate date" % hid)
            seen.add(ds)
            if prev is not None and ds < prev:
                err("%s out of order (after %s)" % (hid, prev))
            prev = ds
            basis, status, rule = h.get("basis"), h.get("status"), h.get("rule", "")
            if basis not in BASES:
                err("%s bad basis %r" % (hid, basis))
            if status not in STATUSES:
                err("%s bad status %r" % (hid, status))
            if status == "pending_official_publication":
                pending += 1
            if basis in ("fixed", "computed"):
                expected = compute(rule, YEAR)
                if expected is None:
                    err("%s rule not machine-checkable: %r" % (hid, rule))
                elif expected != d:
                    err("%s rule %r gives %s" % (hid, rule, expected.isoformat()))
                if basis == "fixed" and not R_FIXED.match(rule):
                    err("%s basis 'fixed' needs a plain 'Month day' rule: %r" % (hid, rule))
                if basis == "computed" and R_FIXED.match(rule):
                    err("%s basis 'computed' but rule is a plain fixed date" % hid)
            elif basis == "published" and status != "pending_official_publication":
                # A 'published' date has no recomputable rule; it must say
                # what it follows.
                if len(rule) < 10:
                    err("%s published date needs a descriptive rule" % hid)
        summaries.append((code, len(holidays), pending))

    # Check 4: src/holidays-data.js equals the JSON (without source URLs).
    js_path = os.path.join(root, "src", "holidays-data.js")
    if not os.path.isfile(js_path):
        err("src/holidays-data.js missing")
    else:
        with open(js_path, encoding="utf-8") as fh:
            js = fh.read()
        m = re.search(r"HOLIDAYS\s*=\s*", js)
        if not m or js.find("{", m.end()) < 0:
            err("src/holidays-data.js has no 'HOLIDAYS = {...}' object")
        else:
            try:
                obj, _ = json.JSONDecoder().raw_decode(js[js.find("{", m.end()):])
                expected = {}
                for c in countries:
                    copy = dict(c)
                    copy["sources"] = [{k: v for k, v in s.items() if k != "url"}
                                       for s in c.get("sources", [])]
                    expected[c["code"]] = copy
                if obj != expected:
                    bad = sorted(k for k in set(obj) | set(expected)
                                 if obj.get(k) != expected.get(k))
                    err("HOLIDAYS differs from JSON for: %s" % bad)
            except ValueError as exc:
                err("HOLIDAYS is not a JSON-literal object: %s" % exc)

    for code, n, p in summaries:
        print("%s: %d holidays, %d pending" % (code, n, p))
    if errors:
        for e in errors:
            print("FAIL " + e)
        print("%d check(s) failed" % len(errors))
        return 1
    print("OK: all checks passed (Easter %d = %s)" % (YEAR, easter(YEAR).isoformat()))
    return 0


if __name__ == "__main__":
    sys.exit(main())
