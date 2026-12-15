/** 디버그용 텍스트 출력 (3D 붙이기 전까지 이걸로 판을 본다) */
import { kindName, kindOf, tileToString, tilesToString, type Kind, type TileId } from '../core/tiles.ts';
import type { GameEvent, RoundResult, RoundState, Settlement, WinInfo } from '../core/round.ts';
import { YAKU_NAMES, type ScoreResult } from '../core/scoring/score.ts';
import type { MatchState, RoundSummary } from '../core/match.ts';
import type { Meld } from '../core/hand.ts';

const WIND = ['東', '南', '西', '北'];
const windName = (k: Kind) => WIND[k - 27];
// 자패(南 등)는 전각이라 '9s' 와 같은 2칸
export const t = (tile: TileId) => {
  const k = kindOf(tile);
  return k >= 27 ? kindName(k) : tileToString(tile);
};

const ABORT_NAMES = {
  sanchahou: '산가호 (트리플론)',
  kyuushu: '구종구패',
  suufon: '사풍연타',
  suucha_riichi: '사가리치',
  suukaikan: '사깡유국',
};

const MELD_NAMES: Record<Meld['type'], string> = { chi: '치', pon: '퐁', minkan: '명깡', ankan: '안깡', kakan: '가깡' };

export function formatMeld(m: Meld): string {
  return `${MELD_NAMES[m.type]}[${m.tiles.map(t).join('')}]`;
}

export function formatResult(r: RoundResult): string {
  if (r.type === 'win') return r.wins.map(formatWin).join(' / ');
  if (r.reason === 'exhaustive') {
    const nagashi = r.nagashi.length ? ` 유국만관: ${r.nagashi.map((s) => `좌석 ${s}`).join(', ')}` : '';
    return `황패유국. 텐파이: ${r.tenpai.length ? r.tenpai.map((s) => `좌석 ${s}`).join(', ') : '없음'}${nagashi}`;
  }
  return `도중유국: ${ABORT_NAMES[r.reason]}`;
}

export const LIMIT_NAMES = { mangan: '만관', haneman: '하네만', baiman: '배만', sanbaiman: '삼배만', yakuman: '역만', kazoe: '헤아림 역만' };

export function formatScore(sc: ScoreResult): string {
  const yaku = sc.yaku.map((y) => (y.yakuman ? `${YAKU_NAMES[y.id]}${y.yakuman > 1 ? `(${y.yakuman}배)` : ''}` : `${YAKU_NAMES[y.id]} ${y.han}`));
  const dora = [sc.dora && `도라 ${sc.dora}`, sc.aka && `적도라 ${sc.aka}`, sc.ura && `우라 ${sc.ura}`].filter(Boolean);
  const size = sc.yakuman ? LIMIT_NAMES[sc.limit!] : `${sc.han}판 ${sc.fu}부${sc.limit ? ` ${LIMIT_NAMES[sc.limit]}` : ''}`;
  return `${[...yaku, ...dora].join(', ')} → ${size}`;
}

function formatWin(w: WinInfo): string {
  const how = w.from === null ? '쯔모' : `론 ← 좌석 ${w.from}`;
  const pao = w.pao !== null ? ` (책임지불: 좌석 ${w.pao})` : '';
  return `좌석 ${w.winner} ${how} ${t(w.tile)}: ${formatScore(w.score)}${pao}`;
}

export function formatDeltas(st: Settlement | { deltas: readonly number[] }): string {
  return st.deltas.map((d, i) => `${i}:${d > 0 ? '+' : ''}${d}`).join('  ');
}

const roundName = (idx: number, honba: number) => `${WIND[Math.floor(idx / 4)]}${(idx % 4) + 1}국 ${honba}본장`;

export function formatRoundSummary(r: RoundSummary): string {
  return `${roundName(r.roundIndex, r.honba).padEnd(8)} ${formatResult(r.result)}\n           점수 변화 ${formatDeltas(r)}  → ${r.scoresAfter.join(' / ')}`;
}

export function formatMatchEnd(m: MatchState, rank: readonly number[]): string {
  return `=== 종국 ===\n` + rank.map((seat, i) => `  ${i + 1}위 좌석 ${seat}: ${m.scores[seat]}`).join('\n');
}

function handString(s: RoundState, seat: number): string {
  const h = s.hands[seat];
  return tilesToString(h.concealed) + (h.melds.length ? ' ' + h.melds.map(formatMeld).join(' ') : '');
}

export function formatEvent(e: GameEvent, s: RoundState): string | null {
  switch (e.type) {
    case 'start':
      return [
        `=== ${windName(e.roundWind)}${e.roundNumber}국 ${e.honba}본장  친: 좌석 ${e.dealer}  도라표시: ${t(e.doraIndicator)} ===`,
        ...s.hands.map((_, i) => `  좌석 ${i}: ${handString(s, i)}`),
      ].join('\n');
    case 'draw':
      return e.rinshan ? `  [${e.seat}] 영상패 쯔모 ${t(e.tile)}` : null;
    case 'discard': {
      const mark = e.riichi ? '(리치!)  ' : e.tsumogiri ? '(쯔모기리)' : '          ';
      return `  [${e.seat}] 타 ${t(e.tile)} ${mark}  손: ${handString(s, e.seat)}`;
    }
    case 'call':
      return `  [${e.seat}] ${formatMeld(e.meld)}`;
    case 'riichi':
      return null; // 선언 줄에 이미 표시
    case 'dora':
      return `  깡도라 표시: ${t(e.indicator)}`;
    case 'end': {
      const r = e.result;
      const lines = [`>>> ${formatResult(r)}`, `    점수 변화 ${formatDeltas(e.settlement)}`];
      if (r.type === 'win') {
        for (const w of r.wins) lines.push(`    좌석 ${w.winner}: ${handString(s, w.winner)}${w.from !== null ? ` + ${t(w.tile)}` : ''}`);
      } else if (r.reason === 'exhaustive') {
        for (const seat of r.tenpai) lines.push(`    좌석 ${seat}: ${handString(s, seat)}`);
      }
      return lines.join('\n');
    }
  }
}
