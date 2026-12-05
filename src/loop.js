'use strict';

/* ---------------- Update ---------------- */
function update(dt,ts){
  worldTime=gameNow;if(!started||paused||gameOver){updateCamera(dt);return}
  if(practice?.complete){updateEffects(dt);return}
  ts=gameNow;runCombatTasks();
  if(pairNeedsReady||firstBattleNeedsReady||firstBattleTimeUp)return;
  if(sudden)waterY=Math.max(WH*.51,waterY-dt*1.55);
  if(!practice&&!turnLocked&&retreatUntil===0){
    turnLeft=Math.max(0,activeTurnSeconds()-(ts-turnStart)/1000);
    if(turnLeft===0){
      if(beginnerBattle&&activeTeam===0&&!turnUsedWeapon){
        if(charging&&!firstBattleReleaseUntil)firstBattleReleaseUntil=ts+FIRST_BATTLE_RELEASE_MS;
        if(!charging||ts>=firstBattleReleaseUntil){stopFirstBattleClock();return}
      }else{
        if(isDirectCpuBattle()&&!isCPU()&&!turnUsedWeapon){
          lastDirectTimeoutTurn=turnNo;
          announceDirectTurn('시간이 끝나 발사하지 못했어요. 컴퓨터 차례예요.');
        }
        nextTurn(isCPU()?0:600);
      }
    }
  }
  if(retreatUntil>0&&ts>=retreatUntil){retreatUntil=0;nextTurn(0)}
  if(!practice?.lesson&&!usesSimpleAngles()&&canAimCurrent()&&!keys.Shift){
    const before=aim;
    aim=Math.round(aim);
    if(keys.ArrowUp)aim=clamp(aim-1,-90,13);
    if(keys.ArrowDown)aim=clamp(aim+1,-90,13);
    if(directTurnGuide&&aim!==before)directTurnGuide.aimed=true;
  }
  if(keys.z&&!isCPU())panCamera(-6,0)
  if(keys.x&&!isCPU())panCamera(6,0)

  for(const t of teams)for(const wm of t.worms)wormStep(wm,dt);updateMines(dt);
  const processing=projectiles;projectiles=[];
  for(const p of processing){
    const ended=projectileStep(p,dt);rememberImpact(p.x,p.y);
    if(practice)trackPracticeShot(p,ended);
    if(!ended)projectiles.push(p)
  }
  if(practice?.completeAt&&gameNow>=practice.completeAt){finishPractice();return}
  walkers=walkers.filter(o=>{const ended=walkerStep(o,dt);rememberImpact(o.x,o.y);return !ended});
  updateDeaths();resolveCombat();
  if(!practice&&(!living(0).length||!living(1).length)&&!attackCommitted&&!combatUnsettled()&&!presentationPending())finishGame();
  updateEffects(dt);updateCamera(dt);updateSFX(dt)
}

function advanceFrame(elapsed){
  if(!started||paused||gameOver||pairNeedsReady||firstBattleNeedsReady||firstBattleTimeUp){physicsAccumulator=0;return 0}
  if(wormIntro){physicsAccumulator=0;advanceWormIntro(Math.max(0,Math.min(MAX_FRAME_DELTA,elapsed)));return 0}
  physicsAccumulator+=Math.max(0,Math.min(MAX_FRAME_DELTA,elapsed));
  let steps=0;
  while(physicsAccumulator+1e-9>=FIXED_DT){
    physicsAccumulator=Math.max(0,physicsAccumulator-FIXED_DT);gameNow+=FIXED_DT*1000;physicsSteps++;steps++;
    update(FIXED_DT,gameNow);
    if(paused||gameOver||pairNeedsReady||firstBattleNeedsReady||firstBattleTimeUp){physicsAccumulator=0;break}
  }
  return steps
}
function loop(ts){const now=Math.max(ts,last),elapsed=(now-last)/1000;last=now;advanceFrame(elapsed);if(started)updateHUD();render(Math.min(MAX_FRAME_DELTA,elapsed));requestAnimationFrame(loop)}
