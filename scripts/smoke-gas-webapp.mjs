const url = process.argv[2] || process.env.GAS_WEB_APP_URL_PROD;
const adminToken = process.env.GAS_SMOKE_ADMIN_TOKEN || process.env.GAS_ADMIN_TOKEN;

if (!url) {
  throw new Error('Usage: node scripts/smoke-gas-webapp.mjs <GAS_WEB_APP_URL>');
}

if (!/^https:\/\/script\.google\.com\/macros\/s\/.+\/exec$/.test(url)) {
  throw new Error('GAS Web App URL must look like https://script.google.com/macros/s/.../exec');
}

if (!adminToken) {
  throw new Error('Missing GAS_SMOKE_ADMIN_TOKEN (or GAS_ADMIN_TOKEN). Smoke tests require the same admin token as getData.');
}

async function post(action, payload = {}) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 30_000);
  const startedAt = Date.now();
  try {
    const res = await fetch(url, {
      method: 'POST',
      redirect: 'follow',
      signal: controller.signal,
      headers: { 'Content-Type': 'text/plain' },
      body: JSON.stringify({ ...payload, action, adminToken }),
    });
    if (!res.ok) throw new Error(`${action}: HTTP ${res.status}`);
    let data;
    try {
      data = await res.json();
    } catch (err) {
      throw new Error(`${action}: response is not JSON: ${err.message}`);
    }
    if (data?.ok !== true) throw new Error(`${action}: ${data?.error || 'unknown error'}`);
    return { data, durationMs: Date.now() - startedAt };
  } catch (err) {
    if (err?.name === 'AbortError') throw new Error(`${action}: timed out after 30s`);
    throw err;
  } finally {
    clearTimeout(timeout);
  }
}

try {
  const main = await post('getData');
  const data = main.data;

  for (const key of ['hs', 'uCls', 'py', 'ex', 'logs', 'tv', 'summary']) {
    if (!(key in data)) {
      throw new Error(`GAS response is missing key: ${key}`);
    }
  }

  const count = (value) => Array.isArray(value) ? value.length : 0;
  console.log([
    'GAS main smoke ok:',
    `duration=${main.durationMs}ms`,
    `hs=${count(data.hs)}`,
    `classes=${count(data.uCls)}`,
    `payments=${count(data.py)}`,
    `expenses=${count(data.ex)}`,
    `logs=${count(data.logs)}`,
    `teachers=${count(data.tv)}`,
  ].join(' '));

  const scoreSnapshot = await post('getScores');
  if (scoreSnapshot.data.contractVersion !== 'scores-v2') {
    throw new Error(`getScores contract mismatch: ${scoreSnapshot.data.contractVersion || 'missing'}`);
  }
  for (const key of ['assessments', 'scores', 'enrollments']) {
    if (!Array.isArray(scoreSnapshot.data[key])) throw new Error(`getScores response is missing array: ${key}`);
  }
  for (const key of ['rosters', 'versions']) {
    if (!scoreSnapshot.data[key] || typeof scoreSnapshot.data[key] !== 'object' || Array.isArray(scoreSnapshot.data[key])) {
      throw new Error(`getScores response is missing object: ${key}`);
    }
  }
  for (const assessment of scoreSnapshot.data.assessments) {
    const assessmentId = String(assessment.MaBaiKT || assessment.id || '');
    if (!assessmentId) throw new Error('getScores returned an assessment without id');
    if (!Array.isArray(scoreSnapshot.data.rosters[assessmentId])) throw new Error(`getScores roster missing for ${assessmentId}`);
    if (!scoreSnapshot.data.versions[assessmentId]) throw new Error(`getScores version missing for ${assessmentId}`);
  }
  console.log([
    'GAS scores smoke ok:',
    `duration=${scoreSnapshot.durationMs}ms`,
    `contract=${scoreSnapshot.data.contractVersion}`,
    `assessments=${count(scoreSnapshot.data.assessments)}`,
    `scores=${count(scoreSnapshot.data.scores)}`,
  ].join(' '));

  const smokeMonth = process.env.RENTAL_SMOKE_MONTH || new Date().toISOString().slice(0, 7);
  const rental = await post('getRoomRental', { month: smokeMonth });
  if (rental.data.contractVersion !== '5.0-calendar-month') {
    throw new Error(`getRoomRental contract mismatch: ${rental.data.contractVersion || 'missing'}`);
  }
  for (const key of ['payments', 'slots', 'monthlyPeriods', 'pricePlans']) {
    if (!Array.isArray(rental.data[key])) throw new Error(`getRoomRental response is missing array: ${key}`);
  }

  const pricePlans = rental.data.pricePlans
    .map((plan) => ({
      amount: Number(plan.DonGia ?? plan.amount),
      hasAirConditioner: ['true', '1', 'co', 'có'].includes(
        String(plan.DieuHoa ?? plan.hasAirConditioner ?? '').trim().toLocaleLowerCase('vi-VN'),
      ),
    }))
    .sort((left, right) => left.amount - right.amount);
  if (
    pricePlans.length !== 2
    || pricePlans[0]?.amount !== 60_000
    || pricePlans[0]?.hasAirConditioner !== false
    || pricePlans[1]?.amount !== 70_000
    || pricePlans[1]?.hasAirConditioner !== true
  ) {
    throw new Error(`Rental price plans mismatch: ${JSON.stringify(pricePlans)}`);
  }
  console.log([
    'GAS rental smoke ok:',
    `duration=${rental.durationMs}ms`,
    `backend=${rental.data.performance?.durationMs ?? 'n/a'}ms`,
    `storedSessions=${rental.data.performance?.storedSessions ?? 'n/a'}`,
    `month=${rental.data.month || smokeMonth}`,
    `slots=${count(rental.data.slots)}`,
    `periods=${count(rental.data.monthlyPeriods)}`,
    `payments=${count(rental.data.payments)}`,
    `pricePlans=${pricePlans.map((plan) => plan.amount).join('/')}`,
  ].join(' '));
  if (rental.data.performance?.storedSessions !== 0) throw new Error('Rental V5 must not store or return session rows.');
} catch (err) {
  throw err;
}
