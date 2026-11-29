'use strict';

const PAIR_KEY='wormfront.paired-battle.v1';
const pairResume=document.getElementById('pairResume');
const pairSetup=document.getElementById('pairSetup');
const pairSkipDialog=document.getElementById('pairSkipDialog');
const readyAngles=[...document.querySelectorAll('[data-pair-angle]')];
const readyPredictions=[...document.querySelectorAll('[data-pair-prediction]')];
const PAIR_PREDICTION_LABELS={before:'언덕 앞',beyond:'언덕 너머',unsure:'잘 모르겠어요'};
const PAIR_LANDING_LABELS={terrain:'지형 착탄',worm:'봇 명중',water:'수면 도달',bounds:'전장 밖',fuse:'신관 폭발',range:'최대 거리'};
let recentPair=null,pairStored=true,queuedPairLimit=null;

function validPairPoint(point){
  return !!point&&Number.isFinite(point.x)&&Number.isFinite(point.y)&&point.x>=-1000&&point.x<=21000&&point.y>=-20000&&point.y<=8000;
}
function validPairMapField(field){
  return !!field&&Number.isFinite(field.width)&&field.width>=1&&field.width<=20000&&
    Number.isFinite(field.height)&&field.height>=1&&field.height<=6000&&
    Number.isFinite(field.water)&&field.water>=0&&field.water<=field.height&&
    validPairPoint(field.reference)&&field.reference.x>=0&&field.reference.x<=field.width&&field.reference.y>=0&&field.reference.y<=field.height&&
    Array.isArray(field.ground)&&field.ground.length===97&&field.ground.every(y=>Number.isFinite(y)&&y>=0&&y<=field.height);
}
function capturePairMapField(){
  const ground=Array.from({length:97},(_,i)=>groundY(Math.min(WW-1,WW*i/96)));
  let summit=48;
  for(let i=29;i<=67;i++)if(ground[i]<ground[summit])summit=i;
  return {width:WW,height:WH,water:waterY,ground,reference:{x:WW*summit/96,y:ground[summit]}};
}
function validSavedPair(s){
  const finite=(n,min,max)=>Number.isFinite(n)&&n>=min&&n<=max;
  const position=validPairPoint;
  const list=(a,max,check)=>Array.isArray(a)&&a.length<=max&&a.every(check);
  const worm=w=>position(w)&&finite(w.vx,-100,100)&&finite(w.vy,-100,100)&&
    finite(w.hp,0,100)&&typeof w.alive==='boolean'&&typeof w.onGround==='boolean'&&finite(w.knockTime,0,20);
  const team=t=>t&&list(t.worms,2,worm)&&t.worms.length===2&&
    Object.keys(defaultAmmo).every(id=>Number.isInteger(t.ammo?.[id])&&finite(t.ammo[id],0,99));
  const prediction=value=>value==null||Object.hasOwn(PAIR_PREDICTION_LABELS,value);
  const shot=o=>o===null||(o&&Object.hasOwn(weaponNames,o.weapon)&&finite(o.angle,-13,90)&&finite(o.power,0,100)&&prediction(o.prediction)&&
    [null,30,60].includes(o.plannedAngle??null)&&finite(o.wind,-.1,.1)&&
    (o.launch==null||position(o.launch)&&[-1,1].includes(o.launch.direction))&&
    (o.landing===null||(position(o.landing)&&Object.hasOwn(PAIR_LANDING_LABELS,o.landing.event))));
  return s?.version===1&&typeof s.id==='string'&&s.id.length>0&&s.id.length<=80&&
    [2,4].includes(s.limit)&&Number.isInteger(s.turn)&&finite(s.turn,1,s.limit)&&s.team===(s.turn-1)%2&&
    list(s.activeIdx,2,i=>[0,1].includes(i))&&s.activeIdx.length===2&&
    [-1,1].includes(s.facing)&&[null,30,60].includes(s.plannedAngle)&&prediction(s.prediction)&&finite(s.wind,-.1,.1)&&
    Object.hasOwn(weaponNames,s.selected)&&finite(s.clock,0,1e12)&&finite(s.startedAt,0,s.clock)&&typeof s.classroom==='boolean'&&
    Number.isInteger(s.width)&&Number.isInteger(s.height)&&finite(s.width,1,20000)&&finite(s.height,1,6000)&&
    s.width*s.height<=26000000&&finite(s.water,0,s.height)&&finite(s.baseWater,0,s.height)&&
    typeof s.field==='string'&&s.field.length<=3500000&&/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(s.field)&&
    list(s.teams,2,team)&&s.teams.length===2&&s.teams[s.team].worms[s.activeIdx[s.team]]?.alive&&
    list(s.shots,2,shot)&&s.shots.length===2&&
    (s.turnShots===undefined||(list(s.turnShots,4,shot)&&s.turnShots.length===s.limit&&
      Number.isInteger(s.historyStart)&&finite(s.historyStart,1,s.turn)))&&
    (s.mapField===undefined||(validPairMapField(s.mapField)&&s.mapField.width===s.width&&s.mapField.height===s.height))&&
    list(s.mines,20,m=>position(m)&&typeof m.armed==='boolean'&&finite(m.timer,0,3)&&
      [-1,0,1].includes(m.owner)&&(m.armAt==null||finite(m.armAt,0,1e12)))&&
    list(s.girders,30,g=>position(g)&&finite(g.w,1,500)&&finite(g.h,1,100))&&
    list(s.crates,30,c=>position(c)&&(c.type==='health'||Object.hasOwn(defaultAmmo,c.type))&&typeof c.taken==='boolean')&&
    list(s.clouds,100,c=>position(c)&&finite(c.s,0,5));
}
function loadPairCheckpoint(){
  const saved=readSaved(PAIR_KEY);
  return validSavedPair(saved)&&!matchHistory.some(match=>match.id===saved.id)?saved:null;
}
function clearPairCheckpoint(id){
  if(id&&recentPair?.id!==id)return;
  recentPair=null;
  try{localStorage.removeItem(PAIR_KEY)}catch{}
  blockedStorageKeys.delete(PAIR_KEY);
}
function savePairCheckpoint(){
  if(!pairedLessonBattle||!pairNeedsReady||gameOver)return;
  pairStored=false;
  try{
    const checkpoint={
      version:1,id:matchId,limit:pairTurnLimit,turn:turnNo,team:activeTeam,activeIdx:[...activeIdx],
      clock:gameNow,startedAt:matchStartedAt,facing,plannedAngle:pairPlannedAngle,prediction:pairPrediction,selected,wind,
      classroom:!!classroomAudioBase,width:WW,height:WH,water:waterY,baseWater,
      field:terrain.toDataURL('image/png'),
      teams:teams.map(t=>({ammo:{...t.ammo},worms:t.worms.map(w=>({
        x:w.x,y:w.y,vx:w.vx,vy:w.vy,hp:w.hp,alive:w.alive,onGround:w.onGround,knockTime:w.knockTime||0
      }))})),
      mines:mines.map(m=>({...m,timer:Math.max(0,m.timer||0)})),girders:girders.map(g=>({...g})),crates:crates.map(c=>({...c})),
      clouds:clouds.map(c=>({...c})),shots:pairLastShots.map(o=>o&&{...o}),
      mapField:pairMapField,historyStart:pairHistoryStart,turnShots:pairTurnShots
    };
    if(!validSavedPair(checkpoint))return;
    recentPair=checkpoint;
    pairStored=writeSaved(PAIR_KEY,checkpoint);
  }catch{}
}
function savePairPreparation(){
  if(recentPair?.id===matchId&&recentPair.turn===turnNo){
    recentPair.plannedAngle=pairPlannedAngle;
    recentPair.prediction=pairPrediction;
    pairStored=writeSaved(PAIR_KEY,recentPair);
  }
  updateHUD();
}
function restorePairWorld(s,image){
  WW=s.width;WH=s.height;baseWater=s.baseWater;waterY=s.water;
  terrain.width=WW;terrain.height=WH;tctx.drawImage(image,0,0);refreshTerrainCollision();
  activeMapTheme='coast';loadArtFile(getMapTheme().file);
  mines=s.mines.map(m=>({...m}));girders=s.girders.map(g=>({...g}));crates=s.crates.map(c=>({...c}));clouds=s.clouds.map(c=>({...c}));
  s.teams.forEach((saved,i)=>{
    teams[i].ammo={...saved.ammo};
    teams[i].worms=saved.worms.map((w,idx)=>({...w,team:i,idx,r:9,name:wormName(i,idx),hurt:0,jumpAt:-Infinity,jumpState:0}));
  });
}
function resumePairTurn(s){
  matchId=s.id;matchStartedAt=s.startedAt;gameNow=s.clock;worldTime=gameNow;
  turnNo=s.turn;activeTeam=s.team;activeIdx=[...s.activeIdx];turnWorm=current();turnLocked=false;
  retreatUntil=0;settledSince=null;shotgunRemain=0;turnStart=gameNow;turnLeft=turnSec;
  pairNeedsReady=true;pairTurnFired=false;pairPlannedAngle=s.plannedAngle;pairPrediction=s.prediction??null;
  pairLastShots=s.shots.map(o=>o&&{...o});
  pairTurnShots=s.turnShots?.map(shot=>shot&&{...shot})??Array(s.limit).fill(null);
  pairHistoryStart=s.historyStart??s.turn;
  selected=s.selected;wind=s.wind;aim=-(pairPlannedAngle??45);facing=s.facing;
  if(turnNo===1){initialBattleView=true;fitBattleView()}else focusOn(turnWorm.x,turnWorm.y,true);
  last=performance.now();updateHUD();
  renderPairReadyMap();
  document.getElementById('pairReadyAction').focus();
}
async function resumeSavedPair({fromReplacement=false}={}){
  const checkpoint=recentPair;
  const button=fromReplacement?document.getElementById('lessonKeepActivity'):pairResume;
  const panel=document.getElementById(fromReplacement?'lessonReplaceActivity':'lessonSaved');
  if(!checkpoint||button.disabled)return;
  const status=document.getElementById(fromReplacement?'lessonReplacementStatus':'pairResumeStatus');
  button.disabled=true;status.textContent='전장을 여는 중이에요.';
  const image=new Image();
  try{
    await new Promise((resolve,reject)=>{
      image.onload=resolve;image.onerror=reject;image.src=checkpoint.field;
    });
    if(image.naturalWidth!==checkpoint.width||image.naturalHeight!==checkpoint.height)throw Error('World size differs');
    if(!lessonIntro.open||panel.hidden||recentPair!==checkpoint)return;
    afterLessonIntro=()=>startGame({pairPractice:true,pairTurns:checkpoint.limit,restoredPair:{checkpoint,image}});
    lessonIntro.close();
  }catch{
    status.textContent='저장된 전장을 열지 못했어요. 새 모둠 활동을 시작할 수 있어요.';
    return;
  }finally{button.disabled=false}
  status.textContent='';
}
function openPairSetup(){
  queuedPairLimit=null;
  openGameDialog(pairSetup);
}
function openPairSkipWarning(){
  pairSkipDialog.returnValue='';
  document.getElementById('pairSkipDetails').textContent=pairedLessonBattle
    ?'한 사람씩 한 발 쏴 보면 각도와 떨어진 곳을 비교할 수 있어요. 지금 넘기면 이 차례의 발사 기록은 남지 않아요.'
    :'아직 쏘지 않았어요. 계속 조준하거나 이 차례를 넘길 수 있어요.';
  openGameDialog(pairSkipDialog);
}
pairSkipDialog.addEventListener('close',()=>{
  closeGameDialog();
  if(pairSkipDialog.returnValue==='skip'&&canEndCurrentTurn())nextTurn(0);
});
function pairMapMarks(){
  return pairTurnShots.flatMap((shot,i)=>shot?.landing?[{turn:i+1,landing:shot.landing}]:[]);
}
function drawPairReferenceMap(pen,left,top,width,height,field,marks,ready=null){
  const mapX=x=>clamp(x/field.width*width,8,width-8);
  const mapY=y=>clamp(y/field.height*height,14,height-7);
  const baseline=mapX(field.reference.x),summit=mapY(field.reference.y);
  pen.save();pen.translate(left,top);
  pen.fillStyle='#234961';pen.fillRect(0,0,width,height);
  pen.fillStyle='#16516c';pen.fillRect(0,mapY(field.water),width,height-mapY(field.water));
  pen.beginPath();pen.moveTo(0,height);
  field.ground.forEach((y,i)=>pen.lineTo(i*width/96,mapY(y)));
  pen.lineTo(width,height);pen.closePath();pen.fillStyle='#55744e';pen.fill();
  pen.setLineDash([4,4]);pen.strokeStyle='#ffe697';pen.lineWidth=2;
  pen.beginPath();pen.moveTo(baseline,16);pen.lineTo(baseline,height);pen.stroke();pen.setLineDash([]);
  pen.fillStyle='#ffe697';pen.beginPath();pen.arc(baseline,summit,4,0,Math.PI*2);pen.fill();
  pen.font='800 13px system-ui';pen.textAlign='center';pen.fillText('기준 언덕',baseline,13);
  if(ready){
    const x=mapX(ready.x),y=mapY(ready.y);
    const end=clamp(x+ready.direction*28,12,width-12);
    pen.fillStyle='#f6fbff';pen.beginPath();pen.arc(x,y,3,0,Math.PI*2);pen.fill();
    pen.strokeStyle='#f6fbff';pen.beginPath();pen.moveTo(x,y);pen.lineTo(end,y);
    pen.lineTo(end-ready.direction*5,y-4);pen.moveTo(end,y);pen.lineTo(end-ready.direction*5,y+4);pen.stroke();
    pen.fillText('출발',clamp(x,18,width-18),clamp(y+16,26,height-3));
  }
  for(const mark of marks){
    const x=mapX(mark.landing.x),y=mapY(mark.landing.y);
    const outside=mark.landing.event==='bounds';
    pen.fillStyle=mark.turn%2?'#ffb799':'#9fecf0';
    pen.strokeStyle=outside?pen.fillStyle:'#0b2334';pen.lineWidth=2;
    pen.beginPath();pen.arc(x,y,4,0,Math.PI*2);if(!outside)pen.fill();pen.stroke();
    const label=mark.turn+'턴'+(outside?' 밖':''),labelX=clamp(x,25,width-25);
    const labelY=clamp(y+(mark.turn%2?-8:16)+(mark.turn>2?-15:0),25,height-3);
    pen.strokeStyle='#0b2334';pen.lineWidth=3;pen.strokeText(label,labelX,labelY);pen.fillText(label,labelX,labelY);
  }
  pen.restore();
}
function renderPairReadyMap(){
  const map=document.getElementById('pairReadyMap'),worm=current();
  if(pairMapField&&worm)drawPairReferenceMap(map.getContext('2d'),0,0,map.width,map.height,pairMapField,[],{x:worm.x,y:worm.y,direction:facing});
}
function pairLandingLabel(landing,launch){
  if(!landing)return '착탄 기록 없음';
  const label=PAIR_LANDING_LABELS[landing.event];
  if(landing.event==='bounds')return label;
  const x=pairMapField?.reference.x;
  const launchSide=Math.sign(launch?.x-x)||-launch?.direction;
  const area=launch&&Number.isFinite(x)?Math.abs(landing.x-x)<=16?'기준 언덕 근처':
    Math.sign(landing.x-x)===launchSide?'기준 언덕 앞':'기준 언덕 너머':'';
  return label+(area?' · '+area:'')+' · 왼쪽에서 '+Math.round(clamp(landing.x,0,WW)/10)+'칸';
}
function formatPairShot(shot,i){
  const player=(i+1)+'P · ';
  if(!shot)return player+'조준 발사 기록 없음';
  const plan=shot.plannedAngle==null?'준비 각도 선택 없음':shot.plannedAngle+'° 준비';
  const breeze=Math.abs(shot.wind*100).toFixed(1);
  const windLabel=breeze==='0.0'?'없음':(shot.wind<0?'← ':'→ ')+breeze;
  const destination=pairLandingLabel(shot.landing,shot.launch);
  const prediction=PAIR_PREDICTION_LABELS[shot.prediction];
  const comparison=prediction?' · 예상 '+prediction+' → 실제 '+destination:' → '+destination;
  return player+plan+' → '+shot.angle+'° 발사'+comparison+
    ' · '+weaponNames[shot.weapon]+' · 힘 '+shot.power+'% · 바람 '+windLabel;
}
function formatPairShotSummary(shot,i){
  const actual=pairLandingLabel(shot?.landing,shot?.launch);
  const prediction=PAIR_PREDICTION_LABELS[shot?.prediction];
  return (i+1)+'P · '+(prediction?'예상 '+prediction+' → 실제 '+actual:shot?.landing?shot.angle+'° 발사 · '+actual:actual);
}
function pairTurnHistory(){
  return pairTurnShots.slice(0,turnNo).map((shot,i)=>(i+1)+'턴 · '+
    (i+1<pairHistoryStart?'이전 버전의 차례별 기록 없음':formatPairShot(shot,i%2)));
}
function renderPairReflection(){
  const map=document.getElementById('pairShotMap');
  map.hidden=!pairMapField;
  if(pairMapField)drawPairReferenceMap(map.getContext('2d'),0,0,map.width,map.height,pairMapField,pairMapMarks());
  pairLastShots.forEach((shot,i)=>{document.getElementById('pairShot'+(i+1)).textContent=formatPairShot(shot,i)});
  const unfired=pairLastShots.flatMap((shot,i)=>shot?[]:[(i+1)+'P']);
  document.getElementById('pairUnfired').hidden=!unfired.length;
  document.getElementById('pairUnfiredText').textContent=unfired.join('·')+'의 조준 발사 기록이 없어요. 시간을 재지 않고 한 발 쏴 볼 수 있어요.';
}

readyAngles.forEach(btn=>btn.addEventListener('click',()=>{
  if(!pairNeedsReady||paused||gameOver||orientationBlocked)return;
  const degrees=Number(btn.dataset.pairAngle);
  pairPlannedAngle=pairPlannedAngle===degrees?null:degrees;
  aim=-(pairPlannedAngle??45);
  savePairPreparation();
}));
readyPredictions.forEach(btn=>btn.addEventListener('click',()=>{
  if(!pairNeedsReady||paused||gameOver||orientationBlocked)return;
  const prediction=btn.dataset.pairPrediction;
  pairPrediction=pairPrediction===prediction?null:prediction;
  savePairPreparation();
}));
document.getElementById('pairPracticeTry').addEventListener('click',()=>{
  const returnCardId=recentClassCard?.id===matchId?matchId:null;
  requestGameFullscreen();startGame({training:true,returnCardId});
});
pairResume.addEventListener('click',resumeSavedPair);
document.getElementById('pairSetupClose').addEventListener('click',()=>pairSetup.close());
document.querySelectorAll('[data-pair-turns]').forEach(btn=>btn.addEventListener('click',()=>{
  queuedPairLimit=Number(btn.dataset.pairTurns);
  pairSetup.close();
}));
pairSetup.addEventListener('close',()=>{
  closeGameDialog();
  if(queuedPairLimit)startGame({pairPractice:true,pairTurns:queuedPairLimit});
  queuedPairLimit=null;
});
