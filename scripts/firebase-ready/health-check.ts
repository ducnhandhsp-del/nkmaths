import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import periodState from '../../functions/src/finance/tuitionPeriodState';
import { checks, readHealthData, rentalFields, type Emit, type Group, type HealthReader, type Issue } from './health-data';
import { auditCore, normalizeData } from './health-core';
import { auditFinance } from './health-finance';

const help = [
  'npm run audit:health -- --emulator [--project demo-nk-local] [--include-rental] [--out report.json]',
  'npm run audit:health -- --project <ID|dev|staging|production> [--include-rental] [--out report.json]',
  'Firestore chỉ đọc. Dự án thật dùng Application Default Credentials, nên dùng quyền Viewer.',
  'Emulator dùng FIRESTORE_EMULATOR_HOST hoặc 127.0.0.1:8080. Mặc định bỏ qua thuê phòng.',
  'Thêm --include-rental để kiểm tra cả lịch, công nợ, tổng tháng và SĐT thuê phòng.',
  'Mã thoát 0 OK, 1 WARNING, 2 CRITICAL, 3 lỗi chạy hoặc không đọc đủ dữ liệu.',
].join('\n');

export function parseOptions(args: string[], env = process.env) {
  const { values } = parseArgs({ args, options: {
    emulator: { type: 'boolean', default: false }, project: { type: 'string' },
    'include-rental': { type: 'boolean', default: false },
    out: { type: 'string' }, help: { type: 'boolean', short: 'h' },
  } });
  if (values.help) return;
  const { emulator, out } = values;
  if (out != null && !/\.json$/i.test(out)) throw new Error('--out cần đường dẫn tệp .json');
  const aliases = JSON.parse(readFileSync(new URL('../../.firebaserc', import.meta.url), 'utf8')).projects;
  const key = values.project ?? (emulator ? aliases.default : env.GOOGLE_CLOUD_PROJECT || env.GCLOUD_PROJECT);
  if (!key) throw new Error('Cần chỉ rõ --project hoặc --emulator.\n' + help);
  const projectId: string = Object.hasOwn(aliases, key) ? aliases[key] : key;
  if (!/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(projectId)) throw new Error('Project ID không hợp lệ.');
  let host: string | undefined;
  if (emulator) {
    host = env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080';
    if (!projectId.startsWith('demo-') || !/^(127\.0\.0\.1|localhost|\[::1\]):[1-9]\d{0,4}$/.test(host)
      || Number(host.split(':').at(-1)) > 65535) throw new Error('Emulator chỉ dùng project demo-* và địa chỉ loopback.');
  } else if (env.FIRESTORE_EMULATOR_HOST || projectId.startsWith('demo-')) {
    throw new Error('Phát hiện cấu hình Emulator. Hãy dùng --emulator hoặc kiểm tra lại môi trường.');
  }
  return { projectId, emulator, host, out, includeRental: values['include-rental'] };
}

export async function runHealthCheck(db: HealthReader, today = periodState.tuitionDay(), { includeRental = false } = {}) {
  const issues: Issue[] = [];
  const emit: Emit = (group, code, path, details, severity = 'CRITICAL') =>
    issues.push({ group, severity, code, path, ...details });
  const data = normalizeData(await readHealthData(db, includeRental), emit);
  const counts = Object.fromEntries(Object.entries(data)
    .filter(([name]) => includeRental || !Object.hasOwn(rentalFields, name))
    .map(([name, rows]) => [name, rows.length]));
  if (!Object.values(counts).some(Boolean)) emit('CORE', 'EMPTY_DATABASE', '/', {}, 'WARNING');
  auditCore(data, today, emit);
  const monthlyDebt = auditFinance(data, today, emit);
  if (includeRental) {
    const { auditRental } = await import('./health-rental');
    auditRental(data, today, emit);
  }
  function summarize(items: Issue[]) {
    const critical = items.filter(item => item.severity === 'CRITICAL').length;
    const warnings = items.length - critical;
    return { status: critical ? 'CRITICAL' : warnings ? 'WARNING' : 'OK', critical, warnings };
  }
  const activeGroups = (Object.keys(checks) as Group[]).filter(group => includeRental || !group.startsWith('A10-'));
  const groups = activeGroups.map(group => ({
    group, label: checks[group], ...summarize(issues.filter(item => item.group === group)),
  }));
  return { readOnly: true, includeRental, today, ...summarize(issues), counts, groups, monthlyDebt, issues };
}

export function outputReport(report: Awaited<ReturnType<typeof runHealthCheck>>,
  options: NonNullable<ReturnType<typeof parseOptions>>, log = console.log) {
  const { projectId, emulator, out } = options;
  const result = { projectId, emulator, ...report };
  log('[' + result.status + '] Firestore READ-ONLY | ' + projectId + (emulator ? ' (Emulator)' : '') + ' | ' + result.today + ' VN');
  log(Object.values(result.counts).reduce((sum, n) => sum + n, 0) + ' tài liệu | WARNING ' + result.warnings + ' | CRITICAL ' + result.critical);
  for (const g of result.groups) {
    log('[' + g.status + '] ' + g.group + ' ' + g.label + ' | WARNING ' + g.warnings + ' | CRITICAL ' + g.critical);
  }
  for (const { severity, group, code, path, ...details } of result.issues) {
    log('[' + severity + '] ' + group + ' ' + code + ' ' + path + ' ' + JSON.stringify(details));
  }
  if (out) {
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, JSON.stringify(result, null, 2) + '\n', 'utf8');
    log('JSON ' + out);
  }
  return result.critical ? 2 : result.warnings ? 1 : 0;
}

async function main() {
  const options = parseOptions(process.argv.slice(2));
  if (!options) return console.log(help);
  const { projectId, host } = options;
  if (host) process.env.FIRESTORE_EMULATOR_HOST = host;
  const require = createRequire(new URL('../../functions/package.json', import.meta.url));
  const { initializeApp, deleteApp, applicationDefault } = require('firebase-admin/app');
  const { getFirestore } = require('firebase-admin/firestore');
  const app = initializeApp(host ? { projectId } : { projectId, credential: applicationDefault() }, 'health-check');
  try {
    const report = await runHealthCheck(getFirestore(app), undefined, options);
    process.exitCode = outputReport(report, options);
  } finally {
    await deleteApp(app); // Close local SDK resources only.
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(error => {
    console.error('[CRITICAL] Không hoàn tất kiểm tra.', error instanceof Error ? error.message : String(error));
    process.exitCode = 3;
  });
}
