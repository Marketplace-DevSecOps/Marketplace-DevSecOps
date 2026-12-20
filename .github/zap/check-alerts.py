#!/usr/bin/env python3
"""DAST gate: fail when a ZAP JSON report has a HIGH alert that is not in the
justified allowlist (.github/zap/allowlist.json).

Usage: check-alerts.py <allowlist.json> <zap-report.json> [<zap-report.json> ...]
Exit code: 0 = no blocking alert, 1 = at least one blocking alert, 2 = bad input.
"""
import datetime
import json
import sys

HIGH = "3"


def load_allowlist(path):
    with open(path, encoding="utf-8") as handle:
        entries = json.load(handle).get("allowed", [])
    today = datetime.date.today()
    active = {}
    for entry in entries:
        for key in ("pluginId", "alert", "justification", "expires"):
            if not entry.get(key):
                print(f"allowlist entry without '{key}': {entry}", file=sys.stderr)
                sys.exit(2)
        if datetime.date.fromisoformat(entry["expires"]) >= today:
            active[str(entry["pluginId"])] = entry
        else:
            print(f"allowlist entry expired: {entry['pluginId']} ({entry['alert']})")
    return active


def main(argv):
    if len(argv) < 3:
        print(__doc__, file=sys.stderr)
        return 2
    allowed = load_allowlist(argv[1])
    blocking = []
    for report in argv[2:]:
        with open(report, encoding="utf-8") as handle:
            data = json.load(handle)
        for site in data.get("site", []):
            for alert in site.get("alerts", []):
                if str(alert.get("riskcode")) != HIGH:
                    continue
                plugin = str(alert.get("pluginid"))
                if plugin in allowed:
                    print(f"allowed HIGH: {plugin} {alert.get('name')} ({allowed[plugin]['justification']})")
                else:
                    blocking.append((report, plugin, alert.get("name"), len(alert.get("instances", []))))
    for report, plugin, name, count in blocking:
        print(f"BLOCKING HIGH alert in {report}: plugin {plugin} '{name}' ({count} instance(s))")
    if not blocking:
        print("DAST gate: no blocking HIGH alert")
    return 1 if blocking else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
