import pg from 'pg';
import { embedMany } from 'ai';
import { voyage } from 'voyage-ai-provider';

const embeddingModel = voyage.embeddingModel('voyage-code-3');
// The embedding API's free tier allows only a few requests a minute. The SDK retries with exponential
// backoff (2s, 4s, 8s, ...), so 5 retries wait about a minute in total: long enough for the window to reset.
const EMBEDDING_MAX_RETRIES = 5;
const TOP_K_PER_QUERY = 2;

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });

export const closeDb = () => pool.end();

export type RuleChunk = { title: string; content: string };

// pgvector accepts the same "[0.1,0.2,...]" text format that JSON.stringify produces.
const toVector = (embedding: number[]) => JSON.stringify(embedding);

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

export const indexRules = async (markdown: string): Promise<number> => {
  const chunks = chunkRules(markdown);
  const embeddings = await embedAll(chunks.map(({ content }) => content), 'document');

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('TRUNCATE rule_chunks');
    for (const [i, { title, content }] of chunks.entries()) {
      await client.query(
        'INSERT INTO rule_chunks (title, content, embedding) VALUES ($1, $2, $3)',
        [title, content, toVector(embeddings[i]!)],
      );
    }
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
  return chunks.length;
};

// Each query is a plain-language description of a concern (e.g. "logging in production code"),
// so it lives in the same "language" as the rules. All queries go in one embedding request.
export const searchRules = async (queries: string[]): Promise<RuleChunk[]> => {
  const embeddings = await embedAll(queries, 'query');

  const resultsPerQuery = await Promise.all(
    embeddings.map(async (embedding) => {
      const { rows } = await pool.query<RuleChunk>(
        'SELECT title, content FROM rule_chunks ORDER BY embedding <=> $1 LIMIT $2',
        [toVector(embedding), TOP_K_PER_QUERY],
      );
      return rows;
    }),
  );

  const byTitle = new Map(resultsPerQuery.flat().map((rule) => [rule.title, rule]));
  return [...byTitle.values()];
};
