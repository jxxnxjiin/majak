"""
gen.ts 가 만든 화료 손을 Python `mahjong` 라이브러리로 계산해서 우리 결과와 비교한다.

    node scripts/oracle/gen.ts 20000 seed | .venv/bin/python scripts/oracle/check.py

불일치가 있으면 최대 15개 출력하고 exit 1.
"""
import json
import sys

from mahjong.hand_calculating.hand import HandCalculator
from mahjong.hand_calculating.hand_config import HandConfig, OptionalRules
from mahjong.meld import Meld

OPTIONS = OptionalRules(
    has_open_tanyao=True,
    has_aka_dora=True,
    has_double_yakuman=True,
    kiriage=False,
    fu_for_open_pinfu=True,
    fu_for_pinfu_tsumo=False,
)

MELD_TYPES = {
    "chi": (Meld.CHI, True),
    "pon": (Meld.PON, True),
    "minkan": (Meld.KAN, True),
    "ankan": (Meld.KAN, False),
    "kakan": (Meld.SHOUMINKAN, True),
}


def python_result(h):
    melds = []
    tiles = list(h["concealed"])
    for m in h["melds"]:
        mtype, opened = MELD_TYPES[m["type"]]
        melds.append(Meld(meld_type=mtype, tiles=m["tiles"], opened=opened, called_tile=m.get("called")))
        tiles += m["tiles"]
    f = h["flags"]
    config = HandConfig(
        is_tsumo=f["tsumo"],
        is_riichi=f["riichi"] or f["doubleRiichi"],
        is_daburu_riichi=f["doubleRiichi"],
        is_ippatsu=f["ippatsu"],
        is_rinshan=f["rinshan"],
        is_chankan=f["chankan"],
        is_haitei=f["haitei"],
        is_houtei=f["houtei"],
        is_tenhou=f["tenhou"],
        is_chiihou=f["chiihou"],
        player_wind=h["seatWind"],
        round_wind=h["roundWind"],
        options=OPTIONS,
    )
    return HandCalculator.estimate_hand_value(
        tiles,
        h["winTile"],
        melds=melds,
        dora_indicators=h["doraIndicators"],
        ura_dora_indicators=h["uraIndicators"] or None,
        config=config,
    )


def main():
    total = 0
    scored = 0
    mismatches = []
    for line in sys.stdin:
        h = json.loads(line)
        total += 1
        ours = h["ours"]
        r = python_result(h)
        if r.error:
            if ours is not None:
                mismatches.append((h, f"python: {r.error}", ours))
            continue
        scored += 1
        theirs = {"han": r.han, "fu": r.fu, "total": r.cost["total"], "yaku": [y.name for y in r.yaku]}
        if ours is None:
            mismatches.append((h, theirs, "ours: no yaku"))
            continue
        is_yakuman = ours["yakuman"] > 0
        same = ours["total"] == theirs["total"] and (is_yakuman or (ours["han"] == theirs["han"] and ours["fu"] == theirs["fu"]))
        if not same:
            mismatches.append((h, theirs, ours))

    print(f"{total} hands, {scored} with yaku (python), {len(mismatches)} mismatches")
    for h, theirs, ours in mismatches[:15]:
        print("-" * 70)
        print("hand:", json.dumps({k: h[k] for k in ("concealed", "melds", "winTile", "seatWind", "roundWind")}))
        print("flags:", {k: v for k, v in h["flags"].items() if v})
        print("python:", theirs)
        print("ours:  ", ours)
    sys.exit(1 if mismatches else 0)


if __name__ == "__main__":
    main()
