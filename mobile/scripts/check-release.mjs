import { releaseIssues } from './release-policy.mjs';
const issues = releaseIssues(process.env);
process.stdout.write(JSON.stringify({ scope: 'process environment only', status: issues.length ? 'blocked' : 'passed', issues,
  nativeBinaryInspected: false, targetCertificateVerified: false }) + '\n');
process.exitCode = issues.length ? 1 : 0;
