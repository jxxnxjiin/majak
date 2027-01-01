# 연화 다시 만들기

얼굴과 손은 [Anime Character AI Guide](https://github.com/toyxyz/Anime-Character-AI-Guide)(toyxyz, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/))의 기본 메시를 연화 도안에 맞춰 바꾼 것이다. 모델을 공개할 때 이 출처를 함께 적는다. 머리카락과 옷은 `build.py`가 도안의 치수로 만든다. 얼굴 맞추기, 가닥, 팔, 내보내기는 요요와 같이 쓰는 `../shared/anime.py`에 있다. Blender는 쓰지 않는다.

Node.js 20 이상, Python 3과 `numpy`, `Pillow`가 필요하다. 가이드를 저장소 밖에 받은 뒤 저장소 루트에서 실행한다.

```sh
git clone --depth 1 https://github.com/toyxyz/Anime-Character-AI-Guide.git ../anime-guide
python3 tools/characters/yeonhwa/build.py ../anime-guide
```

결과는 `public/3d/characters/figures/yeonhwa/yeonhwa.glb`다. 팔은 기본 몸의 맨팔을 곧게 펴서 쓴다. 탁자에 가려지는 치맛자락과 다리는 넣지 않는다. 게임에서 팔을 좌우로 복제한다.

- `face.json`의 `fit`은 도안에 맞춘 얼굴 값, `moods`는 표정마다 달라지는 값이다.
- 만화풍 음영, 윤곽선, 눈동자와 손이 머리카락을 뚫지 않게 하는 처리는 `figures/shared/anime.js`에 있다.

`/characters.html?portraits`에서 다시 받은 `yeonhwa.png`를 `public/3d/characters/portraits/`에 넣는다.
