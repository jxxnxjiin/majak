// 한 번 그려서 3D 벽 텍스처와 2D 배경으로 함께 쓴다.
export function drawBackdrop(g, theme, width, height) {
  g.save();
  g.scale(width / 1440, height / 600);
  let seed = 724;
  const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  function rect(color, x, y, w, h) {
    g.fillStyle = color;
    g.fillRect(x, y, w, h);
  }
  function oval(color, x, y, w, h = w) {
    g.fillStyle = color;
    g.beginPath(); g.ellipse(x, y, w, h, 0, 0, 2 * Math.PI); g.fill();
  }
  function line(color, size, x, y, ...points) {
    g.beginPath(); g.moveTo(x, y);
    for (let i = 0; i < points.length; i += 2) g.lineTo(points[i], points[i + 1]);
    g.strokeStyle = color; g.lineWidth = size; g.stroke();
  }
  function fade(y, h, ...colors) {
    const f = g.createLinearGradient(0, y, 0, y + h);
    colors.forEach((color, i) => f.addColorStop(i / (colors.length - 1), color));
    return f;
  }
  function glow(x, y, radius, color) {
    const light = g.createRadialGradient(x, y, 0, x, y, radius);
    light.addColorStop(0, color); light.addColorStop(1, color.slice(0, 7) + '00');
    rect(light, x - radius, y - radius, 2 * radius, 2 * radius);
  }
  function sign(text, color, x, y, size) {
    g.save();
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = '900 ' + size + 'px "Noto Serif KR", serif';
    g.shadowBlur = 18 * width / 1440; g.shadowColor = color;
    g.strokeStyle = color; g.lineWidth = 3;
    g.strokeText(text, x, y); g.strokeText(text, x, y);
    g.fillStyle = '#fffcf1'; g.fillText(text, x, y);
    g.restore();
  }
  function lantern(x, y) {
    rect('#241012', x - 2, 0, 4, y);
    glow(x, y, 186, '#ff752884');
    rect('#230f0c', x - 24, y - 64, 48, 128);
    oval(fade(y - 58, 116, '#941d15', '#ff9b46', '#ffe1a2', '#ff8038', '#971910'), x, y, 38, 58);
    for (let i = -9; i <= 9; i++) {
      const r = 38 * Math.sqrt(1 - (i * 6 / 58) ** 2);
      rect('#67201477', x - r, y + i * 6, 2 * r, 1.4);
    }
    glow(x, y, 62, '#ffffac55');
  }

  if (theme === 'ryokan') {
    rect(fade(0, 500, '#29192b', '#c27d82', '#ffc590', '#654042'), 0, 0, 1440, 600);
    glow(910, 170, 180, '#ffe2b299');
    oval('#fff0ce', 910, 170, 62);
    for (let layer = 0; layer < 3; layer++) {
      g.fillStyle = ['#80525f', '#543649', '#271f33'][layer];
      g.beginPath(); g.moveTo(0, 600);
      for (let x = 0; x <= 1440; x += 3) {
        const y = 270 + 57 * layer + Math.sin(x / 80 + layer * 4) * 43 + Math.sin(x / 25) * 8 + rand() * 12;
        g.lineTo(x, y);
      }
      g.lineTo(1440, 600); g.fill();
    }
    for (const x of [0, 1080]) {
      rect(fade(0, 460, '#54292c', '#edac65', '#683434'), x, 0, 360, 460);
      for (let i = 0; i < 360; i += 45) rect('#38191a', x + i, 0, 5, 460);
      for (let y = 0; y < 460; y += 76) rect('#38191a', x, y, 360, 5);
    }
    for (let x = 0; x <= 1440; x += 360) rect('#241219', x - 12, 0, 24, 470);
    for (const side of [0, 1]) {
      g.save();
      if (side) { g.translate(1440, -52); g.scale(-1, 1); }
      line('#301724', 19, 315, 416, 408, 197, 492, 140);
      line('#301724', 9, 381, 261, 489, 220, 566, 153, 638, 136);
      for (let i = 0; i < 26; i++) {
        const x = 355 + rand() * 294, y = 90 + rand() * 144 - (x - 455) * 0.26;
        line('#3c1b26', 3, 438, 184, x, y);
        for (let j = 0; j < 22; j++) {
          oval(['#ac486b', '#ee8fa0', '#ffc8c8', '#fff2dd'][j % 4], x + 50 * rand() - 25, y + 38 * rand() - 19, 1 + rand() * 5, 3);
        }
      }
      g.restore();
    }
    lantern(232, 161); lantern(1210, 207);
    rect('#261820', 0, 440, 1440, 160);
    for (let x = 0; x < 1440; x += 11) rect('#553031', x, 455, 4, 145);
  } else if (theme === 'hongkong') {
    rect(fade(0, 480, '#080d29', '#354271', '#e45377'), 0, 0, 1440, 600);
    for (let layer = 0; layer < 3; layer++) {
      for (let x = -20; x < 1440;) {
        const w = 42 + rand() * 78, y = 38 + layer * 104 + rand() * 184;
        const color = ['#223858', '#15203c', '#080d20'][layer];
        rect(color, x, y, w, 600); rect(color, x + 6, y - 14, w / 2, 14);
        rect(color, x + 10, y - 48, 2, 44); oval('#ff647d', x + 11, y - 48, 2);
        const light = ['#5af5ff', '#ffa76f', '#ffe6bf', '#9bbcff'][Math.floor(rand() * 4)];
        for (let j = y + 7; j < 540; j += 13) {
          for (let i = x + 5; i < x + w - 7; i += 10) {
            if (rand() > 0.48) rect(light + (rand() > 0.65 ? 'db' : '55'), i, j, 6, 5);
          }
        }
        x += w + rand() * 22;
      }
    }
    for (const [x, text, color] of [[325, '九龍', '#ff1959'], [1087, '夜上海', '#04d4ff']]) {
      glow(x, 209, 256, color + '88');
      rect('#130e2b', x - 44, 89, 88, text.length * 73 + 20);
      g.strokeStyle = color; g.lineWidth = 3; g.strokeRect(x - 40, 93, 80, text.length * 73 + 12);
      [...text].forEach((c, i) => sign(c, color, x, 135 + i * 73, 54));
    }
    rect(fade(0, 530, '#05153388', '#17254022', '#04091d'), 0, 0, 1440, 600);
    for (let i = 0; i < 2200; i++) {
      const x = rand() * 1440, y = rand() * 520;
      line('#c7faff37', rand() + 0.4, x, y, x + 4, y - 2 - rand() ** 5 * 58);
      oval('#cbe7ff65', x, y, rand() * 1.3, 1.5);
    }
    for (let x = 0; x <= 1440; x += 240) {
      rect('#090b19', x - 8, 0, 17, 540); rect('#47709e', x - 9, 0, 2, 540);
    }
    rect('#070b1c', 0, 492, 1440, 108);
  } else if (theme === 'casino') {
    const gold = fade(0, 490, '#613723', '#ffdb82', '#876233', '#fbb452');
    rect(fade(0, 480, '#1c0619', '#67132b', '#1e0410'), 0, 0, 1440, 600);
    for (let x = 0; x < 1440; x += 23) rect('#10030f44', x, 0, 10, 600);
    for (const x of [135, 535, 905, 1305]) {
      rect(gold, x - 50, 0, 100, 600);
      rect(fade(0, 500, '#3d302c', '#c3a88a', '#55423c'), x - 45, 0, 90, 600);
      for (let j = 0; j < 34; j++) {
        const y = rand() * 540;
        line('#32192350', rand() * 3, x - 45, y, x - 7, y + 32, x + 11, y + 26, x + 45, y + 55);
      }
      rect('#28171b77', x + 21, 0, 24, 600);
      for (const y of [64, 82, 461, 481]) rect(gold, x - 59, y, 118, 12);
    }
    for (const x of [335, 720, 1105]) {
      glow(x, 176, 212, '#ff992566');
      rect(gold, x - 3, 0, 6, 188);
      for (let i = -5; i <= 5; i++) {
        const dx = i * 21, y = 211 - i * i * 2.6;
        line(gold, 4, x, 95, x + dx * 0.66, y, x + dx, y - 9);
        for (let j = 0; j < 6 - Math.abs(i); j++) oval('#ffdf96', x + dx, y + j * 10, 3, 5);
        glow(x + dx, y - 20, 40, '#ffa328ee');
        oval('#fffbd4', x + dx, y - 20, 4, 10);
      }
    }
  } else if (theme === 'cyber') {
    rect(fade(0, 520, '#070924', '#261150', '#09142c'), 0, 0, 1440, 600);
    for (let i = -15; i <= 15; i++) line('#635af65e', 1.5, 720 + i * 55, 0, 720 + i * 135, 600);
    for (let y = 0; y < 600; y += 22 + y / 8) rect('#2cd9ff4d', 0, y, 1440, 2);
    for (const side of [0, 1]) {
      const color = side ? '#fe37b5' : '#07f4ff';
      g.save();
      if (side) { g.translate(1440, 0); g.scale(-1, 1); }
      glow(376, 170, 365, color + '48');
      for (let i = 0; i < 3; i++) {
        const x = 55 + i * 39;
        line(color, 6 - 2 * i, x, 0, x + 135, 300, x + 371, 300, x + 504, 442, x + 504, 600);
      }
      for (let i = 0; i < 26; i++) rect(color, 261 + i * 9, 232, 5, 4 + rand() * 26);
      g.restore();
      sign(side ? '電脳' : '雀宮', color, side ? 1072 : 368, 165, 83);
    }
    for (let y = 0; y < 600; y += 5) rect('#06051a44', 0, y, 1440, 2);
  } else {
    rect('#160e10', 0, 0, 1440, 600);
    for (let y = 0; y < 600; y += 29) {
      for (let x = -(y % 2) * 39; x < 1440; x += 78) {
        rect('hsl(14 35% ' + (10 + rand() * 9) + '%)', x, y, 75, 26);
      }
    }
    for (let x = 0; x <= 1440; x += 240) rect('#1b0f0b', x - 7, 0, 14, 600);
    for (const [x, y, angle, label] of [[261, 214, -0.08, '酒'], [958, 98, 0.06, '龍'], [1080, 151, -0.09, '東']]) {
      g.save(); g.translate(x, y); g.rotate(angle);
      rect('#b1936b', 0, 0, 104, 144); rect('#6f2b1d', 6, 7, 92, 13);
      oval('#953521', 53, 69, 37);
      g.fillStyle = '#eed0a0'; g.font = 'bold 54px serif'; g.fillText(label, 26, 87);
      for (let y = 115; y < 140; y += 6) rect('#593323', 7, y, rand() * 45 + 40, 3);
      g.restore();
    }
    glow(474, 147, 260, '#ff310053');
    sign('麻雀', '#ff351d', 474, 147, 98);
    lantern(152, 139); lantern(871, 198); lantern(1240, 125);
    rect(fade(376, 70, '#985334', '#351910', '#140908'), 0, 376, 1440, 224);
    for (const x of [91, 128, 187, 453, 939, 978, 1164, 1225, 1264, 1303]) {
      const h = 42 + rand() * 53, color = rand() > 0.5 ? '#15372a' : '#572713';
      rect(color, x - 14, 379 - h, 28, h);
      oval(color, x, 379 - h, 14, 11);
      rect(color, x - 6, 350 - h, 12, 28);
      rect('#a77838', x - 7, 347 - h, 14, 6);
      rect('#dfb27c', x - 13, 386 - h, 26, 31);
      oval('#832817', x, 401 - h, 7, 10);
      rect('#fff3be59', x - 9, 378 - h, 3, h - 5);
    }
    for (const x of [238, 515, 1030, 1100]) {
      rect('#baa384', x, 345, 33, 35); oval('#e7c89d', x + 16, 345, 17, 5); oval('#432315', x + 16, 345, 14, 3);
    }
    oval('#9b8176', 356, 381, 42, 11); oval('#2d2121', 356, 377, 37, 9);
    line('#d7c4ad', 7, 355, 376, 404, 361); oval('#ff6239', 355, 376, 4);
  }
  rect(fade(0, 600, '#05041955', '#00000000', '#05020b40', '#05030ae6'), 0, 0, 1440, 600);
  g.restore();
}
