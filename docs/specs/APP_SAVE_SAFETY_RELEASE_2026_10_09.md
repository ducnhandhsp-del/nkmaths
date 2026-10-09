# Save safety release — 2026-10-09

Scope: awaited student/lesson saves, retained failed drafts, synchronous save guards, direct versioned read-back, version-bound receipt/expense cancellation, rental create/rebuild retry identity, score verification messages, shared Zalo template initialization and compact warning copy.

Hosting baseline: 9977b8ea27466ffdf0556504e779a07561b40eef. Finance baseline: 173b4322d84aa48ca6c579b5c5d4a5fe0d7eadf7; its cancellation cash-summary fix is preserved. Deploy only production Hosting and financeWrite.

Excluded: pending tuition-rate UI and Functions features, historical data repairs, schema changes, other Functions deployment. TypeScript excludes generated output directories only.

Verification: lint, default build, production admin build, domain tests, Firebase contract/Functions tests, cancellation Firestore emulator suite. Emulator passed cancellation replay, conflict, draft and date-transfer checks. Save-safety tests simulate rental faults; they are not authenticated browser E2E.

Remaining limitations: authenticated interaction/pilot evidence unavailable; request identity across tab closure is not durable. No production fixture writes authorized or performed.

Deploy Hosting first then financeWrite. Rollback uses the two baseline commits separately through the safe deployment wrapper, not a combined source rollback. Remote bundle hash and Cloud Run traffic must be verified after deployment.
