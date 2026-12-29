# 로제

저장소 루트에서 Blender 5.2.6으로 만든다. Blender Studio의 Human Base Meshes Bundle 1.4.1(CC0)에서 손만 읽는다.

```sh
build_rose() {
  ../tools/blender-5.2.6-linux-x64/blender --background --factory-startup --threads 5 --disable-autoexec \
    ../tools/base-mesh/human-base-meshes-bundle-v1.4.1/human_base_meshes_bundle.blend \
    --python-exit-code 1 --python tools/characters/rose/build.py -- "$@"
}
build_rose
build_rose beauty face
build_rose beauty full
build_rose beauty back
```

인자가 없을 때만 `public/3d/characters/figures/rose/rose.glb`를 쓴다. 촬영 결과는 `renders/.work/`에 저장한다. `beauty`를 빼면 저해상도이며 `side`, `three`로 옆모습도 확인할 수 있다.

- 눈높이는 2.425다. 정수리는 머리 장식을 제외한 `Hair` 최고점, 턱은 `Face` 최저점, 발끝은 `Legs` 최저점으로 잰다.
- 얼굴 단면과 콧대, 입술은 `section`, `depth`, `smile`에서 만든다. 흰자와 눈꺼풀은 `eye`를 같이 쓴다. 홍채 그림은 파랑·주황·빨강 순서로 GLB에 넣는다.
- `Hair`는 머리와 함께 돌고 `Fall`과 `Lock`은 아래로 갈수록 몸을 따른다. 묶은 위치와 레이스를 옮길 때는 `fit_hair`도 확인한다.
- `figures/rose/index.js`에서 손목 위치, 전신 자세와 좌석 배율을 조정한다. 손가락 길이를 바꾸면 승리 자세의 중지 끝 좌표도 다시 잰다. 딴짓은 `cast/rose.js`의 `touch`, 승리 동작의 시작은 `rig.js`의 `win.rose`에서 맞춘다.

`PORT=8792 npm run serve`로 실행한다. 페이지를 열기 전에 브라우저 저장소의 `majak3d.quality`를 `medium`, `majak3d.me`를 `{"animal":"rose"}`로 설정한다. `/characters.html`의 얼굴·전신·동작과 `/3d.html?seats=rose,rose,rose`의 세 자리를 확인한다. 초상화는 모델을 불러온 뒤 `drawPortraits(renderer, [CAST.rose], 192).rose`를 PNG로 저장한다.
