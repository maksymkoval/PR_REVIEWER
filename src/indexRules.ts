import 'dotenv/config';
import { readFile } from 'node:fs/promises';
import { closeDb, indexRules } from './rag.js';

const rulesPath = process.argv[2];

if (!rulesPath) {
  console.error('Usage: npx tsx src/indexRules.ts <rules.md>');
  process.exit(1);
}

try {
  const count = await indexRules(await readFile(rulesPath, 'utf8'));
  console.log(`Indexed ${count} rules from ${rulesPath}`);
} finally {
  await closeDb();
}
