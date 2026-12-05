'use strict';

const FIRST_BATTLE_TURNS=2;
const FIRST_BATTLE_TARGET_POWER=35;
const FIRST_BATTLE_RELEASE_MS=1000;
const FIRST_BATTLE_SPAWNS=[440,1815];
const SOLO_PLAY_KEY='wormfront.first-play.v3';
const PREVIOUS_SOLO_PLAY_KEY='wormfront.first-play.v2';
const LEGACY_SOLO_PLAY_KEY='wormfront.first-play.v1';
const SOLO_RESULT_LIMIT=3;
const SHORT_BATTLE_KEY='wormfront.first-battle.v2';
const PREVIOUS_SHORT_BATTLE_KEY='wormfront.first-battle.v1';
const shortBattleReplaceDialog=document.getElementById('shortBattleReplaceDialog');
const firstBattleReady=document.getElementById('firstBattleReady');
const firstBattleReadyAngles=document.getElementById('firstBattleReadyAngles');
const firstBattleReadyButtons=[...firstBattleReadyAngles.querySelectorAll('button')];
const firstBattleExamplePower=document.getElementById('firstBattleExamplePower');
const firstBattleLastShot=document.getElementById('firstBattleLastShot');
const firstBattleTimeout=document.getElementById('firstBattleTimeout');
const firstBattleRetry=document.getElementById('firstBattleRetry');
const firstBattlePractice=document.getElementById('firstBattlePractice');
const firstBattleSkip=document.getElementById('firstBattleSkip');
const firstBattleShotAlert=document.getElementById('firstBattleShotAlert');
const firstBattleAimHint=document.getElementById('firstBattleAimHint');
const firstBattlePowerMeter=document.getElementById('firstBattlePowerMeter');
const timeoutPracticeReturn=document.getElementById('timeoutPracticeReturn');
const timeoutPracticeFace=document.getElementById('timeoutPracticeFace');
const skipFirstGuide=document.getElementById('skipFirstGuide');
const simpleAngles=document.getElementById('simpleAngles');
const simpleAngleButtons=[...simpleAngles.querySelectorAll('button')];
const firstPlayButton=document.getElementById('firstPlay');
const homeSoloResume=document.getElementById('homeSoloResume');
const homeSoloReview=document.getElementById('homeSoloReview');
const homeShortBattleResume=document.getElementById('homeShortBattleResume');
const homeLastShortBattle=document.getElementById('homeLastShortBattle');
const lastShortBattleDialog=document.getElementById('lastShortBattleDialog');
const soloReplaceDialog=document.getElementById('soloReplaceDialog');
const soloResultArchive=document.getElementById('soloResultArchive');
const soloResultArchiveList=document.getElementById('soloResultArchiveList');
const practiceOpenSavedResult=document.getElementById('practiceOpenSavedResult');
const battleHint=document.getElementById('battleHint');
const seenBattleHints=new Set();
let battleHintUntil=0,battleHintText='',battleHintKey='';
let soloPlay={version:3,draft:null,completed:[]},soloPlayStored=false;
let pendingSoloReplacement=null;
let soloAcknowledgedOldestId=null;
let soloArchiveEarlier=false,soloArchiveSelection=null;
let savedShortBattle=null,shortBattleStored=false;
let pendingShortBattle=null;
let shownShortBattle=null,shortReplayRematch=false;

function validSoloCheckpoint(saved){
  if(!saved||!Number.isInteger(saved.fieldHeight)||saved.fieldHeight<820||saved.fieldHeight>8192||
    !Array.isArray(saved.shots)||saved.shots.length<1||saved.shots.length>2||typeof saved.observation!=='string')return false;
  if(!saved.shots.every((shot,i)=>validPracticeShot(shot,[30,60][i])&&[-1,1].includes(shot.prediction.face)))return false;
  const [first,second]=saved.shots;
  return !second||(first.prediction.powerValue===second.prediction.powerValue&&first.prediction.face===second.prediction.face&&
    dist(first.origin.x,first.origin.y,second.origin.x,second.origin.y)<1);
}
function soloRecord(entry,count){
  if(!validSoloCheckpoint(entry)||entry.shots.length!==count||typeof entry.id!=='string'||!entry.id.length||entry.id.length>80)return null;
  const savedAt=typeof entry.savedAt==='string'&&Number.isFinite(Date.parse(entry.savedAt))?entry.savedAt:null;
  return {id:entry.id,fieldHeight:entry.fieldHeight,shots:entry.shots,observation:entry.observation.slice(0,100),savedAt};
}
function readSoloPlay(){
  const saved=readSaved(SOLO_PLAY_KEY);
  if(saved?.version===3&&Array.isArray(saved.completed)){
    const completed=saved.completed.map(entry=>soloRecord(entry,2)).filter(Boolean);
    const unique=completed.filter((entry,index)=>completed.findIndex(other=>other.id===entry.id)===index);
    return {version:3,draft:soloRecord(saved.draft,1),completed:unique.slice(0,SOLO_RESULT_LIMIT)};
  }
  const previous=readSaved(PREVIOUS_SOLO_PLAY_KEY);
  if(previous?.version===2)return {version:3,draft:soloRecord(previous.draft,1),
    completed:[soloRecord(previous.completed,2)].filter(Boolean)};
  const legacy=readSaved(LEGACY_SOLO_PLAY_KEY);
  if(legacy?.version!==1||!validSoloCheckpoint(legacy))return null;
  const count=legacy.shots.length,record=soloRecord({...legacy,id:count===1?'v40-draft':'v40-completed'},count);
  return {version:3,draft:count===1?record:null,completed:count===2?[record]:[]};
}
function updateSoloButtons(){
  const draft=soloPlay.draft;
  homeSoloResume.hidden=!draft;
  homeSoloReview.hidden=!soloPlay.completed.length;
  setHUDText(firstPlayButton,draft?'새 연습 시작하기':'혼자 처음 해요');
  if(draft)setHUDText(document.getElementById('homeSoloStage'),'30° 완료 · 60° 남음 · 힘 '+draft.shots[0].prediction.power+'%');
}
function loadSoloCheckpoint(){
  const saved=readSoloPlay();
  if(saved){
    soloPlay=saved;
    soloPlayStored=true;
  }
  updateSoloButtons();
}
function latestSoloPlay(){
  const canRead=soloPlayStored||(!soloPlay.draft&&!soloPlay.completed.length);
  return (canRead&&readSoloPlay())||soloPlay;
}
function persistSoloPlay(state){
  soloPlay=state;
  soloPlayStored=writeSaved(SOLO_PLAY_KEY,state);
  updateSoloButtons();
  return soloPlayStored;
}
function oldestFullArchiveRecord(state){
  return state.completed.length===SOLO_RESULT_LIMIT?state.completed.at(-1):null;
}
function soloRecordSummary(record){
  const date=record.savedAt?new Date(record.savedAt).toLocaleString('ko-KR',{dateStyle:'short',timeStyle:'medium'}):'이전 버전에서 저장한 결과';
  return date+' · 힘 '+record.shots[0].prediction.power+'%';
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
  const oldest=oldestFullArchiveRecord(state);
  if(shots.length===2&&oldest&&oldest.id!==soloAcknowledgedOldestId&&!state.completed.some(entry=>entry.id===record.id)){
    // Another tab filled or changed the archive after this comparison began.
    soloPlay=state;
    result.archiveConflict=true;
    updateSoloButtons();
    return;
  }
  persistSoloPlay(shots.length===1
    ?{...state,draft:record}
    :{...state,completed:[{...record,savedAt:new Date().toISOString()},...state.completed.filter(other=>other.id!==record.id)].slice(0,SOLO_RESULT_LIMIT),
      draft:state.draft?.id===record.id?null:state.draft});
}
function saveSoloObservation(result){
  const state=latestSoloPlay();
  if(!state.completed.some(record=>record.id===result.soloId))return false;
  const observation=result.observation.slice(0,100);
  return persistSoloPlay({...state,completed:state.completed.map(record=>record.id===result.soloId?{...record,observation}:record)});
}
function resumeSoloPlay(){
  soloPlay=latestSoloPlay();
  if(orientationBlocked||!soloPlay.draft)return;
  const {fieldHeight,shots,id}=soloPlay.draft;
  const previous=restorePracticeShot(shots[0],fieldHeight);
  requestGameFullscreen();
  startGame({training:true,previous,lockedPower:previous.prediction.powerValue,startingAngle:60,firstPlay:true,firstStep:'fire',soloId:id});
}
function restoreSoloComparison({fieldHeight,observation,shots,id}){
  const previous=restorePracticeShot(shots[0],fieldHeight);
  const second=restorePracticeShot(shots[1],fieldHeight);
  return {...second,previous,firstPlay:true,soloId:id,complete:true,observation};
}
function openSoloResultArchive(reviewingPrevious=false,focusId=null){
  if(orientationBlocked||soloResultArchive.open)return;
  soloPlay=latestSoloPlay();
  updateSoloButtons();
  const results=soloPlay.completed.filter(record=>!reviewingPrevious||record.id!==practice?.soloId);
  if(!results.length)return;
  soloArchiveEarlier=reviewingPrevious;
  soloArchiveSelection=null;
  soloResultArchiveList.replaceChildren(...results.map(record=>{
    const item=document.createElement('li'),button=document.createElement('button');
    button.type='button';
    button.className='btn ghost';
    button.dataset.soloResult=record.id;
    const summary=document.createElement('span');
    summary.textContent=soloRecordSummary(record);
    button.append(summary);
    if(record.observation.trim()){
      const note=document.createElement('small');
      note.textContent=record.observation.trim();
      button.append(note);
    }
    item.append(button);
    return item;
  }));
  openGameDialog(soloResultArchive);
  const buttons=[...soloResultArchiveList.querySelectorAll('button')];
  (buttons.find(button=>button.dataset.soloResult===focusId)??buttons[0]).focus({preventScroll:true});
}

function resetBattleHints(){
  seenBattleHints.clear();
  battleHintUntil=0;
  battleHintText='';
  battleHintKey='';
}
function showBattleHint(key,message){
  if(seenBattleHints.has(key))return;
  seenBattleHints.add(key);
  battleHintUntil=gameNow+4200;
  battleHintText=message;
  battleHintKey=key;
}
function directLandingText(landing,brief=false){
  if(landing.event==='worm')return landing.hitTeam===0
    ?(brief?'아군 피격':'아군에 맞았어요'):(brief?'상대 봇 명중':'상대 봇에 맞았어요');
  if(brief)return {terrain:'땅',bounds:'전장 밖',water:'물',fuse:'폭발',range:'최대 거리'}[landing.event];
  return {terrain:'땅에 떨어졌어요',bounds:'전장 밖으로 나갔어요',water:'물에 닿았어요',
    fuse:'터졌어요',range:'가장 먼 곳까지 갔어요'}[landing.event];
}
function directDamageText({ownHP,enemyHP}){
  const ownDamage=Math.max(0,ownHP-teamHP(0)),enemyDamage=Math.max(0,enemyHP-teamHP(1));
  return [ownDamage?'내 팀 체력 −'+ownDamage:'',enemyDamage?'상대 체력 −'+enemyDamage:''].filter(Boolean).join(' · ');
}
function directCpuResult(){return directDamageText(directCpuTurnHealth)||'두 팀 체력이 그대로예요.'}
function describeDirectShot(shot){
  let result;
  if(shot.type==='airstrike'){
    const counts={terrain:0,worm:0,water:0,bounds:0,fuse:0};
    for(const landing of shot.landings)counts[landing.event]++;
    const outcomes={terrain:'땅',worm:'봇 명중',water:'물',bounds:'전장 밖',fuse:'공중 폭발'};
    const details=Object.entries(outcomes).flatMap(([event,label])=>counts[event]?[label+' '+counts[event]+'발']:[]);
    result=[weaponNames.airstrike,shot.landings.length+'발',...details].join(' · ');
  }else if(shot.type==='tool')result=shot.outcome;
  else result=shot.angle+'° · 힘 '+shot.power+'% · '+directLandingText(shot.landing);
  return [result,directDamageText(shot)].filter(Boolean).join(' · ');
}
function directShotNextTip(shot){
  if(shot.type==='airstrike')return '포탄이 떨어진 범위를 보고 다음 목표를 골라요.';
  if(shot.type==='tool')return '';
  const {landing,origin,opponent,face,angle,power,fixedPower}=shot;
  const {event}=landing;
  if(event==='worm')return landing.hitTeam===0?'점선 끝을 아군에서 멀리 옮겨요.':'새 자리에서도 상대 봇 가까이 조준해요.';
  const adjustablePower=!fixedPower;
  const distancePastOpponent=opponent?(landing.x-opponent.x)*face:0;
  if(event==='bounds'&&directExitSide(landing)==='up'&&angle>0)return '각도를 조금 낮춰 봐요.';
  if(opponent&&(opponent.x-origin.x)*face< -12)return '상대 봇이 있는 쪽으로 돌려 봐요.';
  if((event==='bounds'||distancePastOpponent>60)&&adjustablePower&&power>MIN_SHOT_POWER*100)return '지난 발보다 힘을 줄여 봐요.';
  if(event==='bounds')return landing.y<0&&angle>0?'각도를 조금 낮춰 봐요.':'각도를 바꿔 점선 끝을 전장 안에 맞춰요.';
  if(event==='terrain'&&distancePastOpponent< -60&&landing.y<origin.y-12&&angle<90)return '언덕을 넘기게 각도를 높여 봐요.';
  if(event==='terrain'&&distancePastOpponent< -60&&adjustablePower&&power<100)return '지난 발보다 힘을 조금 늘려 봐요.';
  if(event==='water')return '점선 끝을 땅 위에 맞춰 봐요.';
  if(event==='fuse')return '터질 곳을 상대 봇 가까이에 맞춰 봐요.';
  return '점선 끝을 상대 봇 가까이에 맞춰 봐요.';
}
function directExitSide({x,y}){
  if(x<0)return 'left';
  if(x>WW)return 'right';
  return y<0?'up':'down';
}
function directHistoryTitle(shot){
  return shot.type==='tool'?'지난 행동':shot.type==='airstrike'||shot.firstShot?'지난 공격':'지난 발';
}
function renderDirectShotMap(shot){
  const airstrike=shot.type==='airstrike',tool=shot.type==='tool';
  const shots=shot.firstShot?[shot.firstShot,shot]:[shot];
  const starts=airstrike?[shot.target]:shots.map(s=>s.origin);
  const landings=airstrike?shot.landings:shots.map(s=>s.landing);
  const points=[...starts,...landings],xs=points.map(p=>p.x),ys=points.map(p=>p.y);
  const left=Math.min(...xs),right=Math.max(...xs),top=Math.min(...ys),bottom=Math.max(...ys);
  const map=document.getElementById('lastDirectShotMap');
  const pen=map.getContext('2d'),{width,height}=map;
  const scale=Math.min((width-64)/Math.max(80,right-left),(height-44)/Math.max(48,bottom-top));
  const offsetX=width/2-(left+right)/2*scale;
  const offsetY=height/2-(top+bottom)/2*scale;
  const water=clamp(offsetY+waterY*scale,0,height);
  pen.fillStyle='#234961';pen.fillRect(0,0,width,height);
  pen.fillStyle='#16516c';pen.fillRect(0,water,width,height-water);
  pen.save();pen.translate(offsetX,offsetY);pen.scale(scale,scale);pen.drawImage(terrain,0,0);pen.restore();

  for(const [index,start] of starts.entries()){
    const x=offsetX+start.x*scale,y=offsetY+start.y*scale;
    if(airstrike){
      pen.fillStyle='#85edc8';pen.fillRect(x-5,y-5,10,10);
      continue;
    }
    if(!tool){
      const face=shots[index].face,tip=x+face*18;
      pen.strokeStyle='#ffad9c';pen.lineWidth=2;pen.beginPath();
      pen.moveTo(x,y);pen.lineTo(tip,y);
      pen.lineTo(tip-face*5,y-4);pen.moveTo(tip,y);pen.lineTo(tip-face*5,y+4);pen.stroke();
    }
    pen.fillStyle='#ffad9c';pen.beginPath();pen.arc(x,y,5,0,Math.PI*2);pen.fill();
  }

  pen.strokeStyle='#ffe49b';pen.lineWidth=2.5;
  for(const [index,landing] of landings.entries()){
    const x=offsetX+landing.x*scale,y=offsetY+landing.y*scale;
    pen.beginPath();
    if(landing.event==='bounds'){
      pen.moveTo(x-6,y-6);pen.lineTo(x+6,y+6);
      pen.moveTo(x+6,y-6);pen.lineTo(x-6,y+6);
    }else{
      const size=airstrike?6:8;
      pen.moveTo(x,y-size);pen.lineTo(x+size,y);
      pen.lineTo(x,y+size);pen.lineTo(x-size,y);pen.closePath();
    }
    pen.stroke();
    if(shot.firstShot){
      pen.font='bold 12px system-ui';pen.textAlign='center';pen.fillStyle='#ffe49b';
      pen.fillText(String(index+1),x+(index===0?-11:11),y-9);
    }
  }
  const startLabel=document.getElementById('lastDirectShotStart');
  setHUDText(startLabel,airstrike?'고른 목표':tool?'사용한 자리':'출발점');
  startLabel.classList.toggle('launchMark',!airstrike);
  startLabel.classList.toggle('targetMark',airstrike);
  const landing=shot.landing,outside=landing?.event==='bounds';
  const endLabel=document.getElementById('lastDirectShotEnd');
  setHUDText(endLabel,airstrike?'실제 도착점':tool?'작동한 자리':shot.firstShot?'1·2발 도착점':outside?'도착점 · 전장 밖':landing.event==='water'?'도착점 · 물':'도착점');
  endLabel.classList.toggle('boundaryMark',!!outside&&!shot.firstShot);
  const direction=document.getElementById('lastDirectShotDirection'),distance=document.getElementById('lastDirectShotDistance');
  const facingText=shot.face<0?'왼쪽 발사':'오른쪽 발사';
  const showDistance=!airstrike&&!tool;
  setHUDFlag(direction,'hidden',!showDistance||!!shot.firstShot);
  setHUDFlag(distance,'hidden',!showDistance);
  setHUDText(direction,showDistance&&!shot.firstShot?facingText:'');
  const distances=showDistance?shots.map(s=>cells(Math.abs(s.landing.x-s.origin.x)/10)):[];
  setHUDText(distance,shot.firstShot?'가로 거리 ① '+distances[0]+' · ② '+distances[1]:showDistance?'가로 거리 '+distances[0]:'');
  setHUDAttribute(map,'aria-label',airstrike?'별똥지원에서 고른 목표와 포탄 '+landings.length+'발의 실제 도착점':
    tool?weaponNames[shot.weapon]+'을 사용한 자리와 작동한 자리':shot.firstShot?'확산포 첫 발과 두 번째 발의 출발점과 도착점':
    '지난 발의 출발점과 도착점 · '+facingText+' · '+directLandingText(landing));
}
function directWeaponHint(){
  switch(fireActionLabel()){
    case '발사':return '';
    case '설치':return '설치를 한 번 누르고 물러나요.';
    case '두 번째 발':return '두 번째 발을 한 번 눌러요.';
    case '줄 걸기':return '땅을 향해 조준하고 줄 걸기를 한 번 눌러요.';
    case '줄 놓기':return '줄 놓기를 누르면 내려와요.';
    case '비행 끝내기':return jetFuel<=1?'연료가 얼마 안 남았어요. 착지해요.':'착지할 때 비행 끝내기를 눌러요.';
    default:return weaponUses[selected]||'';
  }
}
function facesAwayFromNearestEnemy(bot){
  const enemy=nearestEnemy(bot);
  return !!enemy&&(enemy.x-bot.x)*facing<0;
}
function directFacingText(){return (facing<0?'왼쪽':'오른쪽')+'을 향해요.'}
function directDirectionPromptActive(){
  return directDirectionNotice?.until>gameNow&&!charging&&canShowAimGuide()&&facesAwayFromNearestEnemy(current());
}
function directDestinationOffscreen(trace){
  if(!trace)return false;
  const x=screenX(trace.end.x)*cameraZoom,y=screenY(trace.end.y)*cameraZoom;
  return x<0||x>VW||y<0||y>VH;
}
function directBattleHint(phase,trace=null){
  if(!isDirectCpuBattle()||!started||paused||gameOver||orientationBlocked)return '';
  if(isCPU()&&turnUsedWeapon&&directCpuTurnHealth&&phase.id==='resolve'&&phase.text!=='공격 진행 중')return directCpuResult();
  const shot=directShot,landing=finalDirectLanding(shot);
  const playerAiming=!isCPU()&&phase.id==='aim';
  const finishingSoon=turnLeft<=DIRECT_RELEASE_WARNING_SECONDS;
  const notice=directTurnNotice?.until>gameNow?directTurnNotice.text:'';
  if(landing&&playerAiming&&shotgunRemain===1&&!overview){
    const result=describeDirectShot(shot).replace(/\.$/,'');
    return (finishingSoon?'곧 차례가 끝나요. ':'')+'첫 발 · '+result+' · 두 번째 발을 눌러요.';
  }
  if(landing&&(!playerAiming||!overview)&&(['resolve','retreat'].includes(phase.id)||shot.type!=='tool'&&gameNow-landing.at<3000)){
    return shot.result??describeDirectShot(shot);
  }
  if(overview&&playerAiming)return finishingSoon?'곧 차례가 끝나요. 내 봇으로 돌아가 조준해요.':
    '차례 시간은 계속 줄어요. 내 봇으로 돌아가면 움직일 수 있어요.';
  if(!isCPU()&&phase.id==='charge'){
    const pointerCharge=hasHeldFirePointer();
    const atMax=Math.round(shotPower()*100)===100;
    let guide=atMax?'최대 힘이에요. 떼면 발사돼요':'점선이 원하는 곳을 가리킬 때 떼어요';
    if(trace?.end.event==='bounds')guide=(atMax?'최대 힘이에요. ':'')+'전장 밖으로 나갈 수 있어요';
    else if(!previewFit&&directDestinationOffscreen(trace))guide=pointerCharge&&isMobileDevice()
      ?'끝점이 화면 밖이에요. 다른 손가락으로 날아갈 길 보기를 눌러요'
      :'끝점이 화면 밖이에요. 날아갈 길 보기를 눌러요';
    if(finishingSoon)guide='시간이 끝나기 전에 떼면 발사돼요';
    if(needsLongerDirectCharge())guide='조금 더 누르고 있어요';
    return guide+(pointerCharge?' · 버튼 밖에서 떼면 취소.':' · Esc로 취소.');
  }
  if(playerAiming){
    if(aimPresetNeedsConfirm())return finishingSoon?'Enter로 조준을 끝내요. 시간이 얼마 남지 않았어요.':'각도를 고른 뒤 Enter로 조준을 끝내요.';
    if(targetMode)return finishingSoon?'곧 차례가 끝나요. 목표를 골라요.':'';
    const instruction=directWeaponHint();
    if(finishingSoon)return '곧 차례가 끝나요. '+(instruction||'시간 안에 눌렀다 떼어요.');
    if(directDirectionPromptActive()){
      return directFacingText()+' 방향 바꾸기로 돌 수 있어요.';
    }
    if(camera.manualUntil>gameNow)return '전장을 보는 중이에요. 이동하면 내 봇을 따라가요.';
    if(instruction)return instruction;
  }
  if(notice)return notice;
  if(!playerAiming||turnUsedWeapon||targetMode)return '';
  const startGuide=directTurnGuide;
  if(!startGuide){
    if(!lastDirectShot||gameNow-turnStart>=5500)return '';
    const tip=directShotNextTip(lastDirectShot);
    if(lastDirectShot.type==='tool')return '지난 행동 · '+weaponNames[lastDirectShot.weapon];
    return lastDirectShot.type==='airstrike'?tip:'지난 발 · '+directLandingText(lastDirectShot.landing,true)+' · '+tip;
  }
  const touch=isMobileDevice(),fire=touch?'발사 버튼을':'스페이스바를';
  if(turnLeft<=10)return '곧 차례가 끝나요 · '+fire+' 꾹 눌러요.';
  if(startGuide.shortPressUntil>gameNow)return '꾹 눌러야 힘이 차요. 다시 눌러요.';
  if(startGuide.retry&&!startGuide.aimed)return '시간이 끝나 못 쐈어요. 30°나 60°를 골라요.';
  if(startGuide.moved&&facesAwayFromNearestEnemy(current()))return directFacingText()+' 방향 바꾸기로 돌 수 있어요.';
  if(startGuide.aimed){
    if(touch&&!previewFit&&directDestinationOffscreen(trace))return '끝점이 화면 밖이에요. 날아갈 길 보기를 눌러요.';
    return fire+' 눌렀다가 떼어요.';
  }
  if(startGuide.moved)return '30° 또는 60°를 골라요.';
  return touch?'◀ 또는 ▶를 꾹 눌러 이동해요.':'← 또는 → 키로 이동해 봐요.';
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
  const normal=gameNow<battleHintUntil&&['aim','practice'].includes(phase.id);
  const trace=isDirectCpuBattle()&&['aim','charge'].includes(phase.id)?getShotPreview():null;
  const openingHint=directBattleHint(phase,trace);
  const nearby=openingHint&&normal&&directTurnGuide&&turnLeft>10
    ?{mine:'감응타일 조심',water:'물 조심',crate:'상자가 가까워요'}[battleHintKey]:null;
  const base=openingHint?(openingHint+(nearby?' · '+nearby:'')):normal?battleHintText:'';
  const self=trace?.blast?.self,ally=trace?.blast?.ally;
  const warning=trace?.hitTeam===0?(self?'아군에게 닿고 내 봇도 폭발에 맞을 수 있어요.':'아군에게 닿을 수 있어요.'):
    self?(ally?'내 봇과 아군이 폭발에 맞을 수 있어요.':'내 봇도 폭발에 맞을 수 있어요.'):
    ally?'터지는 범위 안에 아군이 있어요.':'';
  const message=warning?(base?base.replace(/\.$/,'')+' · ':'')+warning:base;
  const hidden=!message;
  if(battleHint.hidden!==hidden||(message&&battleHint.textContent!==message))measuredBattleHud=null;
  setHUDFlag(battleHint,'hidden',hidden);
  if(message)setHUDText(battleHint,message);
}

function startFirstPlay(guide,replaceDraftId=null){
  requestGameFullscreen();
  startGame({training:true,firstPlay:true,firstStep:guide?'move':'fire',replaceDraftId});
}
function requestFreshSoloPlay({guide=true,onCancel=null,resumeOnly=false}={}){
  if(orientationBlocked||soloReplaceDialog.open)return;
  soloPlay=latestSoloPlay();
  const draft=soloPlay.draft;
  const oldest=oldestFullArchiveRecord(soloPlay);
  if(resumeOnly&&!draft){updateSoloButtons();return}
  if(!oldest&&(resumeOnly||!draft)){
    soloAcknowledgedOldestId=null;
    if(resumeOnly)resumeSoloPlay();else startFirstPlay(guide);
    return;
  }
  pendingSoloReplacement={guide,onCancel,resumeOnly,id:draft?.id,oldest};
  const replacingDraft=!!draft&&!resumeOnly;
  setHUDText(document.getElementById('soloReplaceTitle'),replacingDraft?'이어할 연습이 있어요':'연습 기록 3건이 차 있어요');
  setHUDText(document.getElementById('soloReplaceBody'),replacingDraft
    ?'30° · 힘 '+draft.shots[0].prediction.power+'%까지 저장했어요. 새 연습에서 30°를 쏘면 이어하기 기록이 바뀌어요. 완료한 비교는 최근 3건까지 보관해요.'
    :'완료한 비교는 최근 3건까지 보관해요.');
  document.getElementById('soloOldestResult').hidden=!oldest;
  if(oldest){
    setHUDText(document.getElementById('soloOldestSummary'),soloRecordSummary(oldest));
    setHUDText(document.getElementById('soloOldestNote'),oldest.observation);
    setHUDText(document.getElementById('soloOldestStatus'),'');
  }
  const replace=soloReplaceDialog.querySelector('[value="replace"]'),resume=soloReplaceDialog.querySelector('[value="resume"]');
  replace.hidden=resumeOnly;resume.hidden=!draft;
  replace.classList.toggle('primary',!draft);replace.classList.toggle('ghost',!!draft);
  soloReplaceDialog.returnValue='';
  openGameDialog(soloReplaceDialog);
  (draft?resume:replace).focus({preventScroll:true});
}
function startFirstBattle(comparison=practice,setup=null,options={}){
  const {field=null,sessionId=null,previewPower=null,angle=null,restore=null,replace=null}=options;
  if(!sessionId){
    loadShortBattleCheckpoint();
    if(savedShortBattle&&!sameShortBattleSave(savedShortBattle,replace)){
      if(shortBattleReplaceDialog.open)return;
      pendingShortBattle={comparison,setup,replace:savedShortBattle};
      const training=['practice','practiceFlight','practiceResult'].includes(savedShortBattle.phase);
      const saved=shortBattlePhaseName(savedShortBattle.phase)+' · '+savedShortBattle.angle+'°';
      setHUDText(document.getElementById('shortBattleReplaceBody'),saved+' 기록이 있어요. 새 대전을 시작하면 이 이어하기 기록이 바뀌어요.');
      const keep=shortBattleReplaceDialog.querySelector('[value="resume"]');
      setHUDText(keep,training?'하던 연습 계속':'하던 대전 계속');
      shortBattleReplaceDialog.returnValue='';
      openGameDialog(shortBattleReplaceDialog);
      keep.focus({preventScroll:true});
      return;
    }
  }
  requestGameFullscreen();
  startGame({beginnerBattle:true,battleComparison:comparison?.complete&&comparison.previous?comparison:null,
    battleSetup:setup,battleField:field,battleSessionId:sessionId,battlePreviewPower:previewPower,
    startingAngle:angle,restoredShortBattle:restore});
}
function captureFirstBattleField(){
  return {height:WH,facing,bots:teams.map(({worms})=>{
    const {x,y,hp,onGround}=worms[0];
    return {x,y,hp,onGround};
  })};
}
function packShortBattleComparison(result){
  if(!result?.complete||!result.previous)return null;
  const {soloId,fieldHeight,firstPlay,lesson,observation}=result;
  return {id:soloId??null,fieldHeight,firstPlay:!!firstPlay,guess:lesson?.guess??null,
    observation:observation?.slice(0,100)??'',shots:[result.previous,result].map(serializePracticeShot)};
}
function restoreShortBattleComparison(comparison){
  if(!comparison)return null;
  const current=latestSoloPlay().completed.find(record=>record.id===comparison.id);
  return {...restoreSoloComparison(current??comparison),firstPlay:comparison.firstPlay,
    lesson:comparison.guess?{guess:comparison.guess}:null};
}
function validShortBattlePosition(point){
  return !!point&&[point.x,point.y].every(value=>Number.isFinite(value)&&Math.abs(value)<=10000);
}
function validShortBattlePower(power){
  return Number.isInteger(power)&&power>=12&&power<=100;
}
function sameShortBattleSave(a,b){
  if(a?.id!==b?.id||a?.revision!==b?.revision)return false;
  // v43 saves have no revision counter. Check their contents before migrating.
  return a?.revision!==0||JSON.stringify(a)===JSON.stringify(b);
}
function shortBattlePhaseName(phase){
  return {ready:'대전 준비',timeout:'시간 초과 선택',practice:'시간 초과 연습',
    practiceFlight:'방금 쏜 연습탄',practiceResult:'방금 쏜 연습 결과'}[phase];
}
function readShortBattleCheckpoint(){
  const saved=readSaved(SHORT_BATTLE_KEY)??readSaved(PREVIOUS_SHORT_BATTLE_KEY),field=saved?.field;
  if(![1,2].includes(saved?.version)||typeof saved.id!=='string'||!saved.id.length||saved.id.length>80||
    !['ready','timeout','practice','practiceFlight','practiceResult'].includes(saved.phase)||![30,60].includes(saved.angle)||!validShortBattlePower(saved.previewPower)||
    !Number.isInteger(field?.height)||field.height<820||field.height>8192||![-1,1].includes(field.facing)||
    !Array.isArray(field.bots)||field.bots.length!==2||
    !field.bots.every(bot=>validShortBattlePosition(bot)&&Number.isFinite(bot.hp)&&bot.hp>0&&bot.hp<=100&&typeof bot.onGround==='boolean'))return null;
  const data=saved.comparison;
  const comparison=data&&typeof data.firstPlay==='boolean'&&Number.isInteger(data.fieldHeight)&&data.fieldHeight>=820&&
    data.fieldHeight<=8192&&typeof data.observation==='string'&&data.shots?.length===2&&
    [30,60].every((angle,index)=>validPracticeShot(data.shots[index],angle))?data:null;
  const setup=saved.setup&&[30,60].includes(saved.setup.angle)?{
    angle:saved.setup.angle,power:validShortBattlePower(saved.setup.power)?saved.setup.power:undefined,
    fromPractice:saved.setup.fromPractice===true
  }:null;
  const shot=saved.phase==='practiceResult'&&validPracticeShot(saved.shot,saved.angle)&&
    saved.shot.prediction.face===field.facing?saved.shot:null;
  const flightPower=saved.phase==='practiceFlight'&&Number.isFinite(saved.flightPower)&&saved.flightPower>=.12&&saved.flightPower<=1?saved.flightPower:null;
  let phase=saved.phase;
  if((phase==='practiceResult'&&!shot)||(phase==='practiceFlight'&&flightPower===null))phase='practice';
  return {version:2,id:saved.id,revision:Number.isSafeInteger(saved.revision)?saved.revision:0,
    phase,shot,flightPower,retried:saved.retried===true,angle:saved.angle,previewPower:saved.previewPower,
    field:{height:field.height,facing:field.facing,bots:field.bots.map(({x,y,hp,onGround})=>({x,y,hp,onGround}))},
    comparison,setup};
}
function updateShortBattleHome(){
  homeShortBattleResume.hidden=!savedShortBattle;
  homeLastShortBattle.hidden=!latestShortBattleResult();
  if(savedShortBattle){
    const {phase,angle}=savedShortBattle;
    const label={timeout:'시간 초과 선택으로 돌아가기',practiceFlight:'방금 쏜 연습탄 다시 보기',practiceResult:'방금 쏜 연습 결과 보기'}[phase];
    const stage=label?angle+'°':shortBattlePhaseName(phase)+' · '+angle+'°';
    setHUDText(document.getElementById('homeShortBattleLabel'),label??'짧은 대전 이어하기');
    setHUDText(document.getElementById('homeShortBattleStage'),stage);
  }
  document.getElementById('homeShortBattleOptions').hidden=homeShortBattleResume.hidden&&homeLastShortBattle.hidden;
}
function loadShortBattleCheckpoint(){
  const saved=readShortBattleCheckpoint();
  if(!blockedStorageKeys.has(SHORT_BATTLE_KEY)){
    savedShortBattle=saved;
    shortBattleStored=!!saved;
  }
  updateShortBattleHome();
}
function saveShortBattleCheckpoint(replace=false){
  const training=practice?.duelPractice;
  if(!firstBattleSessionId||(!firstBattleNeedsReady&&!firstBattleTimeUp&&!training))return;
  const other=readShortBattleCheckpoint();
  if(!blockedStorageKeys.has(SHORT_BATTLE_KEY)&&(!sameShortBattleSave(other,savedShortBattle)||
    (!replace&&other&&other.id!==firstBattleSessionId))){
    shortBattleStored=false;
    return;
  }
  let phase=firstBattleTimeUp?'timeout':'ready';
  let shot=null,flightPower=null;
  if(training){
    phase='practice';
    if(practice.impact){phase='practiceResult';shot=serializePracticeShot(practice)}
    else if(practice.prediction){phase='practiceFlight';flightPower=practice.prediction.powerValue}
  }
  savedShortBattle={version:2,id:firstBattleSessionId,revision:(other?.revision??0)+1,phase,shot,flightPower,
    angle:Math.round(-aim),field:training?.field??captureFirstBattleField(),retried:firstBattleRetried,
    setup:training?.setup??firstBattleSetup,previewPower:firstBattlePreviewPower,
    comparison:packShortBattleComparison(training?.comparison??firstBattleComparison)};
  shortBattleStored=writeSaved(SHORT_BATTLE_KEY,savedShortBattle);
  updateShortBattleHome();
}
function clearShortBattleCheckpoint(id){
  const saved=readShortBattleCheckpoint();
  const finished=saved?.id===id&&sameShortBattleSave(saved,savedShortBattle);
  if(finished)writeSaved(SHORT_BATTLE_KEY,{version:2,cleared:true});
  savedShortBattle=finished?null:saved;
  shortBattleStored=!!savedShortBattle;
  updateShortBattleHome();
}
function resumeShortBattle(){
  if(orientationBlocked)return;
  loadShortBattleCheckpoint();
  if(!savedShortBattle)return;
  const {id,phase,field,angle,setup,previewPower,comparison}=savedShortBattle;
  const activity=restoreShortBattleComparison(comparison);
  if(phase==='ready'||phase==='timeout'){
    startFirstBattle(activity,setup,{field,sessionId:id,previewPower,angle,restore:savedShortBattle});
  }else{
    requestGameFullscreen();
    startGame({training:true,startingAngle:angle,restoredShortBattle:savedShortBattle,
      duelPractice:{comparison:activity,field,setup,sessionId:id,previewPower}});
  }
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
  if(landing.event==='bounds'){
    pen.moveTo(x-6,y-6);pen.lineTo(x+6,y+6);
    pen.moveTo(x+6,y-6);pen.lineTo(x-6,y+6);
  }else{
    pen.moveTo(x,y-8);pen.lineTo(x+8,y);pen.lineTo(x,y+8);pen.lineTo(x-8,y);pen.closePath();
  }
  pen.stroke();
}
function renderFirstBattleReady(){
  const bot=current(),target=teams[1].worms[0],angle=Math.round(-aim);
  const power=firstBattlePreviewPower;
  const low=traceShot(bot,'bazooka',power/100,-30,facing);
  const high=traceShot(bot,'bazooka',power/100,-60,facing);
  const trace=angle===60?high:low;
  drawFirstBattleMap(document.getElementById('firstBattleAimMap'),bot,target,trace.end,trace.points,[...low.points,...high.points]);
  const label={bounds:'예상 위치 · 전장 밖',water:'예상 위치 · 물',fuse:'예상 위치 · 공중'}[trace.end.event]||'예상 착탄점';
  const endLegend=document.getElementById('firstBattleReadyEnd');
  setHUDText(endLegend,label);
  endLegend.classList.toggle('boundaryMark',trace.end.event==='bounds');
  setHUDText(document.getElementById('firstBattleAimExample'),'내 목표 '+power+'%');
  if(firstBattleExamplePower.value!==String(power))firstBattleExamplePower.value=String(power);
  setHUDAttribute(firstBattleExamplePower,'aria-valuetext',power+'%');
  for(const button of firstBattleReadyButtons){
    setHUDAttribute(button,'aria-pressed',String(Number(button.dataset.readyAngle)===angle));
  }
}
function startFirstBattleTurn(){
  if(!firstBattleNeedsReady||paused||orientationBlocked)return;
  saveShortBattleCheckpoint();
  firstBattleNeedsReady=false;
  resetFirstBattleClock();
}
function resetFirstBattleClock(){
  firstBattleReleaseUntil=0;
  turnStart=gameNow;turnLeft=turnSec;physicsAccumulator=0;last=performance.now();clearInput();
  updateHUD();canvas.focus({preventScroll:true});playSFX('turn');
}
function stopFirstBattleClock(restoring=false){
  firstBattleTimeUp=true;
  turnLeft=0;
  firstBattleReleaseUntil=0;
  clearInput();
  if(!restoring)saveShortBattleCheckpoint();
  updateHUD();
  firstBattlePractice.focus({preventScroll:true});
}
function retryFirstBattleTurn(){
  if(!firstBattleTimeUp||firstBattleRetried||paused||orientationBlocked)return;
  firstBattleRetried=true;
  saveShortBattleCheckpoint();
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
  const field=captureFirstBattleField();
  requestGameFullscreen();
  startGame({training:true,startingAngle:Math.round(-aim),
    duelPractice:{comparison:firstBattleComparison,field,setup:firstBattleSetup,
      sessionId:firstBattleSessionId,previewPower:firstBattlePreviewPower}});
}
function returnFromBattlePractice(){
  if(!practice?.duelPractice||paused||orientationBlocked||(practice.prediction&&!practice.complete))return;
  const {comparison,field,setup,sessionId,previewPower}=practice.duelPractice;
  const reference=practice.complete
    ?{angle:practice.prediction.angle,power:practice.prediction.power,fromPractice:true}:setup;
  startFirstBattle(comparison,reference,{field,sessionId,previewPower,angle:Math.round(-aim)});
}
function practiceTargetDirection(){
  const target=teams[1].worms[0],bot=current();
  return target&&bot&&target.x!==bot.x?Math.sign(target.x-bot.x):facing;
}
function facePracticeTarget(){
  if(!practice?.duelPractice||practice.prediction||charging||!canAimCurrent())return;
  facing=practiceTargetDirection();
  practice.duelPractice.field={...practice.duelPractice.field,facing};
  updateHUD();
  saveShortBattleCheckpoint();
  canvas.focus({preventScroll:true});
}
function firstBattleFeedback(shot=firstBattleShot,skipReason=firstBattleSkipReason){
  if(!shot){
    const message=skipReason==='timeout'?'시간이 끝나 차례를 넘겼어요.':'발사 없이 차례가 끝났어요.';
    return ['내 발사 · '+message,'다음 대전에서는 발사를 누른 채 힘을 모아 봐요.'];
  }
  const prefix='내 발사 · '+shot.angle+'° · 힘 '+shot.power+'% · ';
  if(shot.event==='bounds')return [prefix+'전장 밖으로 나갔어요.',shot.towardTarget
    ?'같은 각도에서 힘을 줄이고 예상 도착점을 봐요.':'상대 쪽을 바라보고 예상 도착점을 봐요.'];
  if(shot.event==='water')return [prefix+'물에 닿았어요.','예상 도착점이 땅에 닿도록 각도나 힘을 맞춰요.'];
  if(shot.event==='fuse')return [prefix+'공중에서 터졌어요.','예상 도착점을 보고 각도나 힘을 맞춰요.'];
  if(shot.damage>0){
    const contact=shot.event==='worm'?'명중':'가까이 떨어졌어요';
    return [prefix+contact+' · 상대 체력 −'+shot.damage,'다음에는 같은 각도에서 힘을 조금 바꿔 볼 수 있어요.'];
  }
  if(!shot.towardTarget)return [prefix+'상대와 반대쪽으로 날아갔어요.','상대 쪽으로 움직여 방향을 바꿔 봐요.'];
  if(Math.abs(shot.offset)<10)return [prefix+'가로 위치가 상대와 비슷했어요.','이번 힘에서 각도를 바꿔 봐요.'];
  if(shot.offset<0)return [prefix+'상대보다 가까운 곳에 떨어졌어요.','같은 각도에서 힘을 조금 더 모아 봐요.'];
  return [prefix+'상대보다 먼 곳에 떨어졌어요.','같은 각도에서 힘을 조금 덜 모아 봐요.'];
}
function renderFirstBattleImpact(figure=document.getElementById('firstBattleImpact'),shot=firstBattleShot){
  const available=!!(shot?.impact&&shot.targetAtImpact);
  setHUDFlag(figure,'hidden',!available);
  if(!available)return;
  const label={bounds:'전장 밖으로 나간 곳',water:'물에 닿은 곳',fuse:'공중에서 터진 곳'}[shot.event]||'실제 착탄점';
  const map=figure.querySelector('canvas');
  const endLegend=figure.querySelector('.landingMark');
  setHUDText(endLegend,label);
  endLegend.classList.toggle('boundaryMark',shot.event==='bounds');
  setHUDAttribute(map,'aria-label','내 발사 위치, 상대 봇, '+label);
  drawFirstBattleMap(map,shot.origin,shot.targetAtImpact,{...shot.impact,event:shot.event});
}
function recordShortBattleDetails(){
  const live=firstBattleShot;
  let shot=null;
  if(live){
    const {angle,power,origin,impact,targetAtImpact,event,towardTarget,offset,damage}=live;
    shot={angle,power,origin,impact,targetAtImpact,event,towardTarget,offset,damage};
  }
  return {shot,skipReason:firstBattleSkipReason,comparisonId:firstBattleComparison?.soloId??null};
}
function latestShortBattleResult(){
  return matchHistory.find(record=>{
    const details=record.shortBattle,shot=details?.shot;
    if(record.mode!=='cpu'||!details)return false;
    if(shot===null)return true;
    return !!shot&&[30,60].includes(shot.angle)&&validShortBattlePower(shot.power)&&validShortBattlePosition(shot.origin)&&
      validShortBattlePosition(shot.impact)&&(shot.targetAtImpact===null||validShortBattlePosition(shot.targetAtImpact))&&
      ['terrain','worm','bounds','water','fuse'].includes(shot.event)&&typeof shot.towardTarget==='boolean'&&
      Number.isFinite(shot.offset)&&Number.isFinite(shot.damage)&&shot.damage>=0&&shot.damage<=100;
  });
}
function openLastShortBattle(){
  if(orientationBlocked||lastShortBattleDialog.open)return;
  if(!blockedStorageKeys.has(STORAGE_KEYS.results))loadResults();
  updateShortBattleHome();
  const record=latestShortBattleResult();
  if(!record)return;
  shownShortBattle=record.shortBattle;
  shortReplayRematch=false;
  const winner=record.winner===null?'무승부':record.winner===0?'내가 이겼어요':'컴퓨터가 이겼어요';
  const {shot,skipReason}=shownShortBattle,[message,advice]=firstBattleFeedback(shot,skipReason);
  setHUDText(document.getElementById('lastShortBattleSummary'),winner+' · 남은 체력 나 '+record.teams[0].hp+' / 컴퓨터 '+record.teams[1].hp);
  setHUDText(document.getElementById('lastShortBattleShot'),message);
  setHUDText(document.getElementById('lastShortBattleAdvice'),advice);
  setHUDText(document.getElementById('lastShortBattleRematch'),shot?'같은 각도로 다시 대전':'다시 짧게 대전');
  renderFirstBattleImpact(document.getElementById('lastShortBattleImpact'),shot);
  openGameDialog(lastShortBattleDialog);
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
    ?'위치가 바뀌었어요. 힘을 모으며 예상 도착점을 봐요.'
    :'내 봇 화면으로 돌아가 떨어질 곳을 확인해요.');
  const guidePhase=practice?.firstStep;
  const earlierComparison=practice?.firstPlay&&soloPlay.completed.some(record=>record.id!==practice.soloId)&&
    (!practice.prediction||practice.complete)&&!paused;
  setHUDFlag(practiceOpenSavedResult,'hidden',!earlierComparison);
  const simple=usesSimpleAngles(),direct=isDirectCpuBattle(),details=direct&&directAimDetailed;
  setHUDFlag(simpleAngles,'hidden',!simple&&(!direct||details));
  setHUDFlag(hud.aimDetails,'hidden',!direct);
  setHUDFlag(hud.aimDetails,'disabled',!aimGuide||charging);
  setHUDAttribute(hud.aimDetails,'aria-expanded',String(details));
  setHUDText(hud.aimDetails,details?'빠른 각도':'자세히 조준');
  setHUDFlag(hud.fineAngles,'hidden',simple||(direct&&!details));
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
document.getElementById('soloOldestDownload').addEventListener('click',()=>{
  const oldest=pendingSoloReplacement?.oldest;
  if(!oldest)return;
  const result=restoreSoloComparison(oldest);
  downloadLessonFigure(trajectoryRows(result),result.observation,null,document.getElementById('soloOldestStatus'));
});
soloReplaceDialog.addEventListener('close',()=>{
  const pending=pendingSoloReplacement;
  pendingSoloReplacement=null;
  closeGameDialog();
  if(!pending)return;
  const choice=soloReplaceDialog.returnValue;
  if(choice==='replace'||choice==='resume'){
    const state=latestSoloPlay(),oldest=oldestFullArchiveRecord(state);
    if(state.draft?.id!==pending.id||oldest?.id!==pending.oldest?.id){
      requestFreshSoloPlay(pending);
      return;
    }
    soloAcknowledgedOldestId=oldest?.id??null;
    if(choice==='resume')resumeSoloPlay();else startFirstPlay(pending.guide,pending.id);
    return;
  }
  pending.onCancel?.();
});
homeSoloResume.addEventListener('click',()=>requestFreshSoloPlay({resumeOnly:true}));
homeShortBattleResume.addEventListener('click',resumeShortBattle);
shortBattleReplaceDialog.addEventListener('close',()=>{
  const pending=pendingShortBattle;
  pendingShortBattle=null;
  closeGameDialog();
  if(!pending)return;
  if(shortBattleReplaceDialog.returnValue==='resume')resumeShortBattle();
  if(shortBattleReplaceDialog.returnValue==='replace'){
    startFirstBattle(pending.comparison,pending.setup,{replace:pending.replace});
  }
});
homeLastShortBattle.addEventListener('click',openLastShortBattle);
document.getElementById('lastShortBattleClose').addEventListener('click',()=>lastShortBattleDialog.close());
document.getElementById('lastShortBattleRematch').addEventListener('click',()=>{
  shortReplayRematch=true;
  lastShortBattleDialog.close();
});
lastShortBattleDialog.addEventListener('close',()=>{
  closeGameDialog();
  const previous=shownShortBattle;
  shownShortBattle=null;
  if(!shortReplayRematch||!previous)return;
  shortReplayRematch=false;
  const comparison=latestSoloPlay().completed.find(record=>record.id===previous.comparisonId);
  const shot=previous.shot;
  startFirstBattle(comparison?restoreSoloComparison(comparison):null,shot?{angle:shot.angle,power:shot.power}:null);
});
homeSoloReview.addEventListener('click',()=>openSoloResultArchive());
practiceOpenSavedResult.addEventListener('click',()=>openSoloResultArchive(true));
document.getElementById('soloResultArchiveClose').addEventListener('click',()=>soloResultArchive.close());
soloResultArchiveList.addEventListener('click',event=>{
  const button=event.target.closest('[data-solo-result]');
  if(!button)return;
  soloArchiveSelection=button.dataset.soloResult;
  soloResultArchive.close();
});
soloResultArchive.addEventListener('close',()=>{
  closeGameDialog();
  const id=soloArchiveSelection;
  soloArchiveSelection=null;
  const record=latestSoloPlay().completed.find(entry=>entry.id===id);
  if(record)showPracticeResult(restoreSoloComparison(record),
    {soloReview:!soloArchiveEarlier,reviewingPrevious:soloArchiveEarlier,fromSoloArchive:true});
});
document.getElementById('firstBattleGo').addEventListener('click',startFirstBattleTurn);
firstBattleReadyAngles.addEventListener('click',event=>{
  const button=event.target.closest('[data-ready-angle]');
  if(!button||!firstBattleNeedsReady||paused||orientationBlocked)return;
  aim=-Number(button.dataset.readyAngle);
  renderFirstBattleReady();
  saveShortBattleCheckpoint();
});
firstBattleExamplePower.addEventListener('input',()=>{
  const power=Number(firstBattleExamplePower.value);
  if(!firstBattleNeedsReady||paused||orientationBlocked||!validShortBattlePower(power))return;
  firstBattlePreviewPower=power;
  renderFirstBattleReady();
});
firstBattleExamplePower.addEventListener('change',()=>{
  if(firstBattleNeedsReady&&!paused&&!orientationBlocked)saveShortBattleCheckpoint();
});
firstBattleRetry.addEventListener('click',retryFirstBattleTurn);
firstBattlePractice.addEventListener('click',practiceAfterTimeout);
firstBattleSkip.addEventListener('click',skipFirstBattleTurn);
document.getElementById('practiceSoloBattle').addEventListener('click',()=>startFirstBattle());
timeoutPracticeReturn.addEventListener('click',returnFromBattlePractice);
timeoutPracticeFace.addEventListener('click',facePracticeTarget);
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
simpleAngleButtons.forEach(button=>bindChargeButton(button,()=>{
  if(button.disabled)return;
  if(practice?.firstStep==='angle')practice.firstStep='fire';
  if(setAimElevation(Number(button.dataset.simpleAngle))){
    if(practice?.duelPractice)saveShortBattleCheckpoint();
    if(!charging)canvas.focus({preventScroll:true});
  }
}));
function focusHomeStart(){
  if(!orientationBlocked&&!document.querySelector('dialog[open]')){
    document.getElementById('start').focus({preventScroll:true});
  }
}
