# CR-K-001 - Operations writes

Gate K adds callable-only writes for lesson sessions, attendance and leave requests. Lesson and attendance are committed in one idempotent transaction. Only present/absent/excused are accepted. Duplicate student attendance is rejected. Lessons are voided with audit history instead of hard-deleted. Staging and production remain locked.
