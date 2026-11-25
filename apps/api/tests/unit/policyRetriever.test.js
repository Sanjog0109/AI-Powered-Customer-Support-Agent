import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { PolicyRetriever } from '../../src/rag/policyRetriever.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const policyPath = path.resolve(__dirname, '../../../../policy/return-policy.md');

describe('PolicyRetriever (local RAG)', () => {
  it('retrieves the return window section for window/days queries', () => {
    const retriever = new PolicyRetriever(policyPath);
    const result = retriever.search('30 day return window delivery date');
    expect(result.found).toBe(true);
    expect(result.isSamplePolicy).toBe(true);
    expect(result.excerpts.some((e) => e.sectionId.includes('return-and-refund-request-window'))).toBe(true);
  });

  it('retrieves category exclusions section for category queries', () => {
    const retriever = new PolicyRetriever(policyPath);
    const result = retriever.search('electronics category exclusions');
    expect(result.found).toBe(true);
    expect(result.excerpts.some((e) => e.sectionId.includes('category-exclusions'))).toBe(true);
  });

  it('returns no-match rather than inventing a policy for unrelated queries', () => {
    const retriever = new PolicyRetriever(policyPath);
    const result = retriever.search('quantum entanglement orbital trajectory');
    expect(result.found).toBe(false);
    expect(result.excerpts).toHaveLength(0);
  });
});
