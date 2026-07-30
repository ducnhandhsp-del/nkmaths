# Scores roster consistency fix

## Problem

`students.currentClassId` can contain more active students than the matching
`enrollments` collection. Lesson attendance therefore shows the current class
roster while a newly-created assessment snapshots fewer students.

## Contract

- Creating a student with a class creates the initial active enrollment in the
  same Firestore transaction.
- Editing a student cannot change `currentClassId`; class changes must use the
  existing `transferStudents` command.
- A new assessment roster is resolved for the assessment date. Active,
  date-valid enrollments are canonical; active students in the same current
  class are included as a compatibility fallback while old data is repaired.
- Draft/entering assessments may explicitly synchronize their roster.
  Synchronization is version checked, audited, never removes a student who
  already has a score, and is forbidden for finalized/voided assessments.
- No automatic production data mutation or background repair.

## Acceptance

- A class with nine eligible students creates a nine-student assessment.
- A stale seven-student draft can be synchronized to nine without losing
  existing score documents.
- Finalized assessments remain immutable.
- Creating/editing/transferring students cannot silently desynchronize the
  student and enrollment domains.

