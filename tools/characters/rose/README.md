# 로제 다시 만들기

저장소 루트에서 Blender 5.2.6을 사용한다. Blender Studio의 Human Base Meshes Bundle 1.4.1(CC0)에서 손만 읽는다. 기본 파일과 도안은 수정하지 않는다.

```sh
build_rose() {
  ../tools/blender-5.2.6-linux-x64/blender --background --factory-startup --threads 5 --disable-autoexec \
    ../tools/base-mesh/human-base-meshes-bundle-v1.4.1/human_base_meshes_bundle.blend \
    --python-exit-code 1 --python tools/characters/rose/build.py -- "$@"
}
build_rose
```

인자가 없으면 `public/3d/characters/figures/rose/rose.glb`를 쓴다. 눈 그림은 Blender에 포함된 NumPy로 만든 뒤 GLB에 PNG로 넣는다. 게임에서는 같은 그림에서 시선 상태별 영역을 골라 쓴다. 머리의 높이 기준은 눈이며 몸은 탁자가 기준이다. 게임에서 몸에 머리와 양팔을 붙인다.

촬영할 때는 다음 명령을 각각 실행한다. 이때 GLB는 다시 쓰지 않는다. 투명 배경의 결과는 `renders/.work/`에 생긴다. `beauty`를 생략하면 낮은 해상도로 빠르게 확인할 수 있다. 비스듬한 각도는 `three`, 옆모습은 `side`로 확인한다.

```sh
build_rose beauty face
build_rose beauty full
build_rose beauty back
```

서버는 `PORT=8792 node src/server/server.ts`로 실행한다. 꾸미기는 `/characters.html`, 세 자리 확인은 `/3d.html?seats=rose,rose,rose`에서 한다. 초상화를 갱신하려면 `/characters.html?portraits`에서 로제의 PNG만 골라 `public/3d/characters/portraits/rose.png`에 넣는다.
