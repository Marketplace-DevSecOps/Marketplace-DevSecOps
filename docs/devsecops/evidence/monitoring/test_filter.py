"""Test hors ingestion du filtre Terraform avec l'API CloudWatch (21/12/2026)."""
import json
import pathlib
import subprocess
import tempfile

pattern = pathlib.Path("infra/main/audit.tf").read_text().split("<<-FILTER")[1].split("FILTER")[0].strip()
pattern = pattern.replace("${local.partition}", "aws").replace("${local.account_id}", "000000000000").replace(
    "${aws_iam_role.config.name}", "marketplace-staging-config")
arn = "arn:aws:sts::000000000000:assumed-role/marketplace-staging-config/ConfigResourceCompositionSession"
base = dict(userIdentity=dict(arn=arn), eventSource="cloudcontrolapi.amazonaws.com",
            eventName="ListResources", awsRegion="eu-north-1", errorCode="AccessDenied")
events = [base, dict(base, eventName="DeleteResource"), dict(base, userIdentity=dict(arn=arn+"2")),
          dict(errorCode="AccessDenied", eventName="AssumeRoleWithWebIdentity"),
          dict(base, errorCode="Client.UnauthorizedOperation"), dict(base, awsRegion="us-east-1"),
          dict(base, eventSource="other.amazonaws.com"), dict(base, errorCode="AccessDeniedException"),
          dict(eventName="ListResources")]
with tempfile.TemporaryDirectory() as folder:
    spec = pathlib.Path(folder) / "test.json"
    spec.write_text(json.dumps(dict(filterPattern=pattern, logEventMessages=list(map(json.dumps, events)))))
    result = json.loads(subprocess.check_output(["aws", "logs", "test-metric-filter", "--region",
        "eu-north-1", "--cli-input-json", "file://" + str(spec), "--output", "json"]))
    indices = sorted(int(m["eventNumber"]) for m in result["matches"])
    print(indices)
    if indices != list(range(2, 9)):
        raise SystemExit("Filtrage inattendu")
