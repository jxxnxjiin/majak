# 연화 모델

저장소 루트에서 실행한다. Blender Studio의 Human Base Meshes Bundle 1.4.1(CC0)에서 성인 여성의 손만 읽고 원본은 저장하지 않는다.

```sh
../tools/blender-5.2.6-linux-x64/blender --background --factory-startup --threads 5 --disable-autoexec \
  ../tools/base-mesh/human-base-meshes-bundle-v1.4.1/human_base_meshes_bundle.blend \
  --python-exit-code 1 --python tools/characters/yeonhwa/build.py
npm test
npm run typecheck
```

결과는 `public/3d/characters/figures/yeonhwa/yeonhwa.glb`에 쓴다. 좌표는 화면 오른쪽, 위, 얼굴 앞쪽 순서다. 머리는 중심, 몸은 탁자, 팔은 어깨가 원점이다.

- 정수리 0.75와 턱 −0.665에 머리 배율 0.91을 적용한다. 머리 중심은 2.51, 구두 밑은 −4.533이다. 만두머리와 장식을 빼면 약 6등신이다.
- `build.py`의 `contour`가 턱과 광대의 폭 및 앞뒤 깊이를 정한다. `depth` 위에 눈꺼풀과 흰자를 함께 얹고 `iris.js`에서 평소와 두 시선 신호의 홍채를 그린다.
- `figures/yeonhwa/index.js`에서 양옆 좌석의 각도와 손 위치를 맞춘다. 한쪽 팔을 복제하고 `rig.js`의 승리 동작 진행도에 따라 손목을 돌린다. `stand(true)`는 팔을 내리고 구두까지 보이도록 전신을 맞춘다.

## 확인

`PORT=8791 npm run serve`로 실행한다. 페이지를 열기 전 브라우저 저장소에서 `majak3d.quality`를 `medium`으로, `majak3d.me`를 `{"animal":"yeonhwa"}`로 둔다.

- `/characters.html`에서 얼굴, 전신, 뒤, 표정과 동작을 확인한다.
- `/3d.html?seats=yoyo,yeonhwa,myomyo`로 동풍전에 들어간다. 순서는 오른쪽, 맞은편, 왼쪽이다.
- 초상화는 `prepareFigures([CAST.yeonhwa])`가 끝난 뒤 `drawPortraits(renderer, [CAST.yeonhwa], 192).yeonhwa`를 `public/3d/characters/portraits/yeonhwa.png`로 저장한다.
