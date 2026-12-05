import 'dotenv/config';
import { test as base, type Page } from '@playwright/test';
import { hash } from 'bcryptjs';
import pg from 'pg';
import { randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import { createApp } from '../src/api/app.js';
import { databaseUrl, migrate } from '../src/api/db.js';

export { expect } from '@playwright/test';

export const test = base.extend<{}, { webServer: { url: string; pool: pg.Pool } }>({
  webServer: [async ({}, use) => {
    const schema = 'web_' + randomUUID().replaceAll('-', '');
    const connectionString = process.env.TEST_DATABASE_URL || databaseUrl();
    const admin = new pg.Pool({ connectionString });
    let pool: pg.Pool | undefined;
    let server: Server | undefined;
    try {
      await admin.query('CREATE SCHEMA ' + schema);
      pool = new pg.Pool({ connectionString, options: '-c search_path=' + schema });
      await migrate(pool);
      const app = createApp({ pool, users: [{ username: 'alice', passwordHash: await hash('alice-password', 4) }] });
      const listener = app.listen(0, '127.0.0.1');
      server = listener;
      await new Promise<void>(resolve => listener.once('listening', resolve));
      const address = listener.address();
      if (!address || typeof address === 'string') throw new Error('Server did not start');
      await use({ url: 'http://127.0.0.1:' + address.port, pool });
    } finally {
      const listener = server;
      if (listener) await new Promise<void>(resolve => listener.close(() => resolve()));
      if (pool) await pool.end();
      await admin.query('DROP SCHEMA IF EXISTS ' + schema + ' CASCADE');
      await admin.end();
    }
  }, { scope: 'worker' }],
});

/** Issue rows in the list, excluding status-group header rows. */
export const issueRows = (page: Page) => page.locator('.issues-table tr[data-issue-id]');
