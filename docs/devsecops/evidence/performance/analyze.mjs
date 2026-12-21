// Calcule les statistiques a partir de runs.csv et ecrit stats.json (aucune valeur saisie a la main).
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = dirname(fileURLToPath(import.meta.url));
const lines = readFileSync(join(dir, 'runs.csv'), 'utf8').trim().split('\n');
const parse = (l) => { const o = []; let c = '', q = false; for (const ch of l) { if (ch === '"') q = !q; else if (ch === ',' && !q) { o.push(c); c = ''; } else c += ch; } o.push(c); return o; };
const hdr = parse(lines[0]);
const rows = lines.slice(1).map((l) => Object.fromEntries(parse(l).map((v, i) => [hdr[i], v])));

const SECURITY = /secret scanning|^SCA|SAST|semgrep|checkov|trivy|container security scan|dast|scan \((zap|trivy|npm)\)|AI security review/i;
const ZAP = /dast|\(zap\)/i;
const TRIVY = /trivy|container security scan/i;
const AI = /AI security review/i;

const num = (x) => Number(x);
const stats = (a) => {
  if (!a.length) return null;
  const s = [...a].sort((x, y) => x - y);
  const m = s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
  return { n: s.length, mean: Math.round(s.reduce((p, c) => p + c, 0) / s.length), median: Math.round(m), min: s[0], max: s[s.length - 1] };
};
const valid = (r) => r.duree_job_s !== '' && ['success', 'failure'].includes(r.conclusion_job);

const out = { workflows: {}, jobs: {}, shares: {}, container: {} };
const wfs = [...new Set(rows.map((r) => r.workflow))];
for (const wf of wfs) {
  const wr = rows.filter((r) => r.workflow === wf);
  const runs = new Map();
  for (const r of wr) runs.set(r.run_id, r);
  const done = [...runs.values()].filter((r) => ['success', 'failure'].includes(r.conclusion_run) && r.duree_run_s !== '');
  out.workflows[wf] = {
    runs_collectes: runs.size,
    runs_succes: [...runs.values()].filter((r) => r.conclusion_run === 'success').length,
    runs_echec: [...runs.values()].filter((r) => r.conclusion_run === 'failure').length,
    runs_autres: [...runs.values()].filter((r) => !['success', 'failure'].includes(r.conclusion_run)).length,
    duree_run_s: stats(done.map((r) => num(r.duree_run_s))),
  };
  const names = [...new Set(wr.map((r) => r.job))];
  for (const n of names) {
    const jr = wr.filter((r) => r.job === n);
    out.jobs[`${wf} | ${n}`] = { workflow: wf, job: n, securite: SECURITY.test(n), ...stats(jr.filter(valid).map((r) => num(r.duree_job_s))), non_comptes: jr.filter((r) => !valid(r)).length };
  }
  const v = wr.filter(valid);
  const sum = (f) => v.filter((r) => f(r)).reduce((p, r) => p + num(r.duree_job_s), 0);
  const total = sum(() => true);
  out.shares[wf] = {
    total_s: total, securite_s: sum((r) => SECURITY.test(r.job)), zap_s: sum((r) => ZAP.test(r.job)), trivy_s: sum((r) => TRIVY.test(r.job)), ia_s: sum((r) => AI.test(r.job)),
  };
}
const all = Object.values(out.shares).reduce((a, s) => { for (const k in s) a[k] = (a[k] || 0) + s[k]; return a; }, {});
out.shares.TOTAL = all;

// Avant / apres scan multi-images (ci.yml) : job unique vs matrice backend/web/mobile.
const ci = rows.filter((r) => r.workflow === 'ci.yml' && valid(r));
const single = ci.filter((r) => r.job === 'Container security scan');
const multi = ci.filter((r) => /^Container security scan \(/.test(r.job));
out.container.avant = { ...stats(single.map((r) => num(r.duree_job_s))), runs: new Set(rows.filter((r) => r.workflow === 'ci.yml' && r.job === 'Container security scan').map((r) => r.run_id)).size };
out.container.apres_par_image = {};
for (const img of ['backend', 'web', 'mobile']) out.container.apres_par_image[img] = stats(multi.filter((r) => r.job.includes(`(${img},`)).map((r) => num(r.duree_job_s)));
const perRun = new Map();
for (const r of multi) { const e = perRun.get(r.run_id) || { sum: 0, max: 0 }; e.sum += num(r.duree_job_s); e.max = Math.max(e.max, num(r.duree_job_s)); perRun.set(r.run_id, e); }
out.container.apres_cumul_par_run = stats([...perRun.values()].map((e) => e.sum));
out.container.apres_max_par_run = stats([...perRun.values()].map((e) => e.max));
out.container.apres_runs_complets = [...perRun.keys()].length;

writeFileSync(join(dir, 'stats.json'), JSON.stringify(out, null, 2) + '\n');
console.log('ok');
