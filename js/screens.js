"use strict";

/* 아이콘 글꼴(FontAwesome)을 못 불러온 환경에서도 버튼이 비어 보이지 않도록 대체 문자를 쓴다 */
let iconFontReady=true;
function setIcon(el,faClass,fallbackText){
  if(!el)return;
  if(iconFontReady){el.textContent="";el.className=faClass}
  else{el.className="";el.textContent=fallbackText}
}
function checkIconFont(){
  /* document.fonts.check()는 CDN 스타일시트가 막혀 글꼴이 아예 등록되지 않았을 때도 true를 돌려주므로,
     실제로 등록된 Font Awesome 글꼴이 불러와졌는지(또는 불러오는 중인지)로 판단한다 */
  try{
    if(document.fonts&&typeof document.fonts.forEach==="function"){
      let usable=false;
      document.fonts.forEach(face=>{
        if(/Font Awesome 6 Free/i.test(face.family)&&(face.status==="loaded"||face.status==="loading"))usable=true;
      });
      iconFontReady=usable;
    }else iconFontReady=true;
  }catch(e){iconFontReady=true}
  if(!iconFontReady){
    const fallback={"nav-home-btn":"HOME","nav-back-btn":"BACK","nav-forward-btn":"NEXT","nav-htp-btn":"HELP"};
    Object.keys(fallback).forEach(id=>{
      const btn=$("#"+id);
      if(btn)btn.textContent=fallback[id];
    });
  }
  syncAudioButtons();
  updateFullscreenIcon();
}
function syncAudioButtons(){
  setIcon($("#sfx-toggle-icon"),state.sfxOn?"fa-solid fa-bell":"fa-solid fa-bell-slash",state.sfxOn?"ON":"OFF");
  setIcon($("#music-toggle-icon"),state.bgmOn?"fa-solid fa-music":"fa-solid fa-volume-xmark",state.bgmOn?"ON":"OFF");
}

/* ================= 전체화면 ================= */
function getFullscreenElement(){
  return document.fullscreenElement || document.webkitFullscreenElement;
}
function toggleFullscreen(){
  const el=document.documentElement;
  if(!getFullscreenElement()){
    const request=el.requestFullscreen||el.webkitRequestFullscreen;
    if(request){
      const result=request.call(el);
      if(result&&result.catch)result.catch(()=>{});
    }
  }else{
    const exit=document.exitFullscreen||document.webkitExitFullscreen;
    if(exit)exit.call(document);
  }
}
function updateFullscreenIcon(){
  const on=!!getFullscreenElement();
  setIcon($("#fullscreen-toggle-icon"),on?"fa-solid fa-compress":"fa-solid fa-expand",on?"🗗":"⛶");
}
document.addEventListener("fullscreenchange",updateFullscreenIcon);
document.addEventListener("webkitfullscreenchange",updateFullscreenIcon);

/* ================= 화면 전환 ================= */
function showScreen(name){
  clearDelayedTasks();
  if(name!=="result")clearConfetti();
  Object.values(screens).forEach(s=>s.classList.remove("active"));
  screens[name].classList.add("active");
  state.screen=name;
  screens[name].scrollTop=0;
  hideWordPreview();
  setBgmForScreen(name);
  syncAudioButtons();
  updateNavButtonStates();
}

/* ================= 상단 네비게이션(홈/뒤로/앞으로) ================= */
const NAV_SCREEN_IDS = ["introScreen","categoryScreen","subScreen","settingsScreen","gameScreen","resultScreen"];
const SCREEN_ID_TO_KEY = {
  introScreen:"intro",categoryScreen:"category",subScreen:"sub",
  settingsScreen:"settings",gameScreen:"game",resultScreen:"result"
};
function getCurrentScreenId(){
  for(const id of NAV_SCREEN_IDS){
    const el=document.getElementById(id);
    if(el&&el.classList.contains("active"))return id;
  }
  return "introScreen";
}
function navHome(){
  if(getCurrentScreenId()==="introScreen")return;
  goHome();
}
function navBack(){
  switch(getCurrentScreenId()){
    case "categoryScreen": showScreen("intro"); break;
    case "subScreen": showScreen("category"); break;
    case "settingsScreen": showScreen("intro"); break;
    case "gameScreen": exitGameToSettings(); break;
    case "resultScreen": updateSettingsSummary(); showScreen("settings"); break;
    default: break;
  }
}
function navForward(){
  switch(getCurrentScreenId()){
    case "introScreen": startFromIntro(); break;
    case "settingsScreen": startGame(); break;
    default: break;
  }
}
function canGoForward(){
  const id=getCurrentScreenId();
  return id==="introScreen"||id==="settingsScreen";
}
function updateNavButtonStates(){
  const isFirst=getCurrentScreenId()==="introScreen";
  const forwardOk=canGoForward();
  const setState=(btn,disabled)=>{
    if(!btn)return;
    btn.disabled=disabled;
    btn.style.opacity=disabled?"0.35":"1";
    btn.style.pointerEvents=disabled?"none":"";
  };
  setState($("#nav-home-btn"),isFirst);
  setState($("#nav-back-btn"),isFirst);
  setState($("#nav-forward-btn"),!forwardOk);
}

/* ================= 화면별 로직 ================= */
/* Game Start: 단원이 정해져 있으면 모드 설정으로, 없으면 단원 목록(학년)으로 */
function startFromIntro(){
  if(UNIT.current){updateSettingsSummary();showScreen("settings")}
  else enterCategoryScreen();
}
function enterCategoryScreen(){
  renderCategories();
  showScreen("category");
}
function goHome(){
  if(state.gameActive){openExitModal("home");return}
  stopGameLoops();stopWordAudio();
  state.gameActive=false;
  closeSpellModal(false);closeHelp(false);
  showScreen("intro");
}
function exitGameToSettings(){
  if(state.gameActive){openExitModal("settings");return}
  stopGameLoops();stopWordAudio();
  state.gameActive=false;
  closeSpellModal(false);closeHelp(false);
  updateSettingsSummary();
  showScreen("settings");
}
let pendingExitTarget=null;
function openExitModal(target){
  pendingExitTarget=target;
  pauseGame();
  $("#exitModal").classList.add("open");
}
function closeExitModal(){
  $("#exitModal").classList.remove("open");
  pendingExitTarget=null;
  if(!state.gameActive)return;
  /* 발음 도중 확인창이 떴다면 밀려 있던 다음 진행을 이어서 한다 */
  const pending=state.afterExit;state.afterExit=null;
  if(pending){pending();return}
  /* 철자를 맞힌 직후 확인창이 떴다면 다음 문제로 넘어가는 예약이 취소됐으므로 다시 건다
     (그대로 두면 확인·건너뛰기가 모두 막혀 철자 창에 갇힌다) */
  if(spellResolved&&$("#spellModal").classList.contains("open")){finishSpelling();return}
  /* 발음 재생 중·철자 창·도움말이 아직 남아 있으면 그쪽이 끝날 때 이어지므로 여기서 재개하지 않는다 */
  if(state.audioPending||$("#spellModal").classList.contains("open")||isHelpOpen())return;
  resumeGame();
}
function confirmExit(){
  const target=pendingExitTarget;
  if(!target)return;
  $("#exitModal").classList.remove("open");
  pendingExitTarget=null;
  state.afterExit=null;state.audioPending=false;
  stopGameLoops();stopWordAudio();state.gameActive=false;
  closeSpellModal(false);closeHelp(false);
  if(target==="home")showScreen("intro");
  else{updateSettingsSummary();showScreen("settings")}
}
function showToast(text,type="good",duration=900){
  const toast=document.createElement("div");
  toast.className=`toast ${type}`;
  toast.textContent=text;
  $("#toastLayer").appendChild(toast);
  requestAnimationFrame(()=>toast.classList.add("show"));
  setTimeout(()=>{
    toast.classList.remove("show");
    setTimeout(()=>toast.remove(),250);
  },duration);
}
/* 단원 목록: 학년 화면(categoryScreen) → 단원 화면(subScreen). 단원을 누르면 그 단원으로 게임을 새로 연다 */
function renderCategories(){
  const grid=$("#categoryGrid");grid.innerHTML="";
  UNIT.grades().forEach(grade=>{
    const b=document.createElement("button");
    b.type="button";
    b.className="category-card";
    b.innerHTML=`<span class="category-ko">${grade}학년</span>
      <span class="category-en">Grade ${grade} · ${UNIT.unitsOf(grade).length}개 단원</span>`;
    b.addEventListener("click",()=>{renderSubcategories(grade);showScreen("sub")});
    grid.appendChild(b);
  });
}
function renderSubcategories(grade){
  $("#subHeading").textContent=`${grade}학년 단원을 선택하세요.`;
  const grid=$("#subGrid");grid.innerHTML="";
  UNIT.unitsOf(grade).forEach(unit=>{
    const t=UNIT.splitTitle(unit);
    const b=document.createElement("button");
    b.type="button";
    b.className="sub-card";
    b.innerHTML=`<span class="sub-name">${escapeHtml(t.lesson)}</span>
      <span class="sub-en">${escapeHtml(t.name)}</span>`;
    b.addEventListener("mouseenter",()=>showWordPreview(b,unit));
    b.addEventListener("mouseleave",hideWordPreview);
    b.addEventListener("focus",()=>showWordPreview(b,unit));
    b.addEventListener("blur",hideWordPreview);
    b.addEventListener("click",()=>{hideWordPreview();UNIT.go(unit.key)});
    grid.appendChild(b);
  });
  updateNavButtonStates();
}
function updateSettingsSummary(){
  const pool=selectedPool();
  $("#settingsSummaryTitle").textContent=`${state.mode==="word"?"단어 익히기":"철자 익히기"} · ${DIFFICULTIES[state.difficulty].label}`;
  $("#settingsSummaryText").textContent=`${UNIT.label()} / ${pool.length}개 단어 중 ${TOTAL_ROUNDS}문제`;
}
function setChoice(containerSelector,dataKey,value){
  $$(`${containerSelector} .choice-card`).forEach(b=>b.classList.toggle("selected",b.dataset[dataKey]===value));
}

/* ================= How to Play (게임 중에는 타이머를 멈춘다) ================= */
function openHelp(fromIntro=false){
  state.resumeAfterHelp=state.gameActive && !state.paused;
  if(state.resumeAfterHelp)pauseGame();
  $("#helpCloseBtn").classList.toggle("hidden",fromIntro);
  $("#helpActions").innerHTML=fromIntro
    ? '<button type="button" id="helpCloseActionBtn" class="secondary-btn">닫기</button><button type="button" id="helpStartBtn" class="primary-btn">GAME START</button>'
    : "";
  if(fromIntro){
    $("#helpCloseActionBtn").addEventListener("click",()=>closeHelp(false));
    $("#helpStartBtn").addEventListener("click",()=>{
      closeHelp(false);startFromIntro();
    });
  }
  $("#helpModal").classList.add("open");
}
function closeHelp(shouldResume=true){
  $("#helpModal").classList.remove("open");
  /* 도움말을 보는 동안 끝난 정답 발음의 다음 진행은 도움말을 닫을 때 이어서 한다 */
  const pending=state.afterHelp;state.afterHelp=null;
  if(shouldResume && pending && state.gameActive)pending();
  else if(shouldResume && state.resumeAfterHelp && state.gameActive)resumeGame();
  state.resumeAfterHelp=false;
}

/* ================= 단원 미리보기 (공간 문제로 영어 단어만 보여 준다) ================= */
function showWordPreview(card,unit){
  if(!window.matchMedia("(hover:hover) and (pointer:fine)").matches && document.activeElement!==card)return;
  const tooltip=$("#wordPreviewTooltip");
  const t=UNIT.splitTitle(unit);
  tooltip.innerHTML=`<div class="preview-head"><strong>단어 미리보기: ${escapeHtml(t.lesson)} <span class="preview-en">${escapeHtml(t.name)}</span></strong><span class="preview-count">${unit.words.length}개</span></div>
    <div class="preview-word-list">${unit.words.map(w=>escapeHtml(w.en)).join(", ")}</div>
    <div class="preview-tip">카드를 클릭하면 이 단원으로 게임을 시작해요!</div>`;
  tooltip.classList.add("show");
  tooltip.setAttribute("aria-hidden","false");
  positionWordPreview(card);
}
function positionWordPreview(card){
  const tooltip=$("#wordPreviewTooltip");
  if(!tooltip.classList.contains("show")||!card)return;
  /* 마우스 위치가 아니라 카드 위치를 기준으로, 그 카드 바로 위에 띄운다.
     tooltip은 무대(#app, 1280×800) 안에 있어 좌표도 무대 기준이어야 하는데,
     getBoundingClientRect()는 배율이 반영된 실제 화면 픽셀을 주므로 되돌려 계산한다 */
  const appRect=$("#app").getBoundingClientRect();
  const scale=appRect.width/1280;
  const r=card.getBoundingClientRect();
  const margin=12, gap=10;
  const tw=tooltip.offsetWidth||420;
  const th=tooltip.offsetHeight||320;
  const cardLeft=(r.left-appRect.left)/scale, cardTop=(r.top-appRect.top)/scale;
  const cardW=r.width/scale, cardH=r.height/scale;
  let left=cardLeft+(cardW-tw)/2;
  left=Math.min(Math.max(margin,left),1280-tw-margin);
  let top=cardTop-th-gap;                      /* 카드 바로 위 */
  if(top<margin)top=cardTop+cardH+gap;         /* 위가 좁으면 카드 아래로 */
  top=Math.min(Math.max(margin,top),800-th-margin);
  tooltip.style.left=`${Math.round(left)}px`;
  tooltip.style.top=`${Math.round(top)}px`;
}
function hideWordPreview(){
  const tooltip=$("#wordPreviewTooltip");
  if(!tooltip)return;
  tooltip.classList.remove("show");
  tooltip.setAttribute("aria-hidden","true");
}
window.addEventListener("resize",()=>{hideWordPreview();fitAllWordBoards()});
window.addEventListener("scroll",hideWordPreview,true);
