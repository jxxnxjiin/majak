import { T, batch, group } from '../shared/mesh.js';
import { proxy, SCALE, seated, shadows } from '../shared/seated.js';
import { face } from './face.js';
import { hairdo } from './hair.js';
import { outfit, hand, upperArm, foreArm } from './costume.js';
import { meteor } from './meteor.js';

export function createHead() {
  const head=new T.Group(), inner=group(head);
  inner.rotation.y=Math.PI;
  inner.scale.set(.75*SCALE,.829*SCALE,.806*SCALE);
  const eyes=face(inner), hair=hairdo(inner);
  batch(inner);
  shadows(head);
  proxy(head,.1,.6,.4);
  let mood=null, smile=0, sad=0;
  return {
    head,
    attach: hair.attach,
    setMood(next) { mood=next; },
    setGaze: eyes.gaze,
    blink(t) {
      smile+=((mood==='happy')-smile)*.12;
      sad+=((mood==='sad')-sad)*.12;
      eyes.feel(smile,sad,Math.max(0,1-Math.abs(t%3.7-.09)/.09));
    },
    dispose() { eyes.dispose(); hair.dispose(); },
  };
}

export function createBody(root,body) {
  meteor(root);
  return seated(root,body,{ outfit, hand, upperArm, foreArm, joint:[.548,6.089,0], headHeight:6.87 });
}
