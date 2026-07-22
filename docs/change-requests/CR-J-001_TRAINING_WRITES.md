# CR-J-001 - Training writes

## Scope

Gate J adds callable-only Firebase writes for students, teachers, classes and enrollments. Direct Firestore client writes remain denied.

## Changes

- Versioned create/update for students, teachers and classes.
- Soft deactivation for teachers/classes.
- Transactional student transfer: close old enrollment, create new enrollment and update `currentClassId`.
- Preserve phone values as strings and validate business dates.
- Shared Gate I routing, contract, idempotency and audit controls.

## Safety

- Emulator/dev implementation only; staging and production routing remain locked.
- No schema rename and no hard delete.
- Rollback: disable domain routing and revert the Gate J commit.

## Verification

Functions lint, Rules and Emulator E2E including idempotent replay and enrollment readback.
