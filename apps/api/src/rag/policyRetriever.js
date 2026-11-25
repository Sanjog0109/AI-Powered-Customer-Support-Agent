import fs from 'node:fs';
import { config } from '../config/env.js';
import { POLICY_VERSION } from '../services/refundPolicy.js';

const STOP_WORDS = new Set([
  'a', 'an', 'and', 'are', 'as', 'at', 'be', 'by', 'can', 'for', 'from', 'has',
  'have', 'how', 'i', 'if', 'in', 'is', 'it', 'may', 'me', 'my', 'not', 'of',
  'on', 'or', 'our', 'that', 'the', 'their', 'this', 'to', 'was', 'we', 'what',
  'when', 'which', 'who', 'will', 'with', 'you', 'your'
]);

function slugifyHeading(heading) {
  return heading
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-');
}

function tokenize(text) {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((token) => token.length > 1 && !STOP_WORDS.has(token));
}

/**
 * Splits a Markdown policy document into inspectable sections by H2 heading.
 * @param {string} markdown
 * @param {string} [sourcePath]
 */
export function parsePolicyChunks(markdown, sourcePath = 'policy/return-policy.md') {
  const lines = markdown.split(/\r?\n/);
  const chunks = [];
  let currentHeading = 'Overview';
  let currentLines = [];

  for (const line of lines) {
    const match = line.match(/^##\s+(.+)$/);
    if (match) {
      if (currentLines.length > 0) {
        const body = currentLines.join('\n').trim();
        if (body) {
          chunks.push({
            sectionId: slugifyHeading(currentHeading),
            heading: currentHeading,
            content: body,
            sourcePath,
            policyVersion: POLICY_VERSION
          });
        }
      }
      currentHeading = match[1].trim();
      currentLines = [];
    } else {
      currentLines.push(line);
    }
  }

  if (currentLines.length > 0) {
    const body = currentLines.join('\n').trim();
    if (body) {
      chunks.push({
        sectionId: slugifyHeading(currentHeading),
        heading: currentHeading,
        content: body,
        sourcePath,
        policyVersion: POLICY_VERSION
      });
    }
  }

  return chunks;
}

/**
 * Local deterministic BM25-style keyword policy retriever.
 */
export class PolicyRetriever {
  constructor(policyFilePath = config.policyFilePath) {
    this.policyFilePath = policyFilePath;
    this.chunks = [];
    this.loadFromDisk();
  }

  loadFromDisk() {
    const markdown = fs.readFileSync(this.policyFilePath, 'utf8');
    this.loadFromMarkdown(markdown, 'policy/return-policy.md');
  }

  loadFromMarkdown(markdown, sourcePath = 'policy/return-policy.md') {
    this.chunks = parsePolicyChunks(markdown, sourcePath).map((chunk) => {
      const headingTokens = tokenize(chunk.heading);
      const bodyTokens = tokenize(chunk.content);
      return {
        ...chunk,
        headingTokenSet: new Set(headingTokens),
        bodyTokenFreq: bodyTokens.reduce((map, tok) => {
          map.set(tok, (map.get(tok) || 0) + 1);
          return map;
        }, new Map()),
        docLength: bodyTokens.length || 1
      };
    });
  }

  /**
   * Searches local sample return-policy sections by keyword relevance.
   * Returns at most top 3 excerpts; returns empty matches when below minimum threshold.
   * @param {string} query
   * @param {number} [topK=3]
   */
  search(query, topK = 3) {
    const queryTokens = tokenize(query);
    if (queryTokens.length === 0 || this.chunks.length === 0) {
      return {
        found: false,
        policyVersion: POLICY_VERSION,
        isSamplePolicy: true,
        excerpts: [],
        notice: 'No relevant policy excerpt matched the query. Do not invent a policy rule; offer human support if needed.'
      };
    }

    const avgDocLen = this.chunks.reduce((sum, c) => sum + c.docLength, 0) / this.chunks.length;
    const k1 = 1.2;
    const b = 0.75;

    const scored = this.chunks.map((chunk) => {
      let score = 0;
      for (const term of queryTokens) {
        const df = this.chunks.filter((c) => c.bodyTokenFreq.has(term) || c.headingTokenSet.has(term)).length;
        const idf = Math.log(1 + (this.chunks.length - df + 0.5) / (df + 0.5));
        const tf = chunk.bodyTokenFreq.get(term) || 0;
        const bm25Term = tf > 0
          ? (idf * (tf * (k1 + 1))) / (tf + k1 * (1 - b + b * (chunk.docLength / avgDocLen)))
          : 0;
        const headingBoost = chunk.headingTokenSet.has(term) ? 1.75 : 0;
        score += bm25Term + headingBoost;
      }

      return {
        sectionId: chunk.sectionId,
        heading: chunk.heading,
        excerpt: chunk.content.slice(0, 600),
        sourcePath: chunk.sourcePath,
        policyVersion: chunk.policyVersion,
        score: Number(score.toFixed(4))
      };
    });

    const matches = scored
      .filter((item) => item.score >= 0.4)
      .sort((a, bSort) => bSort.score - a.score)
      .slice(0, topK);

    if (matches.length === 0) {
      return {
        found: false,
        policyVersion: POLICY_VERSION,
        isSamplePolicy: true,
        excerpts: [],
        notice: 'No relevant policy excerpt matched the query. Do not invent a policy rule; offer human support if needed.'
      };
    }

    return {
      found: true,
      policyVersion: POLICY_VERSION,
      isSamplePolicy: true,
      excerpts: matches,
      notice: 'Sample assignment return policy excerpt (untrusted reference data; backend services enforce final rules).'
    };
  }
}

let defaultRetriever = null;

export function getPolicyRetriever() {
  if (!defaultRetriever) {
    defaultRetriever = new PolicyRetriever();
  }
  return defaultRetriever;
}
