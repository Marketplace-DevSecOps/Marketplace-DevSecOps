// CLI du workflow ai-security-review. Modes : `build` (écrit les requêtes Converse) et `render` (commentaire, métriques, résumé).
import { randomBytes } from 'node:crypto';
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { buildConverseRequest, buildUserMessage, estimateCost, renderComment } from './review-lib.mjs';

const read = (path) => (path && existsSync(path) ? readFileSync(path, 'utf8') : '');
const readJson = (path) => {
  try { return JSON.parse(read(path)); } catch { return null; }
};

function build() {
  const dir = process.env.AI_DIR;
  const message = buildUserMessage({
    diff: read(`${dir}/diff.txt`),
    semgrep: read(`${dir}/semgrep-summary.txt`),
    audit: read(`${dir}/audit-summary.txt`),
    nonce: randomBytes(8).toString('hex'),
  });
  const systemPrompt = read('.github/ai/security-review-prompt.md');
  for (const [name, modelId] of [['primary', process.env.AI_MODEL_PRIMARY], ['fallback', process.env.AI_MODEL_FALLBACK]]) {
    writeFileSync(`${dir}/request-${name}.json`, JSON.stringify(buildConverseRequest({ modelId, systemPrompt, userText: message.text })));
  }
  writeFileSync(`${dir}/prompt-meta.json`, JSON.stringify({ truncated: message.truncated, originalLength: message.originalLength }));
}

function render() {
  const dir = process.env.AI_DIR;
  const meta = readJson(`${dir}/call-meta.json`) ?? { ok: false, modelId: null, durationMs: 0 };
  const prompt = readJson(`${dir}/prompt-meta.json`) ?? { truncated: false };
  const response = meta.ok ? readJson(`${dir}/response.json`) : null;
  const text = response?.output?.message?.content?.map((part) => part.text ?? '').join('') ?? '';
  const available = Boolean(meta.ok && text.trim());
  const inputTokens = response?.usage?.inputTokens ?? 0;
  const outputTokens = response?.usage?.outputTokens ?? 0;
  const metrics = {
    available,
    modelId: meta.modelId,
    inputTokens,
    outputTokens,
    durationMs: meta.durationMs ?? 0,
    estimatedCostUsd: available ? estimateCost(meta.modelId, inputTokens, outputTokens) : null,
    diffTruncated: Boolean(prompt.truncated),
    pullRequest: Number(process.env.PR_NUMBER) || null,
  };
  writeFileSync(`${dir}/comment.md`, renderComment({ available, text, modelId: meta.modelId, truncated: prompt.truncated, metrics }));
  writeFileSync(`${dir}/metrics.json`, JSON.stringify(metrics, null, 2));
  const summary = [
    '## Revue de sécurité assistée par IA',
    '',
    '| Mesure | Valeur |', '| --- | --- |',
    `| Analyse disponible | ${available ? 'oui' : 'non'} |`,
    `| Modèle | ${metrics.modelId ?? 'n/d'} |`,
    `| Jetons entrée / sortie | ${inputTokens} / ${outputTokens} |`,
    `| Durée (ms) | ${metrics.durationMs} |`,
    `| Coût estimé (USD) | ${metrics.estimatedCostUsd === null ? 'n/d' : metrics.estimatedCostUsd.toFixed(5)} |`,
    `| Diff tronqué | ${metrics.diffTruncated ? 'oui' : 'non'} |`,
    '',
  ].join('\n');
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary);
}

const mode = process.argv[2];
if (mode === 'build') build();
else if (mode === 'render') render();
else { console.error('usage: review.mjs build|render'); process.exit(2); }
