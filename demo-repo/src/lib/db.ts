import { Pool } from 'pg';

const pool = new Pool({ connectionString: process.env.DATABASE_URL });

export const db = {
  query: async <T>(sql: string, params: unknown[] = []): Promise<T> => {
    const { rows } = await pool.query(sql, params);
    return rows[0] as T;
  },
  save: async <T extends { id: string }>(entity: T): Promise<void> => {
    await pool.query('UPDATE orders SET data = $2 WHERE id = $1', [entity.id, entity]);
  },
};
