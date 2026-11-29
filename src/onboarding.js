'use strict';

const FIRST_BATTLE_TURNS=2;
const FIRST_BATTLE_TARGET_POWER=35;
const SOLO_PLAY_KEY='wormfront.first-play.v1';
const firstBattleReady=document.getElementById('firstBattleReady');
const firstBattleTimeout=document.getElementById('firstBattleTimeout');
const firstBattleRetry=document.getElementById('firstBattleRetry');
const firstBattleSkip=document.getElementById('firstBattleSkip');
const firstBattleShotAlert=document.getElementById('firstBattleShotAlert');
const firstBattlePowerMeter=document.getElementById('firstBattlePowerMeter');
firstBattlePowerMeter.style.setProperty('--target-power',FIRST_BATTLE_TARGET_POWER+'%');
const skipFirstGuide=document.getElementById('skipFirstGuide');
const simpleAngles=document.getElementById('simpleAngles');
const simpleAngleButtons=[...simpleAngles.querySelectorAll('button')];
const homeSoloResume=document.getElementById('homeSoloResume');
const battleHint=document.getElementById('battleHint');
const seenBattleHints=new Set();
let battleHintUntil=0;
let recentSoloPlay=null,soloPlayStored=false;

function validSoloCheckpoint(saved){
  if(saved?.version!==1||!Number.isInteger(saved.fieldHeight)||saved.fieldHeight<820||saved.fieldHeight>8192||
    !Array.isArray(saved.shots)||saved.shots.length<1||saved.shots.length>2||typeof saved.observation!=='string')return false;
  if(!saved.shots.every((shot,i)=>validPracticeShot(shot,[30,60][i])&&[-1,1].includes(shot.prediction.face)))return false;
  const [first,second]=saved.shots;
  return !second||(first.prediction.powerValue===second.prediction.powerValue&&first.prediction.face===second.prediction.face&&
    dist(first.origin.x,first.origin.y,second.origin.x,second.origin.y)<1);
}
function updateSoloResumeButton(){
  homeSoloResume.hidden=!recentSoloPlay;
  if(recentSoloPlay)homeSoloResume.textContent=recentSoloPlay.shots.length===1?'60°부터 이어하기':'내 두 발 다시 보기';
}
function loadSoloCheckpoint(){
  const saved=readSaved(SOLO_PLAY_KEY);
  if(validSoloCheckpoint(saved)){
    recentSoloPlay={...saved,observation:saved.observation.slice(0,100)};
    soloPlayStored=true;
  }
  updateSoloResumeButton();
}
function saveSoloCheckpoint(result){
  if(!result?.firstPlay||!result.complete)return;
  const shots=[result.previous,result].filter(Boolean).map(serializePracticeShot);
  recentSoloPlay={version:1,fieldHeight:result.fieldHeight,shots,observation:result.observation.slice(0,100)};
  soloPlayStored=writeSaved(SOLO_PLAY_KEY,recentSoloPlay);
  updateSoloResumeButton();
}
function resumeSoloPlay(){
  if(orientationBlocked||!recentSoloPlay)return;
  const {fieldHeight,observation,shots}=recentSoloPlay;
  const previous=restorePracticeShot(shots[0],fieldHeight);
  if(shots[1]){
    const second=restorePracticeShot(shots[1],fieldHeight);
    showPracticeResult({...second,previous,firstPlay:true,complete:true,observation},{soloReview:true});
    return;
  }
  requestGameFullscreen();
  startGame({training:true,previous,lockedPower:previous.prediction.powerValue,startingAngle:60,firstPlay:true,firstStep:'angle'});
}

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
function startFirstBattle(comparison=practice){
  requestGameFullscreen();
  startGame({beginnerBattle:true,battleComparison:comparison?.complete&&comparison.previous?comparison:null});
}
function moveFirstPractice(direction){
  if(practice?.firstStep!=='move'||!canMoveCurrent())return false;
  const bot=current();
  facing=direction;
  moveBody(bot,direction*16,0,true);
  clearInput();
  playSFX('step');
  practice.firstStep='angle';
  updateHUD();
  simpleAngleButtons[0].focus({preventScroll:true});
  return true;
}
function soloPowerIsFixed(){
  return !!(practice?.firstPlay&&practice.lockedPower!==null);
}
function firstPracticePrompt(){
  if(practice.prediction)return '포탄이 어디에 떨어지는지 지켜봐요.';
  if(practice.firstStep==='move')return isMobileDevice()
    ?'움직이기 · 왼쪽이나 오른쪽 화살표를 한 번 눌러요.'
    :'움직이기 · ← 또는 → 키를 한 번 눌러요.';
  if(practice.firstStep==='angle')return practice.previous
    ?'각도 바꾸기 · 높게 60°를 골라요. 발사 힘은 첫 발과 같아요.'
    :'각도 고르기 · 낮게 30°를 눌러요.';
  if(soloPowerIsFixed()){
    const power=Math.round(practice.lockedPower*100);
    return '60° · 힘 '+power+'% 고정. '+(isMobileDevice()?'발사를 한 번 눌러요.':'발사 버튼이나 스페이스바를 한 번 눌러요.');
  }
  if(charging&&practice.lockedPower===null)return '힘이 차고 있어요. 준비되면 떼세요.';
  return isMobileDevice()?'발사하기 · 발사 버튼을 누르고 있다가 떼세요.':'발사하기 · 스페이스바나 발사 버튼을 누르고 있다가 떼세요.';
}
function startFirstBattleTurn(){
  if(!firstBattleNeedsReady||paused||orientationBlocked)return;
  firstBattleNeedsReady=false;
  resetFirstBattleClock();
}
function resetFirstBattleClock(){
  turnStart=gameNow;turnLeft=turnSec;physicsAccumulator=0;last=performance.now();clearInput();
  updateHUD();canvas.focus({preventScroll:true});playSFX('turn');
}
function stopFirstBattleClock(){
  firstBattleTimeUp=true;
  clearInput();
  updateHUD();
  (firstBattleRetried?firstBattleSkip:firstBattleRetry).focus({preventScroll:true});
}
function retryFirstBattleTurn(){
  if(!firstBattleTimeUp||firstBattleRetried||paused||orientationBlocked)return;
  firstBattleRetried=true;
  firstBattleTimeUp=false;
  resetFirstBattleClock();
}
function skipFirstBattleTurn(){
  if(!firstBattleTimeUp||paused||orientationBlocked)return;
  firstBattleTimeUp=false;
  firstBattleSkipReason='timeout';
  nextTurn(0);
  updateHUD();
  canvas.focus({preventScroll:true});
}
function firstBattleFeedback(){
  const shot=firstBattleShot;
  if(!shot){
    const message=firstBattleSkipReason==='timeout'?'시간이 끝나 차례를 넘겼어요.':'발사 없이 차례가 끝났어요.';
    return ['내 발사 · '+message,'다음 대전에서는 발사를 누른 채 힘을 모아 봐요.'];
  }
  const prefix='내 발사 · '+shot.angle+'° · 힘 '+shot.power+'% · ';
  if(shot.damage>0){
    const contact=shot.event==='worm'?'명중':'가까이 떨어졌어요';
    return [prefix+contact+' · 상대 체력 −'+shot.damage,'다음에는 같은 각도에서 힘을 조금 바꿔 볼 수 있어요.'];
  }
  if(!shot.towardTarget)return [prefix+'상대와 반대쪽으로 날아갔어요.','상대 쪽으로 움직여 방향을 바꿔 봐요.'];
  if(Math.abs(shot.offset)<10)return [prefix+'가로 위치가 상대와 비슷했어요.','이번 힘에서 각도를 바꿔 봐요.'];
  if(shot.offset<0)return [prefix+'상대보다 가까운 곳에 떨어졌어요.','같은 각도에서 힘을 조금 더 모아 봐요.'];
  return [prefix+'상대보다 먼 곳에 떨어졌어요.','같은 각도에서 힘을 조금 덜 모아 봐요.'];
}
function updateOnboardingHUD(aimGuide,aimPhase){
  setHUDFlag(firstBattleReady,'hidden',!firstBattleNeedsReady||paused||gameOver);
  setHUDFlag(firstBattleTimeout,'hidden',!firstBattleTimeUp||paused||gameOver);
  if(firstBattleTimeUp){
    setHUDFlag(firstBattleRetry,'hidden',firstBattleRetried);
    setHUDText(document.getElementById('firstBattleTimeoutCopy'),firstBattleRetried
      ?'발사 없이 컴퓨터 차례로 넘어갈 수 있어요.'
      :'한 번 더 준비하거나 컴퓨터 차례로 넘어가요.');
  }
  setHUDFlag(firstBattleShotAlert,'hidden',!beginnerBattle||isCPU()||!aimPhase||turnUsedWeapon||turnLeft>10);
  const guidePhase=practice?.firstStep;
  const simple=!!(practice?.firstPlay||beginnerBattle);
  setHUDFlag(simpleAngles,'hidden',!simple);
  for(const button of simpleAngleButtons){
    const angle=Number(button.dataset.simpleAngle);
    setHUDFlag(button,'disabled',!aimGuide||guidePhase==='move'||(practice?.firstPlay&&angle!==(practice.previous?60:30)));
    setHUDAttribute(button,'aria-pressed',String(guidePhase!=='angle'&&angle===Math.round(-aim)));
  }
  setHUDFlag(skipFirstGuide,'hidden',!['move','angle'].includes(guidePhase)||!!practice.previous);
  for(const [name,on] of [['firstPlay',simple],['firstMove',guidePhase==='move'],['firstBattleWaiting',firstBattleNeedsReady||firstBattleTimeUp],
    ['usingRope',!!rope],['usingFlight',jetpack]]){
    if(hud.root.classList.contains(name)!==on)hud.root.classList.toggle(name,on);
  }
}
document.getElementById('firstPlay').addEventListener('click',()=>startFirstPlay());
homeSoloResume.addEventListener('click',resumeSoloPlay);
document.getElementById('firstBattleGo').addEventListener('click',startFirstBattleTurn);
firstBattleRetry.addEventListener('click',retryFirstBattleTurn);
firstBattleSkip.addEventListener('click',skipFirstBattleTurn);
document.getElementById('practiceSoloBattle').addEventListener('click',()=>startFirstBattle());
document.getElementById('resultReview').addEventListener('click',()=>{
  if(firstBattleComparison)showPracticeResult(firstBattleComparison,{soloReview:true});
});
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

function focusFirstPlay(){
  if(!orientationBlocked&&!document.querySelector('dialog[open]')){
    document.getElementById('firstPlay').focus({preventScroll:true});
  }
}
