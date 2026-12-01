'use strict';

const STORAGE_KEYS={settings:'wormfront.settings.v1',results:'wormfront.results.v1',guide:'wormfront.guide.v1'};
const OPTION_IDS=['difficulty','inputA','inputB','count','turnTime','mapSize','crateRate','sdTurn','mineCount','appearanceA','appearanceB','mapTheme'];
const blockedStorageKeys=new Set();
let matchId='',matchStartedAt=0,matchRecorded=false,matchHistory=[],guideStep=0,modalPauseOwned=false,modalReturnFocus=null,deleteArmed=false;
function storageStatus(message){document.getElementById('storageStatus').textContent=message}
function readSaved(key){
  try{const value=localStorage.getItem(key);return value?JSON.parse(value):null}
  catch{blockedStorageKeys.add(key);storageStatus('저장 내용을 읽을 수 없어 이번 화면에서만 유지합니다.');return null}
}
function writeSaved(key,value){
  if(blockedStorageKeys.has(key))return false;
  try{localStorage.setItem(key,JSON.stringify(value));return true}
  catch{blockedStorageKeys.add(key);storageStatus('브라우저 저장을 사용할 수 없어 이번 화면에서만 유지합니다.');return false}
}
function settingsSnapshot(){
  const options={};for(const id of OPTION_IDS){const el=document.getElementById(id);options[id]=el.tagName==='INPUT'?el.value.trim().slice(0,40):el.value}
  return{version:1,options,audio:classroomAudioBase||audioSettings()}
}
function saveSettings(){if(writeSaved(STORAGE_KEYS.settings,settingsSnapshot())&&!blockedStorageKeys.has(STORAGE_KEYS.results))storageStatus('설정이 이 브라우저에 저장됐습니다.')}
function loadSettings(){
  document.getElementById('mode').value='cpu';
  const saved=readSaved(STORAGE_KEYS.settings);if(!saved||saved.version!==1||!saved.options)return;
  for(const id of OPTION_IDS){const value=saved.options[id],el=document.getElementById(id);if(typeof value!=='string')continue;
    if(el.tagName==='INPUT')el.value=value.slice(0,40);else if([...el.options].some(o=>o.value===value))el.value=value;
  }
  if(typeof saved.audio?.music==='boolean')musicEnabled=saved.audio.music;
  if(typeof saved.audio?.sfx==='boolean')sfxEnabled=saved.audio.sfx;
  for(const kind of ['musicVolume','sfxVolume']){const value=saved.audio?.[kind];if(typeof value==='number'&&Number.isFinite(value)){const safe=Math.max(0,Math.min(1,value));if(kind==='musicVolume')musicVolume=safe;else sfxVolume=safe;}}
}
function validResult(r){return !!(r&&typeof r==='object'&&!Array.isArray(r)&&typeof r.id==='string'&&typeof r.savedAt==='string'&&Number.isFinite(Date.parse(r.savedAt))&&['cpu','pvp'].includes(r.mode)&&Number.isInteger(r.turns)&&r.turns>=0&&Number.isFinite(r.seconds)&&r.seconds>=0&&(r.winner===null||r.winner===0||r.winner===1)&&Array.isArray(r.teams)&&r.teams.length===2&&r.teams.every(t=>t&&typeof t==='object'&&!Array.isArray(t)&&typeof t.name==='string'&&Number.isFinite(t.hp)&&t.hp>=0&&Number.isInteger(t.survivors)&&t.survivors>=0))}
function loadResults(){
  const saved=readSaved(STORAGE_KEYS.results);matchHistory=[];if(saved===null)return;
  const readable=saved?.version===1&&Array.isArray(saved.matches),valid=readable?saved.matches.filter(validResult):[];
  matchHistory=valid.slice(0,30);
  if(!readable||valid.length!==saved.matches.length){blockedStorageKeys.add(STORAGE_KEYS.results);storageStatus('일부 대전 기록을 읽을 수 없어 제외했습니다. 원본은 유지하며 새 기록은 이번 화면에서만 저장합니다. 기록 삭제로 초기화할 수 있습니다.')}
}
function beginMatchRecord(){matchId=globalThis.crypto?.randomUUID?.()||Date.now().toString(36)+'-'+Math.random().toString(36).slice(2);matchStartedAt=gameNow;matchRecorded=false;document.getElementById('matchSummary').hidden=true}
function recordMatchResult(){
  if(matchRecorded)return;matchRecorded=true;
  const result={id:matchId||'session-'+Date.now(),savedAt:new Date().toISOString(),mode,difficulty,winner:matchWinner(),turns:turnNo,seconds:Math.max(0,Math.round((gameNow-matchStartedAt)/1000)),teams:teams.map(t=>({name:t.name.slice(0,40),hp:t.worms.reduce((n,w)=>n+(w.alive?w.hp:0),0),survivors:t.worms.filter(w=>w.alive).length}))};
  if(beginnerBattle)result.shortBattle=recordShortBattleDetails();
  if(!blockedStorageKeys.has(STORAGE_KEYS.results))loadResults();
  matchHistory=[result,...matchHistory.filter(r=>r.id!==result.id)].slice(0,30);writeSaved(STORAGE_KEYS.results,{version:1,matches:matchHistory});
  const summary=document.getElementById('matchSummary');summary.hidden=false;summary.textContent=result.turns+'턴 · '+formatDuration(result.seconds)+' · 남은 체력 '+result.teams.map(t=>t.name+' '+t.hp).join(' / ');renderHistory();
}
function formatDuration(seconds){return Math.floor(seconds/60)+'분 '+seconds%60+'초'}
function renderHistory(){
  updateShortBattleHome();
  const list=document.getElementById('historyList');list.replaceChildren();
  document.getElementById('exportHistory').disabled=!matchHistory.length;
  document.getElementById('clearHistory').disabled=!matchHistory.length&&!blockedStorageKeys.has(STORAGE_KEYS.results);
  if(!matchHistory.length){const p=document.createElement('p');p.textContent='아직 완료한 대전이 없습니다. 끝까지 플레이하면 결과가 여기에 남습니다.';list.append(p);return}
  for(const r of matchHistory){const item=document.createElement('article');item.className='historyItem';const title=document.createElement('strong');title.textContent=r.winner===null?'무승부':r.teams[r.winner].name+' 승리';const detail=document.createElement('p');detail.textContent=r.teams.map(t=>t.name+' '+t.hp+'HP').join(' vs ')+' · '+r.turns+'턴 · '+formatDuration(r.seconds);const date=document.createElement('small');date.textContent=new Date(r.savedAt).toLocaleString('ko-KR')+' · '+(r.mode==='cpu'?'CPU 대전':'로컬 대전');item.append(title,detail,date);list.append(item)}
}
function openGameDialog(dialog){modalReturnFocus=document.activeElement;modalPauseOwned=started&&!paused&&!gameOver&&!pairNeedsReady&&!firstBattleNeedsReady;if(modalPauseOwned)setPaused(true);dialog.showModal()}
function closeGameDialog(){
  if(modalPauseOwned&&!gameOver)setPaused(false);
  modalPauseOwned=false;
  if(modalReturnFocus?.getClientRects().length&&!modalReturnFocus.closest('[inert]'))modalReturnFocus.focus({preventScroll:true});
  else if(!started)focusFirstPlay();
}
const GUIDE_STEPS=[
  {title:'처음 시작하기',body:'시작 화면에서 혼자 처음 해요를 누르면 움직이고 쏘는 법을 직접 해 볼 수 있어요. 둘이 대전은 같은 기기를 번갈아 써요.',hint:'대전에서는 두 팀이 번갈아 움직여요. 상대 팀의 봇이 모두 탈락하면 이겨요.',icon:'target'},
  {title:'움직이고 뛰기',body:'←·→ 또는 A·D 키로 움직이고 W 키로 뛰어요. W를 빠르게 두 번 누르면 뒤로 돌아 뛰어요.',touch:'좌우 화살표를 눌러 움직이고 ⤒ 점프 버튼으로 뛰어요. 점프를 빠르게 두 번 누르면 뒤로 돌아 뛰어요.',hint:'높은 곳에서 떨어지면 체력이 줄고, 물에 빠지면 탈락해요. 주황색 감응타일은 가까이 가면 터져요.',icon:'jump'},
  {title:'각도를 고르고 쏘기',body:'수평선은 0°예요. 숫자로 각도를 고르고, 스페이스바나 발사 버튼을 누르고 있다가 떼면 포탄이 날아가요.',touch:'수평선은 0°예요. 숫자로 각도를 고르고, 발사 버튼을 누르고 있다가 떼면 포탄이 날아가요.',hint:'점선은 지금 힘으로 어디까지 날아갈지 보여 줘요. 힘을 모으면 점선이 바뀌어요. 날아갈 길 보기로 끝점도 확인해요.',icon:'target'},
  {title:'전장 화면 움직이기',body:'화면을 끌어 전장을 살펴보고, 마우스 휠이나 설정의 ＋·−로 크기를 바꿔요. 내 봇으로 돌아가기를 누르면 조작 중인 봇이 보여요.',touch:'화면을 끌어 전장을 살펴보고, 두 손가락을 벌리거나 모아 크기를 바꿔요. 내 봇으로 돌아가기를 누르면 조작 중인 봇이 보여요.',hint:'전장 전체 보기로 양쪽 위치를 한눈에 볼 수 있어요. 목표를 고르는 중에도 화면을 끌 수 있어요.',icon:'map'},
  {title:'무기와 이동 도구',body:'무기·도구를 열면 쓰는 방법별로 모여 있어요. 자석와이어의 줄 길이와 쌍날개팩의 높이는 W·S 키로 조절해요.',touch:'무기·도구를 열면 쓰는 방법별로 모여 있어요. 줄 길이나 비행 높이를 바꿀 때 필요한 버튼이 나타나요.',hint:'도구마다 사용법이 달라요. 고른 도구의 이름 옆에 나오는 안내를 읽어 보세요.',icon:'rope'},
  {title:'차례 넘기기와 저장',body:'내 차례 넘기기로 다음 차례로 갈 수 있어요. 일시정지를 누르면 시간이 멈춰요.',hint:'각도 알아보기는 완료한 발사부터 이어할 수 있어요. 일반 대전을 끝내면 결과만 이 브라우저에 남아요.',icon:'flag'}
];
function renderGuide(){const step=GUIDE_STEPS[guideStep];document.getElementById('guideTitle').textContent=step.title;document.getElementById('guideBody').textContent=isMobileDevice()&&step.touch?step.touch:step.body;document.getElementById('guideHint').textContent=step.hint;document.getElementById('guideProgress').textContent=(guideStep+1)+' / '+GUIDE_STEPS.length;document.getElementById('guideArt').innerHTML=weaponIcon(step.icon);document.getElementById('guidePrev').disabled=guideStep===0;document.getElementById('guideNext').textContent=guideStep===5?'도움 닫기':'다음'}
function openGuide(){guideStep=0;renderGuide();openGameDialog(document.getElementById('guideDialog'))}
function openHistory(){deleteArmed=false;document.getElementById('clearHistory').textContent='기록 삭제';renderHistory();openGameDialog(document.getElementById('historyDialog'))}
function initPersistence(){
  document.getElementById('homeCredits').addEventListener('click',()=>openGameDialog(document.getElementById('creditsDialog')));
  document.getElementById('creditsClose').addEventListener('click',()=>document.getElementById('creditsDialog').close());
  document.getElementById('creditsDialog').addEventListener('close',closeGameDialog);
  loadSettings();loadResults();
  if(readSaved(STORAGE_KEYS.guide)?.completed===true)document.getElementById('homeGuide').textContent='조작 도움 다시 보기';
  for(const id of OPTION_IDS)document.getElementById(id).addEventListener('change',saveSettings);
  for(const id of ['guideBtn','homeGuide'])document.getElementById(id).addEventListener('click',openGuide);
  for(const id of ['historyBtn','homeHistory'])document.getElementById(id).addEventListener('click',openHistory);
  for(const id of ['guideDialog','historyDialog'])document.getElementById(id).addEventListener('close',closeGameDialog);
  document.getElementById('guideClose').addEventListener('click',()=>document.getElementById('guideDialog').close());
  document.getElementById('historyClose').addEventListener('click',()=>document.getElementById('historyDialog').close());
  document.getElementById('guidePrev').addEventListener('click',()=>{guideStep=Math.max(0,guideStep-1);renderGuide()});
  document.getElementById('guideNext').addEventListener('click',()=>{if(guideStep<5){guideStep++;renderGuide()}else{writeSaved(STORAGE_KEYS.guide,{version:1,completed:true});document.getElementById('guideDialog').close()}});
  document.getElementById('clearHistory').addEventListener('click',()=>{if(!deleteArmed){deleteArmed=true;document.getElementById('clearHistory').textContent='정말 삭제';return}try{localStorage.removeItem(STORAGE_KEYS.results);blockedStorageKeys.delete(STORAGE_KEYS.results)}catch{storageStatus('브라우저의 기록을 삭제할 수 없습니다.')}matchHistory=[];deleteArmed=false;document.getElementById('clearHistory').textContent='기록 삭제';renderHistory()});
  document.getElementById('exportHistory').addEventListener('click',()=>{const blob=new Blob([JSON.stringify({version:1,matches:matchHistory},null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='wormfront-results.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)});
}
