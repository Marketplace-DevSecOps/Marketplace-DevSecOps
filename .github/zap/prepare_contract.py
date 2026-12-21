"""Prepare the staging scan without sending OpenAPI import probes to Gemini."""
from pathlib import Path


def restrict(contract):
    if contract["servers"] != [{"url": "/api/v1"}]:
        raise ValueError("Review ZAP scope after API base changes")
    paths = contract["paths"]
    for path in list(paths):
        if path.lower().split("/", 2)[1] == "assistant":
            del paths[path]
    if "/users/me" not in paths:
        raise ValueError("Protected route missing from ZAP scan")
    return contract


if __name__ == "__main__":
    import yaml

    source = Path(__file__).resolve().parents[2] / "backend/src/contracts/openapi.yaml"
    print(yaml.safe_dump(restrict(yaml.safe_load(source.read_text(encoding="utf-8"))),
                         sort_keys=False))
