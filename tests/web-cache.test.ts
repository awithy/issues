import { test } from 'node:test';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import pg from 'pg';
import request from 'supertest';
import { createApp } from '../src/api/app.js';

test('web HTML is never cached across builds, but fingerprinted assets are immutable', async t => {
  const webDir = await mkdtemp(join(tmpdir(), 'issues-web-cache-'));
  t.after(() => rm(webDir, { recursive: true, force: true }));
  const pool = new pg.Pool();
  t.after(() => pool.end());
  const assetsDir = join(webDir, 'assets');
  await mkdir(assetsDir);

  async function publish(hash: string) {
    const filename = `index-${hash}.js`;
    const html = `<script type="module" src="/assets/${filename}"></script>`;
    await writeFile(join(assetsDir, filename), `console.log('${hash}')`);
    await writeFile(join(webDir, 'index.html'), html);
    return { filename, html };
  }

  const first = await publish('aaaaaaaa');
  const app = request(createApp({ webDir, pool, users: [] }));
  await app.get('/').expect(200, first.html).expect('Cache-Control', 'no-store');

  const second = await publish('bbbbbbbb');
  await rm(join(assetsDir, first.filename));
  for (const path of ['/', '/index.html', '/projects/WEB']) {
    await app.get(path).expect(200, second.html).expect('Cache-Control', 'no-store');
  }
  await app.get(`/assets/${second.filename}`)
    .expect(200, "console.log('bbbbbbbb')").expect('Content-Type', /javascript/)
    .expect('Cache-Control', 'public, max-age=31536000, immutable');
  await app.get(`/assets/${first.filename}`)
    .expect(404).expect('Content-Type', /text\/plain/).expect('Cache-Control', 'no-store');
});
