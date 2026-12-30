# 묘묘 다시 만들기

Blender Studio의 Human Base Meshes 1.4.1(CC0)에서 얼굴, 귀, 손을 읽는다. 저장소 루트에서 실행한다.

```sh
../tools/blender-5.2.6-linux-x64/blender --background --factory-startup --threads 5 --disable-autoexec \
  ../tools/base-mesh/human-base-meshes-bundle-v1.4.1/human_base_meshes_bundle.blend \
  --python-exit-code 1 --python tools/characters/myomyo/build.py
```

출력은 `public/3d/characters/figures/myomyo/myomyo.glb`다. 팔은 한쪽만 저장하며 게임에서 양쪽에 붙인다. 초상화는 `/characters.html?portraits`에서 묘묘만 받아 `public/3d/characters/portraits/myomyo.png`에 넣는다.

`/3d.html?seats=yeonhwa,myomyo,yoyo`에서 세 사람을 같이 볼 수 있다. 자리 순서는 오른쪽, 맞은편, 왼쪽이다.
