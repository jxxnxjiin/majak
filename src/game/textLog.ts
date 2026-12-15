/** 디버그용 텍스트 출력 (3D 붙이기 전까지 이걸로 판을 본다) */
import { kindName, kindOf, tileToString, tilesToString, type Kind, type TileId } from '../core/tiles.ts';
import type { GameEvent, RoundResult, RoundState } from '../core/round.ts';

const WIND = ['東', '南', '西', '北'];
const windName = (k: Kind) => WIND[k - 27];
const t = (tile: TileId) => {
  const k = kindOf(tile);
  return k >= 27 ? kindName(k) : tileToString(tile);
};

export function formatResult(r: RoundResult): string {
  switch (r.type) {
    case 'tsumo':
      return `쯔모 화료! 좌석 ${r.winner} (${t(r.tile)})`;
    case 'ron':
      return `론! ${r.winners.map((w) => `좌석 ${w}`).join(', ')} ← 좌석 ${r.loser} (${t(r.tile)})`;
    case 'ryuukyoku':
      return r.reason === 'exhaustive'
        ? `황패유국. 텐파이: ${r.tenpai.length ? r.tenpai.map((s) => `좌석 ${s}`).join(', ') : '없음'}`
        : '산가호 (트리플론) 유국';
  }
}

export function formatEvent(e: GameEvent, s: RoundState): string | null {
  switch (e.type) {
    case 'start':
      return [
        `=== ${windName(e.roundWind)}${e.roundNumber}국 ${e.honba}본장  친: 좌석 ${e.dealer}  도라표시: ${t(e.doraIndicator)} ===`,
        ...s.hands.map((h, i) => `  좌석 ${i}: ${tilesToString(h.concealed)}`),
      ].join('\n');
    case 'draw':
      return null; // 타패 줄에 같이 출력
    case 'discard': {
      const hand = tilesToString(s.hands[e.seat].concealed);
      // 자패(南 등)는 전각이라 '9s' 와 같은 2칸
      return `  [${e.seat}] 타 ${t(e.tile)} ${e.tsumogiri ? '(쯔모기리)' : '          '}  손: ${hand}`;
    }
    case 'end': {
      const r = e.result;
      const lines = [`>>> ${formatResult(r)}`];
      const show = r.type === 'tsumo' ? [r.winner] : r.type === 'ron' ? r.winners : r.tenpai;
      for (const seat of show) {
        const extra = r.type === 'ron' ? ` + ${t(r.tile)}` : '';
        lines.push(`    좌석 ${seat}: ${tilesToString(s.hands[seat].concealed)}${extra}`);
      }
      return lines.join('\n');
    }
  }
}
