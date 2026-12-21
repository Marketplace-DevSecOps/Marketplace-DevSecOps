// Collecte les durees par job des derniers runs via `gh run list/view --json`.
// Usage : node collect.mjs   (ecrit runs.csv dans le dossier courant du script)
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const WORKFLOWS = ['ci.yml', 'sast.yml', 'iac-security.yml', 'deploy-aws.yml', 'cd.yaml', 'scheduled-security.yml', 'ai-security-review.yml'];
const LIMIT = 20;
// Chemin fixe du binaire gh (surchargeable via GH_BIN), pour ne pas dependre de la variable PATH.
const GH_BIN = process.env.GH_BIN ?? (process.platform === 'win32' ? 'C:\\Program Files\\GitHub CLI\\gh.exe' : '/usr/bin/gh');
const gh = (args) => JSON.parse(execFileSync(GH_BIN, args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }));
const sec = (a, b) => (a && b && !a.startsWith('0001') && !b.startsWith('0001') ? Math.round((new Date(b) - new Date(a)) / 1000) : '');

const rows = [['workflow', 'run_id', 'event', 'branche', 'conclusion_run', 'debut_utc', 'duree_run_s', 'job', 'conclusion_job', 'duree_job_s']];
for (const wf of WORKFLOWS) {
  const runs = gh(['run', 'list', '--workflow', wf, '--limit', String(LIMIT), '--json', 'databaseId,event,headBranch,conclusion,status,startedAt,updatedAt']);
  for (const r of runs) {
    if (r.status !== 'completed') continue;
    const v = gh(['run', 'view', String(r.databaseId), '--json', 'jobs']);
    for (const j of v.jobs) {
      rows.push([wf, r.databaseId, r.event, r.headBranch, r.conclusion, r.startedAt, sec(r.startedAt, r.updatedAt), j.name, j.conclusion, sec(j.startedAt, j.completedAt)]);
    }
  }
}
const csv = rows.map((r) => r.map((c) => (/[",\n]/.test(String(c)) ? `"${String(c).replace(/"/g, '""')}"` : c)).join(',')).join('\n') + '\n';
writeFileSync(join(dirname(fileURLToPath(import.meta.url)), 'runs.csv'), csv);
console.log(`${rows.length - 1} lignes`);
