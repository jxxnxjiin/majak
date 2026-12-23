/**
 * 회원 관리 (서버 주인용).
 *   npm run members                      목록
 *   npm run members -- password <아이디>   임시 비밀번호로 바꾸고 보여 준다
 *   npm run members -- delete <아이디>     회원을 지운다 (혼자 친 대국은 삭제, 같이 친 대국은 이름만 지움)
 */
import { randomBytes } from 'node:crypto';
import { PgSessionStore } from '../src/server/store.ts';
import { hashPassword } from '../src/server/password.ts';

const url = process.env.DATABASE_URL;
if (!url) { console.error('DATABASE_URL 이 없습니다 (.env 확인).'); process.exit(1); }
const [command = 'list', loginId = ''] = process.argv.slice(2);
const store = await PgSessionStore.open(url);
try {
  if (command === 'list') console.table(await store.members());
  else if (command === 'password') {
    const temporary = randomBytes(6).toString('base64url');
    console.log((await store.setPassword(loginId, await hashPassword(temporary))) ? `${loginId} 의 임시 비밀번호: ${temporary}` : '그런 회원이 없습니다.');
  } else if (command === 'delete') console.log((await store.deleteMember(loginId)) ? `${loginId} 을(를) 지웠습니다.` : '그런 회원이 없습니다.');
  else console.log('사용법: npm run members -- [list | password <아이디> | delete <아이디>]');
} finally {
  await store.close();
}
