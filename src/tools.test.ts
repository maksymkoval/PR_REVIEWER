import { describe, expect, it } from 'vitest';
import { childEnv } from './tools.js';

describe('childEnv', () => {
  it('drops secrets and the npm log level, keeps the rest', () => {
    const env = childEnv({
      PATH: '/usr/bin',
      NODE_ENV: 'test',
      ANTHROPIC_API_KEY: 'a',
      VOYAGE_API_KEY: 'v',
      GITHUB_TOKEN: 'g',
      DB_PASSWORD: 'p',
      npm_config_loglevel: 'silent',
    });

    expect(env).toEqual({ PATH: '/usr/bin', NODE_ENV: 'test' });
  });
});
