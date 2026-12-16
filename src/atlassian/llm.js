/**
 * Forge LLM adapter for the optional review check (see core/llmCheck.js).
 * Enabled only when the environment variable CHANGE_RIPPLE_LLM is "on":
 *   forge variables set -e development CHANGE_RIPPLE_LLM on
 */
import { chat } from '@forge/llm';
import { checkReviewFindings } from '../core/llmCheck.js';

export const LLM_MODEL = 'claude-haiku-5-5';
export const llmEnabled = () => process.env.CHANGE_RIPPLE_LLM === 'on';

export function runLlmCheck(pages) {
  return checkReviewFindings(pages, { chat, model: LLM_MODEL });
}
