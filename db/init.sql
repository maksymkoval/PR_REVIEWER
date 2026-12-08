CREATE EXTENSION IF NOT EXISTS vector;

-- One row per rule. voyage-code-3 returns 1024-dimensional vectors.
CREATE TABLE rule_chunks (
  id        SERIAL PRIMARY KEY,
  title     TEXT NOT NULL,
  content   TEXT NOT NULL,
  embedding VECTOR(1024) NOT NULL
);
