'use strict';

const FIRST_BATTLE_TURNS=2;
const firstBattleReady=document.getElementById('firstBattleReady');
const skipFirstGuide=document.getElementById('skipFirstGuide');
const simpleAngles=document.getElementById('simpleAngles');
const simpleAngleButtons=[...simpleAngles.querySelectorAll('button')];
const battleHint=document.getElementById('battleHint');
const seenBattleHints=new Set();
let battleHintUntil=0;

function resetBattleHints(){
  seenBattleHints.clear();
  battleHintUntil=0;
}
function showBattleHint(key,message){
  if(seenBattleHints.has(key))return;
  seenBattleHints.add(key);
  battleHintUntil=gameNow+4200;
  setHUDText(battleHint,message);
}
function updateBattleHint(phase){
  if(phase.id==='aim'&&!practice&&!isCPU()&&gameNow>=battleHintUntil){
    const bot=current();
    if(mines.some(m=>m.armed&&dist(bot.x,bot.y,m.x,m.y)<125)){
      showBattleHint('mine','주황색 감응타일은 가까이 가면 터져요.');
    }else if(bot.y>waterY-120){
      showBattleHint('water','물에 빠지면 탈락해요. 높은 곳에서 떨어지면 체력이 줄어요.');
    }else if(crates.some(c=>!c.taken&&dist(bot.x,bot.y,c.x,c.y)<110)){
      showBattleHint('crate','상자에 닿으면 체력을 회복하거나 새 도구를 얻어요.');
    }
  }
  setHUDFlag(battleHint,'hidden',gameNow>=battleHintUntil||!['aim','practice'].includes(phase.id));
}

function startFirstPlay(guide=true){
  requestGameFullscreen();
  startGame({training:true,firstPlay:true,firstStep:guide?'move':'fire'});
}
function startFirstBattle(){
  requestGameFullscreen();
  startGame({beginnerBattle:true});
}
function advanceFirstPractice(){
  if(practice?.firstStep!=='move'||Math.abs(current().x-practice.guideStartX)<12)return;
  clearInput();
  practice.firstStep='angle';
  updateHUD();
  simpleAngleButtons[0].focus({preventScroll:true});
}
function firstPracticePrompt(){
  if(practice.prediction)return '포탄이 어디에 떨어지는지 지켜봐요.';
  if(practice.firstStep==='move')return isMobileDevice()
    ?'움직이기 · 왼쪽이나 오른쪽 화살표를 잠깐 눌러요.'
    :'움직이기 · ← 또는 → 키를 잠깐 눌러요.';
  if(practice.firstStep==='angle')return practice.previous
    ?'각도 바꾸기 · 높게 60°를 골라요. 발사 힘은 첫 발과 같아요.'
    :'각도 고르기 · 낮게 30°를 눌러요.';
  if(charging&&practice.lockedPower===null)return '힘이 차고 있어요. 준비되면 떼세요.';
  return isMobileDevice()?'발사하기 · 발사 버튼을 누르고 있다가 떼세요.':'발사하기 · 스페이스바나 발사 버튼을 누르고 있다가 떼세요.';
}
function startFirstBattleTurn(){
  if(!firstBattleNeedsReady||paused||orientationBlocked)return;
  firstBattleNeedsReady=false;
  turnStart=gameNow;physicsAccumulator=0;last=performance.now();clearInput();
  updateHUD();canvas.focus({preventScroll:true});playSFX('turn');
}
function updateOnboardingHUD(aimGuide){
  setHUDFlag(firstBattleReady,'hidden',!firstBattleNeedsReady||paused||gameOver);
  const guidePhase=practice?.firstStep;
  const simple=!!(practice?.firstPlay||beginnerBattle);
  setHUDFlag(simpleAngles,'hidden',!simple);
  for(const button of simpleAngleButtons){
    const angle=Number(button.dataset.simpleAngle);
    setHUDFlag(button,'disabled',!aimGuide||guidePhase==='move'||(practice?.firstPlay&&angle!==(practice.previous?60:30)));
    setHUDAttribute(button,'aria-pressed',String(guidePhase!=='angle'&&angle===Math.round(-aim)));
  }
  setHUDFlag(skipFirstGuide,'hidden',!['move','angle'].includes(guidePhase)||!!practice.previous);
  for(const [name,on] of [['firstPlay',simple],['firstMove',guidePhase==='move'],['firstBattleWaiting',firstBattleNeedsReady],
    ['usingRope',!!rope],['usingFlight',jetpack]]){
    if(hud.root.classList.contains(name)!==on)hud.root.classList.toggle(name,on);
  }
}
document.getElementById('firstPlay').addEventListener('click',()=>startFirstPlay());
document.getElementById('firstBattleGo').addEventListener('click',startFirstBattleTurn);
document.getElementById('practiceSoloBattle').addEventListener('click',startFirstBattle);
document.getElementById('resultPractice').addEventListener('click',()=>startFirstPlay(false));
skipFirstGuide.addEventListener('click',()=>{
  if(!practice?.firstPlay)return;
  clearInput();
  practice.firstStep='fire';
  setAimElevation(30);
  canvas.focus({preventScroll:true});
});
simpleAngles.addEventListener('click',event=>{
  const button=event.target.closest('[data-simple-angle]');
  if(!button||button.disabled)return;
  if(practice?.firstStep==='angle')practice.firstStep='fire';
  if(setAimElevation(Number(button.dataset.simpleAngle)))canvas.focus({preventScroll:true});
});
function syncStartLabel(){
  setHUDText(document.getElementById('startLabel'),document.getElementById('mode').value==='pvp'?'선택한 설정으로 대전':'컴퓨터와 바로 대전');
}
document.getElementById('mode').addEventListener('change',syncStartLabel);
