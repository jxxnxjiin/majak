# 요요 모델

저장소 루트에서 실행한다. Blender Studio Human Base Meshes Bundle 1.4.1(CC0)의 성인 여성 손만 읽는다. 원본은 저장하지 않는다.

```sh
../tools/blender-5.2.6-linux-x64/blender --background --factory-startup --threads 5 --disable-autoexec \
  ../tools/base-mesh/human-base-meshes-bundle-v1.4.1/human_base_meshes_bundle.blend \
  --python-exit-code 1 --python tools/characters/yoyo/build.py
npm test
npm run typecheck
```

결과는 `public/3d/characters/figures/yoyo/yoyo.glb`다. 좌표는 오른쪽, 위, 얼굴 앞 순서다.

- 머리 중심 높이 2.465, 배율 0.91, 정수리 약 0.76, 턱 −0.648, 구두 밑 −4.525로 약 6등신이다.
- `contour`와 `depth`로 턱선과 콧대를 정한다. 흰자와 눈꺼풀, 입술은 표정별로 이 곡면을 따른다. `iris.js`에서 회청색과 두 시선 신호를 그린다.
- `Hair`는 앞머리, `Lock`과 `Fall`은 옆머리와 뒷머리다. 높이와 결을 UV에 기록한다. 볼 아래에서 어깨까지 머리 회전의 영향을 줄인다.
- `index.js`에서 어깨와 손 위치를 맞춘다. 한쪽 팔을 복제하므로 삼각형 수에 `Sleeve`를 두 번 넣는다. 딴짓은 `cast/yoyo.js`, 한 손을 드는 승리는 `rig.js`에서 정한다.
- `stand(true)`는 팔을 내리고 장난감을 손에 건다. `stand(false)`는 줄을 탁자에 풀고 대국 자세로 돌아간다.

## 확인

`PORT=8791 npm run serve`로 실행한다. 페이지를 열기 전에 브라우저 저장소의 `majak3d.quality`를 `medium`, `majak3d.me`를 `{"animal":"yoyo"}`로 설정한다.

- `/characters.html`에서 얼굴, 전신, 뒤, 표정과 동작을 본다.
- `/3d.html?seats=myomyo,yoyo,yeonhwa`에서 동풍전을 연다. 순서는 오른쪽, 맞은편, 왼쪽이다.
- `prepareFigures([CAST.yoyo])`가 끝나면 `drawPortraits(renderer, [CAST.yoyo], 192).yoyo`를 `public/3d/characters/portraits/yoyo.png`로 저장한다.
