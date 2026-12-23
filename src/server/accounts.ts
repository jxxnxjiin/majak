/** 회원 가입과 로그인. playerId 가 곧 전적의 열쇠라, 로그인은 비밀번호를 확인하고 그 열쇠를 돌려주는 일이다 */
// ponytail: 열쇠가 바뀌지 않아 '모든 기기에서 로그아웃'은 없다. 필요해지면 만료되는 세션 토큰으로
import { randomUUID } from 'node:crypto';
import { checkPassword, hashPassword } from './password.ts';
import type { Store } from './store.ts';
import type { ClientMsg, ServerMsg } from './protocol.ts';

type AccountMsg = Extract<ClientMsg, { type: 'register' | 'login' | 'me' | 'rename' }>;
type Reply = Extract<ServerMsg, { type: 'account' }>;

const LOGIN_ID = /^[a-z0-9_]{4,16}$/;
const MAX_FAILS = 5;
const LOCK_MS = 60 * 1000;
/** 비밀번호 계산은 일부러 느리다. 한꺼번에 몰려 서버가 멈추지 않게 */
const MAX_HASHING = 8;
const cleanName = (x: unknown): string => (typeof x === 'string' ? x.trim().slice(0, 12) : '');
const refuse = (error: string): Reply => ({ type: 'account', account: null, error });

export function createAccounts(store: Store | undefined, isUuid: (x: unknown) => x is string) {
  const fails = new Map<string, { count: number; until: number }>();
  const nobody = hashPassword(randomUUID()); // 없는 아이디도 같은 시간이 걸리게
  let hashing = 0;

  const register = async (st: Store, msg: Extract<AccountMsg, { type: 'register' }>, loginId: string): Promise<Reply> => {
    if (!LOGIN_ID.test(loginId)) return refuse('아이디는 영어 소문자, 숫자, 밑줄로 4~16자입니다');
    if (msg.password.length < 8) return refuse('비밀번호는 8자 이상이어야 합니다');
    const playerId = isUuid(msg.playerId) ? msg.playerId : randomUUID();
    const result = await st.addMember({ playerId, loginId, name: cleanName(msg.name) || loginId.slice(0, 12), passwordHash: await hashPassword(msg.password) });
    if (result === 'id-taken') return refuse('이미 있는 아이디입니다');
    if (result === 'already') return refuse('이미 가입한 전적입니다. 로그인해 주세요');
    return { type: 'account', account: await st.account(playerId) };
  };

  const login = async (st: Store, password: string, loginId: string): Promise<Reply> => {
    const now = performance.now();
    for (const [id, f] of fails) if (f.until <= now) fails.delete(id);
    const failed = fails.get(loginId);
    if (failed && failed.count >= MAX_FAILS) return refuse('여러 번 틀렸습니다. 1분 뒤에 다시 해 주세요');
    // 답을 기다리는 사이에 몰아서 시도하지 못하게 먼저 틀린 것으로 친다
    fails.set(loginId, { count: (failed?.count ?? 0) + 1, until: now + LOCK_MS });
    const member = LOGIN_ID.test(loginId) ? await st.passwordOf(loginId) : null;
    const right = await checkPassword(password, member?.passwordHash ?? (await nobody));
    if (!member || !right) return refuse('아이디나 비밀번호가 맞지 않습니다');
    fails.delete(loginId);
    return { type: 'account', account: await st.account(member.playerId) };
  };

  return async (msg: AccountMsg): Promise<Reply> => {
    if (!store) return refuse('저장소(DB)가 꺼져 있어 회원 기능을 쓸 수 없습니다');
    try {
      if (msg.type === 'me' || msg.type === 'rename') {
        if (!isUuid(msg.playerId)) return { type: 'account', account: null };
        const name = msg.type === 'rename' ? cleanName(msg.name) : '';
        if (name) await store.rename(msg.playerId, name);
        return { type: 'account', account: await store.account(msg.playerId) };
      }
      const { password } = msg;
      if (typeof msg.loginId !== 'string' || typeof password !== 'string' || msg.loginId.length > 64 || password.length > 128) return refuse('아이디와 비밀번호를 확인해 주세요');
      if (hashing >= MAX_HASHING) return refuse('지금 붐빕니다. 잠시 뒤 다시 해 주세요');
      hashing++;
      const loginId = msg.loginId.trim().toLowerCase();
      try {
        return await (msg.type === 'register' ? register(store, msg, loginId) : login(store, password, loginId));
      } finally {
        hashing--;
      }
    } catch (e) {
      console.warn('[db] 회원 기능 오류:', (e as Error).message);
      return refuse('잠시 문제가 생겼습니다. 다시 시도해 주세요');
    }
  };
}
