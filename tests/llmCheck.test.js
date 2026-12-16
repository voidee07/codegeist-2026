import { describe, it, expect, vi } from 'vitest';
import { checkReviewFindings, parseVerdict, buildMessages, LLM_LIMITS } from '../src/core/llmCheck.js';

const finding = (bucket, extra = {}) => ({
  id: bucket, bucket, entity: 'FL-208', parameter: 'torque', from: '12 Nm', to: '14 Nm',
  label: 'Step 1', text: 'Torque to 10–14 Nm.', ...extra,
});
const reply = (obj) => ({ choices: [{ message: { content: JSON.stringify(obj) } }], usage: { total_tokens: 90 } });

describe('optional AI check', () => {
  it('only sends review findings and never changes a bucket', async () => {
    const chat = vi.fn().mockResolvedValue(reply({ statesParameter: true, isOldValue: true, reason: 'r', suggestedText: null }));
    const pages = [{ findings: [finding('stale'), finding('review'), finding('mention'), finding('up-to-date')] }];
    const { pages: out, checked, tokens } = await checkReviewFindings(pages, { chat, model: 'm' });
    expect(chat).toHaveBeenCalledTimes(1);
    expect(checked).toBe(1);
    expect(tokens).toBe(90);
    expect(out[0].findings.map((f) => f.bucket)).toEqual(['stale', 'review', 'mention', 'up-to-date']);
    expect(out[0].findings[1].aiCheck.verdict).toBe('likely-stale');
    expect(out[0].findings[0].aiCheck).toBeUndefined();
  });

  it('caps findings per analysis and tokens per answer', async () => {
    const chat = vi.fn().mockResolvedValue(reply({ statesParameter: false, isOldValue: false, reason: 'x' }));
    const pages = [{ findings: Array.from({ length: 15 }, (_, i) => finding('review', { id: `r${i}` })) }];
    const { checked } = await checkReviewFindings(pages, { chat, model: 'm' });
    expect(checked).toBe(LLM_LIMITS.maxFindings);
    expect(chat.mock.calls[0][0].max_completion_tokens).toBe(LLM_LIMITS.maxCompletionTokens);
  });

  it('keeps the rules result when the model fails or answers badly', async () => {
    const chat = vi.fn().mockRejectedValueOnce(new Error('quota')).mockResolvedValueOnce({ choices: [{ message: { content: 'not json' } }] });
    const pages = [{ findings: [finding('review', { id: 'a' }), finding('review', { id: 'b' })] }];
    const { pages: out } = await checkReviewFindings(pages, { chat, model: 'm' });
    expect(out[0].findings.every((f) => !f.aiCheck)).toBe(true);
  });

  it('parses JSON inside text and rejects missing fields', () => {
    expect(parseVerdict('Sure: {"statesParameter": true, "isOldValue": false, "reason": "range"}').verdict).toBe('likely-fine');
    expect(parseVerdict('{"reason": "x"}')).toBeNull();
  });

  it('trims long sections before sending', () => {
    const msgs = buildMessages(finding('review', { text: 'x'.repeat(5000) }));
    expect(msgs[1].content.length).toBeLessThan(LLM_LIMITS.maxSectionChars + 200);
  });
});
