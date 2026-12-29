import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const PROJECTS = Object.freeze({
  dev: 'ltnk-dev-20260715',
  staging: 'ltnk-staging-20260715',
  production: 'ltnk-prod-20260728',
});

const HOSTING_RELEASES = Object.freeze({
  'hosting:staging-admin': {
    environment: 'staging',
    artifactDir: 'dist/firebase-staging-admin',
    htmlFile: 'firebase-admin-app.html',
    sites: ['ltnk-staging-20260715'],
  },
  'hosting:production-admin': {
    environment: 'production',
    artifactDir: 'dist/firebase-production-admin',
    htmlFile: 'firebase-admin-app.html',
    sites: ['ltnk-prod-20260728', 'loptoannk'],
  },
});

const STUDENT_360_CALLABLES = 'functions:studentHistory,functions:studentAttentionSettings,functions:studentAttentionWorkflow,functions:studentMonthlyDrafts,functions:studentReportAction,functions:studentMonthlyRun';
const STUDENT_360_FUNCTIONS = 'functions:studentHistory,functions:studentAttentionSettings,functions:studentAttentionWorkflow,functions:studentAttentionWeekly,functions:studentMonthlyDrafts,functions:studentReportAction,functions:studentMonthlyRun,functions:studentMonthlyAutoDrafts';
// Fixed Manager scope. Do not expand to a codebase wildcard or include paused schedules.
export const MANAGER_FUNCTIONS = [
  'functions:systemGetCapabilities',
  'functions:trainingWrite', 'functions:operationsWrite', 'functions:scoresWrite',
  'functions:financeWrite', 'functions:reportsWrite',
  STUDENT_360_CALLABLES,
  'functions:tuitionPeriodSweep', 'functions:tuitionMonthEndSnapshot',
].join(',');

export function managerFunctionNames(entrySource) {
  const names = MANAGER_FUNCTIONS.split(',').map(item => item.slice('functions:'.length));
  const exports = new Set(Array.from(entrySource.matchAll(/^exports\.(\w+) = \(0, \w+\.on(?:Call|Schedule)\)\(/gm), m => m[1]));
  if (names.length !== 14 || new Set(names).size !== 14 || names.some(name =>
    !exports.has(name) || /^rental/i.test(name) || ['studentAttentionWeekly', 'studentMonthlyAutoDrafts'].includes(name))) {
    fail('Phạm vi Manager phải có đúng 14 Functions đang dùng và khớp bản dựng.');
  }
  return names;
}
const ALLOWED_TARGETS = new Set([
  'functions',
  MANAGER_FUNCTIONS,
  'functions:financeWrite',
  'functions:trainingWrite',
  'functions:financeWrite,functions:reportsWrite',
  'functions:tuitionPeriodSweep',
  'functions:financeWrite,functions:trainingWrite',
  'functions:rentalEndSlot,functions:rentalReconcileMonth,functions:rentalIntegritySweep',
  STUDENT_360_CALLABLES,
  STUDENT_360_FUNCTIONS,
  `${STUDENT_360_CALLABLES},hosting:staging-admin`,
  `${STUDENT_360_FUNCTIONS},hosting:staging-admin`,
  'firestore:indexes',
  'firestore:rules',
  'hosting:staging-admin',
  'functions,hosting:staging-admin',
  'hosting:production-admin',
]);
const PRODUCTION_APPROVAL = Object.freeze({
  'firestore:indexes': 'CONFIRM-PRODUCTION-FIRESTORE-INDEXES-ltnk-prod-20260728',
  'firestore:rules': 'CONFIRM-PRODUCTION-FIRESTORE-RULES-ltnk-prod-20260728',
  functions: 'CONFIRM-PRODUCTION-FUNCTIONS-ltnk-prod-20260728',
  [MANAGER_FUNCTIONS]: 'CONFIRM-PRODUCTION-MANAGER-14-ltnk-prod-20260728',
  'functions:financeWrite': 'CONFIRM-PRODUCTION-FUNCTIONS-ltnk-prod-20260728',
  'functions:trainingWrite': 'CONFIRM-PRODUCTION-FUNCTIONS-ltnk-prod-20260728',
  'functions:financeWrite,functions:reportsWrite': 'CONFIRM-PRODUCTION-FUNCTIONS-ltnk-prod-20260728',
  'functions:tuitionPeriodSweep': 'CONFIRM-PRODUCTION-FUNCTIONS-ltnk-prod-20260728',
  'functions:financeWrite,functions:trainingWrite': 'CONFIRM-PRODUCTION-FUNCTIONS-ltnk-prod-20260728',
  'functions:rentalEndSlot,functions:rentalReconcileMonth,functions:rentalIntegritySweep': 'CONFIRM-PRODUCTION-FUNCTIONS-ltnk-prod-20260728',
  [STUDENT_360_CALLABLES]: 'CONFIRM-PRODUCTION-FUNCTIONS-ltnk-prod-20260728',
  [STUDENT_360_FUNCTIONS]: 'CONFIRM-PRODUCTION-FUNCTIONS-ltnk-prod-20260728',
  'hosting:production-admin': 'CONFIRM-PRODUCTION-HOSTING-ltnk-prod-20260728',
});
const sha256 = value => createHash('sha256').update(value).digest('hex');

function fail(message) {
  throw new Error(`${message}\nKhông được fallback sang lệnh Firebase CLI thủ công.`);
}

function runNodeScript(script, args = []) {
  const result = spawnSync(process.execPath, [script, ...args], {
    stdio: 'inherit',
    shell: false,
  });
  if (result.error) fail(`Không chạy được ${script}: ${result.error.message}`);
  if (result.status !== 0) fail(`${script} thất bại với exit code ${result.status ?? 'unknown'}.`);
}

function readCommand(command, args) {
  const result = spawnSync(command, args, {
    encoding: 'utf8',
    shell: false,
  });
  if (result.error || result.status !== 0) {
    fail(`Không kiểm tra được source release bằng ${command}.`);
  }
  return String(result.stdout || '').trim();
}

function inspectReleaseSource(environment) {
  const commitSha = readCommand('git', ['rev-parse', 'HEAD']);
  const status = readCommand('git', ['status', '--porcelain', '--untracked-files=normal']);
  return {
    commitSha,
    worktreeClean: !status,
    productionSourceGatePassed: environment !== 'production' || !status,
  };
}

function runReleaseChecks() {
  for (const script of ['lint', 'functions:build', 'test:offline', 'test:audit:health']) {
    const result = spawnSync('npm', ['run', script], {
      stdio: 'inherit',
      shell: process.platform === 'win32',
    });
    if (result.error || result.status !== 0) {
      fail(`npm run ${script} thất bại: ${result.error?.message ?? result.status ?? 'unknown'}.`);
    }
  }
}

function extractAdminBundle(html, source) {
  const match = html.match(/<script[^>]+src=["']([^"']*\/assets\/app-[^"']+\.js)["']/i);
  if (!match) fail(`Không tìm thấy admin app bundle trong ${source}.`);
  return match[1];
}

function assertProjectId(bundle, projectId, source) {
  const exactProjectConfig = `VITE_FIREBASE_PROJECT_ID:"${projectId}"`;
  if (!bundle.includes(exactProjectConfig)) {
    fail(`${source} không chứa project ID bắt buộc ${projectId}.`);
  }
  const forbidden = Object.values(PROJECTS)
    .filter(value => value !== projectId)
    .find(value => bundle.includes(`VITE_FIREBASE_PROJECT_ID:"${value}"`));
  if (forbidden) fail(`${source} chứa project ID sai ${forbidden}.`);
}

function findProjectConfigBundles(artifactDir, projectId) {
  const assetsDir = resolve(artifactDir, 'assets');
  if (!existsSync(assetsDir)) fail(`Thiếu thư mục assets ${assetsDir}.`);
  const configBundles = [];
  for (const name of readdirSync(assetsDir).filter(value => value.endsWith('.js'))) {
    const path = resolve(assetsDir, name);
    const bytes = readFileSync(path);
    const source = bytes.toString('utf8');
    if (!source.includes('VITE_FIREBASE_PROJECT_ID:')) continue;
    assertProjectId(source, projectId, path);
    configBundles.push({
      bundleUrl: `/assets/${name}`,
      bundlePath: path,
      bundleSha256: sha256(bytes),
    });
  }
  if (configBundles.length === 0) {
    fail(`Không tìm thấy Firebase project config trong JS artifact ${artifactDir}.`);
  }
  return configBundles;
}

// Firebase CLI rejects a Hosting target resolving to more than one site.
// Keep the release target and approval intact, expanding only the CLI selector.
export function hostingPlan(target, rc, firebase) {
  const release = HOSTING_RELEASES[target];
  const projectId = PROJECTS[release.environment];
  const name = target.slice('hosting:'.length);
  const sites = rc.targets?.[projectId]?.hosting?.[name];
  if (!Array.isArray(sites) || sites.length !== release.sites.length ||
      !release.sites.every(site => sites.includes(site))) {
    fail(`Sai danh sách site của ${projectId}/${name}. Cần ${release.sites.join(', ')}.`);
  }
  const multi = sites.length > 1;
  const urls = [];
  for (const site of release.sites) {
    const matches = firebase.hosting.filter(c => multi ? c.site === site : c.target === name);
    const config = matches[0];
    if (matches.length !== 1 || config.public !== release.artifactDir || (multi ? config.target : config.site)) {
      fail(`Cấu hình Hosting không khớp artifact cho ${site}.`);
    }
    const routes = site === 'loptoannk' ? ['/', '/app', '/app/**'] : ['/app', '/app/**'];
    for (const [index, route] of routes.entries()) {
      const rewrite = config.rewrites?.[index];
      if (rewrite?.source !== route || rewrite.destination !== '/' + release.htmlFile) {
        fail(`Thiếu rewrite Admin cho ${site}${route}.`);
      }
      if (route === '/app/**') continue;
      const source = route === '/' ? '/' : '/app{,/**}';
      const headers = config.headers?.find(rule => rule.source === source)?.headers;
      if (!headers?.some(h => h.key.toLowerCase() === 'cache-control' && /\bno-store\b/i.test(h.value))) {
        fail(`Thiếu Cache-Control no-store cho ${site}${route}.`);
      }
      urls.push(`https://${site}.web.app${route}`);
    }
  }
  return { urls, cliTarget: multi ? release.sites.map(site => 'hosting:' + site).join(',') : target };
}

function inspectHostingArtifact(target, projectId) {
  const release = HOSTING_RELEASES[target];
  if (!release) fail(`Không có hosting release contract cho target ${target}.`);
  if (projectId !== PROJECTS[release.environment]) {
    fail(`Hosting target ${target} không khớp project bất biến của ${release.environment}.`);
  }

  const plan = hostingPlan(target,
    JSON.parse(readFileSync('.firebaserc', 'utf8')),
    JSON.parse(readFileSync('firebase.json', 'utf8')));
  if (plan.urls.some(url => new URL(url).pathname === '/') && existsSync(resolve(release.artifactDir, 'index.html'))) {
    fail('Có index.html che rewrite Admin tại đường dẫn gốc.');
  }
  const htmlPath = resolve(release.artifactDir, release.htmlFile);
  if (!existsSync(htmlPath)) fail(`Thiếu artifact ${htmlPath}. Hãy build ${release.environment} trước.`);
  const html = readFileSync(htmlPath, 'utf8');
  const bundleUrl = extractAdminBundle(html, htmlPath);
  const bundlePath = resolve(release.artifactDir, bundleUrl.replace(/^\/+/, ''));
  if (!existsSync(bundlePath)) fail(`Thiếu bundle ${bundlePath}.`);
  const bundle = readFileSync(bundlePath);
  const configBundles = findProjectConfigBundles(release.artifactDir, projectId);

  return {
    ...release,
    ...plan,
    htmlPath,
    bundleUrl,
    bundlePath,
    bundleSha256: sha256(bundle),
    configBundles,
  };
}

function inspectFunctionsArtifact(projectId) {
  if (projectId !== PROJECTS.production && projectId !== PROJECTS.staging && projectId !== PROJECTS.dev) {
    fail(`Functions artifact không khớp project bất biến ${projectId}.`);
  }
  const libPath = resolve('functions/lib');
  const entryPath = resolve(libPath, 'index.js');
  if (!existsSync(entryPath)) fail(`Thiếu Functions artifact ${entryPath}. Hãy build Functions trước.`);
  const files = [];
  const visit = directory => {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const path = resolve(directory, entry.name);
      if (entry.isDirectory()) visit(path);
      else if (entry.isFile()) files.push(path);
    }
  };
  visit(libPath);
  files.sort((left, right) => left.localeCompare(right));
  const artifactHash = createHash('sha256');
  for (const path of files) {
    artifactHash.update(relative(libPath, path).replaceAll('\\', '/'));
    artifactHash.update('\0');
    artifactHash.update(readFileSync(path));
    artifactHash.update('\0');
  }
  return {
    environment: Object.entries(PROJECTS).find(([, id]) => id === projectId)?.[0] || '',
    entryPath,
    fileCount: files.length,
    bundleSha256: artifactHash.digest('hex'),
  };
}

function inspectFirestoreRulesArtifact(projectId) {
  if (!Object.values(PROJECTS).includes(projectId)) {
    fail(`Firestore Rules safe deploy chỉ cho phép dev/staging, không khớp project ${projectId}.`);
  }
  const entryPath = resolve('firestore.rules');
  if (!existsSync(entryPath)) fail(`Thiếu Firestore Rules artifact ${entryPath}.`);
  const bytes = readFileSync(entryPath);
  if (!bytes.toString('utf8').includes("rules_version = '2'")) {
    fail(`${entryPath} không phải Firestore Rules version 2 hợp lệ.`);
  }
  return {
    environment: Object.entries(PROJECTS).find(([, id]) => id === projectId)?.[0] || '',
    entryPath,
    bundleSha256: sha256(bytes),
  };
}

function inspectFirestoreIndexesArtifact(projectId) {
  if (!Object.values(PROJECTS).includes(projectId)) {
    fail(`Firestore Indexes safe deploy chỉ cho phép dev/staging, không khớp project ${projectId}.`);
  }
  const entryPath = resolve('firestore.indexes.json');
  if (!existsSync(entryPath)) fail(`Thiếu Firestore Indexes artifact ${entryPath}.`);
  const bytes = readFileSync(entryPath);
  let manifest;
  try {
    manifest = JSON.parse(bytes.toString('utf8'));
  } catch {
    fail(`${entryPath} không phải JSON hợp lệ.`);
  }
  const overrides = Array.isArray(manifest?.fieldOverrides) ? manifest.fieldOverrides : [];
  const attendanceStudentIndex = overrides.some(item => (
    item?.collectionGroup === 'attendance'
    && item?.fieldPath === 'studentId'
    && Array.isArray(item.indexes)
    && item.indexes.some(index => index?.order === 'ASCENDING' && index?.queryScope === 'COLLECTION_GROUP')
  ));
  if (!attendanceStudentIndex) {
    fail(`${entryPath} thiếu COLLECTION_GROUP ASC index bắt buộc cho attendance.studentId.`);
  }
  return {
    environment: Object.entries(PROJECTS).find(([, id]) => id === projectId)?.[0] || '',
    entryPath,
    bundleSha256: sha256(bytes),
  };
}

async function fetchBytes(url, request) {
  const response = await request(url, {
    redirect: 'error',
    cache: 'no-store',
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) fail(`HTTP ${response.status} khi xác minh ${url}.`);
  return {
    bytes: Buffer.from(await response.arrayBuffer()),
    cacheControl: response.headers.get('cache-control') || '',
  };
}

async function verifyHostingUrl(artifact, projectId, url, request, attempts) {
  let lastError;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      const htmlResponse = await fetchBytes(`${url}?verify=${Date.now()}`, request);
      const deployedHtml = htmlResponse.bytes.toString('utf8');
      const deployedBundleUrl = extractAdminBundle(deployedHtml, url);
      if (deployedBundleUrl !== artifact.bundleUrl) {
        fail(`Bundle URL sau deploy không khớp: local=${artifact.bundleUrl}, remote=${deployedBundleUrl}.`);
      }
      const deployedBundle = await fetchBytes(new URL(deployedBundleUrl, url).toString(), request);
      const deployedHash = sha256(deployedBundle.bytes);
      if (deployedHash !== artifact.bundleSha256) {
        fail(`SHA-256 bundle sau deploy không khớp: local=${artifact.bundleSha256}, remote=${deployedHash}.`);
      }
      const verifiedConfigBundles = [];
      for (const configBundle of artifact.configBundles) {
        const remoteConfig = await fetchBytes(new URL(configBundle.bundleUrl, url).toString(), request);
        const remoteConfigHash = sha256(remoteConfig.bytes);
        if (remoteConfigHash !== configBundle.bundleSha256) {
          fail(`SHA-256 config bundle không khớp: local=${configBundle.bundleSha256}, remote=${remoteConfigHash}.`);
        }
        assertProjectId(remoteConfig.bytes.toString('utf8'), projectId, configBundle.bundleUrl);
        verifiedConfigBundles.push({
          bundleUrl: configBundle.bundleUrl,
          bundleSha256: remoteConfigHash,
        });
      }
      if (!/\bno-store\b/i.test(htmlResponse.cacheControl)) {
        fail(`HTML ${artifact.environment} thiếu Cache-Control no-store: ${htmlResponse.cacheControl || '(trống)'}.`);
      }
      return {
        url,
        bundleUrl: deployedBundleUrl,
        bundleSha256: deployedHash,
        configBundles: verifiedConfigBundles,
        projectId,
        cacheControl: htmlResponse.cacheControl,
        verifiedAt: new Date().toISOString(),
      };
    } catch (error) {
      lastError = error;
      if (attempt < attempts) await new Promise(resolveDelay => setTimeout(resolveDelay, 1_000));
    }
  }
  throw new Error(`${url} · ${lastError.message}`, { cause: lastError });
}

export async function verifyHostingRelease(artifact, projectId, { request = fetch, attempts = 5 } = {}) {
  const results = await Promise.allSettled(artifact.urls.map(url =>
    verifyHostingUrl(artifact, projectId, url, request, attempts)));
  const failures = results.filter(result => result.status === 'rejected');
  if (failures.length) fail(failures.map(result => result.reason.message).join('\n'));
  const verified = results.map(result => result.value);
  // Retain the original URL and hash fields for existing v3 consumers.
  return { ...verified[0], verifiedUrls: verified };
}

function parseFlags(flags) {
  const verifyOnly = flags.includes('--verify-only');
  const preflightOnly = flags.includes('--preflight-only');
  if (verifyOnly && preflightOnly) fail('Chỉ được chọn một mode --preflight-only hoặc --verify-only.');
  const approvalIndex = flags.indexOf('--approval');
  const approval = approvalIndex >= 0 ? flags[approvalIndex + 1] : null;
  const consumed = new Set([
    ...(verifyOnly ? ['--verify-only'] : []),
    ...(preflightOnly ? ['--preflight-only'] : []),
    ...(approvalIndex >= 0 ? ['--approval', approval] : []),
  ]);
  const unknown = flags.filter(flag => !consumed.has(flag));
  if (approvalIndex >= 0 && !approval) fail('--approval thiếu giá trị.');
  if (unknown.length) fail(`Tham số không được phép: ${unknown.join(' ')}`);
  return { verifyOnly, preflightOnly, approval };
}

async function main() {
  const [environment, target = 'functions', ...rawFlags] = process.argv.slice(2);
  const { verifyOnly, preflightOnly, approval } = parseFlags(rawFlags);
  if (!Object.hasOwn(PROJECTS, environment)) fail('Chỉ được dùng environment dev, staging hoặc production.');
  const projectId = PROJECTS[environment];
  if (!ALLOWED_TARGETS.has(target)) fail(`Target deploy không được phép: ${target}`);

  const hostingTarget = Object.keys(HOSTING_RELEASES).find(name => target.includes(name)) || null;
  if (hostingTarget && HOSTING_RELEASES[hostingTarget].environment !== environment) {
    fail(`${hostingTarget} chỉ được dùng với environment ${HOSTING_RELEASES[hostingTarget].environment}.`);
  }
  if (environment === 'production' && !Object.hasOwn(PRODUCTION_APPROVAL, target)) {
    fail('Production chỉ cho phép Functions hoặc Hosting admin qua target tách biệt.');
  }
  const requiredApproval = environment === 'production' ? PRODUCTION_APPROVAL[target] : null;
  if (environment === 'production' && !verifyOnly && !preflightOnly && approval !== requiredApproval) {
    fail(`Production deploy cần --approval ${requiredApproval}.`);
  }
  if (environment !== 'production' && approval) {
    fail('--approval chỉ áp dụng cho production.');
  }

  runNodeScript('scripts/firebase-ready/validate-environments.mjs');
  const releaseSource = inspectReleaseSource(environment);
  if (!verifyOnly && releaseSource.worktreeClean) {
    runReleaseChecks();
    runNodeScript('scripts/firebase-ready/validate-environments.mjs');
  } else if (!verifyOnly && !preflightOnly) {
    fail('Chỉ được deploy từ worktree sạch và commit có thể truy vết.');
  }
  const artifact = hostingTarget
    ? inspectHostingArtifact(hostingTarget, projectId)
      : target === 'functions' || target.startsWith('functions:')
      ? inspectFunctionsArtifact(projectId)
      : target === 'firestore:indexes'
        ? inspectFirestoreIndexesArtifact(projectId)
      : target === 'firestore:rules'
        ? inspectFirestoreRulesArtifact(projectId)
        : null;
  const selectedFunctions = target === MANAGER_FUNCTIONS
    ? managerFunctionNames(readFileSync(artifact.entryPath, 'utf8')) : undefined;
  if (verifyOnly && !hostingTarget) {
    fail('--verify-only chỉ áp dụng cho hosting target.');
  }
  if ((verifyOnly || preflightOnly) && !artifact) {
    fail(`Không có artifact để chạy ${verifyOnly ? '--verify-only' : '--preflight-only'}.`);
  }

  if (!verifyOnly && releaseSource.worktreeClean) {
    const current = inspectReleaseSource(environment);
    if (!current.worktreeClean || current.commitSha !== releaseSource.commitSha) {
      fail('Source đã thay đổi trong khi kiểm tra deploy.');
    }
  }
  const cliTarget = hostingTarget ? target.replace(hostingTarget, artifact.cliTarget) : target;
  if (!verifyOnly && !preflightOnly) {
    const firebaseCli = resolve('node_modules/firebase-tools/lib/bin/firebase.js');
    if (!existsSync(firebaseCli)) fail(`Thiếu Firebase CLI Node entrypoint ${firebaseCli}.`);
    runNodeScript(firebaseCli, [
      'deploy',
      '--project',
      projectId,
      '--only',
      cliTarget,
      '--non-interactive',
    ]);
  }

  const verification = hostingTarget && artifact && !preflightOnly
    ? await verifyHostingRelease(artifact, projectId)
    : null;
  console.log(JSON.stringify({
    contractVersion: 'firebase-deploy-safe-v3',
    mode: preflightOnly ? 'preflight-only' : verifyOnly ? 'verify-only' : 'deploy',
    environment,
    projectId,
    target,
    selectedFunctions,
    releaseSource,
    artifact: artifact ? {
      ...(hostingTarget ? { urls: artifact.urls, cliTarget, bundleUrl: artifact.bundleUrl } : { entryPath: artifact.entryPath }),
      bundleSha256: artifact.bundleSha256,
      configBundles: hostingTarget ? artifact.configBundles.map(item => ({
        bundleUrl: item.bundleUrl,
        bundleSha256: item.bundleSha256,
      })) : [],
    } : null,
    verification,
    deploymentAllowed: releaseSource.worktreeClean,
    manualFallbackAllowed: false,
  }, null, 2));
  if (preflightOnly && !releaseSource.worktreeClean) process.exitCode = 3;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(error => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  });
}
