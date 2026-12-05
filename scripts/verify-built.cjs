const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url'),{chromium}=require('playwright');
const root=path.resolve(__dirname,'..'),site=path.join(root,'release/site'),out=path.join(root,'test-results');
fs.mkdirSync(out,{recursive:true});
const tests=[],errors=[],missing=[],remoteRequests=[];let browser;
const pass=name=>tests.push({name,pass:true});
const hash=data=>crypto.createHash('sha256').update(data).digest('hex');
const server=http.createServer((req,res)=>{
  const pathname=new URL(req.url,'http://local').pathname;
  if(!pathname.startsWith('/Worms/')){res.writeHead(404);res.end();return}
  const relative=decodeURIComponent(pathname.slice('/Worms/'.length))||'index.html',file=path.resolve(site,relative);
  if(!file.startsWith(site+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404);res.end();return}
  res.setHeader('Content-Type',require('./mime.cjs')(file));res.end(fs.readFileSync(file));
});
function watch(page,base){
  page.on('pageerror',e=>errors.push(e.message));
  page.on('response',r=>{if(r.status()>=400)missing.push(r.url())});
  page.on('request',r=>{if(/^https?:/.test(r.url())&&!r.url().startsWith(base))remoteRequests.push(r.url())});
}
async function battle(page,name,touch){
  await page.click('#twoPlayerStart');
  await page.waitForFunction(()=>!document.getElementById('wormIntro').hidden);
  await page.click('#skipIntro');await page.selectOption('#aimPreset','60');await page.click('#aimPlus');
  assert.equal(await page.locator('#aimCurrent').textContent(),'61°');pass(name+': start, intro and precise aiming');
  await page.click('#previewFitBtn');assert.equal(await page.locator('#previewFitBtn').getAttribute('aria-pressed'),'true');
  if(touch){const fire=await page.locator('[data-act="fire"]').boundingBox();assert.ok(fire);await page.touchscreen.tap(fire.x+fire.width/2,fire.y+fire.height/2)}
  else{await page.keyboard.down('Space');await page.waitForTimeout(200);await page.keyboard.up('Space')}
  assert.equal(await page.locator('#previewFitBtn').getAttribute('aria-pressed'),'false');pass(name+': trusted input fires and exits trajectory view');
  await page.click('#pauseBtn');assert.ok((await page.locator('#pauseBtn').textContent()).includes('계속하기'));
  await page.click('#pauseBtn');await page.click('#quitBtn');await page.click('#quitConfirm');
  assert.equal(await page.locator('#overlay').evaluate(el=>getComputedStyle(el).display),'flex');pass(name+': pause, resume and return to home');
}
async function verifyQuickBattle(page,name,touch){
  for(const selector of ['#firstPlay','#practiceStart','#lessonStart']){
    assert.equal(await page.locator(selector).isVisible(),false);
  }
  const start=page.locator('#start');
  assert.match(await page.locator('#homeCpuGoal').innerText(),/상대 봇을 모두 탈락시키면 이겨요/);
  if(touch)await start.tap();else await start.click();
  assert.deepEqual(await page.evaluate(()=>({
    mode,activeTeam,turnNo,canMove:canMoveCurrent(),intro:!!wormIntro,practice:!!practice
  })),{mode:'cpu',activeTeam:0,turnNo:1,canMove:true,intro:false,practice:false});
  assert.equal(await page.locator('#timer').innerText(),'60초');
  assert.match(await page.locator('#battleHint').innerText(),/이동/);
  await page.click('[data-simple-angle="60"]');
  const oldFacing=await page.evaluate(()=>({facing,x:current().x}));
  if(touch)await page.locator('#flipAim').tap();else await page.click('#flipAim');
  assert.deepEqual(await page.evaluate(()=>({facing,x:current().x})),{facing:-oldFacing.facing,x:oldFacing.x});
  assert.match(await page.locator('#aimReadout').innerText(),/발사 · 60°/);
  assert.match(await page.locator('#battleHint').innerText(),touch?/날아갈 길 보기를 눌러요|발사 버튼을 눌렀다가 떼어요/:/스페이스바를 눌렀다가 떼어요/);
  await page.click('#aimDetailsBtn');
  assert.ok(await page.locator('#aimPreset').isVisible());
  await page.locator('#aimPreset').focus();
  await page.keyboard.press('ArrowUp');
  assert.match(await page.locator('#battleHint').innerText(),/Enter로 조준을 끝내요/);
  await page.keyboard.press('Enter');
  assert.equal(await page.evaluate(()=>document.activeElement===canvas&&aim===-45),true);
  await page.keyboard.press('Enter');
  assert.equal(await page.locator('#pairSkipDialog').isVisible(),false);
  await page.click('#aimDetailsBtn');
  await page.click('#overviewBtn');
  await page.evaluate(()=>panCamera(30,10));
  assert.equal(await page.evaluate(()=>overview),true);
  assert.equal(await page.locator('#followBtn').isVisible(),false);
  assert.match(await page.locator('#battleHint').innerText(),/차례 시간은 계속 줄어요/);
  assert.equal(await page.evaluate(()=>canMoveCurrent()||canJumpCurrent()||canAimCurrent()),false);
  const mapPosition=await page.evaluate(()=>current().x);
  await page.locator('#game').focus();await page.keyboard.press('Space');
  await page.keyboard.down('ArrowLeft');await page.waitForTimeout(180);await page.keyboard.up('ArrowLeft');
  assert.equal(await page.evaluate(()=>current().x),mapPosition);
  assert.equal(await page.evaluate(()=>canFireCurrent()||charging||projectiles.length>0),false);
  await page.click('#returnToAim');
  assert.equal(await page.evaluate(()=>overview),false);
  await page.keyboard.press('Space');
  assert.match(await page.locator('#battleHint').innerText(),/꾹 눌러야 힘이 차요/);
  assert.equal(await page.evaluate(()=>!canFireCurrent()||turnUsedWeapon||projectiles.length>0),false);
  const controlsOverlap=await page.evaluate(()=>{
    const fire=document.querySelector('[data-act="fire"]').getBoundingClientRect();
    const angles=document.getElementById('angleControls').getBoundingClientRect();
    return fire.left<angles.right&&fire.right>angles.left&&fire.top<angles.bottom&&fire.bottom>angles.top;
  });
  assert.equal(controlsOverlap,false,name+': the angle and fire controls must not overlap');
  const fire=await page.locator('[data-act="fire"]').boundingBox();
  const y=fire.y+fire.height/2;
  await page.mouse.move(fire.x+fire.width/2,y);await page.mouse.down();
  await page.waitForFunction(()=>charging&&gameNow-chargeAt>=180,undefined,{timeout:3500});
  await page.mouse.move(fire.x-16,y);await page.mouse.up();
  assert.equal(await page.evaluate(()=>charging||turnUsedWeapon||projectiles.length>0),false);
  assert.match(await page.locator('#battleHint').innerText(),/발사를 취소했어요/);
  assert.match(await page.locator('#aimReadout').innerText(),/미리보기 힘 12%/);
  await page.locator('#game').focus();await page.keyboard.down('Space');
  await page.waitForFunction(()=>charging&&shotPower()>=.25,undefined,{timeout:3500});
  const chargeStarted=await page.evaluate(()=>chargeAt);
  if(touch)await page.locator('[data-simple-angle="30"]').tap();else await page.click('[data-simple-angle="30"]');
  assert.equal(await page.evaluate(at=>aim===-30&&charging&&chargeAt===at,chargeStarted),true);
  await page.click('#previewFitBtn');
  assert.equal(await page.evaluate(at=>previewFit&&charging&&chargeAt===at,chargeStarted),true);
  assert.match(await page.locator('#aimReadout').innerText(),/현재 힘/);
  await page.click('#followBtn');
  assert.equal(await page.evaluate(at=>!previewFit&&charging&&chargeAt===at,chargeStarted),true);
  await page.waitForFunction(()=>document.getElementById('fireButtonText').textContent==='100%',undefined,{timeout:3500});
  assert.match(await page.locator('#fireCoach').innerText(),/최대 힘 · 떼면 발사/);
  await page.waitForFunction(()=>charging&&shotPower()===1,undefined,{timeout:3500});
  assert.ok(await page.evaluate(()=>gameNow-chargeAt>=2500));
  await page.keyboard.press('Escape');await page.keyboard.up('Space');
  assert.equal(await page.evaluate(()=>charging||paused||turnUsedWeapon),false);
  assert.match(await page.locator('#battleHint').innerText(),/발사를 취소했어요/);
  await page.click('#aimDetailsBtn');
  await page.locator('#game').focus();await page.keyboard.down('Space');
  await page.waitForFunction(()=>charging&&shotPower()>=.25,undefined,{timeout:3500});
  const fineCharge=await page.evaluate(()=>chargeAt);
  assert.equal(await page.locator('#aimPreset').isDisabled(),true);
  if(touch)await page.locator('#aimPlus').tap();else await page.click('#aimPlus');
  assert.equal(await page.evaluate(at=>aim===-31&&charging&&chargeAt===at,fineCharge),true);
  await page.keyboard.press('Escape');await page.keyboard.up('Space');
  await page.click('#aimDetailsBtn');
  await page.evaluate(()=>{turnStart=gameNow-(turnSec-2)*1000});
  await page.waitForFunction(()=>document.getElementById('battleHint').textContent.includes('시간 안에 눌렀다 떼어요'));
  await page.click('#quitBtn');await page.click('#quitConfirm');
  pass(name+': one click starts the player’s 60-second turn against the CPU');
}
async function verifyCompactBattleControls(page,touch){
  const original=page.viewportSize();
  await page.setViewportSize(touch?{width:500,height:320}:{width:800,height:600});
  await page.waitForFunction(()=>VW===innerWidth&&VH===innerHeight);
  await page.click('#start');
  if(touch){
    await page.locator('[data-simple-angle="30"]').tap();
    await page.evaluate(()=>{
      announceDirectTurn('끝점이 화면 밖이에요. 다른 손가락으로 날아갈 길 보기를 눌러요 · 버튼 밖에서 떼면 취소.');
      updateHUD();
    });
    const hint=await page.locator('#battleHint').boundingBox();
    const endTurn=await page.locator('#endTurnBtn').boundingBox();
    const readout=await page.locator('#aimReadout').boundingBox();
    assert.ok(hint&&endTurn&&endTurn.y+endTurn.height<=hint.y,'The compact turn button must clear the guidance');
    assert.ok(readout&&hint.x+hint.width<=readout.x,'The compact aim readout must clear the guidance');
    await page.locator('#endTurnBtn').tap();
    const skip=page.locator('#pairSkipDialog[open]');
    await skip.waitFor({state:'visible'});
    await skip.locator('button[value="aim"]').tap();
    await page.waitForFunction(()=>turnNo===1&&canAimCurrent());
    pass('500 × 320 shows first-shot guidance and opens the turn confirmation without overlap');
    await page.locator('#previewFitBtn').tap();
    await page.waitForFunction(()=>previewFit);
    await page.locator('#followBtn').tap();
    await page.waitForFunction(()=>!previewFit&&canFireCurrent());
    pass('500 × 320 touch restores the bot camera from the upper return button');
    for(const weapon of ['airstrike','jetpack']){
      await page.locator('#weaponPickerBtn').tap();
      await page.locator('[data-weapon-option="'+weapon+'"]').tap();
      await page.waitForFunction(id=>selected===id&&canFireCurrent(),weapon);
      await page.locator('[data-act="fire"]').tap();
      if(weapon==='airstrike'){
        await page.waitForFunction(()=>targetMode==='airstrike');
        const tip=await page.locator('#targetTip').boundingBox(),follow=await page.locator('#followBtn').boundingBox();
        const fire=await page.locator('[data-act="fire"]').boundingBox();
        assert.ok(tip&&follow&&fire&&follow.y+follow.height<=fire.y&&fire.y+fire.height<=tip.y);
        await page.locator('#targetCancel').tap();
        await page.waitForFunction(()=>!targetMode&&teams[0].ammo.airstrike===1);
      }else{
        await page.waitForFunction(()=>jetpack);
        const hint=await page.locator('#battleHint').boundingBox(),descend=await page.locator('[data-act="descend"]').boundingBox();
        assert.ok(hint&&descend&&descend.x+descend.width<=hint.x);
        assert.match(await page.locator('#fireCoach').innerText(),/연료 [1-5]초/);
        await page.locator('[data-act="fire"]').tap();
        await page.waitForFunction(()=>!jetpack);
      }
    }
    pass('500 × 320 touch keeps targeting, camera and flight controls separate and active');
  }else{
    await page.click('#historyBtn');
    await page.locator('#historyDialog[open]').waitFor();
    await page.click('#historyClose');
    await page.waitForFunction(()=>canFireCurrent());
    const fire=await page.locator('[data-act="fire"]').boundingBox();
    assert.ok(fire);
    await page.mouse.move(fire.x+fire.width/2,fire.y+fire.height/2);
    await page.mouse.down();
    await page.waitForFunction(()=>charging&&document.querySelector('[data-act="fire"]').dataset.release==='ready',undefined,{timeout:3500});
    assert.match(await page.locator('#fireCoach').innerText(),/이제 떼면 발사/);
    await page.mouse.up();
    await page.waitForFunction(()=>turnUsedWeapon&&!previewFit);
    pass('800 × 600 desktop fires when the center of the fire button is held and released');
  }
  await page.click('#quitBtn');await page.click('#quitConfirm');
  await page.setViewportSize(original);
  await page.waitForFunction(()=>VW===innerWidth&&VH===innerHeight);
}
async function verifySoloRecovery(page){
  await page.setViewportSize({width:667,height:375});
  await page.click('#homeSupport > summary');
  await page.click('#firstPlay');
  await page.click('#skipFirstGuide');
  await page.click('[data-act="fire"]');
  await page.click('#practiceCompare');
  await page.click('#previewFitBtn');
  await page.waitForFunction(()=>previewFit&&practice?.previous&&getShotPreview());
  const plot=await page.evaluate(()=>{
    const points=[...practice.previous.path,...getShotPreview().points];
    const xs=points.map(point=>screenX(point.x)*cameraZoom);
    const ys=points.map(point=>screenY(point.y)*cameraZoom);
    return {left:Math.min(...xs),right:Math.max(...xs),top:Math.min(...ys),bottom:Math.max(...ys)};
  });
  assert.ok(plot.left>=0&&plot.right<=667&&plot.top>=0&&plot.bottom<=375);
  assert.ok(plot.right-plot.left>120&&plot.bottom-plot.top>45,'Both arcs should remain large enough to distinguish');
  await page.click('[data-act="fire"]');
  await page.locator('#practiceResult[open]').waitFor();
  const fits=await page.locator('#trajectoryFigure').evaluate(canvas=>{
    const rect=canvas.getBoundingClientRect(),area=canvas.closest('#practiceResultScroll').getBoundingClientRect();
    return rect.top>=area.top-1&&rect.bottom<=area.bottom+1;
  });
  assert.ok(fits,'The result chart should fit above the actions');
  assert.match(await page.locator('#lessonFinding').innerText(),/60°.*높.*비슷/);
  pass('Solo mobile preview and comparison fit with both trajectories visible');
  await page.click('#resultSoloBattle');
  const targetPower=page.locator('#firstBattleExamplePower');
  await targetPower.waitFor({state:'visible'});
  const slider=await targetPower.boundingBox();
  assert.ok(slider);
  await targetPower.tap({position:{x:slider.width-2,y:slider.height/2}});
  assert.equal(await page.locator('#firstBattleAimExample').innerText(),'내 목표 100%');
  await page.click('#firstBattleGo');
  await page.click('[data-simple-angle="60"]');
  assert.match(await page.locator('#aimReadout').innerText(),/내 목표 100%.*현재 힘 12%/);
  // Advance the active turn to its deadline. The game loop opens and saves the choice.
  await page.evaluate(()=>{turnStart=gameNow-turnSec*1000});
  await page.locator('#firstBattleTimeout').waitFor();
  await page.reload();
  await page.click('#homeSupport > summary');
  await page.click('#homeShortBattleResume');
  await page.locator('#firstBattleTimeout').waitFor();
  assert.equal(await page.locator('#timer').innerText(),'0초');
  assert.equal(await page.evaluate(()=>-aim),60);
  await page.click('#firstBattlePractice');
  await page.click('[data-act="fire"]');
  const flight=await page.evaluate(()=>{
    const shot=practice.prediction;
    return {phase:readShortBattleCheckpoint()?.phase,
      fired:{angle:shot.angle,power:shot.powerValue,face:shot.face,origin:practice.origin}};
  });
  assert.equal(flight.phase,'practiceFlight');
  await page.reload();
  await page.click('#homeSupport > summary');
  await page.click('#homeShortBattleResume');
  await page.waitForFunction(()=>!!practice?.impact);
  const replayed=await page.evaluate(()=>{
    const shot=practice.prediction;
    return {angle:shot.angle,power:shot.powerValue,face:shot.face,origin:practice.origin};
  });
  assert.deepEqual(replayed,flight.fired);
  const impact=await page.evaluate(()=>practice.impact);
  await page.reload();
  await page.click('#homeSupport > summary');
  await page.click('#homeShortBattleResume');
  await page.waitForFunction(()=>practice?.complete);
  assert.deepEqual(await page.evaluate(()=>practice.impact),impact);
  assert.equal(await page.locator('#timeoutPracticeReturn').isVisible(),true);
  pass('The power target, timeout choice, launched practice shot and impact survive offline reloads');
}
(async()=>{
  const manifest=JSON.parse(fs.readFileSync(path.join(root,'release/manifest.json'),'utf8'));
  const version=fs.readFileSync(path.join(root,'index.html'),'utf8').match(/name="wormfront-version" content="(\d+)"/)[1];
  const order=JSON.parse(fs.readFileSync(path.join(root,'scripts/source-order.json'),'utf8'));
  const versionedAssets=['styles/game.css','ys-install.js','ys-qr.js',...order];
  assert.equal(manifest.version,version);
  const actual=fs.readdirSync(site,{recursive:true}).filter(f=>fs.statSync(path.join(site,f)).isFile()).map(f=>f.split(path.sep).join('/')).sort();
  assert.deepEqual(actual,manifest.files.map(f=>f.file).sort(),'Unexpected or missing files in release/site');
  for(const row of manifest.files){
    const data=fs.readFileSync(path.join(site,row.file));assert.equal(data.length,row.bytes,row.file);assert.equal(hash(data),row.sha256,row.file);
    const source=row.file==='offline/wormfront.html'?`dist/wormfront-stage${version}-offline.html`:row.file;
    const original=fs.readFileSync(path.join(root,source));
    if(['index.html','sw.js'].includes(row.file)){
      let unversioned=data.toString('utf8');
      for(const file of versionedAssets){
        const versioned='./'+file+'?v='+version;
        assert.ok(unversioned.includes(versioned),row.file+' is missing the current asset URL for '+file);
        unversioned=unversioned.replaceAll(versioned,'./'+file);
      }
      assert.equal(hash(Buffer.from(unversioned)),hash(original),row.file+' differs beyond versioned asset URLs');
    }else assert.equal(hash(data),hash(original),row.file+' differs from source');
  }
  pass('Built file set, version, sizes and SHA-256 match manifest and current inputs');
  const offline=fs.readFileSync(path.join(site,'offline/wormfront.html'),'utf8');
  assert.equal(/<script[^>]+src=|<link[^>]+rel="(?:stylesheet|manifest)"/.test(offline),false);
  for(const source of order)assert.ok(offline.includes(fs.readFileSync(path.join(root,source),'utf8')),'Stale offline script: '+source);
  assert.ok(offline.includes(fs.readFileSync(path.join(root,'styles/game.css'),'utf8')),'Stale offline CSS');
  pass('Standalone embeds every current game script and stylesheet');
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const base='http://127.0.0.1:'+server.address().port+'/Worms/';
  const channel=process.env.WORMFRONT_BROWSER_CHANNEL;
  browser=await chromium.launch({headless:true,...(channel&&channel!=='chromium'?{channel}:{})});
  for(const profile of [{name:'desktop',viewport:{width:1280,height:720}},{name:'phone',viewport:{width:844,height:390},hasTouch:true,isMobile:true}]){
    const context=await browser.newContext(profile);
    await context.addInitScript(()=>{Element.prototype.requestFullscreen=undefined;Element.prototype.webkitRequestFullscreen=undefined});
    const page=await context.newPage();watch(page,base);await page.goto(base);await page.waitForFunction(()=>artReady);
    assert.equal(await page.locator('meta[name="wormfront-version"]').getAttribute('content'),version);
    assert.equal(await page.evaluate(()=>artFailures.length),0);
    await verifyQuickBattle(page,profile.name,profile.hasTouch);
    await verifyCompactBattleControls(page,profile.hasTouch);
    await battle(page,profile.name,profile.hasTouch);await page.screenshot({path:path.join(out,profile.name+'-home.png')});
    if(profile.hasTouch){
      await page.setViewportSize({width:390,height:844});await page.locator('#rotateNotice').waitFor({state:'visible'});assert.equal(await page.locator('#rotateNotice').isHidden(),false);
      await page.setViewportSize(profile.viewport);await page.locator('#rotateNotice').waitFor({state:'hidden'});pass('Phone orientation notice follows viewport changes');
    }
    await page.evaluate(()=>navigator.serviceWorker.ready);await page.waitForFunction(()=>!!navigator.serviceWorker.controller);
    const cached=await page.evaluate(async()=>{const c=await caches.open('worms-v'+document.querySelector('meta[name="wormfront-version"]').content);return (await c.keys()).map(r=>r.url)});
    assert.equal(cached.filter(url=>url.includes('/assets/images/')).length,30);
    for(const file of versionedAssets)assert.ok(cached.includes(base+file+'?v='+version),'Missing cached asset: '+file);
    await context.setOffline(true);await page.reload();await page.waitForFunction(()=>artReady);
    await page.click('#homeSupport > summary');await page.selectOption('#mapTheme','snow');await page.waitForFunction(()=>!document.getElementById('themePreviewImage').hidden);assert.equal(await page.evaluate(()=>artFailures.length),0);
    await battle(page,profile.name+' cached offline',profile.hasTouch);pass(profile.name+': first-visit cache retains all 30 images and unseen theme');
    if(profile.hasTouch)await verifySoloRecovery(page);
    await context.close();
  }
  const context=await browser.newContext({offline:true,viewport:{width:1280,height:720}}),page=await context.newPage();watch(page,base);
  await page.goto(pathToFileURL(path.join(site,'offline/wormfront.html')).href);await page.waitForFunction(()=>!document.getElementById('themePreviewImage').hidden);
  await battle(page,'standalone file',false);await context.close();pass('Standalone file works with network disabled');
  assert.deepEqual(errors,[]);assert.deepEqual(missing,[]);assert.deepEqual(remoteRequests,[]);pass('No JavaScript errors, missing responses or external network dependencies');
})().catch(error=>{tests.push({name:'Built artifact verification',pass:false,error:error.stack});console.error(error);process.exitCode=1}).finally(async()=>{
  if(browser)await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));
  fs.writeFileSync(path.join(out,'built.json'),JSON.stringify({tests,errors,missing,remoteRequests},null,2));
  console.log(JSON.stringify({checks:tests.length,failed:tests.filter(t=>!t.pass),errors,missing,remoteRequests}));
});
