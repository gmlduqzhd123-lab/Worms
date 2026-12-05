'use strict';

function battlePhase(){
  if(gameOver)return {id:'over',text:'전투 종료',timer:'—'};
  if(!started)return {id:'ready',text:'전투 준비',timer:String(turnSec)};
  if(paused)return {id:'paused',text:'일시정지',timer:'Ⅱ'};
  if(pairNeedsReady)return {id:'pairReady',text:(activeTeam+1)+'P 준비 대기',timer:String(turnSec)};
  if(firstBattleNeedsReady)return {id:'firstReady',text:'준비하고 시작해요',timer:String(turnSec)};
  if(firstBattleTimeUp)return {id:'firstTimeUp',text:'시간이 끝났어요',timer:'0'};
  if(firstBattleReleaseUntil)return {id:'charge',text:'시간 끝 · 발사를 떼어요',timer:'0'};
  if(practice)return {id:'practice',text:practice.complete?'탄도 비교':practice.prediction?'발사 진행 중':'시간 제한 없음',timer:'∞'};
  if(wormIntro)return {id:'intro',text:wormIntro.overview?'양 팀 전체 위치':'전장 둘러보기 · '+(wormIntro.index+1)+' / '+wormIntro.worms.length,timer:(2-wormIntro.elapsed).toFixed(1)};
  if(turnEnding)return {id:'handoff',text:'다음 팀으로 교대',timer:'↔'};
  if(deploymentRetreatActive())return {id:'retreat',text:'설치한 폭탄에서 벗어나세요',timer:((deploymentRetreatUntil-gameNow)/1000).toFixed(1)};
  if(attackCommitted||turnLocked){const flying=projectiles.length||walkers.length||pendingEmissions;return {id:'resolve',text:flying?'공격 진행 중':healthAnimating()?'체력 감소 표시 중':deathPending()?'사망 연출 중':'충돌 화면 확인',timer:'…'}};
  if(retreatUntil>gameNow){
    if(isDirectCpuBattle()&&!isCPU()){
      return {id:'retreat',text:'잠깐 이동할 수 있어요',timer:((retreatUntil-gameNow)/1000).toFixed(1)+'초'};
    }
    const text=beginnerBattle?(isCPU()?'결과를 기다려요':'곧 컴퓨터 차례예요'):'안전한 곳으로 후퇴';
    return {id:'retreat',text,timer:((retreatUntil-gameNow)/1000).toFixed(1)};
  }
  if(charging)return {id:'charge',text:'발사력 '+Math.round(shotPower()*100)+'%',timer:String(Math.max(0,Math.ceil(turnLeft)))};
  return {id:'aim',text:isCPU()?(cpuStatus||'조준하는 중'):'이동 · 무기 선택 · 조준',timer:String(Math.max(0,Math.ceil(turnLeft)))};
}
const weaponGroups=[
  {name:'힘을 모아 발사',items:{bazooka:'발사를 누르고 있다가 떼세요. 포탄은 바람을 타요.',grenade:'발사를 누르고 있다가 떼세요. 땅에 튕긴 뒤 터져요.',shotgun:'첫 발은 힘을 모아 쏘고, 두 번째 발은 한 번 더 눌러요.',banana:'힘을 모아 쏘세요. 터질 때 파편이 흩어져요.',sacred:'힘을 모아 쏘세요. 넓은 곳에 피해를 줘요.',cluster:'힘을 모아 쏘세요. 작은 캡슐 여러 개로 나뉘어요.',mortar:'힘을 모아 쏘세요. 높이 날아가 파편을 떨어뜨려요.'}},
  {name:'전장에서 목표 고르기',items:{homing:'목표 고르기를 누른 뒤 포탄이 따라갈 곳을 고르세요.',airstrike:'목표 고르기를 누른 뒤 여러 포탄을 떨어뜨릴 곳을 고르세요.',teleport:'목표 고르기를 누른 뒤 봇이 이동할 땅을 고르세요.',girder:'목표 고르기를 누른 뒤 발판을 놓을 곳을 고르세요.'}},
  {name:'상대 가까이에서 사용',items:{bat:'상대에게 다가가 사용을 누르면 옆으로 밀어내요.',punch:'상대에게 다가가 사용을 누르면 위로 띄워요.'}},
  {name:'설치하고 물러나기',items:{dynamite:'설치를 누르고 물러나요. 3초 뒤에 터져요.',mine:'설치를 누르고 물러나요. 봇이 가까이 가면 터져요.'}},
  {name:'누르면 바로 작동',items:{sheep:'사용을 누르면 수레가 땅을 따라 달려가요.',drill:'사용을 누르면 지금 있는 곳 아래를 파고들어요.'}},
  {name:'이동하기',items:{rope:'땅을 향해 조준한 뒤 줄 걸기. 좌우로 움직이고 줄 길이도 바꿔요.',jetpack:'비행하기를 누른 뒤 좌우와 상승·하강으로 움직여요.'}}
];
const weaponUses=Object.assign({},...weaponGroups.map(group=>group.items));
const targetWeapons=['homing','airstrike','teleport','girder'];
const weaponDockButtons=[...document.querySelectorAll('#weaponDock .weapon')];
const weaponDialog=document.getElementById('weaponDialog');
const weaponPicker=document.getElementById('weaponPickerBtn');
let pendingWeapon=null;
const ammoLabel=id=>limited.includes(id)?'남은 수량 '+teams[activeTeam].ammo[id]:'무제한';

function openWeaponPicker(){
  if(!canSelectWeapon())return;
  const container=document.getElementById('weaponGroups');
  container.replaceChildren();
  for(const group of weaponGroups){
    const section=document.createElement('section'),heading=document.createElement('h3'),grid=document.createElement('div');
    heading.textContent=group.name;
    grid.className='weaponGroupGrid';
    for(const [id,use] of Object.entries(group.items)){
      const button=document.createElement('button'),name=document.createElement('strong'),description=document.createElement('span');
      button.type='button';
      button.className='weaponOption';
      button.dataset.weaponOption=id;
      button.disabled=!canUseWeapon(id);
      button.setAttribute('aria-pressed',String(id===selected));
      name.textContent=weaponNames[id]+' · '+ammoLabel(id);
      description.textContent=use;
      button.append(name,description);
      button.addEventListener('click',()=>{pendingWeapon=id;weaponDialog.close()});
      grid.append(button);
    }
    section.append(heading,grid);
    container.append(section);
  }
  pendingWeapon=null;
  openGameDialog(weaponDialog);
}
weaponPicker.addEventListener('click',openWeaponPicker);
document.getElementById('weaponDialogClose').addEventListener('click',()=>weaponDialog.close());
weaponDialog.addEventListener('close',()=>{
  closeGameDialog();
  if(pendingWeapon){playSFX('click');selectWeapon(pendingWeapon);canvas.focus({preventScroll:true})}
  pendingWeapon=null;
});

const hud={
  root:document.getElementById('ui'),top:document.getElementById('top'),
  battle:document.getElementById('battleHud'),
  session:document.getElementById('sessionControls'),preview:document.getElementById('previewFitBtn'),
  targetPrompt:document.getElementById('targetPrompt'),targetConfirm:document.getElementById('targetConfirm'),
  preset:document.getElementById('aimPreset'),custom:document.getElementById('aimCurrent'),
  angle:document.getElementById('aimReadout'),fireText:document.getElementById('fireButtonText'),
  fireButton:document.querySelector('[data-act="fire"]'),returnToAim:document.getElementById('returnToAim'),
  overviewBtn:document.getElementById('overviewBtn'),followBtn:document.getElementById('followBtn'),
  lastDirectShotBtn:document.getElementById('lastDirectShotBtn'),
  aimDetails:document.getElementById('aimDetailsBtn'),fineAngles:document.getElementById('fineAngles'),
  flipAim:document.getElementById('flipAim'),
  lowAngle:document.querySelector('#aimPreset [value="30"]'),highAngle:document.querySelector('#aimPreset [value="60"]'),
  exitMark:document.getElementById('directExitMark'),
  coach:document.getElementById('fireCoach'),endTurn:document.getElementById('endTurnBtn'),
  aimButtons:document.querySelectorAll('#aimMinus,#aimPlus,#aimPreset,#previewFitBtn'),
  controls:document.querySelectorAll('.ctrl'),weaponName:document.getElementById('weaponQuickName'),
  weaponUse:document.getElementById('weaponQuickUse'),practiceStep:document.getElementById('practiceStep'),
  previousRow:document.getElementById('practicePreviousRow'),previousInfo:document.getElementById('practicePreviousInfo'),
  previousToggle:document.getElementById('practicePrevious'),
  practiceCompare:document.getElementById('practiceCompare')
};
let weaponHUDState='';
function setHUDText(node,text){if(node.textContent!==text)node.textContent=text}
function setHUDAttribute(node,key,value){if(node.getAttribute(key)!==value)node.setAttribute(key,value)}
function setHUDFlag(node,key,on){if(node[key]!==on)node[key]=on}

function turnCue(phase){
  if(practice&&phase.id==='practice')return practice.complete?'두 발을 비교해요':practice.prediction?'포탄이 날아가는 중':'시간 제한 없이 연습';
  if(phase.id==='charge')return firstBattleReleaseUntil?phase.text:'힘이 차고 있어요';
  if(phase.id==='aim'&&isDirectCpuBattle()&&!isCPU()&&current())return (turnNo>1?'다시 내 차례':'내 차례')+' · '+current().name;
  if(phase.id==='aim')return mode==='cpu'&&!isCPU()&&turnNo>1?'다시 내 차례':playerTurnLabel();
  if(phase.id==='resolve'&&phase.text==='충돌 화면 확인'&&directShot?.landing?.event==='bounds')return '포탄이 전장 밖으로 나갔어요';
  if(phase.id==='handoff')return beginnerBattle?(isCPU()?'곧 결과를 볼 수 있어요':'컴퓨터 차례로 넘어가요'):'다음 차례로 넘어가요';
  if(phase.id==='resolve'&&beginnerBattle&&isCPU()&&phase.text!=='공격 진행 중')return '컴퓨터 발사 끝 · 결과 대기';
  if(phase.id==='resolve'&&directShot?.type==='tool')return weaponNames[directShot.weapon]+
    (phase.text==='공격 진행 중'?' 작동 중':' 결과 확인');
  if(phase.id==='resolve')return phase.text==='공격 진행 중'
    ?(isCPU()?'컴퓨터 포탄이 날아가는 중':mode==='pvp'?(activeTeam+1)+'번 학생의 공격 중':'내 포탄이 날아가는 중')
    :phase.text==='충돌 화면 확인'?'포탄이 떨어진 곳을 보는 중':phase.text;
  return phase.text;
}
function windText(){
  const speed=Math.abs(wind*100);
  if(speed<.05)return '바람 없음';
  return '바람 '+(wind<0?'왼쪽':'오른쪽')+'으로 '+(speed<2?'약하게':speed<4?'보통':'강하게');
}
function sessionSaveText(detail=false){
  if(practice?.firstPlay){
    if(practice.archiveConflict)return detail?'다른 창에서 최근 기록이 바뀌었어요. 결과 그림을 저장해 주세요.':'이번 비교는 그림으로 저장';
    if(practice.saveConflict)return detail?'이 브라우저에서 다른 연습이 저장됐어요. 이번 첫 발은 이 화면에서 이어갈 수 있어요.':'이번 첫 발은 이 화면에서 이어하기';
    const draft=soloPlay.draft?.id===practice.soloId;
    const completed=soloPlay.completed.some(record=>record.id===practice.soloId);
    if((draft||completed)&&!soloPlayStored)return detail?'이번 창에서 이어 볼 수 있어요.':'이번 창에서 이어하기';
    if(completed)return detail?'저장한 두 발의 결과는 시작 화면에서 다시 볼 수 있어요.':'저장됨 · 두 발 다시 보기';
    if(draft)return detail?'시작 화면에서 저장한 첫 발을 이어 60°로 쏠 수 있어요.':'30° 저장됨 · 60° 이어하기';
    return detail?'첫 발이 끝나면 이번 연습을 이어 볼 수 있어요.':'이번 연습은 첫 발부터 저장해요';
  }
  if(practice?.lesson)return lessonStored&&recentLesson?.shots?.length
    ?(detail?'시작 화면으로 돌아가요. 각도 알아보기에서 완료한 발사 다음부터 이어할 수 있어요.':'완료한 발사 다음부터 이어하기')
    :(detail?'시작 화면으로 돌아가요. 완료하고 저장된 발사는 아직 없어요.':'아직 저장된 발사가 없어요');
  if(pairedLessonBattle)return pairStored&&recentPair?.id===matchId
    ?(detail?'마지막으로 저장된 준비 화면부터 각도 알아보기에서 이어할 수 있어요.':'준비 화면부터 이어하기')
    :(detail?'시작 화면으로 돌아가요. 이 활동의 준비 화면이 저장되지 않았어요.':'저장된 준비 화면이 없어요');
  if((practice?.duelPractice||beginnerBattle)&&!gameOver){
    if(shortBattleStored&&savedShortBattle?.id===firstBattleSessionId){
      const phase=shortBattlePhaseName(savedShortBattle.phase);
      return detail?'시작 화면에서 '+phase+' 단계로 돌아갈 수 있어요.':'저장됨 · '+phase;
    }
    return detail?'현재 진행은 이 화면에서 이어갈 수 있어요.':'이번 화면에서 이어하기';
  }
  if(practice)return detail?'시작 화면으로 돌아가요. 이 연습은 끝나고, 결과 그림은 내려받을 수 있어요.':'연습 진행은 저장하지 않아요';
  return detail?'이 대전을 끝내고 시작 화면으로 돌아가요. 이 대전은 이어할 수 없어요. 설정과 완료한 대전 기록은 남아요.':'이 대전은 이어할 수 없어요';
}
function syncBattleControls(aimGuide,canChoose){
  const move=canMoveCurrent(),fire=canFireCurrent();
  const viewing=isDirectOverview();
  setHUDFlag(hud.overviewBtn,'hidden',viewing);
  setHUDFlag(hud.followBtn,'hidden',viewing);
  setHUDText(hud.followBtn,combatCameraLabel()||'내 봇으로 돌아가기');
  setHUDFlag(hud.returnToAim,'hidden',!viewing);
  setHUDFlag(hud.fireButton,'hidden',viewing);
  for(const control of hud.controls){
    const action=control.dataset.act;
    const enabled=action==='fire'?fire:action==='jump'?canJumpCurrent():
      action==='aimup'||action==='aimdown'?aimGuide&&!usesSimpleAngles()&&!practice?.lesson:
      action==='rise'||action==='descend'?move&&jetpack:
      action==='ropein'||action==='ropeout'?move&&!!rope:move;
    setHUDFlag(control,'disabled',!enabled);
  }
  for(const button of hud.aimButtons){
    const nativePickerDuringCharge=button===hud.preset&&isDirectCpuBattle()&&charging;
    setHUDFlag(button,'disabled',!aimGuide||nativePickerDuringCharge||(!!practice?.lesson&&button!==hud.preview));
  }
  setHUDFlag(hud.flipAim,'hidden',!aimGuide||!isDirectCpuBattle()||charging);
  setHUDFlag(hud.flipAim,'disabled',!aimGuide||charging);
  hud.flipAim.classList.toggle('directionCue',directDirectionPromptActive());
  setHUDFlag(hud.endTurn,'disabled',!canEndCurrentTurn());
  setHUDFlag(weaponPicker,'disabled',!canChoose&&!weaponDialog.open);
  const forecast=getAirstrikeForecast();
  setHUDFlag(hud.targetConfirm,'hidden',!forecast);
  setHUDFlag(hud.targetConfirm,'disabled',!forecast||!canAimCurrent());
  setHUDAttribute(ui.targetTip,'data-mode',targetMode||'');
  setHUDAttribute(ui.targetTip,'data-risk',String(!!forecast?.ally));
  if(forecast)setHUDText(hud.targetPrompt,forecast.ally?'아군이 맞을 수 있어요.':'예상 낙하 범위를 확인해요.');
}

function updateWeaponHUD(canChoose){
  const snapshot=[activeTeam,selected,canChoose,jetpack,!!rope,shotgunRemain,...limited.map(id=>teams[activeTeam].ammo[id])].join('|');
  if(snapshot===weaponHUDState)return;
  weaponHUDState=snapshot;
  setHUDText(hud.weaponName,weaponNames[selected]+' · '+ammoLabel(selected));
  setHUDText(hud.weaponUse,shotgunRemain===1?'한 발 남았어요. 두 번째 발을 누르세요.':
    rope?'좌우로 흔들거나 줄 길이를 바꿔요. 줄 놓기로 내려와요.':
    jetpack?'좌우·상승·하강으로 움직여요. 착지할 때 비행 끝내기를 눌러요.':weaponUses[selected]);
  for(const button of weaponDockButtons){
    const id=button.dataset.w,active=id===selected;
    button.classList.toggle('active',active);
    setHUDAttribute(button,'aria-pressed',String(active));
    const label=weaponNames[id]+' · '+ammoLabel(id)+' · '+weaponUses[id];
    setHUDAttribute(button,'title',label);
    setHUDAttribute(button,'aria-label',label);
    setHUDFlag(button,'disabled',!canChoose||!canUseWeapon(id));
    if(limited.includes(id))setHUDText(button.querySelector('.ammo'),String(teams[activeTeam].ammo[id]));
  }
}

function fireActionLabel(){
  if(soloPowerIsFixed())return '60° 발사';
  if(targetWeapons.includes(selected))return targetMode?'목표 선택 중':'목표 고르기';
  if(selected==='rope')return rope?'줄 놓기':'줄 걸기';
  if(selected==='jetpack')return jetpack?'비행 끝내기':'비행하기';
  if(['mine','dynamite'].includes(selected))return '설치';
  if(['bat','punch','sheep','drill'].includes(selected))return '사용';
  if(shotgunRemain===1)return '두 번째 발';
  return '발사';
}

function updateHUD(){
  const menuOpen=!started||gameOver;
  setHUDFlag(hud.battle,'inert',menuOpen);
  setHUDFlag(canvas,'inert',menuOpen);
  const max=Math.max(1,teams[0].worms.length*100);
  for(const [i,fill,meta] of [[0,ui.fillA,ui.metaA],[1,ui.fillB,ui.metaB]]){
    const bots=living(i),hp=bots.reduce((sum,bot)=>sum+bot.hp,0),percent=Math.round(100000*hp/max)/1000;
    if(parseFloat(fill.style.width)!==percent)fill.style.width=percent+'%';
    setHUDText(meta,'체력 '+hp+' · 봇 '+bots.length+'대');
  }
  const phase=battlePhase();
  const direct=isDirectCpuBattle();
  const computerResult=direct&&isCPU()&&phase.id==='resolve'&&phase.text!=='공격 진행 중';
  const returnAfterResult=computerResult&&living(0).length>0&&living(1).length>0;
  const soloFlightView=!!(previewFit&&practice?.firstPlay&&practice.previous&&!practice.prediction&&canShowAimGuide());
  hud.root.classList.toggle('soloFlightView',soloFlightView);
  setHUDText(ui.turnLabel,soloFlightView?'보라 30° 지난 길 · 노랑 60° 예상 길':computerResult?'컴퓨터 발사 결과':turnCue(phase));
  const timer=/^\d+$/.test(phase.timer)?phase.timer+'초':phase.timer;
  setHUDText(ui.timer,timer);
  setHUDAttribute(ui.timer,'data-phase',phase.id);
  setHUDAttribute(ui.timer,'aria-label',phase.text+' · '+timer);
  setHUDText(ui.wind,windText()+(beginnerBattle?' · '+turnNo+'/'+FIRST_BATTLE_TURNS+'차례':pairedLessonBattle?' · '+turnNo+'/'+pairTurnLimit+'차례':''));

  const aimPhase=phase.id==='aim'||phase.id==='charge';
  const actor=practice?'연습봇':mode==='cpu'?(isCPU()?'컴퓨터 봇':'내 봇'):teams[activeTeam].name;
  const retreat=phase.id==='retreat';
  const directRetreat=retreat&&isDirectCpuBattle()&&!isCPU()&&!deploymentRetreatActive();
  setHUDText(ui.subhud,computerResult?(returnAfterResult?'곧 내 차례':phase.text):directRetreat?(canEndCurrentTurn()?'이동하거나 차례 넘기기':'컴퓨터 차례까지'):
    (aimPhase&&isCPU()?(cpuStatus||'조준하는 중'):(actor+' · '+weaponNames[selected]))+
    (retreat?' · '+phase.text:sudden?' · 물이 올라와요':''));
  setHUDAttribute(hud.top,'data-team',String(activeTeam));
  setHUDFlag(hud.session,'hidden',!started);
  setHUDText(document.getElementById('sessionSaveNote'),sessionSaveText());
  setHUDFlag(document.getElementById('fieldViews'),'hidden',!started||gameOver||!!wormIntro||firstBattleNeedsReady||firstBattleTimeUp||pairNeedsReady||
    !!practice?.complete||practice?.firstStep==='move'||practice?.firstStep==='angle');
  const readyPanel=document.getElementById('pairReadyPanel');
  setHUDFlag(readyPanel,'hidden',!pairNeedsReady||paused||gameOver);
  if(hud.root.classList.contains('waitingForPair')!==pairNeedsReady)hud.root.classList.toggle('waitingForPair',pairNeedsReady);
  if(pairNeedsReady){
    setHUDText(document.getElementById('pairReadyTitle'),(activeTeam+1)+'P 차례 · '+turnNo+'/'+pairTurnLimit+'턴');
    setHUDText(document.getElementById('pairReadyAction'),(activeTeam+1)+'P 준비');
    for(const button of readyAngles)setHUDAttribute(button,'aria-pressed',String(Number(button.dataset.pairAngle)===pairPlannedAngle));
    for(const button of readyPredictions)setHUDAttribute(button,'aria-pressed',String(button.dataset.pairPrediction===pairPrediction));
    setHUDFlag(document.getElementById('pairReadyStudy'),'hidden',!recentLesson?.shots[1]);
    const startAngle=pairPlannedAngle===null?'기본 45°':pairPlannedAngle+'°';
    setHUDText(document.getElementById('pairReadyStatus'),startAngle+'로 시작해요. 마지막에 남은 체력으로 결과를 정해요.');
    const saved=pairStored&&recentPair?.id===matchId&&recentPair.turn===turnNo;
    setHUDText(document.getElementById('pairReadySave'),saved
      ?'이 차례 저장됨 · 새로 열면 이 준비 화면부터 이어져요.'
      :'이 차례는 이 브라우저에 저장되지 않았어요.');
  }
  const saveProgress=document.getElementById('pairSaveProgress');
  const savingNext=pairedLessonBattle&&!pairNeedsReady&&!gameOver&&!paused&&['resolve','retreat','handoff'].includes(phase.id);
  setHUDFlag(saveProgress,'hidden',!savingNext);
  if(savingNext)setHUDText(saveProgress,turnNo<pairTurnLimit
    ?'다음 준비 화면에서 저장돼요.'
    :'이번 차례가 끝나면 결과 화면이 열려요.');
  const remindShot=pairedLessonBattle&&!pairTurnFired&&!turnEnding&&aimPhase&&turnLeft<=10&&turnLeft>0;
  setHUDFlag(document.getElementById('pairShotReminder'),'hidden',!remindShot);
  const aimGuide=canShowAimGuide(),canChoose=canSelectWeapon();
  const hasLastShot=direct&&!!lastDirectShot&&!isCPU()&&!overview;
  setHUDFlag(hud.lastDirectShotBtn,'hidden',!hasLastShot);
  setHUDFlag(hud.lastDirectShotBtn,'disabled',!hasLastShot||!canAimCurrent()||charging||overview||!!targetMode);
  if(hasLastShot)setHUDText(hud.lastDirectShotBtn,directHistoryTitle(lastDirectShot)+' 보기');
  if(hud.root.classList.contains('aiming')!==aimGuide)hud.root.classList.toggle('aiming',aimGuide);
  const playerTurn=!practice&&canPlayerAct();
  if(hud.root.classList.contains('playerTurn')!==playerTurn)hud.root.classList.toggle('playerTurn',playerTurn);
  if(hud.root.classList.contains('openingView')!==initialBattleView)hud.root.classList.toggle('openingView',initialBattleView);
  setHUDAttribute(hud.preview,'aria-pressed',String(previewFit));
  setHUDText(hud.preview,isDirectCpuBattle()&&previewFit?'내 봇 화면으로 돌아가기':'날아갈 길 보기');
  setHUDAttribute(hud.overviewBtn,'aria-pressed',String(overview));
  const angle=Math.round(-aim),preset=[0,30,45,60,90].includes(angle)?String(angle):'custom';
  const directAim=direct&&aimGuide;
  if(hud.root.classList.contains('directBattle')!==direct)hud.root.classList.toggle('directBattle',direct);
  setHUDText(hud.lowAngle,direct?'낮게 30°':'30°');
  setHUDText(hud.highAngle,direct?'높게 60°':'60°');
  setHUDText(hud.custom,angle+'°');
  if(hud.preset.value!==preset)hud.preset.value=preset;
  const percent=Math.round(shotPower()*100),width=percent+'%',usesPower=!['rope','homing'].includes(selected);
  const hideAngle=readingLessonAngle()&&!practice.angleRevealed;
  if(hud.root.classList.contains('readingAngle')!==hideAngle)hud.root.classList.toggle('readingAngle',hideAngle);
  const guideBattlePower=beginnerBattle&&aimPhase&&canFireCurrent();
  const lastPower=guideBattlePower?firstBattleSetup?.power:null;
  const guideTargetPower=guideBattlePower||!!(practice?.duelPractice&&canFireCurrent());
  const secondShot=selected==='shotgun'&&shotgunRemain===1;
  const powerLabel=directAim?(secondShot?'고정 힘':charging?'현재 힘':'미리보기 힘'):'힘';
  let powerReadout=usesPower?' · '+powerLabel+' '+(secondShot?100:percent)+'%':'';
  if(guideTargetPower){
    powerReadout=' · 내 목표 '+firstBattlePreviewPower+'% · 현재 힘 '+percent+'%';
    if(Number.isFinite(lastPower)&&lastPower!==firstBattlePreviewPower){
      powerReadout+=(firstBattleSetup.fromPractice?' · 연습 ':' · 지난 발사 ')+lastPower+'%';
    }
  }
  const currentAngle=(directAim&&angle===DEFAULT_AIM_ELEVATION?'기본 ':'')+angle+'°';
  setHUDText(hud.angle,practice?.firstStep==='angle'?'각도를 골라요':hideAngle?'힘 '+percent+'% 고정':
    (directAim?(facing===-1?'왼쪽 발사 · ':'오른쪽 발사 · '):'각도 ')+currentAngle+powerReadout+(soloPowerIsFixed()?' 고정':''));
  const action=fireActionLabel();
  setHUDText(hud.fireText,charging?width:action);
  setHUDAttribute(hud.fireText.parentElement,'aria-label',action);
  if(charging&&ui.power.style.width!==width)ui.power.style.width=width;
  const guidePracticePower=!!(practice?.duelPractice||
    (practice?.firstPlay&&practice.firstStep==='fire'&&!practice.previous))&&canFireCurrent();
  const directCoach=usesDirectChargeGuide()&&aimGuide&&action==='발사';
  const guidedCharging=directCoach&&charging;
  const keepHolding=guidedCharging&&needsLongerDirectCharge();
  const showCoach=jetpack||guideBattlePower||guidePracticePower||directCoach||(!practice&&turnNo===1&&!firstChargeStarted&&aimGuide&&action==='발사');
  setHUDFlag(hud.coach,'hidden',!showCoach);
  setHUDAttribute(hud.fireButton,'data-release',guidedCharging?(keepHolding?'hold':'ready'):'');
  const showMeter=guideBattlePower||guidePracticePower||guidedCharging;
  setHUDFlag(firstBattlePowerMeter,'hidden',!showMeter);
  firstBattlePowerMeter.classList.toggle('referencePower',guideTargetPower);
  if(guideTargetPower&&firstBattlePowerMeter.style.getPropertyValue('--target-power')!==firstBattlePreviewPower+'%'){
    firstBattlePowerMeter.style.setProperty('--target-power',firstBattlePreviewPower+'%');
  }
  if(showMeter){
    const fill=firstBattlePowerMeter.firstElementChild;
    if(fill.style.width!==width)fill.style.width=width;
  }
  if(jetpack){
    setHUDText(hud.coach,'연료 '+Math.max(0,Math.ceil(jetFuel))+'초');
  }else if(guideTargetPower){
    let coach='목표 '+firstBattlePreviewPower+'%';
    if(charging&&percent>=firstBattlePreviewPower)coach=percent>firstBattlePreviewPower+3?'목표 넘음 · 떼요':'지금 떼어요';
    if(firstBattleReleaseUntil)coach='지금 떼어요';
    setHUDText(hud.coach,coach);
  }else if(guidePracticePower)setHUDText(hud.coach,charging?'힘이 오르면 떼기':'누르고 힘 모으기');
  else if(charging)setHUDText(hud.coach,keepHolding?'누르고 있어요':direct&&turnLeft<=DIRECT_RELEASE_WARNING_SECONDS?'시간 안에 떼기':
    directCoach?(percent===100?'최대 힘 · 떼면 발사':'이제 떼면 발사'):'원하는 곳이면 떼기');
  else setHUDText(hud.coach,directCoach?'누르고 떼면 발사':'누르고 있다가 떼기');
  updateBattleHint(phase);
  const exit=directShot?.landing;
  const showExit=exit?.event==='bounds'&&['resolve','retreat'].includes(phase.id);
  setHUDFlag(hud.exitMark,'hidden',!showExit);
  if(showExit){
    const side=directExitSide(exit);
    setHUDAttribute(hud.exitMark,'data-side',side);
    setHUDText(hud.exitMark,{left:'←',right:'→',up:'↑',down:'↓'}[side]);
  }
  updateOnboardingHUD(aimGuide,aimPhase,guideBattlePower&&!firstBattleAtStart());
  syncBattleControls(aimGuide,canChoose);
  updateWeaponHUD(canChoose);
  if(practice)updatePracticeHUD(angle);
}

function nextPracticeAngle(angle){return angle===60?30:60}

function updatePracticeHUD(angle){
  const guided=!!practice.lesson,second=!!practice.previous,duel=!!practice.duelPractice;
  setHUDFlag(document.getElementById('soloFlightLegend'),'hidden',!soloPowerIsFixed()||!canShowAimGuide());
  setHUDFlag(timeoutPracticeReturn,'hidden',!duel||paused||(!!practice.prediction&&!practice.complete));
  const wrongDirection=duel&&!practice.prediction&&practiceTargetDirection()!==facing;
  setHUDFlag(timeoutPracticeFace,'hidden',!wrongDirection||!canAimCurrent());
  setHUDFlag(timeoutPracticeFace,'disabled',charging);
  let text;
  if(practice.complete){
    const {angle,power,end}=practice.prediction;
    const matched=dist(end.x,end.y,practice.impact.x,practice.impact.y)<2;
    text=angle+'°의 예상점과 실제 착탄점'+(matched?'이 일치했어요.':'을 비교해 보세요.');
    if(guided)text=second?'30°·60° 탐구 완료 · 힘 35% 고정':'1/2 · 30° 완료 · 같은 힘으로 60°를 쏴 보세요.';
    else if(practice.firstPlay){
      text=second?'두 발의 높이와 가로 거리를 비교해요.':'첫 발 · '+angle+'° · 힘 '+power+'%. '+
        (power===12?'짧게 누르면 12%예요. 더 멀리 보내려면 힘 숫자가 오를 때까지 눌러요.':'다시 쏘거나 60°를 준비해요.');
    }
    else if(duel)text=angle+'° · 힘 '+power+'%. 떨어진 곳과 표적을 비교해요.';
    else text=angle+'° · 힘 '+power+'% · '+text;
    setHUDText(hud.practiceCompare,practice.firstPlay?'같은 힘으로 60° 준비':'같은 힘으로 '+nextPracticeAngle(angle)+'° 쏘기');
  }else if(practice.firstPlay)text=firstPracticePrompt();
  else if(practice.prediction)text='실제 포탄이 날아가는 모습을 보세요.';
  else if(duel)text=wrongDirection?(practiceTargetDirection()>0?'표적은 오른쪽에 있어요.':'표적은 왼쪽에 있어요.'):'연습 표적을 향해 힘을 모아 떼어요.';
  else if(guided)text=second?'2/2 · 60° · 힘 35% 고정 · 발사 버튼을 눌러 보세요.':
    '1/2 · 힘 35% 고정 · 0° 수평선에서 조준선까지 몇 도인지 짐작해 봐요.';
  else if(practice.lockedPower!==null)text='힘 '+Math.round(practice.lockedPower*100)+'% 고정 · 발사해 두 탄도를 비교해 보세요.';
  else text=(isMobileDevice()?'발사 버튼':'Space 또는 발사 버튼')+'을 누르고 힘을 모아, 놓아 보세요.';
  if(guided&&practice.complete&&!lessonStored)text+=' · 이 창에서만 이어할 수 있어요.';
  setHUDText(hud.practiceStep,text);
  setHUDFlag(document.getElementById('lessonReadAngle'),'hidden',!readingLessonAngle());
  if(readingLessonAngle()){
    setHUDText(document.getElementById('lessonAngleAnswer'),practice.angleRevealed?'0°에서 조준선까지 30°예요.':'읽어 본 뒤 발사해요.');
    setHUDFlag(document.getElementById('lessonRevealAngle'),'disabled',!!practice.angleRevealed);
  }
  setHUDFlag(hud.previousRow,'hidden',!second||guided||(practice.firstPlay&&!practice.complete));
  setHUDAttribute(hud.previousToggle,'aria-pressed',String(practice.showPrevious));
  setHUDFlag(hud.previousInfo,'hidden',!practice.showPrevious);
  if(practice.showPrevious&&!guided){
    const previous=practice.previous.prediction;
    setHUDText(hud.previousInfo,'보라 점선 · 이전 '+previous.angle+'° · 힘 '+previous.power+'%');
  }
  if(practice.complete){
    setHUDFlag(hud.practiceCompare,'hidden',duel||(guided||practice.firstPlay)&&second);
    setHUDFlag(document.getElementById('practiceRetry'),'hidden',(guided&&!second)||(practice.firstPlay&&second));
    setHUDText(document.getElementById('practiceRetry'),practice.firstPlay?'첫 발 다시 쏘기':guided?'다시 탐구':'한 발 더');
    setHUDFlag(document.getElementById('practiceLarge'),'hidden',duel||(guided||practice.firstPlay)&&!second);
    setHUDText(document.getElementById('practiceLarge'),practice.firstPlay?'두 발 비교하기':'결과 크게 보기');
    setHUDFlag(document.getElementById('practicePair'),'hidden',!guided||!second);
    setHUDFlag(document.getElementById('practiceReturnCard'),'hidden',!practice.returnCardId);
    const soloBattle=document.getElementById('practiceSoloBattle');
    setHUDFlag(soloBattle,'hidden',!second||!guided||!!practice.lesson?.shared);
  }
}
function retryPractice(samePower){
  if(!practice?.complete)return;
  if(practice.lesson&&!samePower){openLessonIntro();return}
  const previous={fieldHeight:practice.fieldHeight,prediction:practice.prediction,path:practice.path,impact:practice.impact,origin:practice.origin,stats:practice.stats};
  if(practice.duelPractice){
    startGame({training:true,startingAngle:previous.prediction.angle,duelPractice:practice.duelPractice});
    return;
  }
  if(practice.firstPlay&&!samePower){
    startGame({training:true,firstPlay:true,firstStep:'fire',startingAngle:30,retryShot:previous,
      soloId:practice.soloId,replaceDraftId:practice.replaceDraftId});
    return;
  }
  startGame({
    training:true,previous,
    lesson:practice.lesson,
    firstPlay:practice.firstPlay,firstStep:practice.firstPlay?'fire':null,soloId:practice.soloId,
    returnCardId:practice.returnCardId,
    lockedPower:samePower?previous.prediction.powerValue:null,
    startingAngle:samePower?nextPracticeAngle(previous.prediction.angle):null
  });
}
function togglePreviousPractice(){
  if(!practice?.previous)return;
  practice.showPrevious=!practice.showPrevious;
  updatePracticeHUD(Math.round(-aim));
  if(practice.complete)fitPracticeView();
}
function capturePracticeShot(trace,power){
  const w=current();practice.origin={x:w.x,y:w.y};
  practice.prediction={...trace,angle:Math.round(-aim),power:Math.round(power*100),powerValue:power,face:facing};
  practice.path=[trace.points[0]];
}
function trackPracticeShot(projectile,ended){
  const position={x:projectile.x,y:projectile.y};
  practice.path.push(position);
  if(!ended)return;
  practice.impact=position;
  practice.completeAt=gameNow+700;
  if(practice.duelPractice)saveShortBattleCheckpoint();
}
function finishPractice(){
  practice.complete=true;
  practice.stats=measureTrajectory(practice);
  saveLessonCheckpoint();
  saveSoloCheckpoint(practice);
  hud.root.classList.add('comparing');
  document.getElementById('practiceActions').hidden=false;
  updatePracticeHUD(Math.round(-aim));
  fitPracticeView();
  const next=practice.duelPractice?timeoutPracticeReturn:hud.practiceCompare.hidden?document.getElementById('practiceLarge'):hud.practiceCompare;
  next.focus();
  if(practice.firstPlay&&practice.previous)showPracticeResult();
}
function fitPracticeView(){
  const points=practice.showPrevious?[...practice.path,...practice.previous.path]:practice.path;
  const bounds=practice.duelPractice?[...points,teams[1].worms[0]]:points;
  const minX=Math.min(...bounds.map(p=>p.x)),maxX=Math.max(...bounds.map(p=>p.x));
  const minY=Math.min(...bounds.map(p=>p.y)),maxY=Math.max(...bounds.map(p=>p.y));
  const panel=document.getElementById('practicePanel').getBoundingClientRect();
  const field=canvas.getBoundingClientRect();
  const top=78,bottom=Math.max(top+32,panel.top-field.top-13);
  cameraZoom=Math.min(1,Math.max(32,VW-90)/Math.max(40,maxX-minX),Math.max(32,bottom-top)/Math.max(40,maxY-minY));
  camera.x=camera.targetX=(minX+maxX)/2-VW/2/cameraZoom;
  camera.y=camera.targetY=(minY+maxY)/2-(top+bottom)/2/cameraZoom;
  camera.manualUntil=Infinity;
}
function toast(msg,dur=1300){ui.toast.textContent=msg;ui.toast.classList.add('show');clearTimeout(toast.t);toast.t=setTimeout(()=>ui.toast.classList.remove('show'),dur)}
function bigBanner(msg,dur=1300){ui.banner.textContent=msg;ui.banner.classList.add('show');clearTimeout(bigBanner.t);bigBanner.t=setTimeout(()=>ui.banner.classList.remove('show'),dur)}

function clampCamera(){
  const cw=VW/cameraZoom,ch=VH/cameraZoom,minX=Math.min(0,(WW-cw)/2),minY=Math.min(0,(WH-ch)/2);
  camera.x=clamp(camera.x,minX,Math.max(minX,WW-cw));camera.y=clamp(camera.y,minY,Math.max(minY,WH-ch));
  camera.targetX=camera.x;camera.targetY=camera.y
}
function focusOn(x,y,instant=false){
  const cw=VW/cameraZoom,ch=VH/cameraZoom,minX=Math.min(0,(WW-cw)/2),minY=Math.min(0,(WH-ch)/2,projectiles.length?y-ch*.46:0);
  const aimSpace=VH<=360&&VW>VH&&matchMedia('(pointer:coarse)').matches&&canShowAimGuide();
  const framing=VH<=400&&practice?.firstPlay ? .76 : VH<=400&&readingLessonAngle() ? .68 : aimSpace ? .58 : .46;
  camera.targetX=clamp(x-cw*.5,minX,Math.max(minX,WW-cw));camera.targetY=clamp(y-ch*framing,minY,Math.max(minY,WH-ch));
  if(instant){camera.x=camera.targetX;camera.y=camera.targetY}
}
const botHudFootprint={halfWidth:49,above:73,below:15};
const previewEndFootprint={halfWidth:14,above:14,below:14};
let measuredBattleHud=null;
function battleHudLayout(refresh=false){
  const now=performance.now();
  if(!refresh&&measuredBattleHud?.width===VW&&measuredBattleHud.height===VH&&now-measuredBattleHud.at<100){
    return measuredBattleHud;
  }
  const field=canvas.getBoundingClientRect();
  const selectors='#top .card,#fieldViews button,#battleHint,#targetTip,#utilityControls button,#angleControls,#aimStatus,#aimReadout,'+
    '#weaponDock,#mobile .pad,#sessionSaveNote,#sessionControls button,#battleOptions>summary,#helpAccess,#audioControls,#cameraControls,'+
    '#powerBox.show,#toast.show,#minimapWrap';
  const rects=[...document.querySelectorAll(selectors)].flatMap(el=>{
    const r=el.getBoundingClientRect(),style=getComputedStyle(el);
    const closedDetails=el.closest('details:not([open])');
    if(!r.width||!r.height||(closedDetails&&el.parentElement!==closedDetails)||style.visibility!=='visible'||style.opacity==='0')return [];
    return [{left:r.left-field.left,right:r.right-field.left,top:r.top-field.top,bottom:r.bottom-field.top}];
  });
  measuredBattleHud={width:VW,height:VH,at:now,rects,botPoint:undefined};
  return measuredBattleHud;
}
function hudPointClear(x,y,{halfWidth,above,below},rects){
  return !rects.some(r=>x+halfWidth>r.left&&x-halfWidth<r.right&&y+below>r.top&&y-above<r.bottom);
}
function findClearHudPoint(preferredX,preferredY,{left,right,top,bottom},footprint,rects){
  if(left>right||top>bottom)return null;
  const x=clamp(preferredX,left,right),y=clamp(preferredY,top,bottom);
  if(hudPointClear(x,y,footprint,rects))return {x,y};
  const {halfWidth,above,below}=footprint,gap=4;
  const xs=[x,left,right,...rects.flatMap(r=>[r.left-halfWidth-gap,r.right+halfWidth+gap])];
  const ys=[y,top,bottom,...rects.flatMap(r=>[r.top-below-gap,r.bottom+above+gap])];
  const candidatesY=new Set(ys.map(value=>clamp(value,top,bottom)));
  let best=null,bestDistance=Infinity;
  for(const cx of new Set(xs.map(value=>clamp(value,left,right)))){
    for(const cy of candidatesY){
      const distance=(cx-preferredX)**2+(cy-preferredY)**2;
      if(distance>=bestDistance||!hudPointClear(cx,cy,footprint,rects))continue;
      best={x:cx,y:cy};bestDistance=distance;
    }
  }
  return best;
}
function focusActiveBot(bot,instant=false){
  if(!isDirectCpuBattle()||!canMoveCurrent()){focusOn(bot.x,bot.y,instant);return null}
  const layout=battleHudLayout(instant);
  if(layout.botPoint===undefined){
    const {halfWidth,above,below}=botHudFootprint;
    layout.botPoint=findClearHudPoint(VW/2,VH*.46,
      {left:halfWidth+4,right:VW-halfWidth-4,top:above+4,bottom:VH-below-4},botHudFootprint,layout.rects);
  }
  const point=layout.botPoint;
  if(!point){focusOn(bot.x,bot.y,instant);return null}
  camera.targetX=bot.x-point.x/cameraZoom;camera.targetY=bot.y-point.y/cameraZoom;
  if(instant){camera.x=camera.targetX;camera.y=camera.targetY}
  return layout;
}
function fitBattleView(){
  const units=teams.flatMap(t=>t.worms).filter(w=>w.alive);if(!units.length)return;
  const css=getComputedStyle(document.documentElement),safe=k=>parseFloat(css.getPropertyValue('--safe-'+k))||0;
  const mobile=document.documentElement.dataset.mobile==='true',left=safe('left')+48,right=VW-safe('right')-48;
  const short=mobile&&VH<=320,upper=safe('top')+(mobile?(short?76:84):155),lower=VH-safe('bottom')-(mobile?(short?100:112):180);
  const minX=Math.min(...units.map(w=>w.x)),maxX=Math.max(...units.map(w=>w.x)),minY=Math.min(...units.map(w=>w.y)),maxY=Math.max(...units.map(w=>w.y));
  cameraZoom=Math.max(.02,Math.min(1,(right-left)/Math.max(1,maxX-minX+120),(lower-upper-(short?64:84))/Math.max(40,maxY-minY)));
  camera.x=(minX+maxX)/2-(left+right)/2/cameraZoom;camera.y=(minY+maxY)/2-(upper+lower+(short?44:64))/2/cameraZoom;
  if(initialBattleView&&isDirectCpuBattle())fitOpeningBot(current(),{minX,maxX,minY,maxY},short);
  camera.targetX=camera.x;camera.targetY=camera.y;camera.manualUntil=0;
}
function fitOpeningBot(bot,bounds,short){
  // Search only camera positions that keep every bot on the screen.
  const {rects}=battleHudLayout(true);
  const preferredX=screenX(bot.x)*cameraZoom,preferredY=screenY(bot.y)*cameraZoom;
  const footprint={...botHudFootprint,above:botHudFootprint.above-(short?18:0)};
  for(const factor of [1,.86,.72,.58,.46,.32]){
    const zoom=Math.max(.02,cameraZoom*factor);
    const left=Math.max(footprint.halfWidth+4,25+(bot.x-bounds.minX)*zoom);
    const right=Math.min(VW-footprint.halfWidth-4,VW-25-(bounds.maxX-bot.x)*zoom);
    const top=footprint.above+(bot.y-bounds.minY)*zoom,bottom=VH-footprint.below-(bounds.maxY-bot.y)*zoom;
    const best=findClearHudPoint(preferredX,preferredY,{left,right,top,bottom},footprint,rects);
    if(!best)continue;
    cameraZoom=zoom;camera.x=bot.x-best.x/zoom;camera.y=bot.y-best.y/zoom;
    return;
  }
}
let soloFlightBounds=null;
function measureSoloFlightBounds(){
  const field=canvas.getBoundingClientRect();
  const visible=el=>{
    if(!el.getClientRects().length||el.closest('details:not([open])'))return false;
    const style=getComputedStyle(el);
    return style.visibility==='visible'&&style.opacity!=='0';
  };
  const edges=(selector,edge)=>[...document.querySelectorAll(selector)].filter(visible)
    .map(el=>el.getBoundingClientRect()[edge]-field.top);
  return {
    top:Math.max(0,...edges('#center,#sessionControls,#sessionSaveNote,#fieldViews,#helpAccess,#audioControls,#cameraControls','bottom'))+9,
    bottom:Math.min(VH,...edges('#mobile,#angleControls,#powerBox','top'))-9
  };
}
function fitShotPreview(instant=false,dt=FIXED_DT){
  const trace=getShotPreview();if(!trace)return;
  const w=current(),points=[...trace.points,{x:w.x,y:w.y}],left=40,right=VW-40;
  if(trace.blast){
    const {x,y}=trace.end,radius=trace.blast.radius;
    points.push({x:x-radius,y:y-radius},{x:x+radius,y:y+radius});
  }
  if(hud.root.classList.contains('soloFlightView')){
    if(instant||!soloFlightBounds)soloFlightBounds=measureSoloFlightBounds();
  }else soloFlightBounds=null;
  const top=soloFlightBounds?.top??(VH<500?94:150);
  const bottom=soloFlightBounds?.bottom??(VH-(VH<500?142:180));
  if(practice?.showPrevious)points.push(...practice.previous.path);
  const minX=Math.min(...points.map(p=>p.x)),maxX=Math.max(...points.map(p=>p.x)),minY=Math.min(...points.map(p=>p.y)),maxY=Math.max(...points.map(p=>p.y));
  const zoom=soloFlightBounds
    ?Math.max(.02,Math.min(1,(right-left-16)/Math.max(1,maxX-minX),(bottom-top-24)/Math.max(1,maxY-minY)))
    :Math.max(.02,Math.min(1,(right-left)/Math.max(1,maxX-minX+110),(bottom-top)/Math.max(1,maxY-minY+160)));
  const blend=instant?1:1-Math.pow(.001,dt);cameraZoom=zoom<cameraZoom?zoom:lerp(cameraZoom,zoom,blend);
  const centerX=(left+right)/2,centerY=(top+bottom)/2;
  camera.targetX=(minX+maxX)/2-centerX/cameraZoom;camera.targetY=(minY+maxY)/2-centerY/cameraZoom;
  const end=trace.end;
  let clearEnd=null,rects;
  if(isDirectCpuBattle()){
    // Keep the trajectory within the viewport while moving its endpoint away from the HUD.
    rects=battleHudLayout(instant).rects;
    for(const scale of [1,.85,.7,.55]){
      const z=Math.max(.02,cameraZoom*scale),margin=18;
      clearEnd=findClearHudPoint(centerX+(end.x-(minX+maxX)/2)*z,centerY+(end.y-(minY+maxY)/2)*z,
        {left:margin+(end.x-minX)*z,right:VW-margin-(maxX-end.x)*z,
          top:margin+(end.y-minY)*z,bottom:VH-margin-(maxY-end.y)*z},previewEndFootprint,rects);
      if(!clearEnd)continue;
      cameraZoom=z;
      camera.targetX=end.x-clearEnd.x/z;camera.targetY=end.y-clearEnd.y/z;
      break;
    }
  }
  camera.x=lerp(camera.x,camera.targetX,blend);camera.y=lerp(camera.y,camera.targetY,blend);
  if(clearEnd){
    const x=screenX(end.x)*cameraZoom,y=screenY(end.y)*cameraZoom;
    if(x<14||x>VW-14||y<14||y>VH-14||!hudPointClear(x,y,previewEndFootprint,rects)){
      camera.x=camera.targetX;camera.y=camera.targetY;
    }
  }
  camera.manualUntil=0;
}
function togglePreviewFit(){if(!canShowAimGuide())return;if(!getShotPreview()){toast('목표를 고르면 어디로 날아갈지 볼 수 있어요.');return}if(previewFit){followWorm();return}previewFit=true;initialBattleView=false;overview=false;updateHUD();fitShotPreview(true)}
function setCameraZoom(value,sx=VW/2,sy=VH/2){
  if(wormIntro||orientationBlocked)return;
  injuryZoom=null;initialBattleView=false;previewFit=false;
  const point={x:sx/cameraZoom+camera.x,y:sy/cameraZoom+camera.y};cameraZoom=clamp(value,Math.min(.35,VW/WW,VH/WH),1.8);
  camera.x=point.x-sx/cameraZoom;camera.y=point.y-sy/cameraZoom;clampCamera();camera.manualUntil=Infinity
}
function toggleOverview(){
  if(wormIntro||orientationBlocked||firstBattleNeedsReady||pairNeedsReady)return;
  if(overview){followWorm();return}
  if(isDirectCpuBattle()){clearInput();finishTarget()}
  overview=true;
  setCameraZoom(Math.min(VW/WW,VH/WH));focusOn(WW/2,WH/2,true);
  showBattleHint('camera','화면을 끌면 전장을 살필 수 있어요. 내 봇으로 돌아가기를 눌러 복귀해요.');
  updateHUD();
}
function followWorm(){
  if(wormIntro||orientationBlocked||practice?.complete)return;
  if(isDirectOverview())clearInput();
  initialBattleView=false;previewFit=false;injuryZoom=null;overview=false;cameraZoom=1;camera.manualUntil=0;
  updateHUD();
  const w=current();if(w)focusActiveBot(w,true);
}
function canViewCombat(){return started&&!paused&&!gameOver&&!practice&&!wormIntro&&!overview&&!orientationBlocked}
function hasImpactToFollow(){
  return presentationPending()&&(injuredWorms.length>0||!!shotFocus&&directShot?.landing?.event!=='bounds');
}
function combatCameraLabel(){
  if(!canViewCombat())return '';
  if(projectiles.length||walkers.length||pendingEmissions)return '공격 따라가기';
  return hasImpactToFollow()?'착탄 지점 보기':'';
}
function followBattleCamera(){
  if(!combatCameraLabel()){followWorm();return}
  initialBattleView=false;previewFit=false;injuryZoom=null;cameraZoom=1;camera.manualUntil=0;
  updateCamera(FIXED_DT,true);
}
function resumeDirectCameraOnMove(){
  if(camera.manualUntil>gameNow&&isDirectCpuBattle()&&canMoveCurrent()&&!dragCamera?.moved)followWorm();
}
function panCamera(dx,dy){
  if(wormIntro||orientationBlocked)return;
  initialBattleView=false;previewFit=false;injuryZoom=null;
  if(!isDirectCpuBattle())overview=false;
  camera.x+=dx/cameraZoom;camera.y+=dy/cameraZoom;clampCamera();camera.manualUntil=Infinity;
}
function injuryFrame(){
  const victims=injuredWorms.filter(w=>w.alive||deathAnimating(w)||w.hpAnim&&gameNow<w.hpAnim.at+w.hpAnim.duration);
  if(!victims.length||!presentationPending())return null;
  // Reserve space for the HUD and keep labels readable at every zoom.
  const short=VH<=320,top=short?70:VH<500?84:150,bottom=short?105:VH<500?128:180;
  const left=72,right=VW-72,upper=Math.min(top,VH*.3),lower=Math.max(upper+90,VH-bottom);
  const minX=Math.min(...victims.map(w=>w.x)),maxX=Math.max(...victims.map(w=>w.x));
  const minY=Math.min(...victims.map(w=>w.y)),maxY=Math.max(...victims.map(w=>w.y));
  const head=short?80:120,foot=16,zoom=Math.max(.02,Math.min(1,injuryZoom??cameraZoom,(right-left)/Math.max(1,maxX-minX),(lower-upper-head-foot)/Math.max(1,maxY-minY)));
  return {minX,maxX,minY,maxY,left,right,upper,lower,head,foot,zoom};
}
function updateCamera(dt,instant=false){
  if(wormIntro)return;
  if(keys.a||keys.d||keys.ArrowLeft||keys.ArrowRight||((rope||jetpack)&&(keys.w||keys.s)))resumeDirectCameraOnMove();
  if(previewFit&&canShowAimGuide()){if(targetMode!=='homing')fitShotPreview(false,dt);return}
  if(initialBattleView){
    if(!attackCommitted&&!projectiles.length&&!walkers.length&&!presentationPending()){
      if(!isDirectCpuBattle())fitBattleView();
      return;
    }
    initialBattleView=false;cameraZoom=1;camera.manualUntil=0;
  }
  if(overview)return;
  if(gameNow<camera.manualUntil){
    if(!canViewCombat()||dragCamera||projectiles.length||walkers.length||pendingEmissions||!hasImpactToFollow())return;
    camera.manualUntil=0;
    cameraZoom=1;
    instant=true;
  }
  const blend=instant?1:1-Math.pow(.002,dt);
  if(injuredWorms.length&&presentationPending()){
    if(injuryZoom===null)injuryZoom=cameraZoom;
    const frame=injuryFrame();
    if(frame){
      // Zoom out immediately to retain every victim; ease zooming back in.
      cameraZoom=frame.zoom<cameraZoom?frame.zoom:lerp(cameraZoom,frame.zoom,blend);
      const z=cameraZoom;
      camera.targetX=(frame.minX+frame.maxX)/2-VW/2/z;
      camera.targetY=(frame.minY+frame.maxY)/2-(frame.upper+frame.lower+frame.head-frame.foot)/2/z;
      camera.x=lerp(camera.x,camera.targetX,blend);camera.y=lerp(camera.y,camera.targetY,blend);
      // Constrain smoothing so fast knockback never leaves a victim offscreen.
      camera.x=clamp(camera.x,frame.maxX-frame.right/z,frame.minX-frame.left/z);
      camera.y=clamp(camera.y,frame.maxY-(frame.lower-frame.foot)/z,frame.minY-(frame.upper+frame.head)/z);
      return;
    }
  }
  if(!presentationPending())injuredWorms=[];
  if(injuryZoom!==null){cameraZoom=lerp(cameraZoom,injuryZoom,blend);if(Math.abs(cameraZoom-injuryZoom)<.002){cameraZoom=injuryZoom;injuryZoom=null}}
  const exited=directShot?.landing?.event==='bounds';
  const bot=current(),f=projectiles[0]||walkers[0]||(!exited&&presentationPending()?shotFocus:null)||bot;
  const layout=f&&f===bot?focusActiveBot(bot):null;
  if(f&&f!==bot)focusOn(f.x,f.y,false);
  camera.x=lerp(camera.x,camera.targetX,blend);camera.y=lerp(camera.y,camera.targetY,blend);
  if(layout&&!hudPointClear(screenX(bot.x)*cameraZoom,screenY(bot.y)*cameraZoom,botHudFootprint,layout.rects)){
    camera.x=camera.targetX;camera.y=camera.targetY;
  }
}
