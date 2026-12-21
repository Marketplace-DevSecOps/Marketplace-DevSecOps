"""ZAP hook for the staging DAST scans (zap-api-scan.py and zap-full-scan.py).

- Restricts the spider and the active scanner to the staging URL only.
- Adds the Authorization header of a fictional test user only on staging and
  refreshes the access token (short lived) every 4 minutes by logging in again.
- Never prints the token, the password or the e-mail address.

Environment: STAGING_URL, ZAP_USER_EMAIL, ZAP_USER_PASSWORD, ZAP_USER_TOKEN.
"""
import json
import os
import re
import threading
import time
import urllib.request

RULE = "staging-authorization"
REFRESH_SECONDS = 240


def _login(base):
    payload = json.dumps(
        {"email": os.environ["ZAP_USER_EMAIL"], "password": os.environ["ZAP_USER_PASSWORD"]}
    ).encode()
    request = urllib.request.Request(
        base + "/api/v1/auth/login",
        data=payload,
        headers={"Content-Type": "application/json", "Origin": base},
        method="POST",
    )
    with urllib.request.urlopen(request, timeout=20) as response:
        return json.load(response)["accessToken"]


def _set_token(zap, base, token):
    try:
        zap.replacer.remove_rule(description=RULE)
    except Exception:  # first call: the rule does not exist yet
        pass
    zap.replacer.add_rule(
        description=RULE,
        enabled="true",
        matchtype="REQ_HEADER",
        matchregex="false",
        matchstring="Authorization",
        replacement="Bearer " + token,
        initiators="",
        url="^" + re.escape(base) + r"(?:[/?].*)?$",
    )


def _refresh_loop(zap, base):
    while True:
        time.sleep(REFRESH_SECONDS)
        try:
            _set_token(zap, base, _login(base))
            print("hook: access token refreshed")
        except Exception:
            print("hook: access token refresh failed")


def zap_started(zap, target):
    base = os.environ["STAGING_URL"].rstrip("/")
    # Anything that is not the staging origin is out of scope.
    outside = "^(?!" + re.escape(base) + "(/|$)).*$"
    for exclude in (zap.ascan.exclude_from_scan, zap.spider.exclude_from_scan, zap.core.exclude_from_proxy):
        try:
            exclude(outside)
        except Exception:
            print("hook: could not apply a scope exclusion")
    # The WebSocket endpoint is not a target of the HTTP scanner.
    try:
        zap.ascan.exclude_from_scan(re.escape(base) + "/socket\\.io/.*")
    except Exception:
        pass
    # With a real LLM provider every assistant request is a paid/quota-limited call
    # to Gemini, so the scanners never send requests there. The assistant's input
    # validation, tool policy and output filtering stay covered by the backend tests.
    if os.environ.get("ZAP_EXCLUDE_ASSISTANT") == "1":
        assistant = "^" + re.escape(base) + r"(?i:/api/v1/assistant)(?:[/?].*)?$"
        for exclude in (zap.ascan.exclude_from_scan, zap.spider.exclude_from_scan, zap.core.exclude_from_proxy):
            try:
                exclude(assistant)
            except Exception:
                print("hook: could not exclude the assistant route")
        print("hook: /api/v1/assistant excluded (real LLM provider)")
    _set_token(zap, base, os.environ.get("ZAP_USER_TOKEN") or _login(base))
    threading.Thread(target=_refresh_loop, args=(zap, base), daemon=True).start()
    print("hook: scope restricted to the staging URL, authenticated session ready")
