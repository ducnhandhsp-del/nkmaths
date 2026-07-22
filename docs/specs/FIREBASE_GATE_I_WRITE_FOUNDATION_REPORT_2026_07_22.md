# Firebase Gate I - Write foundation report

Status: PASS

Change Request: `CR-I-001`

## Scope

- Shared write command contract.
- Shared domain routing guard.
- Role gate hook for domain services.
- Idempotent command audit hardening.
- No staging or production write enablement.

## Exit criteria

- Foundation unit tests pass.
- Firestore Rules tests pass with direct client writes denied.
- Emulator Auth -> callable -> idempotent replay remains green.
- Lint and production build pass.
- `settings/backendRouting.globalWriteLocked` remains true outside emulator fixtures.

## Result

- Shared `write-command-v1` parser validates UUID, payload, optimistic version and reason length.
- Domain guard blocks global lock, missing routing, wrong state/source, contract mismatch and expired pilot.
- Audit schema v2 stores only safe metadata and before/after hashes; raw payload is not persisted in audit logs.
- Rental retains its short staging-pilot checks and now also passes through the shared domain guard outside Emulator.
- Direct client writes remain denied by Firestore Rules.
- No dev/staging/production routing document was changed; writes remain locked.

## Verification

- Functions TypeScript lint: PASS.
- Functions unit/domain/migration tests: PASS.
- Firebase contract tests: PASS.
- Firestore Rules tests: PASS.
- Emulator Auth/Functions/rental idempotent replay/reconcile/recovery: PASS.
- Root TypeScript lint: PASS.
- Production build: PASS (existing bundle-size warning only).

## Exit decision

Gate I is complete. Gate J may start in Emulator/dev while staging and production writes remain locked.
