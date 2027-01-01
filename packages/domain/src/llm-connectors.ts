import { z } from 'zod';

/** Built-in connectors that return `{ model, responseId, text, usage }` and meter tokens. */
export const LLM_TEXT_CONNECTOR_IDS: ReadonlySet<string> = new Set([
  'anthropic',
  'local_model',
  'openai',
  'openrouter',
]);

export function isLlmTextConnector(connectorId: string): boolean {
  return LLM_TEXT_CONNECTOR_IDS.has(connectorId);
}

/** Outbox payload for one "Ask this table" question. */
export const assistantQuestionInputSchema = z.strictObject({
  questionId: z.string().uuid(),
  workspaceId: z.string().uuid(),
});

export type AssistantQuestionInput = z.infer<
  typeof assistantQuestionInputSchema
>;
