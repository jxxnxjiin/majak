# 요요 다시 만들기

저장소 루트에서 실행한다. Blender Studio의 Human Base Meshes Bundle 1.4.1(CC0) 중 성인 여성 메시의 손만 읽는다. 원본은 저장하지 않는다.

```sh
../tools/blender-5.2.6-linux-x64/blender --background --factory-startup --threads 5 --disable-autoexec \
  ../tools/base-mesh/human-base-meshes-bundle-v1.4.1/human_base_meshes_bundle.blend \
  --python-exit-code 1 --python tools/characters/yoyo/build.py
node --test tests/characters3d.test.ts
```

출력은 `public/3d/characters/figures/yoyo/yoyo.glb`다. 좌표는 오른쪽, 위쪽, 얼굴 앞쪽 순서다. 머리는 눈높이, 몸은 탁자, 팔은 어깨가 원점이다. 한쪽 팔을 내보내고 게임에서 반대쪽을 복제한다.

- `Face`, `Lids`, `Eyes`가 같은 얼굴 곡면을 따른다. `iris.js`에서 평소·주황·빨강 눈동자를 그리고 공통 리그가 시선에 맞춰 교체한다.
- `Hair`는 앞머리, `Lock`과 `Fall`은 옆머리와 뒷머리다. 다발별 가로 위치와 높이를 UV에 넣어 푸른 윤기를 잇는다. `index.js`에서 볼 아래부터 어깨 뒤까지 몸통의 가중치를 높인다.
- `stand(true)`는 팔을 내리고 장난감을 손에 건다. `stand(false)`는 줄을 탁자 위에 풀고 손을 공통 동작에 맞춘다. 승리 자세는 `rig.js`의 `win`에서 요요 값만 조절한다.

## 확인

`PORT=8792 npm run serve`로 실행한다. 페이지를 열기 전에 브라우저 저장소의 `majak3d.quality`를 `medium`, `majak3d.me`를 `{"animal":"yoyo"}`로 설정한다.

- `/characters.html`에서 얼굴·전신·뒤와 동작 단추를 확인한다.
- `/3d.html?seats=rose,yoyo,myomyo`와 `/3d.html?seats=yoyo,myomyo,rose`에서 맞은편과 오른쪽을 확인한다.
- 초상화는 `prepareFigures([CAST.yoyo])`를 기다린 뒤 `drawPortraits(renderer, [CAST.yoyo], 192).yoyo`의 PNG를 `public/3d/characters/portraits/yoyo.png`에 저장한다.
