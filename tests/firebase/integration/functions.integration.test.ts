import assert from 'node:assert/strict';

import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, setDoc } from 'firebase/firestore';

const baseUrl = 'http://127.0.0.1:5001/demo-nk-local/asia-southeast1/foundationHealth';
const callableUrl = 'http://127.0.0.1:5001/demo-nk-local/asia-southeast1/systemGetCapabilities';
const callableBase = 'http://127.0.0.1:5001/demo-nk-local/asia-southeast1';

const response = await fetch(baseUrl, { headers: { Accept: 'application/json' } });
assert.equal(response.status, 200);
assert.match(response.headers.get('cache-control') || '', /no-store/);
const body = await response.json() as Record<string, unknown>;
assert.equal(body.ok, true);
assert.equal(body.environment, 'local');
assert.equal(body.region, 'asia-southeast1');
assert.equal(body.contractVersion, 'system-capabilities-v1');

const rejected = await fetch(baseUrl, { method: 'POST' });
assert.equal(rejected.status, 405);

const authResponse = await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-api-key', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ email: 'owner@example.test', password: 'local-only-password', returnSecureToken: true }),
});
assert.equal(authResponse.status, 200);
const authData = await authResponse.json() as { localId: string; idToken: string };
assert.ok(authData.localId);
assert.ok(authData.idToken);

const claimsResponse = await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:update?key=demo-api-key', {
  method: 'POST',
  headers: {
    Authorization: 'Bearer owner',
    'Content-Type': 'application/json',
  },
  body: JSON.stringify({
    localId: authData.localId,
    customAttributes: JSON.stringify({ role: 'owner', appAccess: true }),
  }),
});
assert.equal(claimsResponse.status, 200);

const renewedAuthResponse = await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo-api-key', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ email: 'owner@example.test', password: 'local-only-password', returnSecureToken: true }),
});
assert.equal(renewedAuthResponse.status, 200);
const renewedAuthData = await renewedAuthResponse.json() as { idToken: string };
assert.ok(renewedAuthData.idToken);

const testEnv = await initializeTestEnvironment({
  projectId: 'demo-nk-local',
  firestore: { host: '127.0.0.1', port: 8080 },
});

try {
  await testEnv.clearFirestore();
  await testEnv.withSecurityRulesDisabled(async context => {
    const db = context.firestore();
    await setDoc(doc(db, `users/${authData.localId}`), { role: 'owner', status: 'active' });
    await setDoc(doc(db, 'settings/backendRouting'), { globalWriteLocked: true, domains: {} });
    await setDoc(doc(db, 'rentalPricePlans/standard-90'), {
      schemaVersion: 1,
      name: '90 phút - không điều hòa',
      unitPrice: 60000,
      airConditioning: false,
      durationMinutes: 90,
      status: 'active',
      order: 1,
    });
  });

  const capabilityResponse = await fetch(callableUrl, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${renewedAuthData.idToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ data: { requestId: '00000000-0000-4000-8000-000000000001' } }),
  });
  assert.equal(capabilityResponse.status, 200);
  const capabilityBody = await capabilityResponse.json() as {
    result: { ok: boolean; data: { environment: string; maintenance: { globalWriteLocked: boolean }; domains: Record<string, { writesEnabled: boolean; writeSource: string }> } };
  };
  assert.equal(capabilityBody.result.ok, true);
  assert.equal(capabilityBody.result.data.environment, 'local');
  assert.equal(capabilityBody.result.data.maintenance.globalWriteLocked, true);
  assert.equal(Object.values(capabilityBody.result.data.domains).every(domain => !domain.writesEnabled && domain.writeSource === 'locked'), true);

  const unauthenticated = await fetch(callableUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ data: { requestId: '00000000-0000-4000-8000-000000000002' } }),
  });
  assert.notEqual(unauthenticated.status, 200);

  const call = async (name: string, data: Record<string, unknown>, token = renewedAuthData.idToken) => {
    const response = await fetch(`${callableBase}/${name}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ data }),
    });
    const body = await response.json() as { result?: { ok: boolean; data: Record<string, unknown> }; error?: unknown };
    return { response, body };
  };

  const create = await call('rentalCreateSlot', {
    requestId: '00000000-0000-4000-8000-000000000101',
    payload: {
      name: 'Fixture Rental', renterName: 'Fixture Renter', renterPhone: '0900000000',
      startDate: '2026-07-01', endDate: '2027-05-31', pricePlanId: 'standard-90', note: '',
      schedules: [
        { weekday: 2, startTime: '09:15', endTime: '10:45' },
        { weekday: 6, startTime: '09:15', endTime: '10:45' },
      ],
    },
  });
  assert.equal(create.response.status, 200);
  assert.equal(create.body.result?.ok, true);
  const created = create.body.result?.data as { id: string; version: number };
  assert.ok(created.id);
  assert.equal(created.version, 1);

  const replay = await call('rentalCreateSlot', {
    requestId: '00000000-0000-4000-8000-000000000101',
    payload: {
      name: 'Fixture Rental', renterName: 'Fixture Renter', renterPhone: '0900000000',
      startDate: '2026-07-01', endDate: '2027-05-31', pricePlanId: 'standard-90', note: '',
      schedules: [
        { weekday: 2, startTime: '09:15', endTime: '10:45' },
        { weekday: 6, startTime: '09:15', endTime: '10:45' },
      ],
    },
  });
  assert.equal(replay.response.status, 200);
  assert.equal((replay.body.result?.data as { id: string }).id, created.id);

  const rebuild = await call('rentalRebuildPeriods', {
    requestId: '00000000-0000-4000-8000-000000000102', monthKey: '2026-07',
  });
  assert.equal(rebuild.response.status, 200, JSON.stringify(rebuild.body));
  assert.equal((rebuild.body.result?.data as { rebuilt: number }).rebuilt, 1);

  const month = await call('rentalGetMonth', {
    requestId: '00000000-0000-4000-8000-000000000103', monthKey: '2026-07',
  });
  assert.equal(month.response.status, 200);
  const monthData = month.body.result?.data as { periods: Array<{ id: string; version: number; amountDue: number }>; kpis: { amountDue: number } };
  assert.equal(monthData.periods.length, 1);
  assert.equal(monthData.periods[0].amountDue, monthData.kpis.amountDue);

  const collectRequest = {
    requestId: '00000000-0000-4000-8000-000000000104',
    periodId: monthData.periods[0].id, expectedVersion: monthData.periods[0].version,
    paidDate: '2026-07-01', method: 'bank', note: 'Emulator payment',
  };
  const collected = await call('rentalCollectPeriod', collectRequest);
  assert.equal(collected.response.status, 200);
  const collectedData = collected.body.result?.data as { paymentId: string; amount: number };
  assert.ok(collectedData.paymentId);
  assert.equal(collectedData.amount, monthData.periods[0].amountDue);
  const collectedReplay = await call('rentalCollectPeriod', collectRequest);
  assert.equal(collectedReplay.response.status, 200);
  assert.equal((collectedReplay.body.result?.data as { paymentId: string }).paymentId, collectedData.paymentId);

  const monthAfterCollect = await call('rentalGetMonth', {
    requestId: '00000000-0000-4000-8000-000000000106', monthKey: '2026-07',
  });
  assert.equal(monthAfterCollect.response.status, 200);
  const collectedMonthData = monthAfterCollect.body.result?.data as { payments: Array<{ id: string; periodId: string; amount: number; status: string; version: number }> };
  assert.equal(collectedMonthData.payments.length, 1);
  assert.equal(collectedMonthData.payments[0].id, collectedData.paymentId);
  assert.equal(collectedMonthData.payments[0].periodId, monthData.periods[0].id);
  assert.equal(collectedMonthData.payments[0].amount, collectedData.amount);
  assert.equal(collectedMonthData.payments[0].status, 'confirmed');
  assert.equal(collectedMonthData.payments[0].version, 1);

  const voidRequest = {
    requestId: '00000000-0000-4000-8000-000000000107',
    paymentId: collectedData.paymentId,
    expectedVersion: collectedMonthData.payments[0].version,
    reason: 'Emulator controlled void',
  };
  const voided = await call('rentalVoidPayment', voidRequest);
  assert.equal(voided.response.status, 200, JSON.stringify(voided.body));
  const voidedData = voided.body.result?.data as { paymentId: string; status: string; version: number };
  assert.equal(voidedData.paymentId, collectedData.paymentId);
  assert.equal(voidedData.status, 'voided');
  assert.equal(voidedData.version, 2);

  const voidedReplay = await call('rentalVoidPayment', voidRequest);
  assert.equal(voidedReplay.response.status, 200, JSON.stringify(voidedReplay.body));
  assert.deepEqual(voidedReplay.body.result?.data, voided.body.result?.data);

  const monthAfterVoid = await call('rentalGetMonth', {
    requestId: '00000000-0000-4000-8000-000000000108', monthKey: '2026-07',
  });
  assert.equal(monthAfterVoid.response.status, 200);
  const voidedMonthData = monthAfterVoid.body.result?.data as {
    periods: Array<{ amountDue: number; amountPaid: number; balance: number; status: string; paymentId?: string }>;
    payments: Array<{ id: string; status: string; version: number }>;
    kpis: { amountDue: number; amountPaid: number; balance: number };
  };
  assert.equal(voidedMonthData.payments[0].id, collectedData.paymentId);
  assert.equal(voidedMonthData.payments[0].status, 'voided');
  assert.equal(voidedMonthData.payments[0].version, 2);
  assert.equal(voidedMonthData.periods[0].amountPaid, 0);
  assert.equal(voidedMonthData.periods[0].balance, voidedMonthData.periods[0].amountDue);
  assert.equal(voidedMonthData.periods[0].paymentId == null, true);
  assert.equal(voidedMonthData.kpis.amountPaid, 0);
  assert.equal(voidedMonthData.kpis.balance, voidedMonthData.kpis.amountDue);

  const reconciliation = await call('rentalReconcileMonth', {
    requestId: '00000000-0000-4000-8000-000000000105', monthKey: '2026-07',
  });
  assert.equal(reconciliation.response.status, 200);
  assert.equal((reconciliation.body.result?.data as { ok: boolean }).ok, true);

  const unauthenticatedRental = await fetch(`${callableBase}/rentalGetMonth`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ data: { requestId: '00000000-0000-4000-8000-000000000106', monthKey: '2026-07' } }),
  });
  assert.notEqual(unauthenticatedRental.status, 200);
} finally {
  await testEnv.clearFirestore();
  await testEnv.cleanup();
}

console.log('firebase functions emulator integration tests ok');
