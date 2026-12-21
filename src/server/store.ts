/**
 * 세션 저장소: 서버를 재시작해도 진행 중이던 대국을 이어서 치게 한다.
 *
 * 세션 하나 = JSON 파일 하나 (<dir>/<세션 id>.json). 내용은 패보 + 세션 설정이라
 * 끝난 대국 파일은 그대로 패보 보관함이 된다.
 *
 * 행동마다 save 가 불리므로 쓰기는 세션별로 한 번에 하나만 하고, 그 사이 들어온 저장은
 * 마지막 것만 쓴다. 임시 파일에 쓰고 rename 해서 반쯤 쓰인 파일이 남지 않게 한다.
 */
import { mkdir, readdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseKifu, type Kifu } from '../game/kifu.ts';
import type { Seat } from '../core/hand.ts';

/** 1 = 사람 1명 (humanSeat), 2 = 사람 여러 명 (humans) */
export const SAVED_SESSION_VERSION = 2;

/** 사람 자리 하나: 다시 접속할 때 쓰는 토큰과 누가 앉았는지 */
export interface SavedHuman {
  seat: Seat;
  token: string;
  joined: boolean;
}

export interface SavedSession {
  version: typeof SAVED_SESSION_VERSION;
  id: string;
  /** 사람 자리들. 첫 번째가 방장 */
  humans: SavedHuman[];
  botDelayMs: number;
  /** 대국이 끝났으면 true (서버 시작 때 복원하지 않음) */
  ended: boolean;
  /** 마지막 저장 시각 (ISO) */
  updatedAt: string;
  kifu: Kifu;
}

export interface SessionStore {
  save(rec: SavedSession): void;
  /** 저장된 세션 전부. 읽을 수 없는 파일은 건너뛰고 경고만 */
  loadAll(): Promise<SavedSession[]>;
  /** 세션 하나. 없거나 못 읽으면 null */
  load(id: string): Promise<SavedSession | null>;
  /** 밀린 쓰기가 다 끝날 때까지 기다림 */
  flush(): Promise<void>;
}

/** 세션 id 로 파일 이름을 만들기 때문에 경로 문자가 섞이면 거부 */
const SAFE_ID = /^[A-Za-z0-9_-]{1,64}$/;

export class FileSessionStore implements SessionStore {
  readonly dir: string;
  private pending = new Map<string, SavedSession>();
  private writing = new Map<string, Promise<void>>();

  constructor(dir: string) {
    this.dir = dir;
  }

  save(rec: SavedSession): void {
    if (!SAFE_ID.test(rec.id)) throw new Error(`세션 id 로 파일을 만들 수 없음: ${rec.id}`);
    this.pending.set(rec.id, rec);
    if (!this.writing.has(rec.id)) this.writing.set(rec.id, this.drain(rec.id));
  }

  private async drain(id: string): Promise<void> {
    try {
      await mkdir(this.dir, { recursive: true });
      for (let rec = this.pending.get(id); rec; rec = this.pending.get(id)) {
        this.pending.delete(id);
        const file = join(this.dir, `${id}.json`);
        const tmp = `${file}.tmp`;
        await writeFile(tmp, JSON.stringify(rec));
        await rename(tmp, file);
      }
    } catch (e) {
      console.error(`[store] 세션 ${id} 저장 실패:`, e);
    } finally {
      this.writing.delete(id);
    }
  }

  async flush(): Promise<void> {
    while (this.writing.size > 0) await Promise.all(this.writing.values());
  }

  async load(id: string): Promise<SavedSession | null> {
    if (!SAFE_ID.test(id)) return null;
    try {
      return parseSavedSession(await readFile(join(this.dir, `${id}.json`), 'utf8'));
    } catch {
      return null;
    }
  }

  async loadAll(): Promise<SavedSession[]> {
    let names: string[];
    try {
      names = await readdir(this.dir);
    } catch {
      return [];
    }
    const out: SavedSession[] = [];
    for (const name of names.filter((n) => n.endsWith('.json')).sort()) {
      try {
        out.push(parseSavedSession(await readFile(join(this.dir, name), 'utf8')));
      } catch (e) {
        console.warn(`[store] ${name} 을 읽지 못해 건너뜀: ${(e as Error).message}`);
      }
    }
    return out;
  }
}

export function parseSavedSession(json: string): SavedSession {
  const r = JSON.parse(json) as Omit<Partial<SavedSession>, 'version'> & { version?: number; humanSeat?: unknown };
  if (r.version === 1) {
    // 옛 형식: 사람 1명. 토큰은 없음 → 세션이 새로 만든다 (사람 1명이면 토큰 없이도 붙을 수 있음)
    if (![0, 1, 2, 3].includes(r.humanSeat as number)) throw new Error('humanSeat 가 이상함');
    r.humans = [];
  } else if (r.version !== SAVED_SESSION_VERSION) {
    throw new Error(`세션 파일 버전이 다름: ${r.version}`);
  } else if (
    !Array.isArray(r.humans) ||
    r.humans.length < 1 ||
    !r.humans.every((h) => [0, 1, 2, 3].includes(h?.seat) && typeof h.token === 'string' && typeof h.joined === 'boolean')
  ) {
    throw new Error('humans 가 이상함');
  }
  if (typeof r.id !== 'string' || !SAFE_ID.test(r.id)) throw new Error('세션 id 가 이상함');
  if (typeof r.botDelayMs !== 'number') throw new Error('botDelayMs 없음');
  if (typeof r.ended !== 'boolean' || typeof r.updatedAt !== 'string') throw new Error('ended/updatedAt 없음');
  const { humanSeat: _, ...rest } = r;
  return { ...(rest as SavedSession), version: SAVED_SESSION_VERSION, kifu: parseKifu(r.kifu) };
}
