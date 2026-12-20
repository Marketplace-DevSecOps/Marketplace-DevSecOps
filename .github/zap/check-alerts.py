#!/usr/bin/env python3
"""DAST gate for the fixed repository allowlist and API/full scan reports.

Usage: check-alerts.py .github/zap/allowlist.json zap-wrk/api-scan.json [zap-wrk/full-scan.json]
Exit code: 0 = no blocking HIGH alert, 1 = blocking alert, 2 = invalid input.
"""
import datetime
import json
from pathlib import Path
import sys

HIGH = "3"
ROOT = Path(__file__).resolve().parents[2]
REPORT_NAMES = ("api-scan.json", "full-scan.json")


def read_fixed_json(path):
    """Only internally selected regular files inside the repository are read."""
    resolved = path.resolve(strict=True)
    if path.is_symlink() or not resolved.is_relative_to(ROOT) or not resolved.is_file():
        raise ValueError("Unsupported report location")
    with resolved.open(encoding="utf-8") as handle:
        return json.load(handle)


def load_allowlist():
    entries = read_fixed_json(ROOT / ".github" / "zap" / "allowlist.json").get("allowed", [])
    today = datetime.date.today()
    active = {}
    for entry in entries:
        for key in ("pluginId", "alert", "justification", "expires"):
            if not entry.get(key):
                raise ValueError("Incomplete allowlist entry")
        if datetime.date.fromisoformat(entry["expires"]) >= today:
            active[str(entry["pluginId"])] = entry
        else:
            print(f"allowlist entry expired: {entry['pluginId']} ({entry['alert']})")
    return active


def main(argv):
    requested = set(argv[2:])
    supported = {f"zap-wrk/{name}" for name in REPORT_NAMES}
    if (len(argv) < 3 or argv[1] != ".github/zap/allowlist.json"
            or not requested.issubset(supported) or len(requested) != len(argv[2:])):
        print("DAST gate: unsupported arguments", file=sys.stderr)
        return 2
    try:
        allowed = load_allowlist()
        blocking = []
        # Iterate constants, not user-supplied paths, even after validation.
        for name in REPORT_NAMES:
            report = f"zap-wrk/{name}"
            if report not in requested:
                continue
            data = read_fixed_json(ROOT / "zap-wrk" / name)
            sites = data.get("site")
            if not isinstance(sites, list) or not sites:
                raise ValueError("Missing scan result")
            for site in sites:
                alerts = site.get("alerts")
                if not isinstance(alerts, list):
                    raise ValueError("Missing alert collection")
                for alert in alerts:
                    if str(alert.get("riskcode")) != HIGH:
                        continue
                    plugin = str(alert.get("pluginid"))
                    if plugin in allowed:
                        print(f"allowed HIGH: {plugin} ({allowed[plugin]['justification']})")
                    else:
                        blocking.append((report, plugin, alert.get("name"), len(alert.get("instances", []))))
        for report, plugin, name, count in blocking:
            print(f"BLOCKING HIGH alert in {report}: plugin {plugin} '{name}' ({count} instance(s))")
        if not blocking:
            print("DAST gate: no blocking HIGH alert")
        return 1 if blocking else 0
    except (OSError, ValueError, TypeError, AttributeError, KeyError):
        # Do not echo raw report data or exception details into CI logs.
        print("DAST gate: report or allowlist is unavailable or invalid", file=sys.stderr)
        return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv))
