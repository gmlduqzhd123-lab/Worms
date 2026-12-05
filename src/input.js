'use strict';

function isMobileDevice(){const touch=navigator.maxTouchPoints>0||'ontouchstart' in window;return /Android|iPhone|iPad|iPod/i.test(navigator.userAgent)||(touch&&(matchMedia('(pointer:coarse)').matches||matchMedia('(any-pointer:coarse)').matches))}
function syncMobileOrientation(){
  const mobile=isMobileDevice(),blocked=mobile&&VH>VW,changed=blocked!==orientationBlocked;
  orientationBlocked=blocked;document.documentElement.dataset.mobile=String(mobile);document.documentElement.dataset.portrait=String(blocked);
  document.getElementById('rotateNotice').hidden=!blocked;document.getElementById('ui').inert=blocked;
  const options=document.getElementById('battleOptions'),layout=mobile?'mobile':'desktop';if(options.dataset.layout!==layout){options.open=!mobile;options.dataset.layout=layout}
  if(started&&!gameOver&&(changed||(blocked&&!paused)))applyGamePause(pauseIntent||blocked);
  if(changed&&!blocked&&!started)focusHomeStart();
  updateFullscreenButton();
}
function updateFullscreenButton(){const button=document.getElementById('fullscreenBtn');button.hidden=!isMobileDevice()||!(document.documentElement.requestFullscreen||document.documentElement.webkitRequestFullscreen);button.textContent=(document.fullscreenElement||document.webkitFullscreenElement)?'전체 화면 해제':'전체 화면'}
async function requestGameFullscreen(){
  if(!isMobileDevice()||document.fullscreenElement||document.webkitFullscreenElement)return false;
  const root=document.documentElement,request=root.requestFullscreen||root.webkitRequestFullscreen;if(!request)return false;
  try{await request.call(root,{navigationUI:'hide'});updateFullscreenButton();return true}catch{updateFullscreenButton();return false}
}
addEventListener('resize',syncMobileOrientation);addEventListener('orientationchange',syncMobileOrientation);
for(const query of ['(pointer:coarse)','(any-pointer:coarse)']){const media=matchMedia(query);if(media.addEventListener)media.addEventListener('change',syncMobileOrientation);else media.addListener(syncMobileOrientation)}
if(window.visualViewport)visualViewport.addEventListener('resize',()=>{resize();syncMobileOrientation()});
for(const event of ['fullscreenchange','webkitfullscreenchange'])document.addEventListener(event,()=>{resize();syncMobileOrientation()});
document.getElementById('fullscreenBtn').addEventListener('click',()=>{if(document.fullscreenElement||document.webkitFullscreenElement){const exit=document.exitFullscreen||document.webkitExitFullscreen;try{const result=exit?.call(document);result?.catch(()=>{})}catch{}}else requestGameFullscreen()});
document.getElementById('skipIntro').addEventListener('click',completeWormIntro);
document.getElementById('pairReadyAction').addEventListener('click',startPairedTurn);

/* ---------------- Input ---------------- */
function nativeKeyboardTarget(e){return e.target.closest?.('input,select,textarea,[contenteditable="true"]')||([' ','Enter'].includes(e.key)&&e.target.closest?.('button,summary,a[href]'))}
addEventListener('keydown',e=>{
  if(orientationBlocked)return;
  if(e.target.closest?.('#audioControls,#homeAudioControls,#angleControls'))return;
  if(nativeKeyboardTarget(e))return;
  if(practice&&(['w','s','enter'].includes(e.key.toLowerCase())||
    (practice.firstStep!=='move'&&['a','d'].includes(e.key.toLowerCase()))))return;
  if(wormIntro&&e.key!=='Escape')return;
  if(document.querySelector('dialog[open]'))return;
  if(e.shiftKey&&['ArrowUp','ArrowDown'].includes(e.key)){e.preventDefault();if(!e.repeat)nudgeAim(e.key==='ArrowUp'?1:-1);return}
  const k=e.key.length===1?e.key.toLowerCase():e.key;keys[k]=true;if([' ','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.key))e.preventDefault();
  if(!started||e.repeat)return;
  if((k==='ArrowLeft'||k==='a')&&moveFirstPractice(-1))return;
  if((k==='ArrowRight'||k==='d')&&moveFirstPractice(1))return;
  if(!paused&&(e.key==='w'||e.key==='W'))jump();
  if(e.key===' ')fireStart();
  if(e.key==='Escape'){
    if(isDirectCpuBattle()&&charging){clearInput();announceCancelledCharge()}
    else if(targetMode)cancelTargetSelection();
    else setPaused(!paused);
  }
  if(e.key==='Enter'&&canEndCurrentTurn()&&(!isDirectCpuBattle()||turnNo>1||turnUsedWeapon)){
    e.preventDefault();requestPlayerEndTurn();
  }
  if(e.key==='c'||e.key==='C')followBattleCamera();if(e.key==='m'||e.key==='M')toggleOverview();if(e.key==='+'||e.key==='=')setCameraZoom(cameraZoom*1.2);if(e.key==='-')setCameraZoom(cameraZoom/1.2);
  if(['1','2','3','4','5','6','7','8','9'].includes(e.key))selectWeapon(['bazooka','grenade','shotgun','banana','sacred','cluster','homing','mortar','airstrike'][+e.key-1])
});
addEventListener('blur',()=>{if(started&&!gameOver)setPaused(true);else clearInput()});
document.addEventListener('visibilitychange',()=>{if(document.hidden&&started&&!gameOver)setPaused(true)});
addEventListener('keyup',e=>{if(e.target.closest?.('#audioControls,#homeAudioControls')||nativeKeyboardTarget(e)){clearInput();return}const k=e.key.length===1?e.key.toLowerCase():e.key;keys[k]=false;if(e.key===' '&&(!isDirectCpuBattle()||!hasHeldFirePointer()))fireEnd()});
document.addEventListener('focusin',e=>{if(e.target.closest?.('input,select,textarea,button,summary,a[href],[contenteditable="true"]'))clearInput()});
// Pointer selection returns Space/Enter to the battlefield; Tab focus keeps native activation.
document.addEventListener('click',e=>{const button=e.target.closest?.('button');if(button&&e.detail>0&&document.activeElement===button)button.blur()});

const cameraPointers=new Map();let dragCamera=null,pinchDistance=0;
canvas.addEventListener('contextmenu',e=>e.preventDefault());
canvas.addEventListener('wheel',e=>{e.preventDefault();const p=viewportPoint(e.clientX,e.clientY);if(!wormIntro&&!orientationBlocked)setCameraZoom(cameraZoom*(e.deltaY<0?1.15:1/1.15),p.x,p.y)},{passive:false});
canvas.addEventListener('pointerdown',e=>{
  if(wormIntro||orientationBlocked)return;
  if(targetMode==='girder')targetPoint=worldFromScreen(e.clientX,e.clientY);
  cameraPointers.set(e.pointerId,{x:e.clientX,y:e.clientY});canvas.setPointerCapture(e.pointerId);
  dragCamera={x:e.clientX,y:e.clientY,startX:e.clientX,startY:e.clientY,moved:false};
  if(cameraPointers.size===2){const [a,b]=[...cameraPointers.values()];pinchDistance=dist(a.x,a.y,b.x,b.y);dragCamera.moved=true}
});
canvas.addEventListener('pointermove',e=>{
  if((targetMode==='homing'||targetMode==='girder')&&!dragCamera?.moved)targetPoint=worldFromScreen(e.clientX,e.clientY);
  if(!cameraPointers.has(e.pointerId))return;cameraPointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
  if(cameraPointers.size===2){const [a,b]=[...cameraPointers.values()],d=dist(a.x,a.y,b.x,b.y),p=viewportPoint((a.x+b.x)/2,(a.y+b.y)/2);if(pinchDistance>0)setCameraZoom(cameraZoom*d/pinchDistance,p.x,p.y);pinchDistance=d;dragCamera.moved=true;return}
  if(!dragCamera)return;
  if(dist(dragCamera.startX,dragCamera.startY,e.clientX,e.clientY)>6)dragCamera.moved=true;
  if(dragCamera.moved)panCamera(dragCamera.x-e.clientX,dragCamera.y-e.clientY);
  dragCamera.x=e.clientX;dragCamera.y=e.clientY
});
function endCameraPointer(e,cancelled=false){
  const drag=dragCamera;cameraPointers.delete(e.pointerId);if(canvas.hasPointerCapture(e.pointerId))canvas.releasePointerCapture(e.pointerId);
  if(!cancelled&&drag&&!drag.moved&&targetMode&&!isCPU()){const p=worldFromScreen(e.clientX,e.clientY);useTarget(p.x,p.y)}
  if(cameraPointers.size===0){dragCamera=null;pinchDistance=0}else if(cameraPointers.size===1){const point=[...cameraPointers.values()][0];dragCamera={x:point.x,y:point.y,startX:point.x,startY:point.y,moved:true};pinchDistance=0}else if(dragCamera){dragCamera.moved=true}
}
canvas.addEventListener('pointerup',e=>endCameraPointer(e));canvas.addEventListener('pointercancel',e=>endCameraPointer(e,true));
mini.addEventListener('pointerdown',e=>{const r=mini.getBoundingClientRect();focusOn((e.clientX-r.left)/r.width*WW,(e.clientY-r.top)/r.height*WH,true);camera.manualUntil=Infinity});
document.getElementById('zoomIn').addEventListener('click',()=>setCameraZoom(cameraZoom*1.2));
document.getElementById('zoomOut').addEventListener('click',()=>setCameraZoom(cameraZoom/1.2));
document.getElementById('overviewBtn').addEventListener('click',toggleOverview);
function bindChargeButton(button,activate){
  let heldTouch=null,handledTouch=null;
  button.addEventListener('pointerdown',e=>{
    handledTouch=null;
    if(!isDirectCpuBattle()||!charging)return;
    e.preventDefault();
    if(e.pointerType==='touch')heldTouch=e.pointerId;
  });
  button.addEventListener('pointerup',e=>{
    if(heldTouch!==e.pointerId)return;
    heldTouch=null;
    if(!button.contains(document.elementFromPoint(e.clientX,e.clientY)))return;
    // A second touch may not generate a click while the shot is held.
    handledTouch=e.pointerId;
    activate();
  });
  button.addEventListener('pointercancel',e=>{if(heldTouch===e.pointerId)heldTouch=null});
  button.addEventListener('click',e=>{
    if(e.detail>0&&handledTouch!==null&&(e.pointerId===handledTouch||e.pointerId===undefined))return;
    activate();
  });
}
bindChargeButton(document.getElementById('followBtn'),followBattleCamera);
document.getElementById('endTurnBtn').addEventListener('click',requestPlayerEndTurn);
document.getElementById('targetCancel').addEventListener('click',cancelTargetSelection);
document.getElementById('targetConfirm').addEventListener('click',confirmAirstrike);

document.querySelectorAll('.weapon').forEach(b=>b.addEventListener('click',()=>{playSFX('click');selectWeapon(b.dataset.w)}));
document.getElementById('pauseBtn').addEventListener('click',()=>setPaused(!paused));
document.getElementById('musicBtn').addEventListener('click',()=>setMusic(!musicEnabled));
document.getElementById('sfxBtn').addEventListener('click',()=>setSfx(!sfxEnabled));
document.getElementById('start').addEventListener('click',()=>{requestGameFullscreen();startGame({selectedMode:'cpu'})});
document.getElementById('twoPlayerStart').addEventListener('click',()=>{requestGameFullscreen();startGame({selectedMode:'pvp'})});
document.getElementById('practiceStart').addEventListener('click',()=>{requestGameFullscreen();startGame({training:true})});
document.getElementById('practiceRetry').addEventListener('click',()=>retryPractice(false));
document.getElementById('practiceCompare').addEventListener('click',()=>retryPractice(true));
document.getElementById('practicePrevious').addEventListener('click',togglePreviousPractice);
document.getElementById('practiceHome').addEventListener('click',returnToStart);
document.getElementById('rematch').addEventListener('click',()=>{
  const battleSetup=beginnerBattle&&firstBattleShot
    ?{angle:firstBattleShot.angle,power:firstBattleShot.power}:firstBattleSetup;
  if(beginnerBattle){startFirstBattle(firstBattleComparison,battleSetup);return}
  requestGameFullscreen();
  startGame({pairPractice:pairedLessonBattle,pairTurns:pairTurnLimit,selectedMode:mode});
});
document.getElementById('resultHome').addEventListener('click',returnToStart);
document.getElementById('quitBtn').addEventListener('click',()=>{
  if(!started)return;
  document.getElementById('quitDetails').textContent=sessionSaveText(true);
  openGameDialog(document.getElementById('quitDialog'));
});
document.getElementById('quitCancel').addEventListener('click',()=>document.getElementById('quitDialog').close());
document.getElementById('quitDialog').addEventListener('close',()=>closeGameDialog());
document.getElementById('quitConfirm').addEventListener('click',()=>{returnToStart();document.getElementById('quitDialog').close()});
document.getElementById('battleOptions').addEventListener('click',e=>{if(document.documentElement.dataset.mobile==='true'&&e.target.closest('#helpAccess button,#cameraControls button'))document.getElementById('battleOptions').open=false});
bindChargeButton(document.getElementById('aimMinus'),()=>nudgeAim(-1));
bindChargeButton(document.getElementById('aimPlus'),()=>nudgeAim(1));
document.getElementById('flipAim').addEventListener('click',()=>{
  if(!isDirectCpuBattle()||!canShowAimGuide()||charging)return;
  facing=-facing;
  updateHUD();
  canvas.focus({preventScroll:true});
});
const aimPreset=document.getElementById('aimPreset');
let aimPresetPointer=null;
function aimPresetNeedsConfirm(){return document.activeElement===aimPreset&&aimPresetPointer===null}
aimPreset.addEventListener('pointerdown',e=>{aimPresetPointer=e.pointerType});
aimPreset.addEventListener('keydown',e=>{
  aimPresetPointer=null;
  if(isDirectCpuBattle()&&e.key==='Enter'&&canShowAimGuide()){
    e.preventDefault();
    canvas.focus({preventScroll:true});
    updateHUD();
  }
});
aimPreset.addEventListener('blur',()=>{aimPresetPointer=null});
aimPreset.addEventListener('change',()=>{
  const returnFocus=aimPresetPointer==='mouse';
  if(aimPreset.value!=='custom'&&setAimElevation(Number(aimPreset.value))&&returnFocus)canvas.focus({preventScroll:true});
});
bindChargeButton(hud.preview,togglePreviewFit);
document.getElementById('aimDetailsBtn').addEventListener('click',e=>{
  if(!isDirectCpuBattle()||!canShowAimGuide()||charging)return;
  directAimDetailed=!directAimDetailed;
  updateHUD();
  if(e.detail===0&&document.activeElement===e.currentTarget){
    const control=directAimDetailed?aimPreset:simpleAngleButtons.find(button=>button.getAttribute('aria-pressed')==='true')||simpleAngleButtons[0];
    control.focus({preventScroll:true});
    updateHUD();
  }
});
document.getElementById('returnToAim').addEventListener('click',()=>{
  followWorm();
  canvas.focus({preventScroll:true});
});
const lastDirectShotDialog=document.getElementById('lastDirectShotDialog');
const lastDirectShotReuse=document.getElementById('lastDirectShotReuse');
hud.lastDirectShotBtn.addEventListener('click',()=>{
  if(hud.lastDirectShotBtn.disabled||!lastDirectShot)return;
  const shot=lastDirectShot,hasAngle=Number.isFinite(shot.angle);
  const angle=document.getElementById('lastDirectShotAngle'),advice=document.getElementById('lastDirectShotAdvice');
  document.getElementById('lastDirectShotTitle').textContent=directHistoryTitle(shot);
  document.getElementById('lastDirectShotContext').textContent='내 '+Math.ceil(shot.turn/2)+'번째 차례 · '+weaponNames[shot.weapon];
  document.getElementById('lastDirectShotResult').textContent=shot.firstShot
    ?'첫 발 · '+shot.firstShot.result+'\n두 번째 발 · '+shot.result:shot.result;
  advice.textContent=directShotNextTip(shot);
  advice.hidden=!advice.textContent;
  angle.hidden=!hasAngle;
  angle.textContent=hasAngle?'이번 차례 · '+current().name+' · 현재 각도 '+Math.round(-aim)+'°':'';
  lastDirectShotReuse.hidden=!hasAngle||!canShowAimGuide();
  if(!lastDirectShotReuse.hidden){
    const label=shot.firstShot?'두 번째 발 각도 ':'지난 각도 ';
    lastDirectShotReuse.textContent=label+shot.angle+'°로 맞추기';
  }
  lastDirectShotDialog.returnValue='';
  openGameDialog(lastDirectShotDialog);
});
document.getElementById('lastDirectShotClose').addEventListener('click',()=>lastDirectShotDialog.close());
lastDirectShotReuse.addEventListener('click',()=>lastDirectShotDialog.close('reuse'));
lastDirectShotDialog.addEventListener('close',()=>{
  closeGameDialog();
  if(lastDirectShotDialog.returnValue==='reuse'&&setAimElevation(lastDirectShot?.angle)){
    announceDirectTurn('지난 각도로 맞췄어요. 새 자리의 점선을 봐요.');
    updateHUD();
  }
  if(canAimCurrent())canvas.focus({preventScroll:true});
});
const heldControls=new Map();
function hasHeldFirePointer(){return [...heldControls.values()].includes('fire')}
function announceCancelledCharge(){
  announceDirectTurn('발사를 취소했어요. 다시 쏠 수 있어요.');
  updateHUD();
}
function controlKey(action){return{left:'a',right:'d',aimup:'ArrowUp',aimdown:'ArrowDown',rise:'w',descend:'s',ropein:'w',ropeout:'s'}[action]}
function syncHeldKeys(){for(const k of ['a','d','ArrowUp','ArrowDown','w','s'])keys[k]=[...heldControls.values()].some(a=>controlKey(a)===k)}
document.querySelectorAll('.ctrl').forEach(btn=>{
  const action=btn.dataset.act;btn.addEventListener('contextmenu',e=>e.preventDefault());
  const step=action==='left'?-1:action==='right'?1:0;
  btn.addEventListener('pointerdown',e=>{
    e.preventDefault();
    if(heldControls.has(e.pointerId)||btn.disabled||!canPlayerAct()||(action==='fire'&&charging&&isDirectCpuBattle()))return;
    if(step&&moveFirstPractice(step))return;
    btn.setPointerCapture(e.pointerId);heldControls.set(e.pointerId,action);syncHeldKeys();
    if(action==='jump')jump();
    if(action==='fire')fireStart();
  });
  if(step)btn.addEventListener('click',e=>{if(e.detail===0)moveFirstPractice(step)});
  function release(e,cancelled){
    if(!heldControls.delete(e.pointerId))return;
    syncHeldKeys();
    if(action!=='fire'||!charging)return;
    const {left,right,top,bottom}=btn.getBoundingClientRect();
    const outside=isDirectCpuBattle()&&(e.clientX<left||e.clientX>=right||e.clientY<top||e.clientY>=bottom);
    if(!cancelled&&!outside){fireEnd();return}
    charging=false;
    ui.powerBox.classList.remove('show');
    if(cancelled)updateHUD();
    else announceCancelledCharge();
  }
  btn.addEventListener('pointerup',e=>release(e,false));btn.addEventListener('pointercancel',e=>release(e,true));btn.addEventListener('lostpointercapture',e=>release(e,true));
});
const fireButton=document.querySelector('[data-act="fire"]');
for(const type of ['keydown','keyup']){
  fireButton.addEventListener(type,e=>{
    if(e.key!==' '&&e.key!=='Enter')return;
    e.preventDefault();e.stopPropagation();
    if(isDirectCpuBattle()&&hasHeldFirePointer())return;
    if(type==='keyup')fireEnd();
    else if(!e.repeat)fireStart();
  });
}
fireButton.addEventListener('blur',clearInput);

for(const [id,kind] of [['musicVolume','music'],['sfxVolume','sfx'],['homeMusicVolume','music'],['homeSfxVolume','sfx']])document.getElementById(id).addEventListener('input',e=>setAudioVolume(kind,e.target.value));
document.getElementById('audioControls').addEventListener('focusin',clearInput);
document.getElementById('volumeControls').addEventListener('keydown',e=>{if(e.key==='Escape'){e.currentTarget.open=false;e.currentTarget.querySelector('summary').focus();e.stopPropagation()}});

document.getElementById('homeAudioControls').addEventListener('focusin',clearInput);
