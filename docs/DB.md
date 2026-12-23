# 저장 형식

대국, 전적, 회원을 Postgres에 저장하는 형식입니다. #2(3D, 심리전, 회원)와 함께 쓸 형식이라, 아직 쓰지 않는 칸도 미리 정해 둡니다.

| 부분 | 상태 |
|---|---|
| 패보 v2, 벌점 정산 (`src/game/kifu.ts`) | 구현됨 |
| 대국 저장, 이어 하기, 패보 목록, 국별 성적 (`src/server/store.ts`) | 구현됨 |
| 심리전이 `mind`, `penalties`, `peek`를 채우기, `swapSeats` | 심리전을 옮길 때 |
| `bot_style` | 봇 성격을 옮길 때 |
| 회원 가입·로그인, 전적, 탈퇴 (`src/server/accounts.ts`, `npm run members`) | 구현됨 |

## 정한 것

- **저장소는 Postgres 하나.** JSON 파일 저장(`logs/sessions`)은 없앱니다. DB 없이 켜도 대국은 되지만 서버를 끄면 하던 판이 사라집니다. 패보 JSON 내려받기와 열기는 그대로 둡니다.
- **한 대국에 사람이 1~4명.** 참가자는 자리마다 한 줄입니다.
- **심리전은 사람이 1명인 판에서만.** 서버가 확인하고, 형식에서도 사람이 둘 이상이면 `mind`가 `null`입니다.
- 저장하는 것은 판의 상태가 아니라 **패보(시드 + 룰 + 행동)** 입니다. 이어 하기와 다시 보기는 처음부터 재생합니다.

## 패보 v2

v1은 국마다 행동 목록만 있어서, 행동이 아닌 이유로 바뀐 점수(벌점)를 재현하지 못합니다.

```ts
interface Kifu {
  version: 2;
  seed: number | string;
  length: MatchLength;
  rules: RuleConfig;
  players: KifuPlayer[];      // 좌석 0..3
  mind: MindGame | null;      // 심리전 설정. null 이면 꺼짐
  rounds: KifuRound[];
}

interface KifuPlayer {
  name: string;
  kind: 'human' | 'bot';
  level?: BotLevel;           // 봇 강도
  style?: BotStyleName;       // 봇 성격 (봇 성격 PR 에서 추가)
}

interface MindGame {
  skill: 'peek' | 'swap';     // 사람 캐릭터의 필살기
}

interface KifuRound {
  log: LoggedAction[];        // 바꿔치기(swap)도 행동이라 여기에 들어간다
  penalties: Penalty[];       // 일어난 순서대로
  peek: PeekMemo | null;      // 훔쳐보기 필살기인 판만. 이어 하기용
}

interface Penalty {
  reason: 'peek-caught'       // 훔쳐보다 들킴
        | 'accuse-right'      // 속임수를 맞게 지목함
        | 'accuse-wrong';     // 엉뚱하게 지목함
  from: Seat;                 // 내는 사람
  to: Seat;                   // 받는 사람
  points: number;             // 양수
}

interface PeekMemo {
  left: number;               // 이번 국에 남은 횟수
  seen: { seat: Seat; tile: TileId }[];
}
```

### 규칙

- **벌점은 국이 끝날 때 한꺼번에 정산합니다.** `from`에서 빼고 `to`에 더한 점수로 `applyRoundResult`를 부릅니다. 합은 늘 0이고, 0점 미만이 되면 토비입니다. 진행 중인 국의 벌점은 아직 점수에 넣지 않습니다.
- `points`를 같이 적어 두므로 나중에 벌점 크기를 바꿔도 옛 패보의 점수는 그대로입니다.
- #2의 `caughtBy`와 `accused`는 따로 저장하지 않고 `penalties`에서 구합니다.
  - `caughtBy`: `peek-caught`의 `to`
  - `accused`: `accuse-right`는 `{ seat: from, right: true }`, `accuse-wrong`은 `{ seat: to, right: false }`
- 바꿔치기할 수 있는 좌석(`swapSeats`)은 `mind`에서 구합니다. `null`이면 없음, 아니면 봇 전원, `skill`이 `swap`이면 사람도 포함합니다.
- 난이도는 봇 강도(`level`)와 하나로 씁니다. 버릇과 속임수의 세기도 각 봇의 `level`을 따릅니다.
- **v1 읽기:** `mind`는 `null`, 국마다 `{ log, penalties: [], peek: null }`로 바꿔 읽습니다.
- `seen`에는 상대의 손패가 들어 있습니다. 본 사람에게만 보냅니다.

## 테이블

```sql
CREATE TABLE members (
  player_id     uuid PRIMARY KEY,
  login_id      text NOT NULL CONSTRAINT members_login_id UNIQUE,
  password_hash text NOT NULL,
  name          text NOT NULL,
  joined_at     timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE matches (
  id           uuid PRIMARY KEY,
  kifu_version smallint NOT NULL,
  seed         text NOT NULL,
  length       text NOT NULL CHECK (length IN ('east', 'south')),
  rules        jsonb NOT NULL,
  mind         jsonb,
  host_seat    smallint NOT NULL CHECK (host_seat BETWEEN 0 AND 3),
  bot_delay_ms integer NOT NULL,
  started_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  ended_at     timestamptz
);
CREATE INDEX matches_unfinished ON matches (updated_at) WHERE ended_at IS NULL;

CREATE TABLE match_players (
  match_id    uuid NOT NULL REFERENCES matches ON DELETE CASCADE,
  seat        smallint NOT NULL CHECK (seat BETWEEN 0 AND 3),
  kind        text NOT NULL CHECK (kind IN ('human', 'bot')),
  name        text NOT NULL,
  bot_level   text,
  bot_style   text,
  player_id   uuid,
  seat_token  uuid,
  joined      boolean NOT NULL,
  final_rank  smallint CHECK (final_rank BETWEEN 1 AND 4),
  final_score integer,
  PRIMARY KEY (match_id, seat),
  CHECK (kind = 'human' OR (player_id IS NULL AND seat_token IS NULL)),
  CHECK (kind = 'bot' OR seat_token IS NOT NULL)
);
CREATE INDEX match_players_player ON match_players (player_id) WHERE player_id IS NOT NULL;

CREATE TABLE rounds (
  match_id  uuid NOT NULL REFERENCES matches ON DELETE CASCADE,
  index     smallint NOT NULL CHECK (index >= 0),
  log       jsonb NOT NULL,
  penalties jsonb NOT NULL DEFAULT '[]',
  peek      jsonb,
  PRIMARY KEY (match_id, index)
);

CREATE TABLE round_results (
  match_id    uuid NOT NULL,
  round_index smallint NOT NULL,
  seat        smallint NOT NULL,
  won         boolean NOT NULL,
  dealt_in    boolean NOT NULL,
  riichi      boolean NOT NULL,
  called      boolean NOT NULL,
  win_points  integer,
  PRIMARY KEY (match_id, round_index, seat),
  FOREIGN KEY (match_id, round_index) REFERENCES rounds ON DELETE CASCADE,
  FOREIGN KEY (match_id, seat) REFERENCES match_players ON DELETE CASCADE
);
```

| 테이블 | 한 줄이 뜻하는 것 |
|---|---|
| `members` | 회원 한 명 (#2와 같음) |
| `matches` | 대국 하나의 설정 |
| `match_players` | 대국의 자리 하나. 대국마다 4줄 |
| `rounds` | 국 하나의 패보 (`KifuRound`) |
| `round_results` | 끝난 국에서 사람 한 명의 성적. 패보에서 다시 구할 수 있지만 전적 집계용으로 둠 |

### 신원

| 값 | 뜻 | 누가 아나 |
|---|---|---|
| `seat_token` | 이 대국의 이 자리. 재접속에 씀 | 그 자리에 앉은 사람 |
| `player_id` | 전적의 주인. 가입하지 않아도 브라우저마다 하나 있고, 가입하면 그대로 회원 번호가 됨 (#2 방식) | 본인 |

둘 다 아는 것만으로 권한이 되는 **비밀 값**입니다. 같은 대국의 다른 사람에게 보내거나 로그에 남기지 않습니다.

### 규칙

- 대국의 한 번 저장(설정, 자리, 국)은 트랜잭션 하나로 씁니다.
- 끝나지 않은 대국은 전적에 넣지 않습니다.
- 혼자 치던 판을 그만두면 지웁니다. 같이 치던 판은 한 사람이 나가도 남깁니다.
- 사람이 둘 이상인 대국의 패보는 끝난 뒤에만 보여 줍니다.
- 다른 기기에서 로그인하면 하던 판의 세션 id와 `seat_token`을 본인에게 돌려줘서 이어 칩니다 (24시간 안에 손댄 판).
- 한 사람이 같은 대국의 두 자리에 앉으면(탭 두 개) 전적은 먼저 앉은 자리에만 남깁니다.
- **회원 탈퇴:** #2는 그 회원의 대국을 지우지만, 같이 친 사람의 전적까지 사라지므로 바꿉니다. 사람이 그 회원뿐인 대국만 지우고, 나머지는 자리의 `player_id`를 비우고 이름을 '탈퇴한 회원'으로 바꿉니다.

## #2에서 옮길 때 바뀌는 것

| #2 | 여기 |
|---|---|
| `matches.player_id`, `human_seat`, `final_rank`, `final_score` | `match_players` |
| `matches.skill` | `matches.mind.skill` |
| `matches.level` | `match_players.bot_level` |
| `rounds.peek`의 `caughtBy`, `accused` | `rounds.penalties` |
| `rounds.peek`의 `peeksLeft`, `seen` | `rounds.peek`의 `left`, `seen` |
| `rounds.won` 등 성적 | `round_results` |

## #2와 맞춘 것 (2026-12-23)

- 난이도는 봇 강도와 하나로 합칩니다. 3D 화면은 난이도 하나를 고르고 봇 셋에 같은 강도를 넣습니다.
- 벌점은 위의 세 가지로 충분합니다.
- 봇의 시선과 진행 중이던 손동작은 저장하지 않고 새로 시작합니다. 제한 시간 설정은 브라우저가 기억했다가 다시 보냅니다.
