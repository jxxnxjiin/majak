/** 디버그용 텍스트 출력 (3D 붙이기 전까지 이걸로 판을 본다) */
import { kindName, kindOf, tileToString, tilesToString, type Kind, type TileId } from '../core/tiles.ts';
import type { GameEvent, RoundResult, RoundState, WinFlags } from '../core/round.ts';
import type { Meld } from '../core/hand.ts';

const WIND = ['東', '南', '西', '北'];
const windName = (k: Kind) => WIND[k - 27];
// 자패(南 등)는 전각이라 '9s' 와 같은 2칸
export const t = (tile: TileId) => {
  const k = kindOf(tile);
  return k >= 27 ? kindName(k) : tileToString(tile);
};

const FLAG_NAMES: Record<keyof WinFlags, string> = {
  tsumo: '', riichi: '리치', doubleRiichi: '더블리치', ippatsu: '일발', rinshan: '영상개화', chankan: '창깡',
  haitei: '해저', houtei: '하저', tenhou: '천화', chiihou: '지화',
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
  if (r.type === 'win') {
    return r.wins
      .map((w) => {
        const flags = (Object.keys(FLAG_NAMES) as (keyof WinFlags)[]).filter((f) => w.flags[f] && FLAG_NAMES[f]).map((f) => FLAG_NAMES[f]);
        const how = w.from === null ? '쯔모' : `론 ← 좌석 ${w.from}`;
        return `좌석 ${w.winner} ${how} (${t(w.tile)})${flags.length ? ' ' + flags.join('·') : ''}`;
      })
      .join(' / ');
  }
  if (r.reason === 'exhaustive') {
    return `황패유국. 텐파이: ${r.tenpai.length ? r.tenpai.map((s) => `좌석 ${s}`).join(', ') : '없음'}`;
  }
  return `도중유국: ${ABORT_NAMES[r.reason]}`;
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
      const lines = [`>>> ${formatResult(r)}`];
      if (r.type === 'win') {
        for (const w of r.wins) lines.push(`    좌석 ${w.winner}: ${handString(s, w.winner)}${w.from !== null ? ` + ${t(w.tile)}` : ''}`);
      } else if (r.reason === 'exhaustive') {
        for (const seat of r.tenpai) lines.push(`    좌석 ${seat}: ${handString(s, seat)}`);
      }
      return lines.join('\n');
    }
  }
}
