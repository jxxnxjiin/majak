# 묘묘 다시 만들기

Blender Studio의 Human Base Meshes 1.4.1(CC0)에서 얼굴, 귀, 손을 읽는다. 원본은 저장하지 않는다. 저장소 루트에서 Blender 5.2.6으로 실행한다.

```sh
../tools/blender-5.2.6-linux-x64/blender --background --factory-startup --threads 5 --disable-autoexec \
  ../tools/base-mesh/human-base-meshes-bundle-v1.4.1/human_base_meshes_bundle.blend \
  --python-exit-code 1 --python tools/characters/myomyo/build.py
```

결과는 `public/3d/characters/figures/myomyo/myomyo.glb`다. `skirt.py`가 저고리 밑단부터 구두까지 만든다. 게임에서 팔을 좌우로 복제하고 `figures/myomyo/skirt.js`가 치마에 매화 자수와 금선을 얹는다.

`/characters.html`에서 묘묘를 골라 **전신**으로 세운다. **얼굴**, **뒤**, **게임 시점**에서는 다시 앉는다. `/3d.html?seats=yeonhwa,myomyo,yoyo`에서 세 사람을 함께 확인한다. 초상화는 `/characters.html?portraits`에서 받아 `public/3d/characters/portraits/myomyo.png`에 넣는다.
