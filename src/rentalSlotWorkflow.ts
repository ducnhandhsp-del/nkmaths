/** Keep write/rebuild identities until the UI has read the result back. */
export function createRentalSlotWorkflow() {
  const pending = new Map<string, { writeId: string; rebuildId: string; slotId?: string; version?: number }>();
  return {
    async run(key: string, version: number | undefined, write: (id: string, version?: number) => Promise<string>, rebuild: (id: string, slotId: string) => Promise<unknown>) {
      let job = pending.get(key);
      if (!job && pending.size) throw new Error('Suất thuê trước chưa được xác minh. Giữ nội dung cũ và kiểm tra lại trước khi tạo yêu cầu khác.');
      if (!job) { job = { writeId: crypto.randomUUID(), rebuildId: crypto.randomUUID(), version }; pending.set(key, job); }
      try {
        if (!job.slotId) job.slotId = await write(job.writeId, job.version);
        if (!job.slotId) throw new Error('Máy chủ chưa trả mã suất thuê. Giữ form và kiểm tra lại.');
        await rebuild(job.rebuildId, job.slotId);
      } catch (error) {
        const code = String((error as {code?: string}).code || '').replace(/^functions\//, '');
        if (!job.slotId && ['invalid-argument','permission-denied','unauthenticated','aborted','failed-precondition','not-found'].includes(code)) pending.delete(key);
        throw error;
      }
    },
    verified(key: string) { pending.delete(key); },
  };
}
