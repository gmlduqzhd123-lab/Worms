'use strict';

const canvas=document.getElementById('game'),ctx=canvas.getContext('2d',{alpha:false});
const terrain=document.createElement('canvas'),tctx=terrain.getContext('2d',{willReadFrequently:true});
const mini=document.getElementById('minimap'),mctx=mini.getContext('2d');

let VW=innerWidth,VH=innerHeight,DPR=1;
let WW=4200,WH=900,waterY=780,baseWater=780;
let terrainCollision=new Uint8Array(0),collisionWidth=0,collisionHeight=0;
let terrainReadbacks=0,terrainReadPixels=0;
const FIXED_DT=1/60,MAX_FRAME_DELTA=.25;
let physicsAccumulator=0,physicsSteps=0;
let cameraZoom=1,overview=false;
let previewFit=false,shotPreviewCache=null;
let camera={x:0,y:0,targetX:0,targetY:0,manualUntil:0};
let graphicsInitialized=false;
let started=false,paused=false,gameOver=false,mode='cpu',difficulty='normal';
let pauseIntent=false,orientationBlocked=false,wormIntro=null,initialBattleView=false;
let practice=null,firstChargeStarted=false;
let beginnerBattle=false,firstBattleNeedsReady=false,turnUsedWeapon=false;
let firstBattleTimeUp=false,firstBattleRetried=false,firstBattleSkipReason='',firstBattleReleaseUntil=0;
let firstBattleShot=null,firstBattleComparison=null,firstBattleSetup=null;
let firstBattleSessionId=null,firstBattlePreviewPower=null;
let pairedLessonBattle=false,pairNeedsReady=false,pairLastShots=[null,null];
let pairTurnShots=[],pairHistoryStart=1,pairMapField=null;
let pairTurnLimit=4,pairPlannedAngle=null,pairPrediction=null,pairTurnFired=false;
const CPU_PLAYER_TURN_SECONDS=60,CPU_TURN_SECONDS=5,DEFAULT_AIM_ELEVATION=45;
let activeTeam=0,activeIdx=[0,0],turnSec=45,turnLeft=45,turnStart=0,turnLocked=false,turnNo=0,sdAt=20,sudden=false;
let selected='bazooka',aim=-DEFAULT_AIM_ELEVATION,facing=1,wind=0,retreatUntil=0,chargeAt=0,charging=false,lastJumpTap=0;
let playerWeapon='bazooka',directTurnGuide=null,directAimDetailed=false,directShot=null,lastDirectShot=null,directTurnNotice=null;
let directDirectionNotice=null,lastDirectTimeoutTurn=0;
let directCpuTurnHealth=null;
let targetMode=null,targetPoint=null,shotgunRemain=0,rope=null,jetpack=false,jetFuel=0;
let projectiles=[],particles=[],explosions=[],damageLabels=[],mines=[],crates=[],girders=[],clouds=[],walkers=[];
let worldTime=0,last=performance.now(),cameraShake=0,crateRate=.58,initialMineCount=10;
let aiBusy=false,aiTimer=null;
let gameNow=performance.now(),turnWorm=null,turnEnding=false,attackCommitted=false;
let shotFocus=null,injuredWorms=[],injuryZoom=null;
function injuryMoving(w){return w.alive&&(!w.onGround||w.knockTime>0||Math.abs(w.vx)>.2)}
function injuryPending(){return injuredWorms.some(w=>injuryMoving(w)||w.hpAnim&&gameNow<w.hpAnim.at+w.hpAnim.duration)}
function rememberImpact(x,y){shotFocus={x,y,at:gameNow}}
function displayedHP(w){const a=w.hpAnim;if(!a||gameNow>=a.at+a.duration)return w.hp;const t=clamp((gameNow-a.at)/(a.duration-350),0,1);return lerp(a.from,a.to,t)}
function healthAnimating(){return teams.some(t=>t.worms.some(w=>w.hpAnim&&gameNow<w.hpAnim.at+w.hpAnim.duration))}
function deathAnimating(w){return !!(w.death&&gameNow<w.death.end)}
function deathPending(){return teams.some(t=>t.worms.some(deathAnimating))}
function presentationPending(){return !!(shotFocus&&gameNow-shotFocus.at<3000)||healthAnimating()||injuryPending()||deathPending()}
let combatTasks=[],taskSequence=0,retreatDuration=2.5,pendingEmissions=0,settledSince=null,deploymentRetreatUntil=0;
function scheduleCombat(fn,delay){const id=++taskSequence;combatTasks.push({id,at:gameNow+delay,fn});return id}
function cancelCombat(id){combatTasks=combatTasks.filter(t=>t.id!==id)}
function runCombatTasks(){const due=combatTasks.filter(t=>t.at<=gameNow);combatTasks=combatTasks.filter(t=>t.at>gameNow);for(const t of due){if(!gameOver)t.fn()}}
function deploymentRetreatActive(){return attackCommitted&&gameNow<deploymentRetreatUntil}
function combatUnsettled(){return deploymentRetreatActive()||projectiles.length>0||walkers.length>0||pendingEmissions>0||mines.some(m=>m.armed&&m.timer>0)||teams.some(t=>t.worms.some(w=>w.alive&&!w.onGround&&Math.abs(w.vy)>.75))}
function commitAttack(sec=2.5,fired=true){
  if(fired){turnUsedWeapon=true;if(pairedLessonBattle)pairTurnFired=true}
  if(previewFit||overview||camera.manualUntil===Infinity){
    previewFit=false;overview=false;cameraZoom=1;camera.manualUntil=0;
  }
  deploymentRetreatUntil=0;attackCommitted=true;settledSince=null;turnLocked=true;retreatDuration=sec;
  charging=false;ui.powerBox.classList.remove('show');rope=null;jetpack=false;finishTarget();
}
function beginDeploymentRetreat(sec){commitAttack(0);deploymentRetreatUntil=gameNow+sec*1000}
function resolveCombat(){
  if(turnEnding||gameOver)return;
  if(!attackCommitted){
    if(!current()?.alive&&!turnLocked)nextTurn(0);
    return;
  }
  if(combatUnsettled()||presentationPending()){settledSince=null;return}
  if(isCPU()){nextTurn(0);return}
  if(settledSince===null)settledSince=gameNow;
  if(gameNow-settledSince>=250){
    if(finalDirectLanding(directShot)&&!directShot.result)directShot.result=describeDirectShot(directShot);
    turnLocked=false;attackCommitted=false;retreatUntil=gameNow+retreatDuration*1000;
  }
}
function clearInput(){heldControls.clear();cameraPointers.clear();dragCamera=null;for(const k of Object.keys(keys))keys[k]=false;charging=false;ui.powerBox.classList.remove('show')}
function applyGamePause(on){paused=on;last=performance.now();physicsAccumulator=0;document.getElementById('pauseBtn').textContent=paused?'▶ 계속하기':'⏸ 일시정지';clearInput();if(paused){stopMusic();stopSFX()}else if(musicEnabled)startMusic();updateHUD()}
function setPaused(on){if(!started||gameOver)return;pauseIntent=on;applyGamePause(pauseIntent||orientationBlocked)}
const keys={};
const G=.225,MOVE=1.42,JUMP=-5.15,FALLMAX=9.5;

const ui={
  overlay:document.getElementById('overlay'),nameA:document.getElementById('nameA'),nameB:document.getElementById('nameB'),
  fillA:document.getElementById('fillA'),fillB:document.getElementById('fillB'),metaA:document.getElementById('metaA'),metaB:document.getElementById('metaB'),
  turnLabel:document.getElementById('turnLabel'),timer:document.getElementById('timer'),wind:document.getElementById('wind'),
  subhud:document.getElementById('subhud'),toast:document.getElementById('toast'),banner:document.getElementById('banner'),
  powerBox:document.getElementById('powerBox'),power:document.getElementById('power'),targetTip:document.getElementById('targetTip')
};

const weaponNames={"bazooka":"바람포","grenade":"통통캡슐","shotgun":"확산포","banana":"파편씨앗","sacred":"별빛코어","cluster":"조각캡슐","homing":"추적광구","mortar":"곡사발사기","airstrike":"별똥지원","dynamite":"시간큐브","mine":"감응타일","bat":"반동해머","punch":"충격글러브","sheep":"태엽수레","drill":"회전말뚝","rope":"자석와이어","jetpack":"쌍날개팩","teleport":"좌표비콘","girder":"연결발판"};
const limited=['banana','sacred','cluster','homing','mortar','airstrike','dynamite','mine','punch','sheep','drill','jetpack','teleport','girder'];
const defaultAmmo={banana:1,sacred:1,cluster:3,homing:2,mortar:3,airstrike:1,dynamite:2,mine:3,punch:2,sheep:2,drill:2,jetpack:2,teleport:2,girder:3};

const teams=[
  {name:'플레이어',color:'#ef8d79',worms:[],ammo:{...defaultAmmo}},
  {name:'CPU',color:'#65c9b4',worms:[],ammo:{...defaultAmmo}}
];

function rand(a,b){return a+Math.random()*(b-a)}
function clamp(v,a,b){return Math.max(a,Math.min(b,v))}
function lerp(a,b,t){return a+(b-a)*t}
function dist(a,b,c,d){return Math.hypot(c-a,d-b)}
function screenX(x){return x-camera.x}
function screenY(y){return y-camera.y}
function setAimElevation(degrees){
  if(practice?.lesson||firstBattleReleaseUntil||!canShowAimGuide()||!Number.isFinite(degrees))return false;
  aim=-clamp(Math.round(degrees),-13,90);
  if(directTurnGuide)directTurnGuide.aimed=true;
  updateHUD();
  return true;
}
function nudgeAim(degrees){if(usesSimpleAngles())return false;return setAimElevation(Math.round(-aim)+degrees)}
function viewportPoint(sx,sy){const r=canvas.getBoundingClientRect();return{x:sx-r.left,y:sy-r.top}}
function worldFromScreen(sx,sy){const p=viewportPoint(sx,sy);return{x:p.x/cameraZoom+camera.x,y:p.y/cameraZoom+camera.y}}
