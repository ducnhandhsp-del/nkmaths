import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { hostingConfig } from 'firebase-tools/lib/hosting/config.js';
import { hostingPlan, verifyHostingRelease } from '../scripts/firebase-ready/deploy-safe.mjs';

const project = 'ltnk-prod-20260728';
const target = 'hosting:production-admin';
const rc = JSON.parse(readFileSync('.firebaserc', 'utf8'));
const firebase = JSON.parse(readFileSync('firebase.json', 'utf8'));
const plan = hostingPlan(target, rc, firebase);
const old = 'https://ltnk-prod-20260728.web.app';
const current = 'https://loptoannk.web.app';

test('Production selects both concrete sites with the installed Firebase CLI, leaving staging separate', () => {
  assert.deepEqual(rc.targets[project].hosting['production-admin'], [project, 'loptoannk']);
  assert.deepEqual(plan.urls, [old + '/app', current + '/', current + '/app']);
  // Only resolve the CLI config locally. No auth, network, release or write.
  const sites = hostingConfig({ project, projectRoot: process.cwd(), config: { src: firebase }, only: plan.cliTarget });
  assert.deepEqual(sites.map(s => s.site), [project, 'loptoannk']);
  assert.ok(sites.every(s => s.public === 'dist/firebase-production-admin'));
  assert.deepEqual(sites[1].rewrites.slice(1), sites[0].rewrites);
  assert.deepEqual(sites[1].headers.slice(1), sites[0].headers);
  assert.deepEqual(hostingPlan('hosting:staging-admin', rc, firebase), {
    urls: ['https://ltnk-staging-20260715.web.app/app'], cliTarget: 'hosting:staging-admin',
  });
});

test('Preflight rejects missing, duplicate or foreign sites, wrong artifacts and broken routes', () => {
  for (const sites of [[project], ['loptoannk'], [project, project], [project, 'other'], [project, 'loptoannk', 'other']]) {
    const changed = structuredClone(rc);
    changed.targets[project].hosting['production-admin'] = sites;
    assert.throws(() => hostingPlan(target, changed, firebase), /danh sách site/);
  }
  for (const edit of [
    c => { c.public = 'dist/firebase-staging-admin'; },
    c => { c.rewrites[0].destination = '/firebase-appcheck-smoke.html'; },
    c => { c.headers = []; },
    c => { c.site = 'other'; },
  ]) {
    const changed = structuredClone(firebase);
    edit(changed.hosting.find(c => c.site === 'loptoannk'));
    assert.throws(() => hostingPlan(target, rc, changed), /Hosting|rewrite|no-store/);
  }
});

const hash = text => createHash('sha256').update(text).digest('hex');
const bundleUrl = '/assets/app-demo.js';
const configUrl = '/assets/auth-demo.js';
const config = 'VITE_FIREBASE_PROJECT_ID:"' + project + '"';
const artifact = {
  ...plan, environment: 'production', bundleUrl, bundleSha256: hash('admin'),
  configBundles: [{ bundleUrl: configUrl, bundleSha256: hash(config) }],
};

function verify(override) {
  return verifyHostingRelease(artifact, project, {
    attempts: 1,
    request: async (input, options) => {
      assert.equal(options.redirect, 'error');
      assert.equal(options.cache, 'no-store');
      const url = new URL(input);
      assert.ok([old, current].includes(url.origin));
      const alternate = override?.(url);
      if (alternate) return alternate;
      if (url.pathname === bundleUrl) return new Response('admin');
      if (url.pathname === configUrl) return new Response(config);
      assert.ok(url.searchParams.has('verify'));
      return new Response('<script src="' + bundleUrl + '"></script>', { headers: { 'cache-control': 'no-store' } });
    },
  });
}

test('Remote verification reports SHA-256 per URL and preserves the old v3 fields', async () => {
  const result = await verify();
  assert.equal(result.url, old + '/app');
  assert.deepEqual(result.verifiedUrls.map(item => item.url), plan.urls);
  for (const item of result.verifiedUrls) {
    assert.equal(item.bundleSha256, artifact.bundleSha256);
    assert.deepEqual(item.configBundles, artifact.configBundles);
    assert.equal(item.projectId, project);
  }
});

test('A single stale or misconfigured URL fails the whole release and identifies the failing domain', async () => {
  for (const origin of [old, current]) {
    for (const [path, expected] of [[bundleUrl, /SHA-256 bundle/], [configUrl, /SHA-256 config/]]) {
      await assert.rejects(verify(url => url.origin === origin && url.pathname === path && new Response('stale')),
        err => err.message.includes(origin) && expected.test(err.message));
    }
  }
  await assert.rejects(verify(url => url.origin === current && url.pathname === '/' &&
    new Response('<script src="' + bundleUrl + '"></script>')), /loptoannk\.web\.app\/ .*no-store/);
  await assert.rejects(verify(url => url.origin === current && url.pathname === '/app' &&
    new Response('<script src="/assets/app-old.js"></script>')), /loptoannk\.web\.app\/app .*Bundle URL/);
});
