'use strict';

function wormName(team,idx){
  return mode==='pvp'?`${team+1}P 봇 ${idx+1}`:`${team===0?'내캐릭':'NPC'}${idx+1}`;
}
function createWorm(team,idx,x){
  return{team,idx,name:wormName(team,idx),x,y:groundY(x)-10,vx:0,vy:0,r:9,hp:100,alive:true,onGround:true,hurt:0}
}
const SPAWN_GAP=150;
function safeSpawn(team,idx,desired,left,right){
  const candidates=[desired];for(let offset=8;offset<=right-left;offset+=8)candidates.push(desired-offset,desired+offset);
  for(const x of candidates){if(x<left||x>right)continue;const w=createWorm(team,idx,x);let top=Math.max(0,groundY(x)-4);while(top<waterY-60&&!solid(x,top))top++;
    if(top>=waterY-60)continue;w.y=top-w.r+.2;
    if(!bodyBlocked(w,x,w.y)&&pointBlocked(x,w.y+w.r+.2)&&teams.every(t=>t.worms.every(other=>Math.abs(x-other.x)>=SPAWN_GAP)))return w;
  }
  return null;
}
function placeWorms(n=+document.getElementById('count').value){
  const total=n*2,left=WW*.07,right=WW*.93,spacing=(right-left)/(total-1);let spots=null;
  for(let attempt=0;attempt<24&&!spots;attempt++){
    teams.forEach(t=>t.worms=[]);
    for(let i=0;i<total;i++){const desired=clamp(left+i*spacing+rand(-.18,.18)*spacing,left,right),w=safeSpawn(0,i,desired,left,right);if(!w)break;teams[0].worms.push(w)}
    if(teams[0].worms.length===total)spots=teams[0].worms.slice().sort((a,b)=>a.x-b.x);
  }
  if(!spots)throw Error('안전한 시작 지점을 찾을 수 없습니다. 맵을 다시 선택해주세요.');
  const order=Array.from({length:total},(_,i)=>i<n?0:1);
  for(let attempt=0;attempt<24;attempt++){for(let i=total-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[order[i],order[j]]=[order[j],order[i]]}if(n===1||order.slice(1).filter((t,i)=>t!==order[i]).length>=2)break;if(attempt===23)order.forEach((_,i)=>order[i]=i%2)}
  teams.forEach(t=>t.worms=[]);
  spots.forEach((w,i)=>{const team=order[i],idx=teams[team].worms.length;Object.assign(w,{team,idx,name:wormName(team,idx)});teams[team].worms.push(w)});
}
function living(t){return teams[t].worms.filter(w=>w.alive)}
function teamHP(t){return living(t).reduce((s,w)=>s+w.hp,0)}
function current(){
  if(turnWorm)return turnWorm;
  const arr=teams[activeTeam].worms;if(!arr.length)return null;
  for(let i=0;i<arr.length;i++){const j=(activeIdx[activeTeam]+i)%arr.length;if(arr[j]?.alive){activeIdx[activeTeam]=j;return arr[j]}}
  return null
}
function isCPU(){return mode==='cpu'&&activeTeam===1}
function isDirectCpuBattle(){return mode==='cpu'&&!practice&&!beginnerBattle}
function isDirectOverview(){return isDirectCpuBattle()&&overview}
function activeTurnSeconds(){return isCPU()?CPU_TURN_SECONDS:turnSec}
function announceDirectTurn(text){directTurnNotice={text,until:gameNow+3200}}
function playerTurnLabel(){
  return mode==='pvp'?(activeTeam+1)+'번 학생 차례':isCPU()?'컴퓨터 차례':'내 차례';
}
function canPlayerAct(){
  return started&&!paused&&!gameOver&&!wormIntro&&!pairNeedsReady&&!firstBattleNeedsReady&&!firstBattleTimeUp&&!orientationBlocked&&!turnEnding&&!isCPU()&&!!current()?.alive;
}
function canMoveCurrent(){
  if((practice&&practice.firstStep!=='move')||firstBattleReleaseUntil||!canPlayerAct()||isDirectOverview()||walkers.length)return false;
  return deploymentRetreatActive()||(!turnLocked&&!projectiles.length);
}
function canJumpCurrent(){return !practice&&canMoveCurrent()&&!rope&&!jetpack}
function canAimCurrent(){return canPlayerAct()&&!isDirectOverview()&&!turnLocked&&!projectiles.length&&!walkers.length&&retreatUntil<=gameNow}
function canEndCurrentTurn(){
  if(practice||charging||jetpack||firstBattleReleaseUntil)return false;
  if(canAimCurrent())return true;
  return isDirectCpuBattle()&&canPlayerAct()&&!overview&&!turnLocked&&retreatUntil>gameNow&&
    !combatUnsettled()&&!presentationPending();
}
function requestPlayerEndTurn(){
  if(!canEndCurrentTurn())return;
  if(!(pairedLessonBattle?pairTurnFired:turnUsedWeapon))openPairSkipWarning();
  else nextTurn(0);
}

function startGame({training=false,previous=null,retryShot=null,lockedPower=null,startingAngle=null,lesson=null,returnCardId=null,
  pairPractice=false,pairTurns=4,restoredPair=null,selectedMode=null,firstPlay=false,firstStep=null,soloId=null,replaceDraftId=null,
  beginnerBattle:shortBattle=false,battleComparison=null,battleSetup=null,battleField=null,battleSessionId=null,
  battlePreviewPower=null,duelPractice=null,restoredShortBattle=null}={}){
  const referenceShot=retryShot??previous;
  const fixedOrigin=firstPlay?referenceShot?.origin:null;
  const shortField=duelPractice?.field??battleField;
  const fieldHeight=shortField?.height??(training?(referenceShot?.fieldHeight??(lesson?820:Math.max(820,Math.round(VH*1.18)))):null);
  if(firstPlay&&!soloId)soloId=globalThis.crypto?.randomUUID?.()||Date.now().toString(36)+'-'+Math.random().toString(36).slice(2);
  practice=training?{fieldHeight,previous,lesson,returnCardId,observation:'',showPrevious:!!previous,lockedPower,
    firstPlay,firstStep,soloId,replaceDraftId,duelPractice,fixedOrigin,prediction:null,path:[],impact:null,completeAt:0,complete:false}:null;
  beginnerBattle=shortBattle;firstBattleNeedsReady=false;turnUsedWeapon=false;
  firstBattleTimeUp=false;firstBattleRetried=false;firstBattleSkipReason='';firstBattleShot=null;firstBattleReleaseUntil=0;
  firstBattleComparison=shortBattle?battleComparison:null;
  firstBattleSetup=shortBattle?battleSetup:null;
  pairedLessonBattle=pairPractice;
  pairTurnLimit=pairTurns===2?2:4;pairPlannedAngle=null;pairPrediction=null;pairNeedsReady=false;pairTurnFired=false;pairLastShots=[null,null];
  pairTurnShots=pairPractice?Array(pairTurnLimit).fill(null):[];pairHistoryStart=1;pairMapField=null;
  applyClassroomAudio(!!lesson?.shared||(pairPractice&&(!!classroomAudioBase||!!restoredPair?.checkpoint.classroom)));
  setHUDText(document.getElementById('practiceTitle'),duelPractice?'대전 전 한 발 연습':lesson?'각도 알아보기':firstPlay?'혼자 처음 해요':'한 발 연습');
  document.getElementById('pairResult').hidden=true;
  document.getElementById('pairReflection').hidden=true;
  document.getElementById('pairResultActions').hidden=true;
  document.getElementById('pairDownloadStatus').textContent='';
  firstChargeStarted=false;
  playerWeapon='bazooka';directTurnGuide=null;directAimDetailed=false;directShot=null;lastDirectShot=null;directTurnNotice=null;
  directDirectionNotice=null;lastDirectTimeoutTurn=0;
  document.getElementById('ui').classList.toggle('practicing',training);
  document.getElementById('ui').classList.toggle('pairedBattle',pairPractice);
  document.getElementById('ui').classList.remove('comparing');
  document.getElementById('practicePanel').hidden=!training;
  document.getElementById('practiceActions').hidden=true;
  document.getElementById('resultPanel').hidden=true;
  document.getElementById('panel').hidden=false;
  wormIntro=null;pauseIntent=false;initialBattleView=false;previewFit=false;shotPreviewCache=null;
  injuredWorms=[];injuryZoom=null;shotFocus=null;cameraShake=0;deploymentRetreatUntil=0;
  cpuWalk=null;cpuStatus='';resetBattleHints();
  if(training){matchId='';matchRecorded=false}else{if(!pairPractice&&!shortBattle)saveSettings();beginMatchRecord()}
  firstBattleSessionId=shortBattle?(battleSessionId??matchId):duelPractice?.sessionId??null;
  firstBattlePreviewPower=shortBattle?(battlePreviewPower??battleSetup?.power??FIRST_BATTLE_TARGET_POWER):duelPractice?.previewPower??null;
  stopSFX();ensureAudio();
  cameraZoom=1;overview=false;physicsAccumulator=0;combatTasks=[];pendingEmissions=0;turnWorm=null;turnEnding=false;attackCommitted=false;clearInput();aiBusy=false;
  mode=pairPractice?'pvp':shortBattle?'cpu':selectedMode??'cpu';
  difficulty=shortBattle?'easy':document.getElementById('difficulty').value;
  teams[0].name=shortBattle?'내 팀':pairPractice?'1P':document.getElementById('inputA').value.trim()||'플레이어';
  teams[1].name=shortBattle?'컴퓨터':pairPractice?'2P':document.getElementById('inputB').value.trim()||(mode==='cpu'?'컴퓨터':'블루 팀');
  teams.forEach(t=>t.ammo={...defaultAmmo});
  turnSec=pairPractice?35:mode==='cpu'?CPU_PLAYER_TURN_SECONDS:Number(document.getElementById('turnTime').value);
  sdAt=+document.getElementById('sdTurn').value;
  crateRate=pairPractice||shortBattle?0:+document.getElementById('crateRate').value;
  initialMineCount=pairPractice||shortBattle?0:+document.getElementById('mineCount').value;
  ui.nameA.textContent=mode==='cpu'&&!shortBattle?'내 팀 · '+teams[0].name:teams[0].name;
  ui.nameB.textContent=mode==='cpu'&&!shortBattle?'컴퓨터 · '+teams[1].name:teams[1].name;
  if(restoredPair)restorePairWorld(restoredPair.checkpoint,restoredPair.image);
  else{
    buildWorld(pairPractice?2.5:+document.getElementById('mapSize').value,fieldHeight,
      lesson||pairPractice||shortBattle||firstPlay||duelPractice?'coast':document.getElementById('mapTheme').value,
      shortBattle||duelPractice?'shortBattle':firstPlay?'firstPlay':null);
    if(shortBattle||duelPractice){
      teams.forEach((team,i)=>{
        const position=shortField?.bots[i];
        const bot=createWorm(i,0,position?.x??FIRST_BATTLE_SPAWNS[i]);
        if(position)Object.assign(bot,position);
        if(duelPractice)bot.name=i===0?'연습봇':'연습 표적';
        team.worms=[bot];
      });
    }else if(training){
      const startX=firstPlay?(fixedOrigin?.x??WW/2):650;
      const bot=createWorm(0,0,startX);
      bot.name='연습봇';bot.y=fixedOrigin?.y??Math.round(WH*.7)-bot.r+.2;
      teams[0].worms=[bot];teams[1].worms=[];
    }else{placeWorms(pairPractice?2:undefined);seedMines(initialMineCount)}
  }
  if(pairPractice)pairMapField=restoredPair?.checkpoint.mapField??capturePairMapField();
  projectiles=[];particles=[];explosions=[];damageLabels=[];walkers=[];rope=null;jetpack=false;targetMode=null;targetPoint=null;
  activeTeam=0;activeIdx=[0,0];turnNo=0;sudden=false;gameOver=false;paused=false;started=true;
  if(!restoredPair)waterY=baseWater;
  document.getElementById('pauseBtn').textContent='⏸ 일시정지';
  selected='bazooka';ui.overlay.style.display='none';turnLeft=turnSec;turnStart=gameNow;ensureAudio();
  if(training){
    beginTurn(shortField?.facing);
    if(firstPlay&&retryShot)facing=retryShot.prediction.face;
    aim=-(startingAngle??30);updateHUD();
    if(duelPractice){initialBattleView=true;fitBattleView()}
    canvas.focus();last=performance.now();
    if(restoredShortBattle?.shot){
      Object.assign(practice,restorePracticeShot(restoredShortBattle.shot,fieldHeight));
      turnLocked=true;
      finishPractice();
    }else if(restoredShortBattle?.phase==='practiceFlight'){
      const bot=current(),power=restoredShortBattle.flightPower;
      capturePracticeShot(traceShot(bot,selected,power,aim,facing),power);
      spawnBallistic(selected,bot,power,aim,facing);
      updateHUD();
    }
  }else if(restoredPair)resumePairTurn(restoredPair.checkpoint);
  else if(pairPractice||shortBattle){
    if(pairPractice)clearPairCheckpoint();
    last=performance.now();beginTurn(shortField?.facing,startingAngle);
    if(restoredShortBattle?.phase==='timeout'){
      firstBattleNeedsReady=false;
      firstBattleRetried=restoredShortBattle.retried;
      stopFirstBattleClock(true);
    }
  }else if(mode==='cpu'){
    last=performance.now();
    beginTurn();
    canvas.focus({preventScroll:true});
  }else beginWormIntro();
  syncMobileOrientation();
  if(!restoredShortBattle&&(firstBattleNeedsReady||duelPractice))saveShortBattleCheckpoint(shortBattle&&!battleSessionId);
}

function focusIntroWorm(){
  if(!wormIntro)return;if(wormIntro.overview){fitBattleView();document.getElementById('introName').textContent='양 팀의 위치를 확인하세요. 기다리면 봇을 한 대씩 보여줘요.';document.getElementById('introProgress').textContent='전체';return}const w=wormIntro.worms[wormIntro.index];cameraZoom=1;overview=false;camera.manualUntil=0;focusOn(w.x,w.y,true);
  document.getElementById('introName').textContent=teams[w.team].name+' · '+w.name+' · 체력 '+w.hp;
  document.getElementById('introProgress').textContent=(wormIntro.index+1)+' / '+wormIntro.worms.length;
}
function beginWormIntro(){
  last=performance.now();
  wormIntro={worms:teams.flatMap(t=>t.worms).filter(w=>w.alive),index:0,elapsed:0,overview:true};
  turnLocked=true;clearInput();document.getElementById('ui').classList.add('introducing');document.getElementById('wormIntro').hidden=false;focusIntroWorm();updateHUD();
}
function advanceWormIntro(dt){
  if(!wormIntro||paused||document.hidden)return;wormIntro.elapsed+=dt;
  while(wormIntro&&wormIntro.elapsed+1e-9>=2){wormIntro.elapsed-=2;if(wormIntro.overview){wormIntro.overview=false;focusIntroWorm();continue}wormIntro.index++;if(wormIntro.index>=wormIntro.worms.length){completeWormIntro();return}focusIntroWorm()}
}
function completeWormIntro(){
  if(!wormIntro)return;wormIntro=null;last=performance.now();physicsAccumulator=0;clearInput();document.getElementById('wormIntro').hidden=true;document.getElementById('ui').classList.remove('introducing');beginTurn();
}

function beginTurn(startingFace=null,startingAngle=null){
  if(gameOver)return;if(!practice&&(!living(0).length||!living(1).length)){finishGame();return}
  deploymentRetreatUntil=0;previewFit=false;shotPreviewCache=null;pairNeedsReady=pairedLessonBattle;pairPlannedAngle=null;pairPrediction=null;pairTurnFired=false;
  if(injuryZoom!==null)cameraZoom=injuryZoom;injuryZoom=null;injuredWorms=[];shotFocus=null;cpuWalk=null;cpuStatus='';turnNo++;
  if(!practice){if(!sudden&&turnNo>=sdAt)startSuddenDeath();if(Math.random()<crateRate)spawnCrate()}
  turnWorm=null;turnEnding=false;attackCommitted=false;turnUsedWeapon=false;clearInput();turnLocked=false;charging=false;retreatUntil=0;targetMode=null;targetPoint=null;rope=null;jetpack=false;jetFuel=0;shotgunRemain=0;
  firstBattleNeedsReady=beginnerBattle&&turnNo===1;
  directShot=null;
  directCpuTurnHealth=isDirectCpuBattle()&&isCPU()?{ownHP:teamHP(0),enemyHP:teamHP(1)}:null;
  const directPlayer=isDirectCpuBattle()&&!isCPU();
  if(directPlayer){
    selected=hasAmmo(playerWeapon)?playerWeapon:'bazooka';
    if(selected!==playerWeapon){
      if(!(directTurnNotice?.until>gameNow))announceDirectTurn('탄약을 다 써서 바람포로 바꿨어요.');
      playerWeapon=selected;
    }
  }
  ui.targetTip.style.display='none';turnLeft=activeTurnSeconds();turnStart=gameNow;wind=practice||beginnerBattle?0:rand(-.062,.062);
  aim=beginnerBattle?-(firstBattleNeedsReady?(startingAngle??firstBattleSetup?.angle??30):30):-DEFAULT_AIM_ELEVATION;facing=activeTeam===0?1:-1;
  const w=current(),enemy=nearestEnemy(w);if(enemy)facing=enemy.x>=w.x?1:-1;
  if(startingFace!==null)facing=startingFace;
  if(practice?.firstPlay&&practice.previous)facing=practice.previous.prediction.face;
  turnWorm=w;w.jumpAt=-Infinity;w.jumpState=0;
  directAimDetailed=false;
  const retry=directPlayer&&lastDirectTimeoutTurn>0&&lastDirectTimeoutTurn===turnNo-2;
  directTurnGuide=directPlayer&&(turnNo===1||retry)?{x:w.x,moved:false,aimed:false,shortPressUntil:0,retry}:null;
  directDirectionNotice=directPlayer&&turnNo>1?{until:0,held:false}:null;
  if(overview){overview=false;cameraZoom=1}
  camera.manualUntil=0;
  if(!practice&&!pairNeedsReady&&!firstBattleNeedsReady){
    if(!isDirectCpuBattle())toast(playerTurnLabel()+' · '+w.name,1200);
    playSFX('turn');
  }
  initialBattleView=!practice&&turnNo===1;
  updateHUD();
  if(initialBattleView)fitBattleView();else focusActiveBot(w,true);
  if(pairNeedsReady){savePairCheckpoint();updateHUD();renderPairReadyMap();document.getElementById('pairReadyAction').focus()}
  if(firstBattleNeedsReady){
    renderFirstBattleReady();
    document.getElementById('firstBattleGo').focus({preventScroll:true});
  }
  if(isCPU())scheduleAI()
}
function startPairedTurn(){
  if(!pairNeedsReady||paused||orientationBlocked||gameOver)return;
  pairNeedsReady=false;
  clearInput();
  turnStart=gameNow;physicsAccumulator=0;last=performance.now();
  updateHUD();canvas.focus();
  ensureAudio();
  playSFX('turn');
}
function recordPairShot(weapon,angle,power,origin,direction){
  if(!pairedLessonBattle)return null;
  pairTurnFired=true;
  const shot={weapon,plannedAngle:pairPlannedAngle,prediction:pairPrediction,angle:Math.round(-angle),
    power:Math.round(power*100),wind,landing:null,launch:{x:origin.x,y:origin.y,direction}};
  pairLastShots[activeTeam]=shot;
  pairTurnShots[turnNo-1]=shot;
  return shot;
}

function returnToStart(){
  practice=null;
  directTurnGuide=null;directAimDetailed=false;directShot=null;lastDirectShot=null;directTurnNotice=null;
  directDirectionNotice=null;lastDirectTimeoutTurn=0;directCpuTurnHealth=null;
  beginnerBattle=false;firstBattleNeedsReady=false;firstBattleTimeUp=false;firstBattleReleaseUntil=0;
  firstBattleComparison=null;firstBattleSetup=null;firstBattleSessionId=null;firstBattlePreviewPower=null;
  pairedLessonBattle=false;
  pairNeedsReady=false;
  document.getElementById('ui').classList.remove('practicing','comparing','pairedBattle');
  document.getElementById('practicePanel').hidden=true;
  document.getElementById('resultPanel').hidden=true;
  document.getElementById('panel').hidden=false;
  previewFit=false;shotPreviewCache=null;
  clearInput();stopSFX();stopMusic();applyClassroomAudio(false);combatTasks=[];pendingEmissions=0;aiBusy=false;aiTimer=null;cpuWalk=null;cpuStatus='';
  started=false;gameOver=true;paused=false;pauseIntent=false;wormIntro=null;initialBattleView=false;turnLocked=true;turnEnding=false;attackCommitted=false;physicsAccumulator=0;
  projectiles=[];walkers=[];particles=[];explosions=[];damageLabels=[];injuredWorms=[];shotFocus=null;injuryZoom=null;rope=null;jetpack=false;deploymentRetreatUntil=0;retreatUntil=0;matchId='';matchRecorded=false;finishTarget();
  document.getElementById('wormIntro').hidden=true;document.getElementById('ui').classList.remove('introducing','aiming');document.getElementById('battleOptions').open=!isMobileDevice();
  document.getElementById('matchSummary').hidden=true;
  clearTimeout(toast.t);clearTimeout(bigBanner.t);ui.toast.classList.remove('show');ui.banner.classList.remove('show');ui.overlay.style.display='flex';loadShortBattleCheckpoint();updateHUD();
  document.getElementById('homeSupport').open=false;
  if(document.fullscreenElement||document.webkitFullscreenElement){try{const result=(document.exitFullscreen||document.webkitExitFullscreen)?.call(document);result?.catch(()=>{})}catch{}}
  focusHomeStart();
}
function nextTurn(delay=900){
  if(turnEnding||gameOver||wormIntro||practice||pairNeedsReady||firstBattleNeedsReady||firstBattleTimeUp)return;
  if(jetpack&&directShot?.weapon==='jetpack')finishDirectTool(directShot,'차례가 끝나 비행을 마쳤어요.',current());
  if(combatUnsettled()||presentationPending()){commitAttack(0,false);return}
  if(beginnerBattle&&activeTeam===0&&!turnUsedWeapon&&!firstBattleSkipReason)firstBattleSkipReason='manual';
  cpuWalk=null;cpuStatus='';turnEnding=true;turnLocked=true;clearInput();rope=null;jetpack=false;finishTarget();
  cancelCombat(aiTimer);aiBusy=false;
  const handoff=()=>{
    if(combatUnsettled()||presentationPending()){scheduleCombat(handoff,100);return}
    if((pairedLessonBattle&&turnNo>=pairTurnLimit)||(beginnerBattle&&turnNo>=FIRST_BATTLE_TURNS)){finishGame();return}
    if(isDirectCpuBattle()){
      if(!isCPU()&&finalDirectLanding(directShot)){
        lastDirectShot={...directShot,result:directShot.result??describeDirectShot(directShot)};
        renderDirectShotMap(lastDirectShot);
      }
      if(isCPU()&&!turnUsedWeapon)announceDirectTurn('컴퓨터가 이번 차례를 넘겼어요.');
      if(isCPU()&&turnUsedWeapon&&directCpuTurnHealth&&lastDirectTimeoutTurn!==turnNo-1){
        announceDirectTurn('컴퓨터 결과 · '+directCpuResult());
      }
    }
    activeIdx[activeTeam]=(activeIdx[activeTeam]+1)%teams[activeTeam].worms.length;activeTeam=1-activeTeam;beginTurn()
  };
  scheduleCombat(handoff,delay)
}
function startRetreat(sec=2.6){commitAttack(sec)}
function matchWinner(){
  const score=pairedLessonBattle||beginnerBattle?teamHP:team=>living(team).length;
  const a=score(0),b=score(1);
  return a===b?null:a>b?0:1;
}
function finishGame(){
  if(gameOver)return;
  cpuWalk=null;cpuStatus='';gameOver=true;turnLocked=true;clearInput();combatTasks=[];pendingEmissions=0;cancelCombat(aiTimer);
  const winner=matchWinner(),msg=winner===null?'무승부!':beginnerBattle?(winner===0?'내가 이겼어요!':'컴퓨터가 이겼어요!'):teams[winner].name+' 승리!';
  if(pairedLessonBattle){saveClassCard();clearPairCheckpoint(matchId)}
  recordMatchResult();
  if(beginnerBattle)clearShortBattleCheckpoint(firstBattleSessionId);
  stopSFX();playSFX('victory');bigBanner(msg,2300);ui.turnLabel.textContent=msg;
  const finishedMatch=matchId;
  setTimeout(()=>{
    if(!gameOver||matchId!==finishedMatch)return;
    const resultTitle=document.getElementById('resultTitle'),panel=document.getElementById('resultPanel');
    resultTitle.textContent=msg;
    const pairResult=document.getElementById('pairResult');
    pairResult.hidden=!pairedLessonBattle;
    const firstResult=document.getElementById('firstBattleResult');
    firstResult.hidden=!beginnerBattle;
    document.getElementById('firstBattleFeedback').hidden=!beginnerBattle;
    document.getElementById('resultPractice').hidden=!beginnerBattle;
    document.getElementById('resultReview').hidden=!beginnerBattle||!firstBattleComparison?.previous;
    const rematch=document.getElementById('rematch');
    rematch.textContent=beginnerBattle
      ?(firstBattleShot||firstBattleSetup?'같은 각도로 다시 대전':'다시 짧게 대전')
      :'같은 설정으로 다시 대전';
    if(beginnerBattle){
      document.getElementById('matchSummary').hidden=true;
      firstResult.textContent='남은 체력 · 나 '+teamHP(0)+' / 컴퓨터 '+teamHP(1);
      const [shot,next]=firstBattleFeedback();
      document.getElementById('firstBattleShotResult').textContent=shot;
      document.getElementById('firstBattleNext').textContent=next;
      renderFirstBattleImpact();
    }
    if(pairedLessonBattle){
      pairResult.textContent='짝 대전 · 남은 체력으로 결과를 정했어요.';
      document.getElementById('pairReflection').hidden=false;
      renderPairReflection();
      const cardAvailable=recentClassCard?.id===matchId;
      document.getElementById('pairResultActions').hidden=false;
      document.getElementById('pairLessonReview').hidden=!cardAvailable;
      document.getElementById('pairDownload').hidden=!cardAvailable;
      if(cardAvailable&&unstoredClassCards.has(matchId))document.getElementById('pairDownloadStatus').textContent='브라우저에 저장되지 않았어요. PNG로 남길 수 있어요.';
    }
    document.getElementById('rematch').classList.toggle('primary',!pairedLessonBattle);
    document.getElementById('rematch').classList.toggle('ghost',pairedLessonBattle);
    document.getElementById('panel').hidden=true;
    panel.hidden=false;
    ui.overlay.style.display='flex';
    panel.scrollTop=0;
    if(pairedLessonBattle||beginnerBattle)resultTitle.focus({preventScroll:true});
    else document.getElementById('rematch').focus();
  },2100)
}
function startSuddenDeath(){sudden=true;playSFX('sudden');bigBanner('갑작스러운 죽음!',1700);toast('수위가 상승하기 시작합니다!',2200)}
