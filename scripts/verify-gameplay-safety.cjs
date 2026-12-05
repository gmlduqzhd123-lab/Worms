const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict'),{chromium}=require('playwright');
const root=path.resolve(__dirname,'..'),out=path.join(root,'test-results');fs.mkdirSync(out,{recursive:true});
const tests=[],errors=[],observations={};let browser;
const pass=name=>tests.push({name,pass:true});
const server=http.createServer((req,res)=>{const file=path.resolve(root,new URL(req.url,'http://local').pathname.slice(1)||'index.html');if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404);res.end();return}res.setHeader('Content-Type',require('./mime.cjs')(file));res.end(fs.readFileSync(file))});
async function fixture(page){await page.evaluate(()=>{
 clearInput();wormIntro=null;started=true;paused=false;gameOver=false;mode='pvp';activeTeam=0;activeIdx=[0,0];turnWorm=null;turnEnding=false;attackCommitted=false;turnLocked=false;retreatUntil=0;deploymentRetreatUntil=0;combatTasks=[];pendingEmissions=0;settledSince=null;
 playerWeapon='bazooka';directTurnGuide=null;directShot=null;lastDirectShot=null;directTurnNotice=null;lastDirectTimeoutTurn=0;directCpuTurnHealth=null;turnUsedWeapon=false;
 projectiles=[];walkers=[];mines=[];crates=[];girders=[];rope=null;jetpack=false;particles=[];explosions=[];damageLabels=[];injuredWorms=[];shotFocus=null;injuryZoom=null;selected='bazooka';targetMode=null;targetPoint=null;shotgunRemain=0;aim=0;facing=1;wind=0;sudden=false;
 WW=2600;WH=900;waterY=780;terrain.width=WW;terrain.height=WH;tctx.clearRect(0,0,WW,WH);tctx.fillStyle='#527d3b';tctx.fillRect(0,500,WW,400);refreshTerrainCollision();
 teams.forEach((t,i)=>{t.ammo={...defaultAmmo};t.worms=[{team:i,idx:0,name:i?'NPC1':'내캐릭1',x:i?600:300,y:491,vx:0,vy:0,r:9,hp:100,alive:true,onGround:true,hurt:0}]});turnWorm=current();turnSec=120;turnStart=gameNow;turnNo=1;cameraZoom=1;initialBattleView=false;overview=false;previewFit=false;shotPreviewCache=null;camera.x=0;camera.y=160;camera.manualUntil=Infinity;ui.overlay.style.display='none';ui.toast.classList.remove('show');updateHUD();
})}
async function verifyCpuTurns(page){
 await fixture(page);
 const attack=await page.evaluate(()=>{
   mode='cpu';selectWeapon('shotgun');activeTeam=1;beginTurn();
   const start=turnStart,initial=turnLeft;
   let fired=null,handoff=null;
   for(let i=0;i<720&&isCPU();i++){
     gameNow+=FIXED_DT*1000;
     update(FIXED_DT,gameNow);
     if(fired===null&&projectiles.length)fired=gameNow-start;
     if(turnEnding&&handoff===null)handoff={
       unsettled:combatUnsettled(),presenting:presentationPending(),at:gameNow
     };
   }
   return {initial,fired,handoff,nextTeam:activeTeam,nextWeapon:selected,gap:handoff&&turnStart-handoff.at,
     result:directTurnNotice?.text};
 });
 assert.equal(attack.initial,5);
 assert.ok(attack.fired>0&&attack.fired<5000,JSON.stringify(attack));
 assert.equal(attack.handoff?.unsettled,false);
 assert.equal(attack.handoff.presenting,false);
 assert.equal(attack.nextTeam,0);
 assert.equal(attack.nextWeapon,'shotgun');
 assert.match(attack.result,/컴퓨터 결과 · (내 팀 체력|상대 체력|두 팀 체력)/);
 assert.ok(attack.gap>=0&&attack.gap<=17,JSON.stringify(attack));
 pass('CPU fires within five seconds and hands back control with the chosen player weapon');

 await fixture(page);
 const deadline=await page.evaluate(()=>{
   mode='cpu';difficulty='normal';activeTeam=1;beginTurn();
   const start=turnStart;
   cancelCombat(aiTimer);
   gameNow=start+4500;
   cpuShoot();
   const scheduled=Math.round(combatTasks[0]?.at-start);
   gameNow=start+5200;
   update(FIXED_DT,gameNow);
   const skipped=turnEnding&&turnLeft===0&&!turnUsedWeapon&&projectiles.length===0;
   gameNow+=FIXED_DT*1000;
   update(FIXED_DT,gameNow);
   return {scheduled,skipped,playerControls:canMoveCurrent(),notice:directTurnNotice?.text};
 });
 assert.deepEqual(deadline,{scheduled:5150,skipped:true,playerControls:true,notice:'컴퓨터가 이번 차례를 넘겼어요.'});
 pass('A delayed CPU firing task misses its deadline and passes without attacking');
}
async function verifyDirectShotFeedback(page){
 await fixture(page);
 const result=await page.evaluate(()=>{
   mode='cpu';wind=0;aim=0;facing=1;
   const shooter=current();
   teams[0].worms.push({...shooter,idx:1,name:'내캐릭2',x:shooter.x+100});
   const preview=traceShot(shooter,'bazooka',.12,aim,facing);
   directTurnGuide={x:shooter.x,moved:false,aimed:true,shortPressUntil:0,retry:false};
   turnUsedWeapon=false;directShot=null;
   fireStart();gameNow+=GUIDED_HOLD_MS-50;fireEnd();
   const shortPressBlocked=!turnUsedWeapon&&!directShot&&!projectiles.length;
   fireStart();gameNow+=GUIDED_HOLD_MS+1;fireEnd();
   const step=()=>{gameNow+=FIXED_DT*1000;update(FIXED_DT,gameNow)};
   for(let i=0;i<120&&!directShot.landing;i++)step();
   const resultText=describeDirectShot(directShot);
   for(let i=0;i<480&&retreatUntil<=gameNow;i++)step();
   const resultBeforeRetreat=directShot.result;
   damage(shooter,1);
   for(let i=0;i<480&&!isCPU();i++)step();
   cancelCombat(aiTimer);nextTurn(0);step();
   const passNotice=directBattleHint(battlePhase());
   gameNow+=3300;
   const map=document.getElementById('lastDirectShotMap');
   const pixels=map.getContext('2d').getImageData(0,0,map.width,map.height).data;
   let launchMarker=false,landingMarker=false;
   for(let i=0;i<pixels.length;i+=4){
     if(pixels[i]===255&&pixels[i+1]===173&&pixels[i+2]===156)launchMarker=true;
     if(pixels[i]===255&&pixels[i+1]===228&&pixels[i+2]===155)landingMarker=true;
   }
   return {shortPressBlocked,forecast:preview.hitTeam,resultText,passNotice,next:directBattleHint(battlePhase()),
     resultBeforeRetreat,recorded:lastDirectShot?.result,quickAngles:!simpleAngles.hidden,
     launch:lastDirectShot?.origin,forecastLaunch:preview.points[0],launchMarker,landingMarker,
     horizontalDistance:Math.abs(lastDirectShot.landing.x-lastDirectShot.origin.x),
     distanceText:document.getElementById('lastDirectShotDistance').textContent};
 });
 assert.equal(result.shortPressBlocked,true);
 assert.equal(result.forecast,0);
 assert.match(result.resultText,/아군에 맞았어요 · 내 팀 체력 −\d+/);
 assert.match(result.passNotice,/컴퓨터가 이번 차례를 넘겼어요/);
 assert.match(result.next,/지난 발 · 아군 피격 · 점선 끝을 아군에서 멀리 옮겨요/);
 assert.match(result.recorded,/0° · 힘 12% · 아군에 맞았어요 · 내 팀 체력 −\d+/);
 assert.equal(result.recorded,result.resultBeforeRetreat);
 assert.equal(result.quickAngles,true);
 assert.deepEqual(result.launch,result.forecastLaunch);
 assert.ok(result.launchMarker&&result.landingMarker);
 assert.equal(result.distanceText,`가로 거리 ${(Math.round(result.horizontalDistance)/10).toFixed(1)}칸`);
 pass('The shot preview identifies a friendly hit, and the next player turn recalls the actual result');
}
async function verifyTimeoutRetry(page){
 await fixture(page);
 const result=await page.evaluate(()=>{
   mode='cpu';turnSec=60;
   const step=ms=>{gameNow+=ms;update(FIXED_DT,gameNow);updateHUD()};
   step(60000);step(650);
   cancelCombat(aiTimer);nextTurn(0);step(20);
   step(8000);
   const retry=directTurnGuide?.retry,unselected=battleHint.textContent;
   setAimElevation(60);
   const aimed=battleHint.textContent;
   fireStart();
   const holding=document.getElementById('fireCoach').textContent;
   step(GUIDED_HOLD_MS+30);
   const release=document.getElementById('fireCoach').textContent;
   fireEnd();
   return {retry,unselected,aimed,holding,release,shot:directShot?.angle};
 });
 assert.equal(result.retry,true);
 assert.match(result.unselected,/시간이 끝나 못 쐈어요.*30°나 60°/);
 assert.match(result.aimed,/눌렀다가 떼어요/);
 assert.equal(result.holding,'누르고 있어요');
 assert.equal(result.release,'이제 떼면 발사');
 assert.equal(result.shot,60);
 pass('After a missed turn, the step-by-step guide persists through aiming and a successful retry');
}
async function verifyAirstrikeReport(page){
 await fixture(page);
 const result=await page.evaluate(()=>{
   mode='cpu';turnUsedWeapon=false;directShot=null;
   const previous={angle:30,power:38};lastDirectShot=previous;
   selectWeapon('airstrike');fireStart();
   for(const [x,y] of [[-30,250],[WW,250],[500,-1],[500,WH],[NaN,250]])useTarget(x,y);
   const rejected={ammo:teams[0].ammo.airstrike,targetMode,used:turnUsedWeapon,emissions:pendingEmissions,report:directShot};
   const warning=document.getElementById('targetPrompt').textContent;
   useTarget(280,475);
   const forecast=getAirstrikeForecast();
   const staged={ammo:teams[0].ammo.airstrike,used:turnUsedWeapon,emissions:pendingEmissions,
     ally:forecast.ally,count:forecast.landings.length,confirm:!document.getElementById('targetConfirm').hidden};
   cancelTargetSelection();
   const cancelled={ammo:teams[0].ammo.airstrike,targetMode,point:targetPoint};
   fireStart();
   useTarget(1200,475);
   confirmAirstrike();
   const step=()=>{gameNow+=FIXED_DT*1000;update(FIXED_DT,gameNow)};
   for(let i=0;i<900&&!isCPU();i++)step();
   cancelCombat(aiTimer);nextTurn(0);step();
   const record=lastDirectShot;
   const map=document.getElementById('lastDirectShotMap');
   document.getElementById('lastDirectShotBtn').click();
   const dialog=document.getElementById('lastDirectShotDialog');
   const dialogResult={title:document.getElementById('lastDirectShotTitle').textContent,
     angle:document.getElementById('lastDirectShotAngle').hidden,distance:document.getElementById('lastDirectShotDistance').hidden};
   dialog.close();
   return {rejected,warning,staged,cancelled,ammo:teams[0].ammo.airstrike,replaced:record!==previous,record,dialogResult,
     label:map.getAttribute('aria-label')};
 });
 assert.deepEqual(result.rejected,{ammo:1,targetMode:'airstrike',used:false,emissions:0,report:null});
 assert.match(result.warning,/전장 안.*다시 골라요/);
 pass('An out-of-world airstrike target keeps the charge and the active targeting state');
 assert.deepEqual(result.staged,{ammo:1,used:false,emissions:0,ally:true,count:7,confirm:true});
 assert.deepEqual(result.cancelled,{ammo:1,targetMode:null,point:null});
 pass('An airstrike previews seven arrivals and friendly risk without spending a round until confirmed');
 assert.equal(result.ammo,0);
 assert.equal(result.replaced,true);
 assert.equal(result.record.type,'airstrike');
 assert.deepEqual(result.record.target,{x:1200,y:475});
 assert.equal(result.record.landings.length,7);
 assert.ok(result.record.landings.every(landing=>landing.event==='terrain'));
 assert.match(result.record.result,/별똥지원 · 7발 · 땅 7발/);
 assert.deepEqual(result.dialogResult,{title:'지난 공격',angle:true,distance:true});
 assert.match(result.label,/포탄 7발의 실제 도착점/);
 pass('An airstrike replaces the previous shot and maps the selected target and all seven landings');
}
async function verifyInplayRecords(page){
 await fixture(page);
 const result=await page.evaluate(()=>{
   mode='cpu';selected='shotgun';aim=-30;shotgunRemain=2;shootShotgun(current(),.35);
   aim=-60;shootShotgun(current(),1);updateHUD();
   const exit=document.getElementById('directExitMark').textContent;
   const during=canEndCurrentTurn(),tip=directShotNextTip(directShot);
   const step=()=>{gameNow+=FIXED_DT*1000;update(FIXED_DT,gameNow)};
   for(let i=0;i<400&&retreatUntil<=gameNow;i++)step();
   const after=canEndCurrentTurn(),whileRetreating=retreatUntil>gameNow;
   requestPlayerEndTurn();step();
   const goneToCpu=isCPU(),shot=lastDirectShot;
   cancelCombat(aiTimer);nextTurn(0);step();
   selectWeapon('drill');dropDrill();
   for(let i=0;i<700&&!canEndCurrentTurn();i++)step();
   requestPlayerEndTurn();step();
   return {exit,tip,during,after,whileRetreating,goneToCpu,shot,drill:lastDirectShot};
 });
 assert.equal(result.exit,'↑');
 assert.equal(result.tip,'각도를 조금 낮춰 봐요.');
 assert.equal(result.during,false);
 assert.equal(result.after,true);
 assert.equal(result.whileRetreating,true);
 assert.equal(result.goneToCpu,true);
 assert.equal(result.shot.firstShot.angle,30);
 assert.equal(result.shot.angle,60);
 assert.equal(result.shot.fixedPower,true);
 assert.equal(result.drill.weapon,'drill');
 assert.equal(result.drill.turn,3);
 assert.match(result.drill.result,/회전말뚝이 땅을 파고 내려갔어요/);
 pass('Vertical exits and fixed-power guidance match the shot and a settled retreat can end early');
 pass('Both shotgun rounds survive handoff, and the next tool replaces the older record');
}
async function verifyBlastForecast(page){
 await fixture(page);
 const result=await page.evaluate(()=>{
   mode='cpu';aim=-8;
   const shooter=current();shooter.x=320;
   teams[1].worms[0].x=950;
   const ally={...shooter,idx:1,name:'내캐릭2',x:598};
   teams[0].worms.push(ally);
   tctx.fillRect(550,380,35,120);refreshTerrainCollision();
   charging=true;chargeAt=gameNow-480;
   const warning=getShotPreview();
   ally.x=710;
   const clear=getShotPreview();
   shooter.x=520;
   const ownRisk=getShotPreview();
   updateHUD();
   const ownHint=document.getElementById('battleHint').textContent;
   shooter.x=320;
   ally.x=598;
   fireEnd();
   for(let i=0;i<120&&!directShot.landing;i++){
     gameNow+=FIXED_DT*1000;update(FIXED_DT,gameNow);
   }
   return {event:warning.end.event,direct:warning.hitTeam,blast:warning.blast,clear:clear.blast?.ally,ownRisk:ownRisk.blast,ownHint,
     landing:directShot.landing?.event,allyDamage:100-ally.hp};
 });
 assert.equal(result.direct,null);
 assert.deepEqual(result.blast,{radius:58,self:false,ally:true});
 assert.equal(result.clear,false);
 assert.deepEqual(result.ownRisk,{radius:58,self:true,ally:false});
 assert.match(result.ownHint,/내 봇도 폭발에 맞을 수 있어요/);
 assert.equal(result.event,'terrain');
 assert.equal(result.landing,result.event);
 assert.ok(result.allyDamage>0);
 pass('A predicted ground blast warns about nearby allies even without a direct collision');
}
(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const base='http://127.0.0.1:'+server.address().port+'/';
 const channel=process.env.WORMFRONT_BROWSER_CHANNEL;browser=await chromium.launch({headless:true,...(channel&&channel!=='chromium'?{channel}:{})});
 const context=await browser.newContext({viewport:{width:1280,height:720},serviceWorkers:'block'});await context.addInitScript(()=>{window.requestAnimationFrame=()=>0});
 const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));await page.goto(base);await page.waitForFunction(()=>artReady);
 await verifyCpuTurns(page);
 await verifyDirectShotFeedback(page);
 await verifyAirstrikeReport(page);
 await verifyInplayRecords(page);
 await verifyTimeoutRetry(page);
 await verifyBlastForecast(page);
 const rejectCases=[['owner',300,491],['enemy',600,491],['terrain',900,520],['terrain at edge',950,495],['left bounds',20,300],['right bounds',2590,300],['water',900,770],['top bounds',900,20],['NaN',NaN,300],['Infinity',Infinity,300]];
 for(const[name,x,y]of rejectCases){await fixture(page);const result=await page.evaluate(({x,y})=>{selected='girder';fireStart();const ammo=teams[0].ammo.girder;useTarget(x,y);return{count:girders.length,ammo:teams[0].ammo.girder===ammo,target:targetMode,locked:turnLocked,blocked:bodyBlocked(current(),current().x,current().y)}},{x,y});assert.deepEqual(result,{count:0,ammo:true,target:'girder',locked:false,blocked:false});pass('Reject '+name+' placement without ammo loss, trapped units or ending targeting')}
 await fixture(page);const overlap=await page.evaluate(()=>{girders=[{x:900,y:300,w:110,h:10}];selected='girder';fireStart();useTarget(940,300);return{count:girders.length,ammo:teams[0].ammo.girder,target:targetMode}});assert.deepEqual(overlap,{count:1,ammo:3,target:'girder'});pass('Reject overlapping platforms');
 await fixture(page);const valid=await page.evaluate(()=>{selected='girder';fireStart();useTarget(900,300);return{g:girders[0],ammo:teams[0].ammo.girder,committed:attackCommitted,target:targetMode,blocked:teams.some(t=>t.worms.some(w=>bodyBlocked(w,w.x,w.y)))}});assert.deepEqual(valid,{g:{x:900,y:300,w:110,h:10},ammo:2,committed:true,target:null,blocked:false});pass('Valid placement spends one charge and preserves ordinary attack settlement');
 await fixture(page);const landing=await page.evaluate(()=>{girders=[{x:900,y:400,w:110,h:10}];const w=current();w.x=900;w.y=380;w.onGround=false;for(let i=0;i<120;i++)wormStep(w,FIXED_DT);return{ground:w.onGround,above:w.y<395,clear:!bodyBlocked(w,w.x,w.y),hp:w.hp}});assert.deepEqual(landing,{ground:true,above:true,clear:true,hp:100});pass('Worms can still land safely on a platform');
 await fixture(page);observations.obstacles=await page.evaluate(()=>{const w=current(),enemy=teams[1].worms[0];w.y=enemy.y=300;girders=[{x:450,y:300,w:110,h:10}];const rocket=traceShot(w,'bazooka',1,0,1),shot=traceShotgun(w,1,0,1),wire=traceRope(w,0,1);shotgunRemain=1;shootShotgun(w,1);return{rocket:rocket.end,shot:shot.end,wire:wire.end,hp:enemy.hp,previewMatches:Math.hypot(shot.end.x-shotFocus.x,shot.end.y-shotFocus.y)<1e-9}});assert.equal(observations.obstacles.rocket.event,'terrain');assert.equal(observations.obstacles.shot.event,'terrain');assert.equal(observations.obstacles.wire.event,'anchor');assert.equal(observations.obstacles.hp,100);assert.ok(observations.obstacles.previewMatches);pass('Rocket, shotgun and wire share platform collision, and shotgun preview matches its actual stop');
 await fixture(page);const anchor=await page.evaluate(()=>{const w=current();w.y=300;girders=[{x:450,y:300,w:110,h:10}];selected='rope';toggleRope();const attached=rope&&pointBlocked(rope.ax,rope.ay);wormStep(w,FIXED_DT);return{attached:!!attached,retained:!!rope}});assert.deepEqual(anchor,{attached:true,retained:true});pass('Wire attaches to a platform and keeps its valid anchor');
 await fixture(page);const clear=await page.evaluate(()=>{current().y=teams[1].worms[0].y=300;shotgunRemain=1;shootShotgun(current(),1);return teams[1].worms[0].hp});assert.equal(clear,75);pass('Unobstructed shotgun damage remains 25');
 await fixture(page);await page.evaluate(()=>{selected='girder';fireStart();updateHUD()});await page.mouse.move(300,331);assert.equal(await page.evaluate(()=>girderPlacement(targetPoint.x,targetPoint.y).valid),false);await page.evaluate(()=>render(0));await page.screenshot({path:path.join(out,'girder-invalid.png')});await page.mouse.click(300,331);assert.equal(await page.evaluate(()=>girders.length),0);await page.mouse.move(900,200);assert.equal(await page.evaluate(()=>girderPlacement(targetPoint.x,targetPoint.y).valid),true);await page.evaluate(()=>render(0));await page.screenshot({path:path.join(out,'girder-valid.png')});await page.mouse.click(900,200);assert.equal(await page.evaluate(()=>girders.length),1);pass('Mouse preview uses the same validity check as trusted placement clicks');
 await fixture(page);observations.ballistics=await page.evaluate(()=>{let combinations=0,maxDelta=0;for(const type of ['bazooka','grenade','banana','sacred','cluster','mortar','homing'])for(const ang of [-13,0,30,45,60,90])for(const face of [-1,1])for(const power of [.12,.55,1])for(const breeze of [-.04,.05]){wind=breeze;const target=type==='homing'?{x:600,y:491}:null,trace=traceShot(current(),type,power,-ang,face,target),p=createBallistic(type,current(),power,-ang,face,target);let event;for(let i=0;i<Math.ceil(ballisticRules[type].life/FIXED_DT)+1;i++){event=advanceBallistic(p,FIXED_DT);if(event)break}maxDelta=Math.max(maxDelta,Math.hypot(trace.end.x-p.x,trace.end.y-p.y));if(trace.end.event!==event)throw Error('Prediction event differs');combinations++}return{combinations,maxDelta}});assert.deepEqual(observations.ballistics,{combinations:504,maxDelta:0});pass('All 504 trajectory cases retain matching prediction and flight endpoints');await context.close();
 const touch=await browser.newContext({viewport:{width:844,height:390},isMobile:true,hasTouch:true,serviceWorkers:'block'});await touch.addInitScript(()=>{window.requestAnimationFrame=()=>0});const tp=await touch.newPage();tp.on('pageerror',e=>errors.push(e.message));await tp.goto(base);await fixture(tp);await tp.evaluate(()=>{const w=current();w.x=420;w.y=400;w.onGround=false;camera.y=200;selected='girder';fireStart();updateHUD()});await tp.touchscreen.tap(420,200);assert.equal(await tp.evaluate(()=>girders.length),0);assert.equal(await tp.evaluate(()=>teams[0].ammo.girder),3);await tp.touchscreen.tap(640,200);assert.equal(await tp.evaluate(()=>girders.length),1);assert.equal(await tp.evaluate(()=>teams[0].ammo.girder),2);pass('Trusted mobile taps reject overlap and place a valid platform');await touch.close();
 const good={id:'kept',savedAt:'2026-10-29T00:00:00Z',mode:'pvp',turns:1,seconds:1,winner:0,teams:[{name:'A',hp:100,survivors:1},{name:'B',hp:0,survivors:0}]};
 for(const[name,raw,kept]of [['null team',JSON.stringify({version:1,matches:[{...good,teams:[null,null]},good,null,42]}),1],['invalid root',JSON.stringify({version:1,matches:{}}),0],['invalid JSON','{broken',0]]){
  const c=await browser.newContext({viewport:{width:1280,height:720},serviceWorkers:'block'});await c.addInitScript(raw=>{localStorage.setItem('wormfront.results.v1',raw);window.frameRequests=0;const raf=window.requestAnimationFrame;window.requestAnimationFrame=(...args)=>{frameRequests++;return raf(...args)}},raw);const p=await c.newPage();p.on('pageerror',e=>errors.push(e.message));await p.goto(base);await p.waitForFunction(()=>window.frameRequests>0);assert.equal(await p.evaluate(()=>matchHistory.length),kept);assert.equal(await p.evaluate(()=>localStorage.getItem(STORAGE_KEYS.results)),raw);assert.ok(await p.evaluate(()=>blockedStorageKeys.has(STORAGE_KEYS.results)));pass(name+': startup continues and preserves the unreadable original');
  await p.click('#twoPlayerStart');await p.click('#skipIntro');await p.evaluate(()=>{teams[1].worms.forEach(w=>{w.alive=false;w.hp=0;w.death=null});finishGame()});assert.equal(await p.evaluate(()=>matchHistory.length),kept+1);assert.equal(await p.evaluate(()=>localStorage.getItem(STORAGE_KEYS.results)),raw);pass(name+': new results remain available in memory without overwriting the original');
  await p.evaluate(()=>returnToStart());await p.click('#homeSupport > summary');await p.click('#homeHistory');await p.click('#clearHistory');await p.click('#clearHistory');assert.equal(await p.evaluate(()=>localStorage.getItem(STORAGE_KEYS.results)),null);assert.equal(await p.evaluate(()=>blockedStorageKeys.has(STORAGE_KEYS.results)),false);await p.click('#historyClose');await p.click('#twoPlayerStart');await p.click('#skipIntro');await p.evaluate(()=>{teams[1].worms.forEach(w=>{w.alive=false;w.hp=0;w.death=null});finishGame()});assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem(STORAGE_KEYS.results)).matches.length),1);pass(name+': explicit history reset restores normal persistence');await c.close();
 }
 assert.deepEqual(errors,[]);pass('No JavaScript errors across placement, collision and recovery tests');
})().catch(error=>{tests.push({name:'Gameplay safety verification',pass:false,error:error.stack});console.error(error);process.exitCode=1}).finally(async()=>{if(browser)await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));fs.writeFileSync(path.join(out,'gameplay-safety.json'),JSON.stringify({tests,errors,observations},null,2));console.log(JSON.stringify({checks:tests.length,failed:tests.filter(t=>!t.pass),errors,observations}))});
