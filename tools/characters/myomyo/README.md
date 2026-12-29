# 묘묘 만들기

저장소 루트에서 실행한다. Blender Studio의 Human Base Meshes Bundle 1.4.1(CC0)에서 손만 읽는다. 원본은 저장하지 않는다.

```sh
blender=../tools/blender-5.2.6-linux-x64/blender
base=../tools/base-mesh/human-base-meshes-bundle-v1.4.1/human_base_meshes_bundle.blend
build_myomyo() {
  "$blender" --background --factory-startup --threads 5 "$base" \
    --python-exit-code 1 --python tools/characters/myomyo/build.py -- "$@"
}
build_myomyo
build_myomyo face 14
build_myomyo full 0
build_myomyo back 177
```

인수가 없으면 `public/3d/characters/figures/myomyo/myomyo.glb`를 만든다. 사진은 `renders/beauty-*.png`에 쓴다.

- `build.py`의 턱선과 콧대에 눈, 입, 눈꺼풀을 맞춘다. 표정별로 같은 곡면을 사용한다.
- 게임의 `figures/myomyo/index.js`와 `beauty.py`에서 머리 배율 0.907, 머리 중심 높이 2.48, 어깨 높이 1.374를 맞춘다. 삼각형은 `Sleeve`를 두 번 센다.
- `iris.js`에서 홍채를 바꾸면 `makeIris('#83b63e').image`의 PNG도 이 폴더의 `iris.png`로 갱신한다. 게임은 이 파일을 쓰지 않는다.
- `stand(true)`는 허리를 펴고 팔을 내린다. 관자놀이와 턱, 소매는 `index.js`, 딴짓은 `cast/myomyo.js`, 한 손을 드는 화료는 `rig.js`에서 맞춘다.

## 화면 확인

`PORT=8792 npm run serve`로 실행한다. 페이지를 열기 전 브라우저 저장소에서 `majak3d.quality`를 `medium`, `majak3d.me`를 `{"animal":"myomyo"}`로 지정한다.

- `/characters.html`에서 얼굴, 전신, 표정과 손을 본다.
- `/3d.html?seats=yoyo,myomyo,yeonhwa`에서 맞은편을 본다. 좌석 순서는 오른쪽, 맞은편, 왼쪽이다.
- 초상화는 `prepareFigures([CAST.myomyo])`를 기다린 뒤 `drawPortraits(renderer, [CAST.myomyo], 192).myomyo`를 `public/3d/characters/portraits/myomyo.png`에 저장한다.
