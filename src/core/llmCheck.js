/**
 * Optional AI second opinion on "Needs review" findings only.
 *
 * Off by default; rules-only is the default and the demo path. When on, each
 * review finding gets one short question to the model:
 *   does this section state <entity> <parameter>, and is it the old value?
 * The answer is shown next to the finding as advice. It never changes a
 * bucket, and Stale / Mention / Up-to-date findings are never sent.
 *
 * The chat function is injected so this file has no Forge dependency and can
 * be unit-tested.
 */

export const LLM_LIMITS = {
  maxFindings: 10, // per analysis
  maxSectionChars: 600, // per finding sent to the model
  maxCompletionTokens: 200, // per answer
};

const SYSTEM = [
  'You check manufacturing documents against an engineering change.',
  'Answer only with JSON: {"statesParameter": true|false, "isOldValue": true|false, "reason": "...", "suggestedText": "..." | null}.',
  'statesParameter: the section states the given parameter for the given equipment (not other equipment, not a general range).',
  'isOldValue: the value stated for that equipment is the old value (allow unit conversions).',
  'suggestedText: the section rewritten with the new value, changing nothing else; null if no change is needed.',
  'Keep reason under 25 words.',
].join(' ');

export function buildMessages(finding) {
  const section = String(finding.text).slice(0, LLM_LIMITS.maxSectionChars);
  return [
    { role: 'system', content: SYSTEM },
    {
      role: 'user',
      content:
        `Equipment: ${finding.entity}\nParameter: ${finding.parameter}\n` +
        `Old value: ${finding.from}\nNew value: ${finding.to}\n` +
        `Section (${finding.label}):\n"""${section}"""`,
    },
  ];
}

/** Parse the model's JSON answer; null if it is not usable. */
export function parseVerdict(content) {
  const text = Array.isArray(content) ? content.map((p) => p.text || '').join('') : String(content || '');
  const json = text.match(/\{[\s\S]*\}/)?.[0];
  if (!json) return null;
  try {
    const v = JSON.parse(json);
    if (typeof v.statesParameter !== 'boolean' || typeof v.isOldValue !== 'boolean') return null;
    return {
      verdict: v.statesParameter && v.isOldValue ? 'likely-stale' : 'likely-fine',
      reason: String(v.reason || '').slice(0, 200),
      suggestedText: typeof v.suggestedText === 'string' ? v.suggestedText.slice(0, 1000) : null,
    };
  } catch {
    return null;
  }
}

/**
 * Add `aiCheck` to review findings, in place on a copy of `pages`.
 * Returns { pages, checked, tokens }.
 */
export async function checkReviewFindings(pages, { chat, model }) {
  let checked = 0;
  let tokens = 0;
  const out = [];
  for (const page of pages) {
    const findings = [];
    for (const finding of page.findings) {
      if (finding.bucket !== 'review' || checked >= LLM_LIMITS.maxFindings) {
        findings.push(finding);
        continue;
      }
      checked += 1;
      try {
        const response = await chat({
          model,
          messages: buildMessages(finding),
          max_completion_tokens: LLM_LIMITS.maxCompletionTokens,
        });
        tokens += response?.usage?.total_tokens || 0;
        const aiCheck = parseVerdict(response?.choices?.[0]?.message?.content);
        findings.push(aiCheck ? { ...finding, aiCheck } : finding);
      } catch {
        findings.push(finding);
      }
    }
    out.push({ ...page, findings });
  }
  return { pages: out, checked, tokens };
}
