import { CanvasTexture, Mesh, MeshBasicMaterial, PlaneGeometry, SRGBColorSpace } from 'three';
import { damask } from '../shared/mesh.js';

// 자락마다 방향이 다른 매화 가지를 놓고 금사를 둘러 준다.
export function embroider(material) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1024;
  const ctx = canvas.getContext('2d');
  function flower(x, y, r, pink) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(x);
    ctx.scale(r, r * .88);
    for (let i = 0; i < 5; i++) {
      ctx.rotate(Math.PI * .4);
      const dye = ctx.createLinearGradient(0, 0, 0, 1);
      dye.addColorStop(0, '#d34959');
      dye.addColorStop(.68, pink ? '#ff9999' : '#ffe3cd');
      dye.addColorStop(1, '#fff0cc');
      ctx.fillStyle = dye;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.bezierCurveTo(-.68, .57, -.4, 1.12, 0, .94);
      ctx.bezierCurveTo(.4, 1.12, .68, .57, 0, 0);
      ctx.fill();
      ctx.fillStyle = '#ffcc63';
      ctx.beginPath();
      ctx.arc(0, .24, .078, 0, 7);
      ctx.fill();
    }
    ctx.restore();
  }
  for (let i = 0; i < 2; i++) {
    ctx.save();
    ctx.translate(i * 1024, 0);
    ctx.scale(i ? -1 : 1, 1);
    ctx.strokeStyle = '#f5c070';
    ctx.lineWidth = 6;
    ctx.strokeRect(7, 0, 498, 1011);
    ctx.strokeStyle = '#f38177';
    ctx.lineWidth = 3;
    ctx.strokeRect(16, 0, 480, 998);
    ctx.translate(0, -i * 13);
    ctx.fillStyle = '#eeaf61';
    for (const [x, y, angle] of [[165,891,-.75],[249,801,-1],[296,735,-.57],[295,870,.62],[220,871,.4]]) {
      ctx.beginPath();
      ctx.ellipse(x, y, 6, 19, angle, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = '#e19b53';
    ctx.lineWidth = 5;
    ctx.stroke(new Path2D('M78 947 Q189 915 232 831 T357 708 M198 885 Q255 866 321 876 M272 766 L267 716'));
    if (!i) {
      ctx.stroke(new Path2D('M351 711 Q385 660 334 579 M366 641 L401 609'));
      flower(367, 649, 25, true);
      flower(337, 581, 34, false);
      flower(402, 606, 18, true);
    }
    for (const [x, y, r, pink] of [[125,926,24],[188,891,43,1],[228,829,27],[280,771,51],[330,881,32],[267,709,19,1],[359,704,24,1]]) {
      flower(x, y, r, pink);
    }
    ctx.restore();
  }
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  map.flipY = false;
  material.map = map;
  damask(material, 1.45);
  const weave = material.onBeforeCompile;
  material.customProgramCacheKey = () => 'myomyo-skirt';
  material.onBeforeCompile = shader => {
    weave(shader);
    // 자수의 밝은 실은 바탕 비단의 정점 색에 물들지 않는다.
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', '')
      .replace('#include <color_fragment>', `
        #include <color_fragment>
        vec4 stitch = texture2D(map, vMapUv);
        diffuseColor.rgb = mix(diffuseColor.rgb, stitch.rgb, stitch.a);
      `);
  };
}

// 전신 무대에서 구두 밑창에 닿는 그림자.
export function contactShadow() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext('2d');
  ctx.translate(128, 128);
  function shade(x, y, w, d, opacity) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(w, d);
    const fade = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    fade.addColorStop(0, `rgba(0,0,0,${opacity})`);
    fade.addColorStop(1, 'transparent');
    ctx.fillStyle = fade;
    ctx.fillRect(-1, -1, 2, 2);
    ctx.restore();
  }
  shade(0, 0, 126, 112, .48);
  shade(-23, -6, 31, 57, .85);
  shade(23, 6, 31, 57, .85);
  const shadow = new Mesh(new PlaneGeometry(2.76, 2.76), new MeshBasicMaterial({
    map: new CanvasTexture(canvas), transparent: true, depthWrite: false,
  }));
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.set(0, -3.181, -.16);
  return shadow;
}
