import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';

const EXPECTED_USERS = [
  { email: 'ducnhandhsp@gmail.com', role: 'owner' },
  { email: 'kiensp98@gmail.com', role: 'admin' },
];

const args = new Set(process.argv.slice(2));
const projectArgIndex = process.argv.indexOf('--project');
const projectId = projectArgIndex >= 0 ? process.argv[projectArgIndex + 1] : '';
const apply = args.has('--apply');
const root = resolve(import.meta.dirname, '..');
const aliases = JSON.parse(readFileSync(join(root, '.firebaserc'), 'utf8')).projects ?? {};
const allowedProjects = new Map([
  [aliases.dev, 'dev'],
  [aliases.staging, 'staging'],
  [aliases.production, 'production'],
].filter(([project]) => Boolean(project)));

if (process.versions.node.split('.')[0] !== '22') {
  throw new Error(`Cần Node.js 22, hiện tại là ${process.version}.`);
}
if (!projectId || !allowedProjects.has(projectId)) {
  throw new Error('Chỉ chấp nhận --project trỏ tới alias dev hoặc staging trong .firebaserc.');
}

const environment = allowedProjects.get(projectId);
const batchId = `auth-bootstrap-${environment}-${new Date().toISOString().replace(/[:.]/g, '-')}-${randomUUID().slice(0, 8)}`;
const exportPath = join(tmpdir(), `${batchId}.json`);
const firebaseCli = join(root, 'node_modules', 'firebase-tools', 'lib', 'bin', 'firebase.js');
const cloudSdkRoot = process.env.CLOUDSDK_ROOT_DIR || (process.platform === 'win32'
  ? join(process.env.LOCALAPPDATA ?? '', 'Google', 'Cloud SDK', 'google-cloud-sdk')
  : '');
const gcloudPython = process.env.CLOUDSDK_PYTHON || (cloudSdkRoot
  ? join(cloudSdkRoot, 'platform', 'bundledpython', process.platform === 'win32' ? 'python.exe' : 'python')
  : 'python3');
const gcloudScript = process.env.GCLOUD_SCRIPT || (cloudSdkRoot ? join(cloudSdkRoot, 'lib', 'gcloud.py') : 'gcloud.py');

function run(command, commandArgs, options = {}) {
  const result = spawnSync(command, commandArgs, {
    cwd: root,
    encoding: 'utf8',
    shell: false,
    ...options,
  });
  if (result.status !== 0) {
    throw new Error(result.stderr?.trim() || result.stdout?.trim() || `Lệnh thất bại: ${command}`);
  }
  return result.stdout.trim();
}

function firestoreValue(value) {
  if (typeof value === 'string') return { stringValue: value };
  if (Array.isArray(value)) return { arrayValue: { values: value.map(firestoreValue) } };
  throw new Error('Kiểu dữ liệu Firestore bootstrap không được hỗ trợ.');
}

function documentWrite(path, fields) {
  return {
    update: {
      name: `projects/${projectId}/databases/(default)/documents/${path}`,
      fields: Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, firestoreValue(value)])),
    },
  };
}

async function requestJson(url, accessToken, init = {}) {
  const response = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'x-goog-user-project': projectId,
      'Content-Type': 'application/json',
      ...(init.headers ?? {}),
    },
  });
  const body = await response.text();
  if (!response.ok) throw new Error(`HTTP ${response.status}: ${body}`);
  return body ? JSON.parse(body) : {};
}

try {
  run(process.execPath, [firebaseCli, 'auth:export', exportPath, '--project', projectId, '--format=json']);
  const authExport = JSON.parse(readFileSync(exportPath, 'utf8'));
  const users = Array.isArray(authExport.users) ? authExport.users : [];
  const mapping = EXPECTED_USERS.map(expected => {
    const found = users.find(user => String(user.email ?? '').toLowerCase() === expected.email);
    if (!found) throw new Error(`Chưa có Auth user cho ${expected.email} trong ${projectId}.`);
    const providers = Array.isArray(found.providerUserInfo) ? found.providerUserInfo : [];
    if (!providers.some(provider => provider.providerId === 'google.com')) {
      throw new Error(`${expected.email} chưa đăng nhập bằng Google trong ${projectId}.`);
    }
    if (!found.localId) throw new Error(`Thiếu UID cho ${expected.email}.`);
    return { ...expected, uid: found.localId };
  });

  console.table(mapping.map(({ email, role, uid }) => ({ email, role, uid })));
  console.log(`Project: ${projectId} (${environment})`);
  console.log(`Batch: ${batchId}`);

  if (!apply) {
    console.log('DRY-RUN: không có Auth claim hoặc Firestore document nào được ghi.');
    process.exitCode = 0;
  } else {
    if (!existsSync(gcloudPython) || !existsSync(gcloudScript)) {
      throw new Error('Không tìm thấy Google Cloud SDK Python launcher. Đặt CLOUDSDK_PYTHON và GCLOUD_SCRIPT nếu cần.');
    }
    const accessToken = run(gcloudPython, [gcloudScript, 'auth', 'print-access-token']);
    const now = new Date().toISOString();

    for (const user of mapping) {
      await requestJson('https://identitytoolkit.googleapis.com/v1/accounts:update', accessToken, {
        method: 'POST',
        body: JSON.stringify({
          localId: user.uid,
          targetProjectId: projectId,
          customAttributes: JSON.stringify({ role: user.role, appAccess: true }),
        }),
      });
    }

    const writes = mapping.map(user => documentWrite(`users/${user.uid}`, {
      email: user.email,
      role: user.role,
      status: 'active',
      environment,
      bootstrapBatchId: batchId,
      updatedAt: now,
    }));
    writes.push(documentWrite(`auditLogs/${batchId}`, {
      eventType: 'bootstrap.user_allowlist',
      environment,
      projectId,
      actorEmail: 'ducnhandhsp@gmail.com',
      targetEmails: mapping.map(user => user.email),
      targetUids: mapping.map(user => user.uid),
      batchId,
      occurredAt: now,
    }));

    const commitUrl = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents:commit`;
    const commit = await requestJson(commitUrl, accessToken, {
      method: 'POST',
      body: JSON.stringify({ writes }),
    });
    if (!Array.isArray(commit.writeResults) || commit.writeResults.length !== writes.length) {
      throw new Error('Firestore commit không trả đủ writeResults. Claims đã được đặt nhưng Rules vẫn khóa nếu thiếu user document; có thể chạy lại cùng lệnh.');
    }
    console.log(`APPLIED: ${mapping.length} users + 1 audit log trong atomic Firestore commit.`);
    console.log('Hai người dùng cần đăng xuất/đăng nhập lại để nhận custom claims mới.');
  }
} finally {
  rmSync(exportPath, { force: true });
}
