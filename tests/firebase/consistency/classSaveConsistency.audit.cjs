const assert = require('node:assert/strict');
const { readFileSync, mkdirSync, writeFileSync } = require('node:fs');
const { resolve } = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

// Execute useDomains with deterministic hook state; effects/DOM/network are excluded.
function harness(fail = false, overrides = {}) {
  let cursor = 0;
  const slots = [], calls = [], notifications = [];
  const react = {
    useState(initial) {
      const index = cursor++;
      if (!(index in slots)) slots[index] = typeof initial === 'function' ? initial() : initial;
      return [slots[index], value => { slots[index] = typeof value === 'function' ? value(slots[index]) : value; }];
    },
    useRef(initial) { const index = cursor++; return slots[index] ||= { current: initial }; },
    useMemo: fn => fn(), useCallback: fn => fn, useEffect: () => {},
  };
  const helpers = new Proxy({ normalizeClassCode: row => String(row?.MaLop || row?.['Mã Lớp'] || ''), buildSchoolYearMonths: () => [] }, { get: (target, key) => target[key] || (value => value) });
  const measures = new Proxy({ getActiveStudents: () => [], buildPaidMap: () => new Map(), isPaidFn: () => () => false }, { get: (target, key) => target[key] || (() => 0) });
  const source = ts.transpileModule(readFileSync('src/useDomains.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, esModuleInterop: true } }).outputText;
  const exports = {};
  vm.runInNewContext(source, { exports, require: name => {
    if (name === 'react') return react;
    if (name === 'react-hot-toast') return { __esModule: true, default: Object.assign(() => {}, { success: value => notifications.push(['success', value]), error: value => notifications.push(['error', value]) }) };
    if (name === './helpers') return helpers;
    if (name === './measures') return measures;
    if (name === './rules') return { RULES: { pagination: { students: 25, diary: 25, finance: 25 }, network: {} } };
    if (name.includes('standaloneAuthority')) return { requireAuthorityAdapter: (_authority, write) => write };
    throw new Error(`Unexpected dependency ${name}`);
  } });
  const cfg = { dataAuthority: 'firebase', writesLocked: false, firebaseWrite: async body => { calls.push(JSON.parse(JSON.stringify(body))); if (fail) throw new Error('fixture conflict'); return { id: 'QA10', version: 5 }; },
    scriptUrl: '', adminToken: '', schoolYear: '2026-2027', students: [], payments: [], expenses: [], tlogs: [], uClasses: [], teachers: [{ id: 'GV0001', name: 'Lê Đức Nhân' }, { id: 'GV0002', name: 'Nguyễn Thị Kiên' }], materials: [],
    loadData: async () => {}, silentRef: { current: false }, lastLoadTimeRef: { current: 0 }, isSavingRef: { current: false } };
  for (const field of ['Students', 'Payments', 'Expenses', 'Tlogs', 'UClasses', 'Teachers', 'Materials', 'LeaveRequests']) cfg[`set${field}`] = () => {};
  Object.assign(cfg, overrides);
  return { calls, notifications, render: () => { cursor = 0; return exports.useDomains(cfg); } };
}
async function run() {
  const fixture = { MaLop: 'QA10', 'Mã Lớp': 'QA10', TenLop: 'QA10', GiaoVien: 'Nguyễn Thị Kiên', teacherId: 'GV0002', MaGV: 'GV0002', defaultTuition: 600000, version: 4, schoolYear: '2026-2027', startDate: '2026-07-01', endDate: '2026-09-30', note: 'Keep', status: 'inactive', Buoi1: 'T2 17h30', schedule: [{ ruleId: 'original-rule', weekday: 1, startTime: '17:30', endTime: '19:00' }] };
  const h = harness(); h.render().setEditClass(fixture);
  await h.render().handleSaveClass({ ...fixture, 'Giáo viên': 'Lê Đức Nhân', GiaoVien: 'Lê Đức Nhân', defaultTuition: 0 });
  const actual = h.calls[0], results = [];
  const check = (caseId, name, fn) => { try { fn(); results.push({ caseId, name, status: 'PASS' }); } catch (error) { results.push({ caseId, name, status: 'FAIL', error: error.message }); } };
  check('C01', 'selected class teacher overrides stale ID', () => assert.equal(actual.MaGV, 'GV0001'));
  check('C04', 'class update sends read version', () => assert.equal(actual.expectedVersion, 4));
  check('C02', 'zero tuition is preserved by hook', () => assert.equal(actual.HocPhiMacDinh, 0));
  for (const field of ['schoolYear', 'startDate', 'endDate', 'note', 'status']) check('C02', `hidden class field retained: ${field}`, () => assert.equal(actual[field], fixture[field]));
  check('C02', 'unchanged schedule retains rule ID and end time', () => assert.deepEqual(actual.schedule, fixture.schedule));
  const bridge = require('./bridgeConsistency.audit.cjs').bridgeHarness();
  await bridge.exports.createAdminWriteBridge({})(actual);
  const command = bridge.calls.at(-1).input.command;
  check('C02', 'hook through real bridge retains all hidden fields and schedule', () => {
    for (const field of ['schoolYear', 'startDate', 'endDate', 'note', 'status']) assert.equal(command.payload[field], fixture[field]);
    assert.deepEqual(command.payload.schedule, fixture.schedule);
    assert.equal(command.payload.defaultTuition, 0);
  });
  const errors = harness(true); errors.render().setEditClass(fixture);
  let rejected = false;
  try { await errors.render().handleSaveClass(fixture); } catch { rejected = true; }
  check('C10', 'class save failure rejects to caller so then cannot close form', () => assert.equal(rejected, true));
  check('C10', 'failure does not issue success notification', () => assert.equal(errors.notifications.some(([type]) => type === 'success'), false));
  const report = { testRunId: 'consistency-2026-10-03', layer: 'actual useDomains hook logic; deterministic hook shim, no DOM or network', checkedAt: new Date().toISOString(), actualPayload: actual, results, pass: results.filter(x => x.status === 'PASS').length, fail: results.filter(x => x.status === 'FAIL').length };
  const path = resolve('output/consistency/consistency-2026-10-03/class-hook-audit.json'); mkdirSync(resolve(path, '..'), { recursive: true }); writeFileSync(path, JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2)); if (report.fail) process.exitCode = 2;
}
module.exports = {harness};
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
