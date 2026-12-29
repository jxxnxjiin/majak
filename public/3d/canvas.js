/** WebGL 없이 같은 패 배치를 투영한다. 움직임이 끝나면 다음 입력까지 그리기를 멈춘다. */
import { drawBackdrop } from './venues.js';
import { faceCanvas } from './faces.js';
import { SEATED, portraitOf } from './characters/index.js';
import { portrait } from './characters/portrait.js';
import { plates, positionCenter } from './hud.js';
import { handStrip, relOf, W, H, isRed } from './layout.js';

const colors = {
  alley: ['#136254', '#04251e', '#8e2031'],
  ryokan: ['#537359', '#1c3432', '#8e4337'],
  hongkong: ['#1c6075', '#101b3c', '#54276d'],
  casino: ['#813848', '#380f20', '#2c3148'],
  cyber: ['#174567', '#110d2c', '#3750a0'],
};

export async function createStage({ theme, me, zoom, calmMotion }) {
  const canvas = document.createElement('canvas'),
    g = canvas.getContext('2d', { alpha: false });
  const background = document.createElement('canvas');
  const [felt, deep, back] = colors[theme];
  const gold = theme === 'cyber' ? '#50ffff' : '#ffd68b';
  const images = await Promise.all(
    SEATED.map(async (id) => {
      const img = new Image();
      img.src = portraitOf(id);
      await img.decode();
      return img;
    }),
  );
  const home = { yaw: 0, pitch: -0.44 },
    look = { ...home };
  const faces = new Map(),
    moving = new Map();
  const weave = document.createElement('canvas');
  weave.width = weave.height = 96;
  const thread = weave.getContext('2d');
  for (let x = 0; x < 96; x++)
    for (let y = 0; y < 96; y++) {
      thread.fillStyle = Math.sin(x * 925 + y * y * 817 + x * y) > 0 ? '#d2ffe80b' : '#00000010';
      thread.fillRect(x, y, 1, 1);
    }
  const fabric = g.createPattern(weave, 'repeat');
  let view,
    items = [],
    hand = [],
    heads = [],
    flash,
    pending = false;
  let w, h, scale, sy;
  function redraw() {
    if (!pending) requestAnimationFrame(draw);
    pending = true;
  }
  function resize() {
    w = innerWidth;
    h = innerHeight;
    const ratio = Math.min(1.5, devicePixelRatio, Math.sqrt(2200000 / (w * h)));
    canvas.width = background.width = Math.round(w * ratio);
    canvas.height = background.height = Math.round(h * ratio);
    canvas.style.width = w + 'px';
    canvas.style.height = h + 'px';
    const bg = background.getContext('2d');
    bg.scale(ratio, ratio);
    bg.fillStyle = '#0e0807';
    bg.fillRect(0, 0, w, h);
    drawBackdrop(bg, theme, w, h * 0.58);
    if (theme === 'ryokan') {
      bg.fillStyle = '#aa9157';
      bg.fillRect(0, h * 0.58, w, h * 0.42);
      for (let i = h * 0.58; i < h; i += 3) {
        bg.fillStyle = '#3c2c2026';
        bg.fillRect(0, i, w, 1);
      }
    }
    g.setTransform(ratio, 0, 0, ratio, 0, 0);
    redraw();
  }
  function project(x, z) {
    const perspective = 1 / (1 - z * 0.048);
    return [
      w / 2 + x * scale * perspective + Math.max(-0.55, Math.min(0.55, look.yaw)) * (z - 3.45) * scale * 0.22,
      h * 0.536 + z * sy * perspective + Math.max(-0.28, Math.min(0.28, look.pitch - home.pitch)) * (3.45 - z) * sy * 0.28,
    ];
  }
  function board(size, color) {
    g.beginPath();
    for (const [x, z] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ])
      g.lineTo(...project(x * size, z * size));
    g.closePath();
    g.fillStyle = color;
    g.fill();
  }
  function stone(p, now, strip) {
    const [x, z] = [
      [p.x, p.z],
      [p.z, -p.x],
      [-p.x, -p.z],
      [-p.z, p.x],
    ][p.rel];
    let [px, py] = project(x, z);
    const mine = p.zone === 'hand' && !p.rel;
    const upright = p.pose === 'stand' || p.pose === 'lean';
    const hidden = p.id === null || p.pose === 'down';
    const side = !!(p.rel % 2) !== !!p.side;
    const factor = 1 / (1 - z * 0.048);
    let width = scale * (side ? H : W) * factor;
    let height = sy * (side ? W : H) * factor * factor;
    if (mine && upright) {
      width = strip.tile;
      // 부로가 늘어도 왼쪽 첫 패가 화면 밖으로 나가지 않는다.
      px = strip.x(p, view.hand.melds.length);
      height = width * 1.35;
      py = strip.y - (p.y - 0.28) * height * 1.7;
    } else if (upright && !side) height *= 1.3;
    if (p.zone === 'wall' || p.zone === 'meld') py -= (p.y - 0.145) * sy * 0.48;
    const anim = moving.get(p.key);
    let tilt = 0;
    if (anim) {
      const t = Math.max(0, (now - anim.start) / anim.duration);
      if (t >= 1) moving.delete(p.key);
      else {
        const origin = project(anim.x, anim.z);
        const left = (1 - t) ** 3;
        px += (origin[0] - px) * left;
        py +=
          (origin[1] - py) * left - Math.sin(t * Math.PI) * sy * 0.82 - Math.max(0, Math.sin((t - 0.8) * Math.PI * 5)) * sy * 0.09 * (t > 0.8);
        tilt = Math.sin(t * Math.PI) * 0.19;
      }
    }
    if (mine) hand.push({ x: px, y: py, w: width, h: height, id: p.id });
    g.save();
    g.translate(px, py);
    g.rotate(tilt);
    const radius = Math.max(1, Math.min(width, height) * 0.09);
    const rect = (color, depth, extra = 0) => {
      g.fillStyle = color;
      g.beginPath();
      g.roundRect(-width / 2 - extra, -height / 2 + depth - extra, width + 2 * extra, height + 2 * extra, radius);
      g.fill();
    };
    const depth = Math.max(2, Math.min(width, height) * 0.17);
    rect('#0007', depth + 2, 0.8);
    rect(hidden ? '#e0cb9e' : '#956742', depth);
    rect(hidden ? '#631425' : '#c1a782', 1);
    const rim = p.selected ? '#ffe394' : { call: '#ff5430', same: '#61dbff', last: '#ffffff', dora: '#ffaf29' }[p.mark];
    if (rim) {
      g.shadowColor = rim;
      g.shadowBlur = 11;
      rect(rim, 0, 1);
      g.shadowBlur = 0;
    }
    rect(hidden ? back : '#fff1d6', 0, rim ? -1.5 : -0.45);
    g.fillStyle = '#ffffff55';
    g.fillRect(1 - width / 2, 1 - height / 2, width - 2, 1);
    if (!hidden) {
      const id = isRed(p.id) ? p.id : (p.id >> 2) * 4 + 1;
      if (!faces.has(id)) faces.set(id, faceCanvas(id));
      g.rotate(((p.rel + Number(p.side)) * Math.PI) / 2);
      const a = (side ? height : width) * 0.88,
        b = (side ? width : height) * 0.91;
      g.drawImage(faces.get(id), -a / 2, -b / 2, a, b);
    }
    g.restore();
  }
  function draw(now) {
    pending = false;
    g.drawImage(background, 0, 0, w, h);
    scale = Math.min(w * 0.105, h * 0.172) * zoom;
    sy = Math.min(h * 0.079, w * 0.125) * zoom;
    const turn = view?.phase.kind === 'turn' ? relOf(view.phase.seat, view.seat) : -1;
    const t = flash ? Math.max(0, (now - flash.start) / flash.duration) : 1;
    if (t >= 1) flash = null;
    const strength = flash ? Math.sin(Math.PI * t) : 0;

    board(4.43, '#331810');
    board(4.35, gold);
    board(4.31, '#643420');
    const cloth = g.createRadialGradient(w / 2, h * 0.49, 0, w / 2, h * 0.51, scale * 5.2);
    cloth.addColorStop(0, felt);
    cloth.addColorStop(1, deep);
    board(4.13, cloth);
    board(4.13, fabric);
    g.lineWidth = 1;
    g.strokeStyle = gold + '80';
    g.stroke();
    if (flash?.kind === 'riichi') {
      g.fillStyle = 'rgba(0,0,0,' + strength * 0.45 + ')';
      g.fillRect(0, 0, w, h);
    }
    const center = project(0, 0);
    if (!view) {
      g.save();
      g.translate(...center);
      g.scale(1, 0.68);
      for (const r of [0.75, 0.8]) {
        g.beginPath();
        g.arc(0, 0, r * scale, 0, 7);
        g.stroke();
      }
      g.fillStyle = gold;
      g.font = '900 ' + scale * 0.54 + 'px serif';
      g.textAlign = 'center';
      g.fillText('雀', 0, scale * 0.18);
      g.restore();
      return;
    }
    const radius = Math.min(w * 0.062, h * 0.072);
    heads = images.map((img, i) => {
      const rel = i + 1,
        side = rel !== 2;
      const x = side ? (rel === 1 ? 0.934 : 0.066) * w : w / 2 + look.yaw * w * 0.065;
      const y = side ? h * 0.31 : h * 0.115;
      const r = radius * (side ? 0.8 : 1) * (1 + (flash?.rel === rel ? strength * 0.28 : 0));
      g.save();
      g.translate(x, y);
      g.shadowColor = gold;
      g.shadowBlur = turn === rel ? 24 : 5;
      g.fillStyle = turn === rel ? gold : '#966237';
      g.beginPath();
      g.arc(0, 0, r + 2, 0, 7);
      g.fill();
      g.clip();
      g.shadowBlur = 0;
      g.fillStyle = '#28161b';
      g.fillRect(-r, -r, r * 2, r * 2);
      g.drawImage(img, -r, -r, r * 2, r * 2);
      g.restore();
      const plate = plates[rel];
      const left = Math.max(plate.offsetWidth / 2 + 5, Math.min(w - plate.offsetWidth / 2 - 5, x));
      plate.style.transform = 'translate(' + left + 'px,' + (y + r + 4) + 'px) translateX(-50%)';
      return { x, y, r, rel };
    });
    positionCenter(...center, Math.min(scale * 1.38, sy * 2.4), !view);
    hand = [];

    if (turn !== -1) {
      const [sx, sz] = [
        [0, 3.6],
        [3.6, 0],
        [0, -3.6],
        [-3.6, 0],
      ][turn];
      const [x, y] = project(sx, sz);
      const glow = g.createRadialGradient(x, y, 0, x, y, scale * 1.8);
      glow.addColorStop(0, gold + '55');
      glow.addColorStop(1, gold + '00');
      g.fillStyle = glow;
      g.fillRect(x - scale * 2, y - scale * 2, scale * 4, scale * 4);
    }
    for (let i = 0; i < 4; i++)
      if (view.riichi[(view.seat + i) % 4]) {
        g.save();
        g.translate(
          ...project(
            ...[
              [0, 0.84],
              [0.84, 0],
              [0, -0.84],
              [-0.84, 0],
            ][i],
          ),
        );
        g.rotate((i * Math.PI) / 2);
        const length = (i % 2 ? sy : scale) * 1.35;
        g.fillStyle = '#fff5e0';
        g.fillRect(-length / 2, -2, length, 4);
        g.fillStyle = '#be2112';
        g.fillRect(-2, -2, 4, 4);
        g.restore();
      }
    const strip = handStrip(w, h, zoom);
    for (const p of items) stone(p, now, strip);
    if (flash) {
      const [x, y] = flash.rel ? [heads[flash.rel - 1].x, heads[flash.rel - 1].y] : [w / 2, h * 0.8];
      g.fillStyle = flash.kind === 'ron' ? '#ff8050' : flash.kind === 'tsumo' ? '#87eaff' : gold;
      g.globalAlpha = 1 - t;
      for (let i = 0; i < 34; i++) g.fillRect(x + Math.cos(i * 2.4) * scale * t * 2, y + Math.sin(i * 2.4) * sy * t * 2, 3, 5);
      g.globalAlpha = 1;
    }
    if (moving.size || flash) redraw();
  }
  function react(rel, kind) {
    if (calmMotion.matches) return;
    flash = { rel, kind, start: performance.now(), duration: kind === 'yakuman' ? 1350 : 820 };
    redraw();
  }
  addEventListener('resize', resize);
  resize();
  return {
    canvas,
    home,
    look,
    myFace: portrait(me),
    redraw,
    react,
    zoom(value) {
      zoom = value;
      redraw();
    },
    observe(b) {
      look.yaw = 2 - b.rel;
      redraw();
    },
    botAt: (e) => heads.find((b) => Math.hypot(b.x - e.clientX, b.y - e.clientY) < b.r),
    tileAt: (e) => hand.find((b) => Math.abs(b.x - e.clientX) < b.w / 2 && Math.abs(b.y - e.clientY) < b.h / 2)?.id,
    win(rel, tsumo, yakuman) {
      react(rel, yakuman ? 'yakuman' : tsumo ? 'tsumo' : 'ron');
    },
    reset() {
      view = flash = null;
      items = [];
      hand = [];
      moving.clear();
      redraw();
    },
    sync(next, { snap = false, deal = false } = {}, v) {
      view = v;
      const previous = new Map(items.map((p) => [p.key, p]));
      if (snap) moving.clear();
      const now = performance.now();
      let index = 0;
      for (const p of next) {
        const old = previous.get(p.key);
        if (snap || old?.zone === p.zone) continue;
        const hand = p.zone === 'hand';
        if (p.zone === 'river' || hand) {
          const [x, z] = hand
            ? [0, -2.85]
            : [
                [0, 3.45],
                [3.45, 0],
                [0, -3.45],
                [-3.45, 0],
              ][p.rel];
          moving.set(p.key, { start: now + (deal ? (index++ % 13) * 26 : 0), duration: deal ? 310 : 350, x, z });
          if (p.riichi) react(p.rel, 'riichi');
        }
      }
      const keys = new Set(next.map((p) => p.key));
      for (const key of moving.keys()) if (!keys.has(key)) moving.delete(key);
      items = next.slice().sort((a, b) => Number(a.zone === 'hand' && !a.rel) - Number(b.zone === 'hand' && !b.rel) || a.y - b.y);
      redraw();
    },
  };
}
