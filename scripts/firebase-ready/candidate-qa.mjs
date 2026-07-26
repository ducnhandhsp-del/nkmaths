import { createRequire } from 'node:module';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const require = createRequire(new URL('../../functions/package.json', import.meta.url));
const { applicationDefault, initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const args = process.argv.slice(2);
const arg = name => { const index = args.indexOf(name); return index >= 0 ? String(args[index + 1] || '') : ''; };
const environment = arg('--env');
const expectedRouting = arg('--expect-routing') || 'locked';
const project = { dev: 'ltnk-dev-20260715', staging: 'ltnk-staging-20260715' }[environment];
if (!project) throw new Error('Candidate QA chi ho tro dev/staging.');
if (!['locked', 'standalone'].includes(expectedRouting)) throw new Error('Expected routing chi nhan locked|standalone.');
if (existsSync('.vercel/project.json')) throw new Error('Candidate QA khong duoc chay trong mot Vercel-linked workspace.');

const baseUrl = environment === 'staging' ? 'https://ltnk-staging-20260715.web.app' : arg('--base-url');
if (!baseUrl || !baseUrl.includes(environment === 'staging' ? 'web.app' : 'localhost')) throw new Error('Base URL khong thuoc profile cho phep.');
const artifact = resolve(arg('--artifact') || 'dist/firebase-staging-admin');
const app = initializeApp({ credential: applicationDefault(), projectId: project });
const routing = (await getFirestore(app).doc('settings/backendRouting').get()).data() || {};
const urls = [`${baseUrl}/`, `${baseUrl}/app`];
const http = [];
for (const url of urls) {
  const response = await fetch(url, { redirect: 'follow' });
  http.push({ url, status: response.status, ok: response.ok, finalUrl: response.url });
}
const domains = ['training', 'enrollment', 'operations', 'scores', 'finance', 'reports', 'rental'];
const routingLocked = routing.globalWriteLocked === true && domains.every(domain => routing.domains?.[domain]?.writesEnabled === false && routing.domains?.[domain]?.writeSource === 'locked');
const routingStandalone = routing.globalWriteLocked === false
  && routing.readyRouting?.mode === 'standalone'
  && domains.every(domain => routing.domains?.[domain]?.state === 'FIREBASE_WRITE'
    && routing.domains?.[domain]?.readSource === 'firebase'
    && routing.domains?.[domain]?.writeSource === 'firebase'
    && routing.domains?.[domain]?.writesEnabled === true);
const checks = {
  firebaseHostingOnly: baseUrl.endsWith('.web.app'),
  httpHealthy: http.every(item => item.ok),
  candidateArtifact: existsSync(resolve(artifact, 'firebase-admin-app.html')),
  routingExpected: expectedRouting === 'standalone' ? routingStandalone : routingLocked,
  productionCutoverDisabled: routing.readyRouting?.productionCutover === false,
  noVercelLink: !existsSync('.vercel/project.json'),
};
const report = { contractVersion: 'firebase-candidate-qa-v1', environment, project, baseUrl, expectedRouting, checkedAt: new Date().toISOString(), http, checks, verified: Object.values(checks).every(Boolean) };
const output = resolve(arg('--report') || `output/ready/candidate-qa-${environment}.json`);
mkdirSync(dirname(output), { recursive: true });
writeFileSync(output, `${JSON.stringify(report, null, 2)}\n`);
console.log(JSON.stringify(report, null, 2));
if (!report.verified) process.exitCode = 3;
