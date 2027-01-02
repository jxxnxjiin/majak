# 통째로 만든 인물

공과 원뿔을 붙이는 대신 모양을 따로 만든 캐릭터. `cast/<id>.js` 의 `figure` 에 폴더 이름을 적고 `rig.js` 의 `FIGURES` 에 한 줄을 더한다. 모델 파일(.glb)을 읽는 인물은 `FILES` 에 적고 `load()` 도 내보낸다 (연화, 요요, 묘묘, 사막여우). 만드는 스크립트는 `tools/characters/`.

폴더의 `index.js` 가 내보낼 것:

- `createHead()` → `{ head, setMood, setGaze, blink, dispose }`. 얼굴은 -z 를 본다. `setGaze` 는 눈을 `away` 어두운 색, `turning` 주황, `watching` 빨강으로 바꿔야 한다 (들킴 신호). 긴 머리처럼 몸통에도 연결할 부분이 있으면 선택적으로 `attach(body)`를 돌려준다. 초상화에는 몸통이 없어 호출하지 않는다.
- `createBody(root, body)` → `{ headAt, headScale(선택), rest, place(팔 번호, 손 위치) }`. 팔 번호는 0 왼손, 1 오른손. 손이 언제 어디로 갈지는 공통 모듈이 정하므로 여기서 움직임을 더하지 않는다.

선택으로 더할 수 있는 것:

- `seatSize(자리, 크기)`: 큰 머리 장식이나 귀가 맞은편에서 잘리지 않게 앉는 크기를 줄인다.
- `createBody` 의 `standing` (내린 손 위치) 이나 `stand(켜기)`: 다리와 신발까지 만든 인물이 캐릭터 고르기 화면의 "전신" 에서 탁자 없이 선다.
- `createBody` 의 `temple`, `chin`, `sleeve`: 쉬는 손과 속임수 손이 큰 머리나 옷을 뚫지 않게 옮길 위치.
