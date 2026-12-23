import { summaryOf, type SavedSession, type SessionStore } from '../src/server/store.ts';

/** DB 없이 재시작/복원을 시험하는 저장소. 진짜 저장소처럼 직렬화된 복사본만 남긴다 */
export class MemoryStore implements SessionStore {
  private recs = new Map<string, string>();
  private all = () => [...this.recs.values()].map((s): SavedSession => ({ ...JSON.parse(s), results: [] }));

  save(rec: SavedSession): void {
    this.recs.set(rec.id, JSON.stringify(rec));
  }
  async load(id: string) {
    return this.all().find((r) => r.id === id) ?? null;
  }
  async unfinished(since: Date) {
    return this.all().filter((r) => !r.ranking && Date.parse(r.updatedAt) >= since.getTime());
  }
  async list() {
    return this.all().map(summaryOf);
  }
  async discard(id: string) {
    if (!(await this.load(id))?.ranking) this.recs.delete(id);
  }
  async flush() {}
}
