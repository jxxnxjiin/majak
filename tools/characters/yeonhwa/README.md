# 연화 다시 만들기

저장소 루트에서 Blender 5.2.6으로 실행한다. Blender Studio의 Human Base Meshes Bundle 1.4.1(CC0)에서 성인 여성의 손만 읽는다. 원본은 저장하지 않는다.

```sh
../tools/blender-5.2.6-linux-x64/blender --background --factory-startup --threads 5 --disable-autoexec \
  ../tools/base-mesh/human-base-meshes-bundle-v1.4.1/human_base_meshes_bundle.blend \
  --python-exit-code 1 --python tools/characters/yeonhwa/build.py
node --test tests/characters3d.test.ts
```

결과는 `public/3d/characters/figures/yeonhwa/yeonhwa.glb`에 쓴다. 머리는 머리 중심, 몸은 탁자, 팔은 어깨를 기준으로 만든다. 좌표는 화면 오른쪽, 위, 얼굴 앞쪽 순서다. 게임에서 한쪽 팔을 복제한다.

- `build.py`에서 눈꺼풀과 흰자가 같은 곡면을 따른다. 홍채와 반사광은 `figures/yeonhwa/iris.js`에서 그린다.
- `figures/yeonhwa/index.js`에서 머리 크기와 손 위치를 맞춘다. `Drops`와 `Fringe`에만 흔들림을 준다. 전신은 `stand(true)`로 팔을 내린다.
- `rig.js`의 `win.yeonhwa` 마지막 값은 두 손의 중심이다. 기쁨, 론, 쯔모에 함께 쓴다.

## 화면 확인

`PORT=8791 npm run serve`로 실행한다. 페이지를 열기 전에 `majak3d.quality`를 `medium`, `majak3d.me`를 `{"animal":"yeonhwa"}`로 브라우저 저장소에 넣는다.

- `/characters.html`에서 얼굴과 전신을 전환하고 표정과 손을 확인한다.
- `/3d.html?seats=rose,yeonhwa,myomyo`에서 맞은편, `/3d.html?seats=rose,myomyo,yeonhwa`에서 왼쪽을 본다.
- 초상화는 `prepareFigures([CAST.yeonhwa])`를 기다린 뒤 `drawPortraits(renderer, [CAST.yeonhwa], 192).yeonhwa`를 PNG로 저장한다. 경로는 `public/3d/characters/portraits/yeonhwa.png`다.
