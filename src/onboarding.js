'use strict';

const FIRST_BATTLE_TURNS=2;
const FIRST_BATTLE_TARGET_POWER=35;
const FIRST_BATTLE_RELEASE_MS=1000;
const FIRST_BATTLE_SPAWNS=[440,1815];
const SOLO_PLAY_KEY='wormfront.first-play.v2';
const LEGACY_SOLO_PLAY_KEY='wormfront.first-play.v1';
const firstBattleReady=document.getElementById('firstBattleReady');
const firstBattleReadyAngles=document.getElementById('firstBattleReadyAngles');
const firstBattleReadyButtons=[...firstBattleReadyAngles.querySelectorAll('button')];
const firstBattleLastShot=document.getElementById('firstBattleLastShot');
const firstBattleTimeout=document.getElementById('firstBattleTimeout');
const firstBattleRetry=document.getElementById('firstBattleRetry');
const firstBattlePractice=document.getElementById('firstBattlePractice');
const firstBattleSkip=document.getElementById('firstBattleSkip');
const firstBattleShotAlert=document.getElementById('firstBattleShotAlert');
const firstBattleAimHint=document.getElementById('firstBattleAimHint');
const firstBattlePowerMeter=document.getElementById('firstBattlePowerMeter');
const timeoutPracticeReturn=document.getElementById('timeoutPracticeReturn');
firstBattlePowerMeter.style.setProperty('--target-power',FIRST_BATTLE_TARGET_POWER+'%');
const skipFirstGuide=document.getElementById('skipFirstGuide');
const simpleAngles=document.getElementById('simpleAngles');
const simpleAngleButtons=[...simpleAngles.querySelectorAll('button')];
const firstPlayButton=document.getElementById('firstPlay');
const homeSoloResume=document.getElementById('homeSoloResume');
const homeSoloReview=document.getElementById('homeSoloReview');
const soloReplaceDialog=document.getElementById('soloReplaceDialog');
const practiceOpenSavedResult=document.getElementById('practiceOpenSavedResult');
const battleHint=document.getElementById('battleHint');
const seenBattleHints=new Set();
let battleHintUntil=0;
let soloPlay={version:2,draft:null,completed:null},soloPlayStored=false;
let pendingSoloReplacement=null;

function validSoloCheckpoint(saved){
  if(!saved||!Number.isInteger(saved.fieldHeight)||saved.fieldHeight<820||saved.fieldHeight>8192||
    !Array.isArray(saved.shots)||saved.shots.length<1||saved.shots.length>2||typeof saved.observation!=='string')return false;
  if(!saved.shots.every((shot,i)=>validPracticeShot(shot,[30,60][i])&&[-1,1].includes(shot.prediction.face)))return false;
  const [first,second]=saved.shots;
  return !second||(first.prediction.powerValue===second.prediction.powerValue&&first.prediction.face===second.prediction.face&&
    dist(first.origin.x,first.origin.y,second.origin.x,second.origin.y)<1);
}
function readSoloPlay(){
  const saved=readSaved(SOLO_PLAY_KEY);
  if(saved?.version!==2)return null;
  const record=(entry,count)=>validSoloCheckpoint(entry)&&entry.shots.length===count&&typeof entry.id==='string'&&entry.id.length>0&&entry.id.length<=80
    ?{...entry,observation:entry.observation.slice(0,100)}:null;
  return {version:2,draft:record(saved.draft,1),completed:record(saved.completed,2)};
}
function updateSoloButtons(){
  const draft=soloPlay.draft;
  homeSoloResume.hidden=!draft;
  homeSoloReview.hidden=!soloPlay.completed;
  firstPlayButton.classList.toggle('primary',!draft);
  firstPlayButton.classList.toggle('ghost',!!draft);
  setHUDText(document.getElementById('firstPlayDescription'),draft?'새 연습 시작하기':'움직이고 두 발을 쏜 뒤 컴퓨터와 겨뤄요');
  if(draft)setHUDText(document.getElementById('homeSoloStage'),'30° 완료 · 60° 남음 · 힘 '+draft.shots[0].prediction.power+'%');
}
function loadSoloCheckpoint(){
  const saved=readSoloPlay();
  if(saved){
    soloPlay=saved;
    soloPlayStored=true;
  }else{
    const legacy=readSaved(LEGACY_SOLO_PLAY_KEY);
    if(legacy?.version===1&&validSoloCheckpoint(legacy)){
      const slot=legacy.shots.length===1?'draft':'completed';
      soloPlay={...soloPlay,[slot]:{...legacy,id:'v40-'+slot,observation:legacy.observation.slice(0,100)}};
      soloPlayStored=true;
    }
  }
  updateSoloButtons();
}
function latestSoloPlay(){
  const canRead=soloPlayStored||(!soloPlay.draft&&!soloPlay.completed);
  return (canRead&&readSoloPlay())||soloPlay;
}
function persistSoloPlay(state){
  soloPlay=state;
  soloPlayStored=writeSaved(SOLO_PLAY_KEY,state);
  updateSoloButtons();
}
function saveSoloCheckpoint(result){
  if(!result?.firstPlay||!result.complete)return;
  const shots=[result.previous,result].filter(Boolean).map(serializePracticeShot);
  const record={id:result.soloId,fieldHeight:result.fieldHeight,shots,observation:result.observation.slice(0,100)};
  if(!validSoloCheckpoint(record))return;
  const state=latestSoloPlay();
  const savedDraft=state.draft;
  if(shots.length===1&&savedDraft&&savedDraft.id!==record.id&&savedDraft.id!==result.replaceDraftId){
    soloPlay=state;
    result.saveConflict=true;
    updateSoloButtons();
    return;
  }
  persistSoloPlay(shots.length===1
    ?{...state,draft:record}
    :{...state,completed:record,draft:state.draft?.id===record.id?null:state.draft});
}
function saveSoloObservation(result){
  const state=latestSoloPlay();
  if(state.completed?.id!==result.soloId)return;
  const observation=result.observation.slice(0,100);
  persistSoloPlay({...state,completed:{...state.completed,observation}});
}
function resumeSoloPlay(){
  soloPlay=latestSoloPlay();
  if(orientationBlocked||!soloPlay.draft)return;
  const {fieldHeight,shots,id}=soloPlay.draft;
  const previous=restorePracticeShot(shots[0],fieldHeight);
  requestGameFullscreen();
  startGame({training:true,previous,lockedPower:previous.prediction.powerValue,startingAngle:60,firstPlay:true,firstStep:'fire',soloId:id});
}
function showSavedSoloComparison(reviewingPrevious=false){
  if(orientationBlocked||!soloPlay.completed)return;
  const {fieldHeight,observation,shots,id}=soloPlay.completed;
  const previous=restorePracticeShot(shots[0],fieldHeight);
  const second=restorePracticeShot(shots[1],fieldHeight);
  showPracticeResult({...second,previous,firstPlay:true,soloId:id,complete:true,observation},{soloReview:!reviewingPrevious,reviewingPrevious});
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

function startFirstPlay(guide,replaceDraftId=null){
  requestGameFullscreen();
  startGame({training:true,firstPlay:true,firstStep:guide?'move':'fire',replaceDraftId});
}
function requestFreshSoloPlay({guide=true,onCancel=null}={}){
  if(orientationBlocked)return;
  soloPlay=latestSoloPlay();
  const draft=soloPlay.draft;
  if(!draft){startFirstPlay(guide);return}
  pendingSoloReplacement={guide,onCancel,id:draft.id};
  const power=draft.shots[0].prediction.power;
  setHUDText(document.getElementById('soloReplaceBody'),
    '30° · 힘 '+power+'%까지 저장했어요. 새 연습에서 30°를 쏘면 이어하기 기록이 바뀌어요. 완료한 비교 결과는 남아요.');
  soloReplaceDialog.returnValue='';
  openGameDialog(soloReplaceDialog);
}
function startFirstBattle(comparison=practice,setup=null,battleField=null){
  requestGameFullscreen();
  startGame({beginnerBattle:true,battleComparison:comparison?.complete&&comparison.previous?comparison:null,
    battleSetup:setup,battleField});
}
function firstBattleAtStart(){
  const bot=current();
  return !!bot&&bot.onGround&&facing===1&&Math.abs(bot.x-FIRST_BATTLE_SPAWNS[0])<6;
}
function usesSimpleAngles(){
  return !!(practice?.firstPlay||practice?.duelPractice||beginnerBattle);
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
  if(practice.firstStep==='angle')return '각도 고르기 · 낮게 30°를 눌러요.';
  if(soloPowerIsFixed()){
    const power=Math.round(practice.lockedPower*100);
    return '60° · 힘 '+power+'% 고정. '+(isMobileDevice()?'발사를 한 번 눌러요.':'발사 버튼이나 스페이스바를 한 번 눌러요.');
  }
  if(charging&&practice.lockedPower===null)return '힘이 차고 있어요. 준비되면 떼세요.';
  return isMobileDevice()?'발사하기 · 발사 버튼을 누르고 있다가 떼세요.':'발사하기 · 스페이스바나 발사 버튼을 누르고 있다가 떼세요.';
}
function drawFirstBattleMap(map,origin,target,landing,path=[],frame=path){
  const pen=map.getContext('2d'),{width,height}=map;
  const points=[origin,target,landing,...frame].filter(Boolean);
  const minX=Math.min(...points.map(p=>p.x)),maxX=Math.max(...points.map(p=>p.x));
  const minY=Math.min(...points.map(p=>p.y)),maxY=Math.max(...points.map(p=>p.y));
  const left=minX-(maxX-minX<80?40:0),span=Math.max(maxX-left,80);
  const mapX=x=>24+(x-left)/span*(width-48);
  const mapY=y=>height-15-(maxY-y)*(height-30)/Math.max(80,maxY-minY);
  pen.clearRect(0,0,width,height);
  pen.strokeStyle='#426278';pen.lineWidth=1;
  pen.beginPath();pen.moveTo(14,mapY(maxY));pen.lineTo(width-14,mapY(maxY));pen.stroke();
  if(path.length){
    pen.strokeStyle='#ffe49b';pen.lineWidth=2;pen.setLineDash([6,5]);
    pen.beginPath();
    for(const [index,point] of path.entries()){
      const x=mapX(point.x),y=mapY(point.y);
      if(index===0)pen.moveTo(x,y);else pen.lineTo(x,y);
    }
    pen.stroke();pen.setLineDash([]);
  }
  pen.fillStyle='#ffad9c';pen.beginPath();pen.arc(mapX(origin.x),mapY(origin.y),6,0,Math.PI*2);pen.fill();
  if(target){
    pen.fillStyle='#85edc8';pen.fillRect(mapX(target.x)-5,mapY(target.y)-5,10,10);
  }
  const x=mapX(landing.x),y=mapY(landing.y);
  pen.strokeStyle='#ffe49b';pen.lineWidth=2.5;pen.beginPath();
  pen.moveTo(x,y-8);pen.lineTo(x+8,y);pen.lineTo(x,y+8);pen.lineTo(x-8,y);pen.closePath();pen.stroke();
}
function renderFirstBattleReady(){
  const bot=current(),target=teams[1].worms[0],angle=Math.round(-aim);
  const power=firstBattleSetup?.power??FIRST_BATTLE_TARGET_POWER;
  const low=traceShot(bot,'bazooka',power/100,-30,facing);
  const high=traceShot(bot,'bazooka',power/100,-60,facing);
  const trace=angle===60?high:low;
  drawFirstBattleMap(document.getElementById('firstBattleAimMap'),bot,target,trace.end,trace.points,[...low.points,...high.points]);
  setHUDText(document.getElementById('firstBattleAimExample'),angle+'° · 예시 힘 '+power+'%');
  for(const button of firstBattleReadyButtons){
    setHUDAttribute(button,'aria-pressed',String(Number(button.dataset.readyAngle)===angle));
  }
}
function startFirstBattleTurn(){
  if(!firstBattleNeedsReady||paused||orientationBlocked)return;
  firstBattleNeedsReady=false;
  resetFirstBattleClock();
}
function resetFirstBattleClock(){
  firstBattleReleaseUntil=0;
  turnStart=gameNow;turnLeft=turnSec;physicsAccumulator=0;last=performance.now();clearInput();
  updateHUD();canvas.focus({preventScroll:true});playSFX('turn');
}
function stopFirstBattleClock(){
  firstBattleTimeUp=true;
  firstBattleReleaseUntil=0;
  clearInput();
  updateHUD();
  firstBattlePractice.focus({preventScroll:true});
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
function practiceAfterTimeout(){
  if(!firstBattleTimeUp||paused||orientationBlocked)return;
  const field={height:WH,facing,bots:teams.map(({worms:[{x,y,hp,onGround}]})=>({x,y,hp,onGround}))};
  requestGameFullscreen();
  startGame({training:true,startingAngle:Math.round(-aim),
    duelPractice:{comparison:firstBattleComparison,field,setup:firstBattleSetup}});
}
function returnFromBattlePractice(){
  if(!practice?.duelPractice||paused||orientationBlocked||(practice.prediction&&!practice.complete))return;
  const {comparison,field,setup}=practice.duelPractice;
  const reference=practice.complete
    ?{angle:practice.prediction.angle,power:practice.prediction.power,fromPractice:true}
    :{...setup,angle:Math.round(-aim)};
  startFirstBattle(comparison,reference,field);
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
function renderFirstBattleImpact(){
  const shot=firstBattleShot;
  const available=!!(shot?.impact&&shot.targetAtImpact);
  setHUDFlag(document.getElementById('firstBattleImpact'),'hidden',!available);
  if(available)drawFirstBattleMap(document.getElementById('firstBattleImpactMap'),shot.origin,shot.targetAtImpact,shot.impact);
}
function updateOnboardingHUD(aimGuide,aimPhase,movedBattleGuide){
  setHUDFlag(firstBattleReady,'hidden',!firstBattleNeedsReady||paused||gameOver);
  if(firstBattleNeedsReady){
    const hasReference=Number.isFinite(firstBattleSetup?.power);
    setHUDFlag(firstBattleLastShot,'hidden',!hasReference);
    if(hasReference){
      const {angle,power,fromPractice}=firstBattleSetup;
      setHUDText(firstBattleLastShot,(fromPractice?'지난 연습':'지난 발사')+' · '+angle+'° · 힘 '+power+'%');
    }
  }
  setHUDFlag(firstBattleTimeout,'hidden',!firstBattleTimeUp||paused||gameOver);
  if(firstBattleTimeUp)setHUDFlag(firstBattleRetry,'hidden',firstBattleRetried);
  const releasing=!!firstBattleReleaseUntil&&aimPhase;
  const warn=beginnerBattle&&!isCPU()&&aimPhase&&!turnUsedWeapon&&!charging&&turnLeft>0&&turnLeft<=10;
  setHUDFlag(firstBattleShotAlert,'hidden',!warn&&!releasing);
  if(warn||releasing)setHUDText(firstBattleShotAlert,releasing?'시간 끝 · 지금 발사를 떼어요.':'아직 한 발도 안 쐈어요.');
  setHUDFlag(firstBattleAimHint,'hidden',!movedBattleGuide||warn||releasing);
  if(movedBattleGuide)setHUDText(firstBattleAimHint,aimGuide
    ?'떨어질 곳 점이 상대 봇에 가까워지면 떼어요.'
    :'내 봇 화면으로 돌아가 떨어질 곳을 확인해요.');
  const guidePhase=practice?.firstStep;
  const earlierComparison=practice?.firstPlay&&soloPlay.completed&&soloPlay.completed.id!==practice.soloId&&
    (!practice.prediction||practice.complete)&&!paused;
  setHUDFlag(practiceOpenSavedResult,'hidden',!earlierComparison);
  const simple=usesSimpleAngles();
  setHUDFlag(simpleAngles,'hidden',!simple);
  for(const button of simpleAngleButtons){
    const angle=Number(button.dataset.simpleAngle);
    setHUDFlag(button,'disabled',!aimGuide||!!firstBattleReleaseUntil||guidePhase==='move'||(practice?.firstPlay&&angle!==(practice.previous?60:30)));
    setHUDAttribute(button,'aria-pressed',String(guidePhase!=='angle'&&angle===Math.round(-aim)));
  }
  setHUDFlag(skipFirstGuide,'hidden',!['move','angle'].includes(guidePhase)||!!practice.previous);
  for(const [name,on] of [['firstPlay',simple],['firstMove',guidePhase==='move'],['firstAngle',guidePhase==='angle'],['firstBattleWaiting',firstBattleNeedsReady||firstBattleTimeUp],
    ['usingRope',!!rope],['usingFlight',jetpack]]){
    if(hud.root.classList.contains(name)!==on)hud.root.classList.toggle(name,on);
  }
}
firstPlayButton.addEventListener('click',()=>requestFreshSoloPlay());
soloReplaceDialog.addEventListener('close',()=>{
  const pending=pendingSoloReplacement;
  pendingSoloReplacement=null;
  closeGameDialog();
  if(!pending)return;
  if(soloReplaceDialog.returnValue==='resume'){resumeSoloPlay();return}
  if(soloReplaceDialog.returnValue==='replace'){
    const currentDraft=latestSoloPlay().draft;
    if(currentDraft&&currentDraft.id!==pending.id){
      requestFreshSoloPlay(pending);
    }else startFirstPlay(pending.guide,pending.id);
    return;
  }
  pending.onCancel?.();
});
homeSoloResume.addEventListener('click',resumeSoloPlay);
homeSoloReview.addEventListener('click',()=>showSavedSoloComparison());
practiceOpenSavedResult.addEventListener('click',()=>showSavedSoloComparison(true));
document.getElementById('firstBattleGo').addEventListener('click',startFirstBattleTurn);
firstBattleReadyAngles.addEventListener('click',event=>{
  const button=event.target.closest('[data-ready-angle]');
  if(!button||!firstBattleNeedsReady||paused||orientationBlocked)return;
  aim=-Number(button.dataset.readyAngle);
  renderFirstBattleReady();
});
firstBattleRetry.addEventListener('click',retryFirstBattleTurn);
firstBattlePractice.addEventListener('click',practiceAfterTimeout);
firstBattleSkip.addEventListener('click',skipFirstBattleTurn);
document.getElementById('practiceSoloBattle').addEventListener('click',()=>startFirstBattle());
timeoutPracticeReturn.addEventListener('click',returnFromBattlePractice);
document.getElementById('resultReview').addEventListener('click',()=>{
  if(firstBattleComparison)showPracticeResult(firstBattleComparison,{soloReview:true});
});
document.getElementById('resultPractice').addEventListener('click',()=>requestFreshSoloPlay({guide:false}));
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
    (soloPlay.draft?homeSoloResume:firstPlayButton).focus({preventScroll:true});
  }
}
