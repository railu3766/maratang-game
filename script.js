/* =============================================================
   마라탕 분류 게임 - script.js
   -------------------------------------------------------------
   구조 요약
   1. CONFIG            : 게임 밸런스 수치를 모아둔 설정 객체 (시간 관련 수치 전부 포함)
   2. ASSETS            : 이미지 경로를 모아둔 설정 객체 (실제 디자인 교체는 여기 + assets 폴더만 건드리면 됨)
   3. OBJECTS           : 등장하는 오브젝트(재료/이상한 것) 데이터
   4. 상태(State)        : 점수, 시간, 콤보, 피버, 큐, 일시정지 여부 등
   5. DOM 캐싱
   6. 사운드 매니저
   7. 이미지 로딩 헬퍼    : 이미지가 없어도 항상 안전하게 fallback 처리
   8. 초기화/이벤트 바인딩
   9. 큐(레일) 로직       : 오브젝트 스폰(난이도별 종류 제한) / 렌더 / 판정
   10. 콤보 & 피버타임 로직
   11. 타이머 & 게임 루프
   12. 화면 전환 함수
   13. 확장 포인트(아이템 등)를 위한 훅
   ============================================================= */


/* =============================================================
   1. CONFIG
   -------------------------------------------------------------
   게임 밸런스와 관련된 모든 수치는 이 객체 하나만 수정하면
   게임 전체에 반영되도록 구성했습니다. (시간 관련 수치는 전부 "초" 단위)
   ============================================================= */
const CONFIG = {
  // ---- 기본 ----
  gameTime: 180,           // 제한시간 (초) - 3분
  objectSize: 100,         // 레일 위 오브젝트의 최대(판정 위치) 가로/세로 크기 (px)
  spawnInterval: 350,      // 오브젝트 등장 간격 (ms) - judge() 직후 즉시 보충되므로 이 값은 보조적인 안전장치 역할
  railSlotCount: 8,        // 레일에 동시에 보이는 오브젝트 칸 수 (많을수록 화면이 더 빽빽해짐)

  // ---- 좌/우 버튼이 담당하는 분류 ----
  // 배경 그림(assets/backgrounds/game.png)의 좌측 패널이 "버려요!", 우측 패널이 "사용해요!"
  // 이므로 그림과 판정이 일치하도록 아래처럼 매핑한다.
  // 두 값을 서로 바꾸면 좌우 역할이 통째로 뒤집힌다(가이드 아이콘도 자동으로 따라감).
  leftSideType: "trash",        // ◀ 왼쪽 버튼 = 버려요 (마라탕에 넣으면 안 되는 것)
  rightSideType: "ingredient",  // ▶ 오른쪽 버튼 = 사용해요 (마라탕 재료)

  // ---- 점수 / 페널티 ----
  scorePerCorrect: 10,     // 정답 시 획득 점수
  penaltyType: "time",     // "time" = 제한시간 감소, "score" = 점수 감점
  wrongTimePenaltySeconds: 3, // penaltyType이 "time"일 때 잃는 시간(초)
  wrongScorePenalty: 5,       // penaltyType이 "score"일 때 잃는 점수

  // ---- 콤보 & 피버타임 ----
  comboPerFever: 50,          // 이 콤보 수에 도달할 때마다 피버타임 발동
  feverDurationSeconds: 10,   // 피버타임 지속 시간(초)
  feverScoreMultiplier: 2,    // 피버타임 동안 정답 점수 배율
  feverFreezesTimer: true,    // 피버타임 동안 제한시간이 닳지 않는지 여부

  // ---- 난이도(등장 오브젝트 종류 수) 단계별 증가 ----
  // atProgress: 전체 제한시간(gameTime) 대비 진행률(0~1). gameTime을 바꿔도 비율 그대로 적용됨.
  // varietyEach: 재료/이상한 것 각각 몇 종류까지 등장할지
  // 처음엔 재료 1종 + 이상한 것 1종(총 2가지)만 등장하다가, 시간이 지날수록 늘어나
  // 최종적으로 재료 3종 + 이상한 것 3종(총 6가지) 전부 등장한다.
  difficultyLevels: [
    { atProgress: 0.0,  varietyEach: 1 },
    { atProgress: 0.2,  varietyEach: 2 },
    { atProgress: 0.4,  varietyEach: 3 },
  ],

  // ---- 연출 관련 ----
  reactionDuration: 500,   // 사장님 캐릭터가 화난 표정을 유지하는 시간 (ms)
  flyOutDuration: 250,     // 판정 후 오브젝트가 사라지는 애니메이션 시간 (ms, style.css의 transition과 맞춤)
  moveDuration: 220,       // 오브젝트가 한 칸 이동하는 애니메이션 시간 (ms, style.css의 top/transform transition과 맞춤)

  // ---- 사운드 ----
  // click    : 설정/시작/다시하기/홈 등 일반 버튼 클릭 (좌우 분류 버튼에는 사용하지 않음)
  // division : 좌/우 분류 버튼(또는 방향키)을 눌렀을 때
  // wrong    : 분류를 잘못했을 때 (division 사운드와 함께 겹쳐 재생됨)
  // result   : 게임 종료 후 결과창이 뜰 때
  // bgm      : 배경음악. 아직 파일이 없어서 무음이며, assets/sounds/bgm.mp3 파일만 넣으면 바로 재생되도록 구조만 준비해둠
  sounds: {
    click: "assets/sounds/click.mp3",
    division: "assets/sounds/division.mp3",
    wrong: "assets/sounds/wrong.mp3",
    result: "assets/sounds/result.mp3",
    feverEntry: "assets/sounds/feverEntry.mp3",  // 피버타임 진입 효과음
    mainBGM: "assets/sounds/mainBGM.mp3",
    ingameBGM: "assets/sounds/ingameBGM.mp3",
    feverBGM: "assets/sounds/feverBGM.mp3",
  },
  defaultBgmVolume: 0.6,   // 0.0 ~ 1.0
  defaultSfxVolume: 0.8,   // 0.0 ~ 1.0
};


/* =============================================================
   2. ASSETS
   -------------------------------------------------------------
   게임에 쓰이는 모든 이미지 경로를 이 객체 하나에서 관리합니다.
   나중에 실제 디자인 PNG로 교체할 때는 코드를 건드릴 필요 없이,
   아래 경로에 해당하는 assets 폴더 안의 파일만 같은 이름으로 바꿔치기하면 됩니다.

   ⚠️ 파일이 없어도 게임은 정상 작동합니다. 이미지 로드에 실패하면
   자동으로 기존 이모지/기본 UI로 대체되는 fallback이 모든 항목에 적용되어 있습니다.
   (구체적인 fallback 처리는 아래 "5. 이미지 로딩 헬퍼" 섹션 참고)
   ============================================================= */
const ASSETS = {
  // 화면 배경 4종 (없으면 style.css의 기본 배경색/그라데이션이 그대로 사용됨)
  backgrounds: {
    main: "assets/backgrounds/main.png",       // 메인(시작) 화면 배경
    game: "assets/backgrounds/game.png",       // 게임 플레이 화면 배경
    settings: "assets/backgrounds/settings.png", // 인게임 설정창 배경
    settingsMain: "assets/backgrounds/settings_main.png", // 메인화면에서 진입한 설정창 배경
    result: "assets/backgrounds/result.png",   // 결과창 배경
  },

  // 사장님 캐릭터 표정 (없으면 이모지로 대체: 🙂👨‍🍳 / 😠 / 😊)
  boss: {
    normal: "assets/boss/normal.png",
    angry: "assets/boss/angry.png",
    happy: "assets/boss/happy.png", // 현재 게임 로직에서는 사용되지 않지만, 추후 확장(예: 피버타임 리액션)을 위해 미리 준비
  },

  // 분류 대상 오브젝트 (레일 위 오브젝트 + 좌우 가이드 아이콘에 동일하게 사용됨)
  objects: {
    ching: "assets/objects/ching.png",
    dangmyeon: "assets/objects/dangmyeon.png",
    mushroom: "assets/objects/mushroom.png",
    shoe: "assets/objects/shoe.png",
    battery: "assets/objects/battery.png",
    cake: "assets/objects/cake.png",
  },

  // 버튼 이미지 (없으면 기존 텍스트/기호 버튼 그대로 사용됨)
  buttons: {
    left: "assets/buttons/left.png",       // 좌측 분류 버튼 (기본: ◀)
    right: "assets/buttons/right.png",     // 우측 분류 버튼 (기본: ▶)
    start: "assets/buttons/start.png",     // 게임 시작 버튼 (기본: "게임 시작" 텍스트)
    restart: "assets/buttons/restart.png", // 결과창의 "다시하기" 버튼
    settings: "assets/buttons/settings.png", // ⚙ 설정 버튼
    pause: "assets/buttons/pause.png",
    resume: "assets/buttons/start.png",  // 일시정지 중일 때 pause 버튼이 이 이미지로 바뀜     // ⏸ 일시정지 버튼
  },

  // 기타 UI 요소 (없으면 기존 기본 UI 그대로 사용됨)
  ui: {
    score: "assets/ui/score.png", // 점수 박스 배경 프레임
    timer: "assets/ui/timer.png", // 타이머 바 배경 프레임
    logo: "assets/ui/logo.png",   // 시작화면 로고 (있으면 "마라탕집 첫 출근!" 텍스트 대신 표시)
    pot: "assets/ui/pot.png",     // 시작화면 냄비 이미지 (없으면 🍲 이모지)
  },

  // 좌우 가이드 박스 라벨 앞에 붙는 카테고리 아이콘 (없어도 텍스트 라벨은 그대로 보임)
  guide: {
    ingredient: "assets/guide/ingredient.png",
    trash: "assets/guide/trash.png",
  },

  // 결과 화면 전용 에셋
  result: {
    background: "assets/backgrounds/result.png",  // 결과 화면 전체 배경
    panel: "assets/ui/results.png",                // 정답/오답/콤보 표시 패널 프레임
    retryButton: "assets/buttons/restart.png",     // "다시하기" 버튼 이미지
    quitButton: "assets/buttons/stop.png",         // "그만하기" 버튼 이미지
    logo: "assets/ui/logo.png",                    // 결과 화면 상단 로고
  },

  // 컷씬 이미지 (순서대로 표시). 장수를 늘리거나 줄이려면 이 배열만 수정하면 됨.
  cutscene: [
    "assets/cutscene/cutscene1.png",
    "assets/cutscene/cutscene2.png",
    "assets/cutscene/cutscene3.png",
    "assets/cutscene/cutscene4.png",
    "assets/cutscene/cutscene5.png",
    "assets/cutscene/cutscene6.png",
    "assets/cutscene/cutscene7.png",
    "assets/cutscene/cutscene8.png",
    "assets/cutscene/cutscene9.png",
  ],
  tutorial: "assets/tutorial/tutorial.png", // 튜토리얼 오버레이 이미지
  skipButton: "assets/buttons/skip.png",    // 컷씬 건너뛰기 버튼 (없으면 "건너뛰기" 텍스트)
};


/* =============================================================
   3. OBJECTS
   -------------------------------------------------------------
   type: "ingredient" -> 왼쪽으로 분류해야 정답
   type: "trash"      -> 오른쪽으로 분류해야 정답
   난이도 단계는 배열 순서를 기준으로 앞에서부터 N개를 사용하므로,
   먼저 등장했으면 하는(더 쉬운/대표적인) 오브젝트를 앞쪽에 배치하세요.
   image 경로는 위 ASSETS.objects에서 가져오므로, 실제 이미지 교체는
   ASSETS 객체 또는 assets/objects 폴더 안의 파일만 바꾸면 됩니다.
   image 로딩에 실패하면 자동으로 emoji가 대신 표시됩니다. (createObjectElement 참고)
   ============================================================= */
const OBJECTS = [
  { name: "청경채", image: ASSETS.objects.ching,     emoji: "🥬", type: "ingredient" },
  { name: "당면",   image: ASSETS.objects.dangmyeon, emoji: "🍜", type: "ingredient" },
  { name: "버섯",   image: ASSETS.objects.mushroom,  emoji: "🍄", type: "ingredient" },

  { name: "신발",   image: ASSETS.objects.shoe,      emoji: "👟", type: "trash" },
  { name: "배터리", image: ASSETS.objects.battery,   emoji: "🔋", type: "trash" },
  { name: "케이크", image: ASSETS.objects.cake,      emoji: "🍰", type: "trash" },
];


/* =============================================================
   4. 상태 (State)
   ============================================================= */
const state = {
  score: 0,
  timeLeftMs: 0,       // ms 단위로 관리해서 정밀하게 감소시킴
  elapsedMs: 0,        // 게임 시작 후 흐른 시간(난이도 계산용, 페널티와 무관하게 계속 증가)
  spawnAccumMs: 0,     // 스폰 간격 누적 타이머

  combo: 0,            // 현재 연속 정답 콤보 수
  feverActive: false,  // 피버타임 여부
  feverTimeLeftMs: 0,  // 피버타임 남은 시간(ms)
  lastVarietyEach: 0,  // 직전에 화면에 표시했던 난이도 단계(가이드 아이콘 갱신 여부 판단용)

  correctCount: 0,     // 이번 판에서 정답 분류한 횟수 (결과창 표시용)
  wrongCount: 0,       // 이번 판에서 오답 분류한 횟수 (결과창 표시용)
  maxCombo: 0,          // 이번 판에서 도달한 최고 콤보 (결과창 표시용)

  settings: {
    bgmVolume: CONFIG.defaultBgmVolume,
    sfxVolume: CONFIG.defaultSfxVolume,
  },
  settingsOpenedFromGame: false, // 설정창을 게임 중(일시정지)에 열었는지 여부 -> 닫을 때 동작 결정

  queue: [],           // 레일 위에 있는 오브젝트들 { id, obj, el }
  nextId: 0,

  isPaused: false,
  isGameOver: false,
  loopIntervalId: null,
  reactionTimeoutId: null,

  // ---- 컷씬 / 튜토리얼 ----
  hasSeenIntro: false,    // 이번 페이지 세션에서 컷씬+튜토리얼을 봤는지 (새로고침 시 초기화)
  isCutsceneActive: false,
  isTutorialActive: false,
  cutsceneIndex: 0,
};


/* =============================================================
   5. DOM 캐싱
   ============================================================= */
const dom = {
  startScreen: document.getElementById("start-screen"),
  gameScreen: document.getElementById("game-screen"),
  settingsScreen: document.getElementById("settings-screen"),
  endScreen: document.getElementById("end-screen"),
  cutsceneScreen: document.getElementById("cutscene-screen"),
  cutsceneImg: document.getElementById("cutscene-img"),
  cutsceneSkipBtn: document.getElementById("cutscene-skip-btn"),
  tutorialOverlay: document.getElementById("tutorial-overlay"),

  startBtn: document.getElementById("start-btn"),
  settingsBtn: document.getElementById("settings-btn"),
  settingsCloseBtn: document.getElementById("settings-close-btn"),
  settingsRetryBtn: document.getElementById("settings-retry-btn"),
  settingsHomeBtn: document.getElementById("settings-home-btn"),
  bgmVolumeInput: document.getElementById("bgm-volume"),
  sfxVolumeInput: document.getElementById("sfx-volume"),

  pauseBtn: document.getElementById("pause-btn"),
  retryBtn: document.getElementById("retry-btn"),
  homeBtn: document.getElementById("home-btn"),

  leftBtn: document.getElementById("left-btn"),
  rightBtn: document.getElementById("right-btn"),

  scoreBox: document.getElementById("score-box"),
  scoreValue: document.getElementById("score-value"),
  finalScoreValue: document.getElementById("final-score-value"),
  finalCorrectValue: document.getElementById("final-correct-value"),
  finalWrongValue: document.getElementById("final-wrong-value"),
  finalComboValue: document.getElementById("final-combo-value"),
  timerBar: document.getElementById("timer-bar"),
  timerBarWrap: document.getElementById("timer-bar-wrap"),
  timerPlate: document.getElementById("timer-plate"),
  timerText: document.getElementById("timer-text"),
  settingsCard: document.getElementById("settings-card"),

  comboDisplay: document.getElementById("combo-display"),
  feverBanner: document.getElementById("fever-banner"),

  boss: document.getElementById("boss-character"),

  rail: document.getElementById("rail"),

  startPot: document.getElementById("start-pot"),
  startLogoImg: document.getElementById("start-logo-img"),
  startTitle: document.getElementById("start-title"),
  startLeftGuideLabel: document.getElementById("start-left-guide-label"),
  startRightGuideLabel: document.getElementById("start-right-guide-label"),

  startLeftIcons: document.getElementById("start-left-icons"),
  startRightIcons: document.getElementById("start-right-icons"),
  leftIcons: document.getElementById("left-icons"),
  rightIcons: document.getElementById("right-icons"),
};


/* =============================================================
   6. 사운드 매니저
   -------------------------------------------------------------
   효과음(SFX)은 재생할 때마다 새 Audio를 만들어서 겹쳐 재생 가능.
   배경음악(BGM)은 전용 Audio 인스턴스 3개를 만들어 상태별로 제어하고,
   절대로 동시에 겹쳐 재생되지 않도록 관리한다.

   BGM 상태 전환 규칙:
   [메인화면] mainBGM ON
   [게임 시작] mainBGM STOP → ingameBGM PLAY
   [피버 시작] ingameBGM PAUSE → feverBGM PLAY
   [피버 종료] feverBGM STOP → ingameBGM RESUME (이어서)
   [게임 종료] 모든 BGM STOP → resultSFX 1회
   [다시하기]  → ingameBGM 처음부터
   [그만하기]  → mainBGM 재생
   ============================================================= */

// ---- BGM 인스턴스 (한 번만 생성, 화면 전환 시 재활용) ----
const bgm = {
  main: null,
  ingame: null,
  fever: null,
};

// BGM Audio 객체를 안전하게 생성 (파일이 없어도 오류 없음)
function createBgmAudio(src) {
  if (!src) return null;
  const audio = new Audio(src);
  audio.loop = true;
  audio.volume = state.settings.bgmVolume;
  return audio;
}

function initBgmAudios() {
  bgm.main = createBgmAudio(CONFIG.sounds.mainBGM);
  bgm.ingame = createBgmAudio(CONFIG.sounds.ingameBGM);
  bgm.fever = createBgmAudio(CONFIG.sounds.feverBGM);
}

// 모든 BGM을 정지 (중복 재생 방지용)
function stopAllBGM() {
  [bgm.main, bgm.ingame, bgm.fever].forEach((a) => {
    if (!a) return;
    a.pause();
    a.currentTime = 0;
  });
}

// 특정 BGM만 재생 (나머지는 자동으로 정지하되, ingame은 pause만 할 수도 있음)
function playBGM(key) {
  const audio = bgm[key];
  if (!audio) return;
  // 다른 BGM 정지 (ingame만 피버 시 pause 보존하기 위해 아래에서 따로 처리)
  Object.keys(bgm).forEach((k) => {
    if (k !== key && bgm[k]) {
      if (key === "fever" && k === "ingame") {
        bgm[k].pause(); // ingame은 pause만 (currentTime 유지)
      } else {
        bgm[k].pause();
        bgm[k].currentTime = 0;
      }
    }
  });
  audio.volume = state.settings.bgmVolume;
  audio.play().catch(() => {});
}

function resumeBGM(key) {
  const audio = bgm[key];
  if (!audio) return;
  audio.volume = state.settings.bgmVolume;
  audio.play().catch(() => {});
}

// BGM 볼륨을 모든 인스턴스에 즉시 반영
function applyBgmVolume() {
  const vol = state.settings.bgmVolume;
  [bgm.main, bgm.ingame, bgm.fever].forEach((a) => {
    if (a) a.volume = vol;
  });
}

// 효과음 재생 (name: "click" | "division" | "wrong" | "result")
function playSfx(name) {
  const src = CONFIG.sounds[name];
  if (!src) return;
  const audio = new Audio(src);
  // wrong 효과음만 기본 볼륨의 50%로 재생 (다른 효과음보다 비율적으로 좀 작게)
  audio.volume = name === "wrong"
    ? state.settings.sfxVolume * 0.5
    : state.settings.sfxVolume;
  audio.play().catch(() => {});
}

// 설정 슬라이더 연동
function setBgmVolume(volume) {
  state.settings.bgmVolume = volume;
  applyBgmVolume();
}

// 설정값을 브라우저에 저장
function saveSettings() {
  try {
    localStorage.setItem("maratang-settings", JSON.stringify(state.settings));
  } catch (e) {}
}

function loadSettings() {
  try {
    const raw = localStorage.getItem("maratang-settings");
    if (!raw) return;
    const saved = JSON.parse(raw);
    if (typeof saved.bgmVolume === "number") state.settings.bgmVolume = saved.bgmVolume;
    if (typeof saved.sfxVolume === "number") state.settings.sfxVolume = saved.sfxVolume;
  } catch (e) {}
}


/* =============================================================
   7. 이미지 로딩 헬퍼
   -------------------------------------------------------------
   ASSETS에 적힌 경로의 이미지 파일이 아직 없어도(또는 로드에 실패해도)
   게임이 절대 깨지지 않고 기존 이모지/기본 UI로 자연스럽게 대체되도록
   하는 공용 함수 모음. 이 섹션의 함수들만 있으면 나머지 코드는
   "이미지가 있으면 쓰고, 없으면 무시된다"는 사실만 믿고 작성할 수 있다.
   ============================================================= */

// 이미지가 실제로 존재해서 로드에 성공했을 때만 onSuccess 콜백을 실행.
// 파일이 없거나 경로가 잘못된 경우 조용히 아무 일도 하지 않는다(=기존 디자인 유지).
function preloadImage(src, onSuccess) {
  if (!src) return;
  const img = new Image();
  img.onload = () => onSuccess(src);
  img.onerror = () => {};
  img.src = src;
}

// 특정 엘리먼트에 배경 이미지를 적용 (화면 배경, 점수/타이머 UI 프레임 등에 사용)
// 이미지가 없으면 style.css에 정의된 기본 배경(그라데이션/색상)이 그대로 유지된다.
function applyBackgroundImage(el, src) {
  if (!el) return;
  preloadImage(src, () => {
    el.style.backgroundImage = `url("${src}")`;
    el.classList.add("has-bg-image");
  });
}

// 버튼/캐릭터 등의 콘텐츠를 이미지로 교체 (있으면 이미지로, 실패하면 원래 텍스트/이모지로 복원)
// container 안에 원래 들어있던 텍스트/이모지를 fallback으로 그대로 보존한다.
function applyIconImage(container, src) {
  if (!container) return;
  const fallbackHTML = container.innerHTML;
  if (!src) return;

  const img = document.createElement("img");
  img.className = "asset-img";
  img.alt = "";
  img.onload = () => {
    container.innerHTML = "";
    container.appendChild(img);
  };
  img.onerror = () => {
    container.innerHTML = fallbackHTML; // 이미지가 없으면 원래 텍스트/이모지 그대로 유지
  };
  img.src = src;
}

// 텍스트 라벨 앞에 작은 아이콘을 덧붙임 (이미지가 없으면 그냥 텍스트만 보임, 에러 없음)
function prependLabelIcon(container, src) {
  if (!container) return;
  preloadImage(src, () => {
    const img = document.createElement("img");
    img.src = src;
    img.className = "guide-label-icon";
    img.alt = "";
    container.prepend(img);
  });
}

// 사장님 캐릭터의 표정을 바꿈 (expressionKey: "normal" | "angry" | "happy")
// 이미지가 없으면 자동으로 해당 표정에 맞는 이모지가 표시된다.
const BOSS_FALLBACK_EMOJI = { normal: "👨‍🍳", angry: "😠", happy: "😊" };

function setBossExpression(expressionKey) {
  const fallbackEmoji = BOSS_FALLBACK_EMOJI[expressionKey] || BOSS_FALLBACK_EMOJI.normal;
  const src = ASSETS.boss[expressionKey];

  if (!src) {
    dom.boss.textContent = fallbackEmoji;
    return;
  }

  const img = document.createElement("img");
  img.className = "asset-img";
  img.alt = "";
  img.onload = () => {
    dom.boss.innerHTML = "";
    dom.boss.appendChild(img);
  };
  img.onerror = () => {
    dom.boss.textContent = fallbackEmoji;
  };
  img.src = src;
}

// 게임에 필요한 모든 이미지 자산을 한 번에 적용 (없는 파일은 알아서 기존 디자인 유지)
function applyAllVisualAssets() {
  // ---- 화면 배경 ----
  // 시작화면(main.png)에는 로고 · START 버튼 · 톱니바퀴가 그림 안에 이미 들어 있고,
  // 게임화면(game.png)에는 좌/중앙/우 패널과 주방 카운터가 들어 있다.
  applyBackgroundImage(dom.startScreen, ASSETS.backgrounds.main);
  applyBackgroundImage(dom.gameScreen, ASSETS.backgrounds.game);
  applyBackgroundImage(dom.endScreen, ASSETS.backgrounds.result);

  // 설정창은 화면 전체가 아니라 가운데 "카드" 형태의 그림이므로 카드 요소에 적용
  applyBackgroundImage(dom.settingsCard, ASSETS.backgrounds.settings);

  // ---- 버튼 이미지 ----
  // 시작 버튼과 설정 버튼은 배경 그림 안에 이미 그려져 있어서
  // 그림 위에 투명한 클릭 영역만 얹는 방식(hotspot)이므로 이미지를 넣지 않는다.
  applyIconImage(dom.pauseBtn, ASSETS.buttons.pause);
  applyIconImage(dom.leftBtn, ASSETS.buttons.left);
  applyIconImage(dom.rightBtn, ASSETS.buttons.right);

  // ---- 점수판 / 타이머판 프레임 (숫자는 그 위에 DOM 텍스트로 얹힘) ----
  applyBackgroundImage(dom.scoreBox, ASSETS.ui.score);
  applyBackgroundImage(dom.timerPlate, ASSETS.ui.timer);

  // ---- 사장님 캐릭터 기본 표정 (오답 시 angry.png로 전환) ----
  setBossExpression("normal");

  // ---- 결과 화면 (result.png = 배경+로고+패널+버튼 그림 모두 합본) ----
  // 버튼은 이미지에 그려져 있고 그 위에 투명 클릭 영역만 얹으므로 별도 이미지 적용 불필요
  applyBackgroundImage(dom.endScreen, ASSETS.result.background);

  // ---- 컷씬 건너뛰기 버튼 (skip.png 있으면 이미지, 없으면 "건너뛰기" 텍스트) ----
  preloadImage(ASSETS.skipButton, (src) => {
    dom.cutsceneSkipBtn.style.backgroundImage = `url("${src}")`;
    dom.cutsceneSkipBtn.classList.add("has-bg-image");
  });
}


/* =============================================================
   8. 초기화 / 이벤트 바인딩
   ============================================================= */
function init() {
  loadSettings();
  dom.bgmVolumeInput.value = Math.round(state.settings.bgmVolume * 100);
  dom.sfxVolumeInput.value = Math.round(state.settings.sfxVolume * 100);

  initBgmAudios();
  renderStartScreenGuideIcons();
  applyAllVisualAssets();

  // 첫 사용자 상호작용 후 mainBGM 시작 (자동재생 정책 대응)
  function tryPlayMainBGM() {
    playBGM("main");
    document.removeEventListener("click", tryPlayMainBGM);
    document.removeEventListener("touchstart", tryPlayMainBGM);
  }
  document.addEventListener("click", tryPlayMainBGM, { once: true });
  document.addEventListener("touchstart", tryPlayMainBGM, { once: true });

  // ---- 일반 버튼 클릭음 (좌우 분류 버튼 제외) ----
  dom.startBtn.addEventListener("click", () => { playSfx("click"); handlePlayButton(); });
  dom.settingsBtn.addEventListener("click", () => { playSfx("click"); openSettings(false); });
  dom.settingsCloseBtn.addEventListener("click", () => { playSfx("click"); closeSettings(); });
  dom.settingsRetryBtn.addEventListener("click", () => { playSfx("click"); retryGame(); });
  dom.settingsHomeBtn.addEventListener("click", () => { playSfx("click"); goHome(); });

  // 설정창 바깥(어두운 오버레이)을 클릭하면 설정창을 닫음
  // (게임 중 열린 경우에도 동일하게 동작 - closeSettings가 알아서 resumeGame을 호출)
  dom.settingsScreen.addEventListener("click", (e) => {
    if (e.target === dom.settingsScreen) closeSettings();
  });
  dom.pauseBtn.addEventListener("click", () => { playSfx("click"); pauseGame(); });
  dom.retryBtn.addEventListener("click", () => { playSfx("click"); retryGame(); });
  dom.homeBtn.addEventListener("click", () => { playSfx("click"); goHome(); });

  // ---- 설정 슬라이더 ----
  dom.bgmVolumeInput.addEventListener("input", (e) => {
    setBgmVolume(Number(e.target.value) / 100);
    saveSettings();
  });
  dom.sfxVolumeInput.addEventListener("input", (e) => {
    state.settings.sfxVolume = Number(e.target.value) / 100;
    saveSettings();
  });

  // ---- 좌우 분류 버튼 (division/wrong 사운드는 judge() 내부에서 재생) ----
  dom.leftBtn.addEventListener("click", () => judge("left"));
  dom.rightBtn.addEventListener("click", () => judge("right"));

  document.addEventListener("keydown", (e) => {
    if (e.repeat) return; // 키를 꾹 눌러도 반복 실행되지 않도록 자동 반복 무시

    // 컷씬/튜토리얼이 떠 있는 동안에는 게임 입력을 무시하고, 아무 키로 진행/종료만 처리
    if (state.isCutsceneActive) { advanceCutscene(); return; }
    if (state.isTutorialActive) { closeTutorial(); return; }

    if (e.key === "ArrowLeft") judge("left");
    if (e.key === "ArrowRight") judge("right");
    if (e.key === "Escape") {
      state.isPaused ? closeSettings() : pauseGame();
    }
  });

  // ---- 컷씬: 화면 클릭/터치로 다음 장 ----
  dom.cutsceneScreen.addEventListener("click", () => {
    if (state.isCutsceneActive) advanceCutscene();
  });

  // ---- 컷씬 건너뛰기 버튼 (버블링 막아 화면 클릭과 중복 실행 방지) ----
  dom.cutsceneSkipBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    playSfx("click");
    endCutscene();
  });

  // ---- 튜토리얼: 클릭/터치로 닫고 게임 시작 ----
  dom.tutorialOverlay.addEventListener("click", () => {
    if (state.isTutorialActive) closeTutorial();
  });
}

// 아이콘 목록을 컨테이너에 채워 넣는 공통 함수.
// 각 오브젝트의 이미지(ASSETS.objects)를 우선 사용하고, 로드에 실패하면 이모지로 자동 대체된다.
function fillIconList(container, items) {
  container.innerHTML = "";
  items.forEach((item) => {
    const wrapper = document.createElement("span");
    wrapper.className = "guide-icon-item";
    wrapper.title = item.name;

    const img = document.createElement("img");
    img.className = "asset-img";
    img.alt = item.name;
    img.src = item.image;
    img.onerror = () => {
      wrapper.innerHTML = "";
      wrapper.textContent = item.emoji;
    };
    wrapper.appendChild(img);

    container.appendChild(wrapper);
  });
}

// 특정 분류(type)에 해당하는 오브젝트를 앞에서부터 limit개만큼 반환
function getObjectsByType(type, limit) {
  const list = OBJECTS.filter((o) => o.type === type);
  return typeof limit === "number" ? list.slice(0, limit) : list;
}

// 시작화면 가이드 아이콘: 전체 종류를 미리 보여줌 (게임 시작 전이므로 난이도와 무관)
function renderStartScreenGuideIcons() {
  fillIconList(dom.startLeftIcons, getObjectsByType(CONFIG.leftSideType));
  fillIconList(dom.startRightIcons, getObjectsByType(CONFIG.rightSideType));
}

// 게임 화면의 좌우 가이드 아이콘: 난이도에 따라 실제로 등장 중인 종류만큼만 보여주고,
// 종류가 늘어날 때마다 자동으로 아이콘도 함께 늘어난다 (레일에 등장하는 오브젝트와 항상 동일한 구성).
// 각 열은 CONFIG.leftSideType / rightSideType 에 맞는 분류를 보여주므로,
// 배경 그림의 "버려요! / 사용해요!" 패널과 항상 일치한다.
function renderInGameGuideIcons(varietyEach) {
  fillIconList(dom.leftIcons, getObjectsByType(CONFIG.leftSideType, varietyEach));
  fillIconList(dom.rightIcons, getObjectsByType(CONFIG.rightSideType, varietyEach));
}


/* =============================================================
   9. 큐(레일) 로직
   ============================================================= */

// 현재 경과 시간(진행률) 기준으로 적용 중인 난이도 단계를 반환
// atProgress는 "전체 제한시간 대비 진행률"이므로 gameTime을 바꿔도 항상 같은 비율로 난이도가 오른다.
function getCurrentDifficultyLevel() {
  const elapsedSeconds = state.elapsedMs / 1000;
  const progress = elapsedSeconds / CONFIG.gameTime;

  let currentLevel = CONFIG.difficultyLevels[0];
  for (const level of CONFIG.difficultyLevels) {
    if (progress >= level.atProgress) currentLevel = level;
  }
  return currentLevel;
}

// 현재 경과 시간 기준으로 등장 가능한 오브젝트 목록을 반환
// (CONFIG.difficultyLevels 를 참고해서 재료/이상한 것 각각 N종류까지만 허용)
function getActiveObjects() {
  const varietyEach = getCurrentDifficultyLevel().varietyEach;
  const ingredients = OBJECTS.filter((o) => o.type === "ingredient").slice(0, varietyEach);
  const trashes = OBJECTS.filter((o) => o.type === "trash").slice(0, varietyEach);
  return ingredients.concat(trashes);
}

// 큐에 새 오브젝트를 하나 추가 (레일 슬롯이 가득 차 있지 않을 때만)
function spawnObject() {
  if (state.queue.length >= CONFIG.railSlotCount) return;

  const pool = getActiveObjects();
  const obj = pool[Math.floor(Math.random() * pool.length)];
  const item = {
    id: state.nextId++,
    obj,
    el: createObjectElement(obj),
  };

  state.queue.push(item);
  dom.rail.appendChild(item.el);
  renderQueuePositions();
}

// 오브젝트 하나의 DOM 엘리먼트 생성 (이미지 실패 시 이모지로 대체)
function createObjectElement(obj) {
  const el = document.createElement("div");
  el.className = "rail-object";
  el.style.width = CONFIG.objectSize + "px";
  el.style.height = CONFIG.objectSize + "px";

  const img = document.createElement("img");
  img.src = obj.image;
  img.alt = obj.name;
  img.onerror = () => {
    // 이미지 파일이 아직 없거나 경로가 잘못된 경우 emoji로 자동 대체
    img.remove();
    const fallback = document.createElement("span");
    fallback.textContent = obj.emoji;
    el.appendChild(fallback);
  };
  el.appendChild(img);

  return el;
}

// 큐 안의 각 아이템을 배열 인덱스에 맞는 레일 위치(top %, scale)로 이동시킴.
// 참고 영상처럼 오브젝트가 "위(사장님 방향, 작게 등장)"에서 "아래(버튼 방향, 크게, 판정 위치)"로
// 쏟아지듯 떨어지는 원근감을 연출한다.
// index 0 = 판정 위치 (맨 아래, 가장 크게 = 카메라와 가장 가까움)
// index가 클수록 위쪽(방금 등장, 가장 작게 = 원근감상 가장 멀리 있음)
function renderQueuePositions() {
  const total = CONFIG.railSlotCount;
  const spawnTopPercent = 8;    // 스폰 위치(사장님 바로 아래) top %
  const judgeBottomPercent = 82; // 판정 위치(버튼 바로 위) top %
  const minScale = 0.45;         // 스폰 위치(맨 위)에서의 크기 비율
  const maxScale = 1.0;          // 판정 위치(맨 아래)에서의 크기 비율

  const posStep = total > 1 ? (judgeBottomPercent - spawnTopPercent) / (total - 1) : 0;
  const scaleStep = total > 1 ? (maxScale - minScale) / (total - 1) : 0;

  state.queue.forEach((item, index) => {
    // index가 0(판정 위치)일 때 가장 아래 + 가장 크게, index가 커질수록 위 + 작게
    const percent = judgeBottomPercent - index * posStep;
    const scale = maxScale - index * scaleStep;

    item.el.style.top = percent + "%";
    item.el.style.transform = `translate(-50%, -50%) scale(${scale})`;
    item.el.style.zIndex = String(total - index); // 아래(큰) 오브젝트가 위(작은) 오브젝트보다 앞에 보이도록
  });
}

// 좌/우 판정 처리
function judge(direction) {
  if (state.isGameOver || state.isPaused) return;
  if (state.queue.length === 0) return;

  const front = state.queue[0];

  // 좌/우 분류 버튼(또는 방향키) 입력 시 재생되는 사운드
  playSfx("division");

  // 누른 방향이 담당하는 분류(CONFIG.leftSideType / rightSideType)와 일치하면 정답.
  // 피버타임 중에는 좌/우 어느 쪽을 눌러도 패널티 없이 정답으로 처리된다.
  const expectedType = direction === "left" ? CONFIG.leftSideType : CONFIG.rightSideType;
  const isCorrect = state.feverActive ? true : front.obj.type === expectedType;

  if (isCorrect) {
    handleCorrectAnswer();
  } else {
    handleWrongAnswer();
  }

  // 화면에서 사라지는 애니메이션 처리
  front.el.classList.add(direction === "left" ? "fly-left" : "fly-right");
  setTimeout(() => front.el.remove(), CONFIG.flyOutDuration);

  // 큐에서 제거 -> 나머지 아이템들이 자동으로 한 칸씩 판정 위치 방향으로 당겨짐
  state.queue.shift();

  // 판정 즉시 빈 자리를 다시 채움 (타이머를 기다리지 않음)
  // -> 플레이어가 아무리 빨리 판정해도 레일이 절대 비지 않도록 보장
  spawnObject();

  renderQueuePositions();

  updateScoreDisplay();
}


/* =============================================================
   10. 콤보 & 피버타임 로직
   ============================================================= */

// 정답 처리: 점수 획득 + 콤보 증가 + 피버타임 조건 체크
function handleCorrectAnswer() {
  state.combo += 1;
  state.correctCount += 1;
  state.maxCombo = Math.max(state.maxCombo, state.combo);

  const gained = CONFIG.scorePerCorrect * (state.feverActive ? CONFIG.feverScoreMultiplier : 1);
  state.score += gained;

  updateComboDisplay();

  // 콤보가 기준치에 도달할 때마다 피버타임 발동 (예: 50, 100, 150 ...)
  // 단, 이미 피버타임 중일 때는 체크하지 않음 -> 피버 중 쌓이는 콤보가 중복으로
  // 피버를 재발동시켜서 피버타임이 끝나지 않는 문제를 방지
  if (!state.feverActive && state.combo > 0 && state.combo % CONFIG.comboPerFever === 0) {
    startFever();
  }
}

// 오답 처리: 콤보 초기화 + 페널티 적용 + 사장님 화남 리액션 + 오답 사운드
function handleWrongAnswer() {
  state.combo = 0;
  state.wrongCount += 1;
  updateComboDisplay();
  applyPenalty();
  reactBossAngry();
  playSfx("wrong");
}

// 오답 페널티 적용 (점수 감점 or 시간 감소, CONFIG.penaltyType으로 전환)
function applyPenalty() {
  if (CONFIG.penaltyType === "time") {
    state.timeLeftMs = Math.max(0, state.timeLeftMs - CONFIG.wrongTimePenaltySeconds * 1000);
    updateTimerDisplay();
  } else {
    state.score = Math.max(0, state.score - CONFIG.wrongScorePenalty);
  }
}

function updateComboDisplay() {
  if (state.combo >= 2) {
    // 이미지에 "COMBO" 텍스트가 있으므로 숫자만 표시
    const numEl = document.getElementById("combo-number");
    if (numEl) numEl.textContent = state.combo;
    dom.comboDisplay.classList.remove("hidden");
  } else {
    dom.comboDisplay.classList.add("hidden");
  }
}

// 피버타임 시작: ingameBGM PAUSE → feverBGM PLAY + 피버 진입 효과음
function startFever() {
  state.feverActive = true;
  state.feverTimeLeftMs = CONFIG.feverDurationSeconds * 1000;
  dom.feverBanner.classList.remove("hidden");
  dom.timerBarWrap.classList.add("fever");
  playSfx("feverEntry");
  playBGM("fever"); // ingame은 pause만 됨 (currentTime 유지)
}

// 피버타임 종료: feverBGM STOP → ingameBGM RESUME (이어서)
function endFever() {
  state.feverActive = false;
  dom.feverBanner.classList.add("hidden");
  dom.timerBarWrap.classList.remove("fever");
  if (bgm.fever) { bgm.fever.pause(); bgm.fever.currentTime = 0; }
  if (!state.isGameOver) resumeBGM("ingame");
}

// 오답 시 사장님 캐릭터가 잠시 화난 표정으로 바뀌었다가 원래대로 복귀
function reactBossAngry() {
  clearTimeout(state.reactionTimeoutId);
  setBossExpression("angry");
  dom.boss.classList.add("angry");

  state.reactionTimeoutId = setTimeout(() => {
    setBossExpression("normal");
    dom.boss.classList.remove("angry");
  }, CONFIG.reactionDuration);
}


/* =============================================================
   11. 타이머 & 게임 루프
   -------------------------------------------------------------
   100ms마다 한 번씩 실행되며 시간 감소, 스폰 타이밍, 피버타임 진행,
   타이머 바 갱신, 게임 종료 체크를 담당합니다.
   ============================================================= */
function gameTick() {
  if (state.isPaused || state.isGameOver) return;

  state.elapsedMs += 100;
  state.spawnAccumMs += 100;

  // 난이도 단계가 바뀌었다면(등장 종류 수 변경) 좌우 가이드 아이콘도 함께 갱신
  const currentVarietyEach = getCurrentDifficultyLevel().varietyEach;
  if (currentVarietyEach !== state.lastVarietyEach) {
    state.lastVarietyEach = currentVarietyEach;
    renderInGameGuideIcons(currentVarietyEach);
  }

  // 피버타임 중에는 (설정에 따라) 제한시간이 줄어들지 않는다
  if (state.feverActive) {
    state.feverTimeLeftMs -= 100;
    if (state.feverTimeLeftMs <= 0) endFever();
    if (!CONFIG.feverFreezesTimer) state.timeLeftMs -= 100;
  } else {
    state.timeLeftMs -= 100;
  }

  if (state.spawnAccumMs >= CONFIG.spawnInterval) {
    state.spawnAccumMs = 0;
    spawnObject();
  }

  updateTimerDisplay();

  if (state.timeLeftMs <= 0) {
    state.timeLeftMs = 0;
    updateTimerDisplay();
    endGame();
  }
}

// 남은 시간을 "분:초" 형태(예: 1:48)로 변환
function formatTime(totalMs) {
  const totalSeconds = Math.max(0, Math.ceil(totalMs / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return minutes + ":" + String(seconds).padStart(2, "0");
}

function updateTimerDisplay() {
  const ratio = Math.max(0, state.timeLeftMs / (CONFIG.gameTime * 1000));

  // 하단 게이지 (남은 시간 비율)
  dom.timerBar.style.width = ratio * 100 + "%";

  if (state.feverActive) {
    // 피버타임 중에는 황금색으로 표시해 잘 구분되게 함
    dom.timerBar.style.background = "linear-gradient(90deg,#ffd54a,#ff9d1f)";
  } else {
    // 시간이 얼마 남지 않으면 색을 붉게 바꿔서 긴장감을 줌
    dom.timerBar.style.background =
      ratio < 0.2 ? "linear-gradient(90deg,#f4523f,#c72c1c)" : "linear-gradient(90deg,#57d16a,#2fae46)";
  }

  // 좌상단 타이머판 위의 숫자 (이미지가 아니라 DOM 텍스트로 유지)
  dom.timerText.textContent = formatTime(state.timeLeftMs);
  dom.timerText.classList.toggle("urgent", !state.feverActive && ratio < 0.2);
}

function updateScoreDisplay() {
  // 자릿수가 커져도 읽기 쉽도록 천 단위 구분 기호를 넣어 표시
  dom.scoreValue.textContent = state.score.toLocaleString();
}


/* =============================================================
   11.5. 컷씬 / 튜토리얼 (게임 시작 전 인트로)
   -------------------------------------------------------------
   흐름: 메인화면 → (최초 1회) 컷씬 → 튜토리얼 → 실제 게임 시작
   두 번째 판부터(다시하기 등)는 state.hasSeenIntro=true 이므로 바로 게임 시작.
   ============================================================= */

// 메인화면의 플레이 버튼을 눌렀을 때: 최초면 컷씬부터, 이미 봤으면 바로 게임
function handlePlayButton() {
  if (state.hasSeenIntro) {
    startGame();
  } else {
    startCutscene();
  }
}

// 컷씬 시작: 첫 장을 띄우고 컷씬 화면을 연다
function startCutscene() {
  state.isCutsceneActive = true;
  state.cutsceneIndex = 0;

  // 컷씬 이미지가 하나도 없으면 바로 튜토리얼로 건너뜀 (안전장치)
  if (!ASSETS.cutscene || ASSETS.cutscene.length === 0) {
    endCutscene();
    return;
  }

  dom.cutsceneImg.src = ASSETS.cutscene[0];
  dom.startScreen.classList.add("hidden");
  dom.cutsceneScreen.classList.remove("hidden");
}

// 컷씬 다음 장으로. 마지막 장 이후엔 컷씬 종료 → 튜토리얼
function advanceCutscene() {
  if (!state.isCutsceneActive) return;
  state.cutsceneIndex += 1;

  if (state.cutsceneIndex >= ASSETS.cutscene.length) {
    endCutscene();
    return;
  }
  dom.cutsceneImg.src = ASSETS.cutscene[state.cutsceneIndex];
}

// 컷씬 종료(끝까지 봤거나 건너뛰기) → 튜토리얼로 진입
function endCutscene() {
  state.isCutsceneActive = false;
  dom.cutsceneScreen.classList.add("hidden");
  startTutorial();
}

// 튜토리얼: 인게임 화면을 뒤에 준비해두되 게임 로직은 시작하지 않고,
// 그 위에 튜토리얼 오버레이만 표시한다.
function startTutorial() {
  state.isTutorialActive = true;

  // 인게임 화면을 배경으로 보여주기 위해 게임 화면을 표시 (단, 게임 루프는 미시작)
  dom.startScreen.classList.add("hidden");
  dom.endScreen.classList.add("hidden");
  dom.settingsScreen.classList.add("hidden");
  dom.gameScreen.classList.remove("hidden");

  dom.tutorialOverlay.classList.remove("hidden");
}

// 튜토리얼 닫기 → 실제 게임 시작. 인트로는 이번 세션에서 다시 안 봄.
function closeTutorial() {
  if (!state.isTutorialActive) return;
  state.isTutorialActive = false;
  state.hasSeenIntro = true;
  dom.tutorialOverlay.classList.add("hidden");
  startGame();
}


/* =============================================================
   12. 화면 전환 함수
   ============================================================= */
function startGame() {
  // 상태 초기화
  state.score = 0;
  state.timeLeftMs = CONFIG.gameTime * 1000;
  state.elapsedMs = 0;
  state.spawnAccumMs = 0;
  state.combo = 0;
  state.correctCount = 0;
  state.wrongCount = 0;
  state.maxCombo = 0;
  state.isPaused = false;
  state.isGameOver = false;
  state.lastVarietyEach = CONFIG.difficultyLevels[0].varietyEach;
  renderInGameGuideIcons(state.lastVarietyEach);

  endFever();

  state.queue.forEach((item) => item.el.remove());
  state.queue = [];

  while (state.queue.length < CONFIG.railSlotCount) {
    spawnObject();
  }

  updateScoreDisplay();
  updateTimerDisplay();
  updateComboDisplay();
  setBossExpression("normal");
  dom.boss.classList.remove("angry");

  dom.startScreen.classList.add("hidden");
  dom.endScreen.classList.add("hidden");
  dom.settingsScreen.classList.add("hidden");
  dom.gameScreen.classList.remove("hidden");

  // 다시하기 등으로 새 게임을 시작할 때 일시정지 버튼 아이콘을 pause.png로 복원
  applyIconImage(dom.pauseBtn, ASSETS.buttons.pause);

  // BGM: mainBGM 정지 → ingameBGM 처음부터
  stopAllBGM();
  if (bgm.ingame) bgm.ingame.currentTime = 0;
  playBGM("ingame");

  clearInterval(state.loopIntervalId);
  state.loopIntervalId = setInterval(gameTick, 100);
}

// 게임 중 ⏸ 버튼: 게임을 일시정지하고 설정창을 연다
function pauseGame() {
  if (state.isGameOver) return;
  state.isPaused = true;
  applyIconImage(dom.pauseBtn, ASSETS.buttons.resume);
  openSettings(true);
}

// 설정창 닫기 버튼이 "계속하기"로 눌렸을 때 게임을 재개
function resumeGame() {
  state.isPaused = false;
  dom.settingsScreen.classList.add("hidden");
  applyIconImage(dom.pauseBtn, ASSETS.buttons.pause);
}

function openSettings(fromGame) {
  state.settingsOpenedFromGame = fromGame;
  // 메인화면에서 진입한 경우와 인게임에서 진입한 경우 다른 배경 이미지 사용
  applyBackgroundImage(dom.settingsCard, fromGame ? ASSETS.backgrounds.settings : ASSETS.backgrounds.settingsMain);
  dom.settingsCard.classList.toggle("from-game", fromGame);
  dom.settingsCard.classList.toggle("from-main", !fromGame);
  dom.settingsScreen.classList.toggle("paused-from-game", fromGame);
  dom.settingsScreen.classList.remove("hidden");
}

function closeSettings() {
  if (state.settingsOpenedFromGame && !state.isGameOver) {
    resumeGame();
  } else {
    dom.settingsScreen.classList.add("hidden");
  }
}

function endGame() {
  state.isGameOver = true;
  clearInterval(state.loopIntervalId);

  // BGM: 모든 BGM 정지
  stopAllBGM();

  // 결과 화면 표시
  dom.gameScreen.classList.add("hidden");
  dom.endScreen.classList.remove("hidden");

  // 최종 점수 표시 (즉시)
  dom.finalScoreValue.textContent = state.score.toLocaleString();

  // 결과 효과음 (BGM이 아님)
  playSfx("result");

  // 결과 숫자 카운트업 애니메이션 (0.5초간)
  animateCountUp(dom.finalCorrectValue, state.correctCount, 500);
  animateCountUp(dom.finalWrongValue, state.wrongCount, 400);
  animateCountUp(dom.finalComboValue, state.maxCombo, 600);
}

// "다시하기" 버튼: 메인화면을 거치지 않고 즉시 새 게임 시작
function retryGame() {
  stopAllBGM();
  dom.settingsScreen.classList.add("hidden");
  startGame();
}

// "그만하기" 버튼: 메인화면으로 돌아감 → mainBGM 재생
function goHome() {
  stopAllBGM();
  dom.endScreen.classList.add("hidden");
  dom.gameScreen.classList.add("hidden");
  dom.settingsScreen.classList.add("hidden");
  dom.startScreen.classList.remove("hidden");
  applyIconImage(dom.pauseBtn, ASSETS.buttons.pause);
  playBGM("main");
}

/* =============================================================
   결과 숫자 카운트업 애니메이션
   -------------------------------------------------------------
   0에서 목표값까지 짧은 시간(durationMs) 동안 숫자가 빠르게 올라가는 연출.
   게임 로직이나 실제 저장된 값에 영향을 주지 않으며, 표시만 바꾼다.
   ============================================================= */
function animateCountUp(element, targetValue, durationMs) {
  if (targetValue <= 0) {
    element.textContent = "0";
    return;
  }

  const startTime = performance.now();

  function tick(now) {
    const elapsed = now - startTime;
    const progress = Math.min(elapsed / durationMs, 1);
    // easeOutQuad: 처음에 빠르고 끝에 느리게
    const eased = 1 - (1 - progress) * (1 - progress);
    const current = Math.round(targetValue * eased);
    element.textContent = current.toLocaleString();

    if (progress < 1) {
      requestAnimationFrame(tick);
    } else {
      element.textContent = targetValue.toLocaleString();
    }
  }

  requestAnimationFrame(tick);
}


/* =============================================================
   13. 확장 포인트 (이번 버전에서는 미구현, 추후 기능 추가용 훅)
   -------------------------------------------------------------
   - 아이템 시스템     : handleCorrectAnswer() 안에 아이템 획득 로직 추가
   - BGM 재생         : setBgmVolume() 근처에 실제 Audio 객체를 만들어 재생 로직 추가
                        (CONFIG.sounds.bgm 경로에 파일만 넣으면 바로 사용 가능)
   - 애니메이션 강화   : createObjectElement()의 el에 추가 클래스/트랜지션 적용
   - 오브젝트 추가     : OBJECTS/ASSETS.objects에 항목만 추가하고, difficultyLevels의
                        varietyEach 최대값을 늘리면 자동으로 게임에 반영됨
   - 사장님 "happy" 표정 : ASSETS.boss.happy는 준비되어 있지만 아직 어디서도 호출되지 않음.
                        예) 피버타임 시작 시 setBossExpression("happy") 호출 등으로 확장 가능
   ============================================================= */


/* =============================================================
   반응형 스케일링
   -------------------------------------------------------------
   게임은 480x860 기준 해상도로 그려지고, 창 크기에 맞춰 CSS transform: scale로
   전체를 통째로 확대/축소한다. 창 크기가 바뀔 때마다 배율을 다시 계산한다.
   ============================================================= */
const BASE_WIDTH = 480;
const BASE_HEIGHT = 860;

function updateGameScale() {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  // 가로/세로 중 더 빡빡한 쪽에 맞춰서 화면을 벗어나지 않게 배율 결정
  const scale = Math.min(vw / BASE_WIDTH, vh / BASE_HEIGHT);
  document.documentElement.style.setProperty("--game-scale", String(scale));
}

window.addEventListener("resize", updateGameScale);
window.addEventListener("orientationchange", updateGameScale);
updateGameScale();


// 게임 시작점
init();
