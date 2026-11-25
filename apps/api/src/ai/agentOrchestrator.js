import { config } from '../config/env.js';
import { logger } from '../utils/logger.js';
import { GeminiProvider } from './geminiProvider.js';
import { MockProvider } from './mockProvider.js';
import { geminiToolDeclarations } from './toolDeclarations.js';
import { executeAllowedTool } from './toolHandlers.js';
import { buildSupportSystemInstruction } from './prompts/systemPrompt.js';

export function createAIProvider(mode = config.aiProvider) {
  if (mode === 'mock') {
    return new MockProvider();
  }
  return new GeminiProvider();
}

/**
 * Bounded Gemini/Mock agent orchestrator.
 * - Never falls back silently from gemini to mock on error.
 * - Enforces tool allowlist, Zod validation, max tool rounds, and max total calls.
 */
export async function runSupportAgentTurn({
  provider = createAIProvider(),
  ticket,
  historyMessages,
  userMessage,
  authContext,
  requestId,
  maxRounds = config.aiMaxToolRounds,
  maxTotalCalls = 6
}) {
  const systemInstruction = buildSupportSystemInstruction({ ticket });

  // Bounded recent history (last 20 customer-visible messages, excluding internal notes)
  const boundedHistory = historyMessages.slice(-20).map((msg) => ({
    role: msg.senderType === 'CUSTOMER' ? 'user' : 'model',
    parts: [{ text: msg.content }]
  }));

  const contents = [
    ...boundedHistory,
    { role: 'user', parts: [{ text: userMessage }] }
  ];

  const toolsUsed = [];
  const collectedActions = [];
  const policySourcesMap = new Map();
  let totalCalls = 0;
  let finalText = '';
  let usedProvider = provider.providerName;
  let usedModel = provider.model;

  for (let round = 1; round <= maxRounds; round += 1) {
    const turn = await provider.generateContent({
      systemInstruction,
      contents,
      tools: geminiToolDeclarations,
      ticketContext: {
        ticketId: ticket.id,
        linkedOrderNumber: ticket.order?.orderNumber || null
      }
    });

    usedProvider = turn.provider || usedProvider;
    usedModel = turn.model || usedModel;

    if (!turn.functionCalls || turn.functionCalls.length === 0) {
      finalText = (turn.text || '').trim();
      break;
    }

    if (turn.rawCandidateContent) {
      contents.push(turn.rawCandidateContent);
    } else {
      contents.push({
        role: 'model',
        parts: turn.functionCalls.map((fc) => ({
          functionCall: { name: fc.name, args: fc.args }
        }))
      });
    }

    const responseParts = [];
    for (const fc of turn.functionCalls) {
      if (totalCalls >= maxTotalCalls) {
        responseParts.push({
          functionResponse: {
            name: fc.name,
            response: {
              result: {
                ok: false,
                errorCode: 'TOOL_CALL_LIMIT_REACHED',
                message: 'Maximum tool call limit reached for this turn.'
              }
            }
          }
        });
        continue;
      }

      totalCalls += 1;
      const result = await executeAllowedTool({
        name: fc.name,
        rawArgs: fc.args,
        authContext,
        ticketContext: { ticketId: ticket.id },
        requestId
      });

      toolsUsed.push({
        name: fc.name,
        ok: result.ok,
        errorCode: result.errorCode || null
      });

      if (result.uiActions?.length) {
        collectedActions.push(...result.uiActions);
      }
      if (result.policySources?.length) {
        for (const src of result.policySources) {
          policySourcesMap.set(src.sectionId, src);
        }
      }

      responseParts.push({
        functionResponse: {
          name: fc.name,
          response: {
            result: result.ok
              ? { ok: true, data: result.data }
              : { ok: false, errorCode: result.errorCode, message: result.message }
          }
        }
      });
    }

    contents.push({
      role: 'user',
      parts: responseParts
    });

    if (round === maxRounds && !finalText) {
      finalText = 'I checked the available support tools, though I reached the step limit for one message. Please reply or request human support if you need further assistance.';
    }
  }

  logger.info({
    requestId,
    ticketId: ticket.id,
    aiProvider: usedProvider,
    aiModel: usedModel,
    toolsUsed: toolsUsed.map((t) => `${t.name}:${t.ok ? 'ok' : t.errorCode}`)
  }, 'AI support turn completed');

  return {
    provider: usedProvider,
    model: usedModel,
    content: finalText || 'I am unable to provide an answer right now. Please try rephrasing or ask for human support.',
    actions: collectedActions,
    policySources: Array.from(policySourcesMap.values()),
    toolsUsed
  };
}
