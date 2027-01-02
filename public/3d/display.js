import { sessionId } from './connection.js';

const $ = (id) => document.getElementById(id);
const key = (name) => 'majak3d.' + name;
function preference(id) {
  const input = $(id);
  const saved = localStorage.getItem(key(id));
  if ([...input.options].some((o) => o.value === saved)) input.value = saved;
  input.onchange = () => {
    localStorage.setItem(key(id), input.value);
    if (document.body.dataset.mode === 'play' && sessionId()) sessionStorage.setItem(key('restore'), sessionId());
    location.reload();
  };
  return input.value;
}

export async function createDisplay(me, calmMotion) {
  const theme = preference('theme');
  let quality = preference('quality');
  const url = new URL(location.href);
  if (url.searchParams.get('quality') === 'medium') {
    quality = $('quality').value = 'medium';
    url.searchParams.delete('quality');
    history.replaceState(null, '', url);
    localStorage.setItem(key('quality'), quality);
  }
  const slider = $('zoom');
  slider.value = localStorage.getItem(key('zoom')) || '100';
  const options = { me, theme, quality, calmMotion, zoom: slider.value / 100 };
  let stage;
  if (quality !== 'low') {
    try {
      stage = await (await import('./webgl.js')).createStage(options);
    } catch (error) {
      console.warn('WebGL 화면 대신 CPU 모드로 전환합니다.', error);
      quality = $('quality').value = 'low';
      $('qualityNote').textContent = '3D 화면을 초기화하지 못해 CPU 모드로 열었습니다.';
    }
  }
  stage ??= await (await import('./canvas.js')).createStage(options);
  document.body.dataset.quality = quality;
  document.body.dataset.theme = theme;
  document.body.prepend(stage.canvas);
  stage.canvas.tabIndex = 0;
  stage.canvas.setAttribute('aria-label', '마작 탁자');
  stage.saveLook = () => {
    localStorage.setItem(key('yaw'), stage.look.yaw);
    localStorage.setItem(key('pitch'), stage.look.pitch);
  };
  stage.restoreLook = () => {
    for (const axis of ['pitch', 'yaw']) {
      const val = Number(localStorage.getItem(key(axis)) ?? stage.home[axis]);
      stage.look[axis] = Number.isFinite(val) && Math.abs(val) <= 1.7 ? val : stage.home[axis];
    }
    stage.redraw?.();
  };
  stage.restoreLook();
  slider.oninput = () => {
    localStorage.setItem(key('zoom'), slider.value);
    stage.zoom(slider.value / 100);
  };
  $('home').onclick = () => {
    Object.assign(stage.look, stage.home);
    stage.saveLook();
    slider.value = '100';
    slider.oninput();
  };
  const full = $('fullscreen');
  full.hidden = !document.fullscreenEnabled;
  full.onclick = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch {
      $('qualityNote').textContent = '브라우저에서 전체 화면을 허용해 주세요.';
    }
  };
  document.onfullscreenchange = () => {
    full.textContent = document.fullscreenElement ? '창 모드' : '전체 화면';
  };
  document.addEventListener('pointerdown', (e) => {
    if (!$('settings').contains(e.target)) $('settings').open = false;
  });
  return stage;
}
