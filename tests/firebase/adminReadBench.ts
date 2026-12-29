// Browser-only benchmark. No network calls, real accounts or Firebase credentials.
import { fixture, sample } from './adminReadFixture';
import { AdminReadSession } from '../../src/data/adapters/firebase/adminReadSession';

async function main() {
  const output = [];
  for (const scale of [1, 3, 5]) {
    const data = fixture(scale);
    let raw = '';
    const options = { cacheKey: 'benchmark', storage: {
      getItem: () => raw, setItem: (_key: string, value: string) => { raw = value; }, removeItem: () => { raw = ''; },
    } };
    await sample(data, new AdminReadSession(options), false, '', 'boot', '', true);
    if (!raw) throw Error('empty cache');
    for (const mode of ['baseline', 'full', 'scoped', 'scopedPersisted']) {
      const scoped = mode.startsWith('scoped');
      const cold: number[] = [], warm: number[] = [], detail: number[] = [];
      for (let i = 0; i <= 30; i++) {
        const start = performance.now();
        const session = new AdminReadSession(mode === 'scopedPersisted' ? options : undefined);
        const read = await sample(data, session, scoped, scoped ? '2026-12' : '', 'boot', '', mode !== 'baseline');
        const payload = JSON.stringify(read.result);
        const loaded = performance.now();
        const cached = JSON.parse(payload);
        const ready = performance.now();
        const full = scoped ? (await sample(data, session, true, '', 'screen')).result : cached;
        if (!full.logs.at(-1).attendanceList.length) throw Error('missing history');
        if (i) {
          cold.push(loaded - start);
          warm.push(ready - loaded);
          detail.push(performance.now() - ready);
        }
        session.reset();
      }
      const stats = (values: number[]) => {
        values.sort((a, b) => a - b);
        return [values[14], values[28]].map(v => +v.toFixed(2));
      };
      output.push({ width: innerWidth, scale, mode, cold: stats(cold), warm: stats(warm), detail: stats(detail) });
    }
  }
  document.body.textContent = JSON.stringify(output);
}
void main().catch(err => { document.body.textContent = String(err); });
