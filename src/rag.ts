import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { cosineSimilarity, embedMany } from 'ai';
import { voyage } from 'voyage-ai-provider';

const EMBEDDING_MODEL_ID = 'voyage-code-3';
const embeddingModel = voyage.embeddingModel(EMBEDDING_MODEL_ID);
// The embedding API's free tier allows only a few requests a minute. The SDK retries with exponential
// backoff (2s, 4s, 8s, ...), so 5 retries wait about a minute in total: long enough for the window to reset.
const EMBEDDING_MAX_RETRIES = 5;
const TOP_K_PER_QUERY = 2;

const DEFAULT_RULES_FILE = fileURLToPath(new URL('../default-rules.md', import.meta.url));
const INDEX_FILE = fileURLToPath(new URL('../.rules-index.json', import.meta.url));

export type RuleChunk = { title: string; content: string };
type IndexedRule = RuleChunk & { embedding: number[] };
type RulesIndex = { hash: string; rules: IndexedRule[] };

const embedAll = async (values: string[], inputType: 'document' | 'query') => {
  const { embeddings } = await embedMany({
    model: embeddingModel,
    values,
    maxRetries: EMBEDDING_MAX_RETRIES,
    providerOptions: { voyage: { inputType } },
  });
  return embeddings;
};

// One chunk per "## " section: a rule with its explanation and examples stays together.
export const chunkRules = (markdown: string): RuleChunk[] =>
  markdown
    .split(/^## /m)
    .slice(1)
    .map((section) => ({
      title: section.slice(0, section.indexOf('\n')).trim(),
      content: `## ${section.trim()}`,
    }));

const readCachedIndex = async (hash: string): Promise<IndexedRule[] | undefined> => {
  try {
    const cached: RulesIndex = JSON.parse(await readFile(INDEX_FILE, 'utf8'));
    return cached.hash === hash ? cached.rules : undefined;
  } catch {
    return undefined;
  }
};

// A few dozen rules fit in memory, so there is no vector database: the rule embeddings are cached in a
// file and recomputed only when the rules file or the embedding model changes.
const buildIndex = async (): Promise<IndexedRule[]> => {
  const markdown = await readFile(process.env.RULES_FILE || DEFAULT_RULES_FILE, 'utf8');
  const hash = createHash('sha256').update(EMBEDDING_MODEL_ID).update(markdown).digest('hex');

  const cached = await readCachedIndex(hash);
  if (cached) return cached;

  const chunks = chunkRules(markdown);
  const embeddings = await embedAll(chunks.map(({ content }) => content), 'document');
  const rules = chunks.map((chunk, i) => ({ ...chunk, embedding: embeddings[i]! }));
  const index: RulesIndex = { hash, rules };
  await writeFile(INDEX_FILE, JSON.stringify(index));
  return rules;
};

// Built once per process and shared by concurrent reviews. A failed build is not cached, so the next
// search retries it.
let rulesIndex: Promise<IndexedRule[]> | undefined;
const loadIndex = () =>
  (rulesIndex ??= buildIndex().catch((error: unknown) => {
    rulesIndex = undefined;
    throw error;
  }));

// Each query is a plain-language description of what the code does or of a concern (e.g. "logs a value"),
// so it lives in the same "language" as the rules. All queries go in one embedding request.
export const searchRules = async (queries: string[]): Promise<RuleChunk[]> => {
  const [rules, embeddings] = await Promise.all([loadIndex(), embedAll(queries, 'query')]);

  const resultsPerQuery = embeddings.map((query) =>
    rules
      .map((rule) => ({ rule, score: cosineSimilarity(query, rule.embedding) }))
      .sort((a, b) => b.score - a.score)
      .slice(0, TOP_K_PER_QUERY),
  );

  const byTitle = new Map(resultsPerQuery.flat().map(({ rule: { title, content } }) => [title, { title, content }]));
  return [...byTitle.values()];
};
