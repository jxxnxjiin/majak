# 연화 B 다시 만들기

Blender Studio의 **Human Base Meshes Bundle 1.4.1**(CC0)에서 성인 여성 모델 `GEO-body_female_realistic`의 Multires 1단계 얼굴과 귀, 손을 사용한다. 원본은 읽기만 한다. 저장소 루트에서 Blender 5.2.6으로 실행한다.

```sh
../tools/blender-5.2.6-linux-x64/blender --background --factory-startup --disable-autoexec \
  ../tools/base-mesh/human-base-meshes-bundle-v1.4.1/human_base_meshes_bundle.blend \
  --python-exit-code 1 --python tools/characters/yeonhwa/build.py
```

결과는 `public/3d/characters/figures/yeonhwa-b/yeonhwa.glb`다. 머리, 장식, 옷과 한쪽 팔을 모두 포함한다. 게임에서 팔을 좌우로 복제한다. 요요와 공통인 인체 처리와 내보내기는 `../shared/human.py`, 표정과 시선, 팔 IK는 `figures/shared/model.js`에 있다.

`/characters.html?portraits`에서 다시 받은 `yeonhwa-b.png`를 `public/3d/characters/portraits/`에 넣는다. `/3d.html?seats=yeonhwa,yeonhwa-b,yoyo`로 세 인물을 함께 확인할 수 있다.
