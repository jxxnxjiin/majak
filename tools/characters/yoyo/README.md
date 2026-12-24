# 요요 다시 만들기

Blender Studio의 **Human Base Meshes Bundle 1.4.1**(CC0)에서 성인 여성 `GEO-body_female_realistic`의 Multires 1단계 얼굴과 손만 쓴다. 원본은 읽기만 한다. Blender 5.2.6에서 저장소 루트를 기준으로 실행한다.

```sh
../tools/blender-5.2.6-linux-x64/blender --background --factory-startup --disable-autoexec \
  ../tools/base-mesh/human-base-meshes-bundle-v1.4.1/human_base_meshes_bundle.blend \
  --python-exit-code 1 --python tools/characters/yoyo/build.py
```

출력은 `public/3d/characters/figures/yoyo/yoyo.glb`다. 별도 압축 해독기는 필요 없다. 얼굴과 눈꺼풀의 표정, 머리카락과 별핀, 한쪽 팔의 뼈와 가중치를 담는다. 게임에서 팔을 좌우로 복제하고 긴 머리를 몸통에 연결한다. 몸통 정장과 유성추는 `figures/yoyo/`의 코드로 만든다.

게임과 꾸미기 화면은 `prepareFigures(defs)`가 끝나면 동기식으로 인물과 초상화를 만든다. 게임에서는 좌석과 저장한 내 모습만 준비한다. 모델을 읽지 못하면 기본 사람으로 표시한다.
