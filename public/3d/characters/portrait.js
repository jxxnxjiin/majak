import { portraitOf, defOf } from './index.js';
import { paintFace } from './paint.js';

export function portrait(me) {
  if (me.animal) return portraitOf(me.animal);
  const c = document.createElement('canvas');
  c.width = c.height = 192;
  const g = c.getContext('2d');
  g.fillStyle = '#' + me.recipe.hairColor.toString(16).padStart(6, '0');
  g.fillRect(0, 0, 192, 192);
  g.fillStyle = '#' + me.recipe.skin.toString(16).padStart(6, '0');
  g.beginPath();
  g.ellipse(96, 104, 73, 82, 0, 0, 7);
  g.fill();
  g.drawImage(paintFace(defOf(me).paint, { gaze: 'away' }, 192).color, 12, 19, 168, 168);
  return c.toDataURL();
}
