'use strict';

/* ---------------- Render ---------------- */
function drawSky(){
  const theme=getMapTheme(),scenic=artImages[theme.file];if(scenic){const scale=Math.max(VW/scenic.width,VH/scenic.height),dw=scenic.width*scale,dh=scenic.height*scale;ctx.drawImage(scenic,(VW-dw)/2,(VH-dh)/2,dw,dh);if(sudden){ctx.fillStyle='rgba(57,39,74,.4)';ctx.fillRect(0,0,VW,VH)}}
  if(!scenic){
  const g=ctx.createLinearGradient(0,0,0,VH);g.addColorStop(0,sudden?'#4c5979':theme.sky[0]);g.addColorStop(.62,sudden?'#81879e':theme.sky[1]);g.addColorStop(1,theme.sky[1]);ctx.fillStyle=g;ctx.fillRect(0,0,VW,VH);
  const sunWorld=WW*.78;const sx=sunWorld-camera.x*.12;ctx.fillStyle=sudden?'rgba(242,226,178,.66)':'rgba(255,232,182,.92)';ctx.beginPath();ctx.arc(sx,VH*.16,33,0,Math.PI*2);ctx.fill();
  ctx.fillStyle=sudden?'rgba(220,224,232,.56)':'rgba(220,236,225,.30)';
  for(const c of clouds){const x=c.x-camera.x*.55,y=c.y-camera.y*.2,s=c.s;if(x<-120||x>VW+120)continue;ctx.beginPath();ctx.ellipse(x,y,42*s,16*s,0,0,Math.PI*2);ctx.ellipse(x+28*s,y-8*s,27*s,18*s,0,0,Math.PI*2);ctx.ellipse(x-27*s,y-5*s,25*s,14*s,0,0,Math.PI*2);ctx.fill()}
  }
  const sy=(waterY-camera.y)*cameraZoom;const sea=ctx.createLinearGradient(0,sy,0,VH);sea.addColorStop(0,theme.water[0]);sea.addColorStop(1,theme.water[1]);ctx.fillStyle=sea;ctx.fillRect(0,sy,VW,VH-sy);
  ctx.strokeStyle='rgba(255,255,255,.5)';ctx.lineWidth=2;ctx.beginPath();for(let x=0;x<VW;x+=12){const y=sy+Math.sin((x+camera.x+worldTime*.05)*.04)*2;x?ctx.lineTo(x,y):ctx.moveTo(x,y)}ctx.stroke()
}
function drawTerrain(){ctx.drawImage(terrain,camera.x,camera.y,VW/cameraZoom,VH/cameraZoom,0,0,VW/cameraZoom,VH/cameraZoom)}
function drawWorm(w){drawExplorer(w)}
function strokeShotPath(points,color,width,dash=[]){
  ctx.strokeStyle=color;ctx.lineWidth=width/cameraZoom;ctx.setLineDash(dash.map(n=>n/cameraZoom));ctx.beginPath();
  points.forEach((p,i)=>i?ctx.lineTo(screenX(p.x),screenY(p.y)):ctx.moveTo(screenX(p.x),screenY(p.y)));
  ctx.stroke();ctx.setLineDash([]);
}
function trajectoryLabelPosition(x,y,width,minY=93,maxY=VH-149){
  const direct=isDirectCpuBattle();
  const blocked=teams.flatMap(t=>t.worms).filter(w=>w.alive).map(w=>{
    const px=screenX(w.x)*cameraZoom,py=screenY(w.y)*cameraZoom;
    const offset=(VH<=320&&(initialBattleView||wormIntro?.overview)?18:0)-Math.max(0,(cameraZoom-1)*34);
    const half=Math.max(25,ctx.measureText(w.name).width/2+6);
    return{left:px-half,right:px+half,top:py+offset-77,bottom:direct?py+12:py+offset-38};
  });
  const guide=direct?aimGuideState():null;
  if(direct)blocked.push(...battleHudLayout().rects);
  if(guide){
    const size=guide.radius+42;
    blocked.push({left:guide.x-(guide.facing<0?size:26),right:guide.x+(guide.facing>0?size:26),
      top:guide.y-size,bottom:guide.y+14});
  }
  const offsets=[[0,-24],[0,25],[width/2+15,0],[-width/2-15,0],[0,-48],[0,49]];
  if(guide)offsets.push([width+50,-30],[-width-50,-30],[width+50,20],[-width-50,20]);
  for(const [dx,dy] of offsets){
    const cx=clamp(x+dx,12+width/2,VW-12-width/2),cy=clamp(y+dy,minY,Math.max(minY,maxY));
    if(!blocked.some(b=>cx-width/2<b.right&&cx+width/2>b.left&&cy-11<b.bottom&&cy+11>b.top))return{x:cx,y:cy};
  }
  if(!direct)return null;
  return findClearHudPoint(x,y,{left:12+width/2,right:VW-12-width/2,top:minY,bottom:Math.max(minY,maxY)},
    {halfWidth:width/2,above:11,below:11},blocked);
}
function drawTrajectory(){
  if(['move','angle'].includes(practice?.firstStep))return;
  if(readingLessonAngle()&&!practice.angleRevealed&&!previewFit)return;
  if(practice?.showPrevious){
    drawPracticeTrack(practice.previous,true);
  }
  if(practice?.complete){
    ctx.save();
    strokeShotPath(practice.prediction.points,'#ffe49b',6,[6,6]);ctx.restore();
    drawPracticeTrack(practice,false);return;
  }
  const trace=getShotPreview();if(!trace)return;
  ctx.save();
  if(trace.blast){
    const {radius,self,ally}=trace.blast;
    ctx.fillStyle=self||ally?'rgba(255,120,100,.22)':'rgba(255,214,120,.13)';
    ctx.strokeStyle=self||ally?'#ffab98':'#ffd884';
    ctx.lineWidth=1.8/cameraZoom;ctx.setLineDash([4/cameraZoom,3/cameraZoom]);
    ctx.beginPath();ctx.arc(screenX(trace.end.x),screenY(trace.end.y),radius,0,Math.PI*2);
    ctx.fill();ctx.stroke();
  }
  strokeShotPath(trace.points,'rgba(255,228,155,.95)',2.2,[5,5]);
  const rawX=screenX(trace.end.x)*cameraZoom,rawY=screenY(trace.end.y)*cameraZoom;
  const area=previewFit&&hud.root.classList.contains('soloFlightView')?soloFlightBounds:null;
  const top=area?.top??86,bottom=area?.bottom??Math.max(87,VH-136);
  const direct=isDirectCpuBattle(),offscreen=rawX<0||rawX>VW||rawY<0||rawY>VH;
  const x=direct&&!offscreen?rawX:clamp(rawX,18,VW-18),y=direct&&!offscreen?rawY:clamp(rawY,top,bottom);
  const outside=direct?offscreen:x!==rawX||y!==rawY;
  ctx.scale(1/cameraZoom,1/cameraZoom);ctx.lineWidth=2;
  ctx.save();ctx.translate(x,y);
  if(outside){
    ctx.rotate(Math.atan2(rawY-y,rawX-x));
    ctx.fillStyle='#9edbff';ctx.strokeStyle='#12334a';ctx.beginPath();
    ctx.moveTo(9,0);ctx.lineTo(-7,-7);ctx.lineTo(-4,0);ctx.lineTo(-7,7);
    ctx.closePath();ctx.fill();ctx.stroke();
  }else{
    ctx.strokeStyle='#ffe49b';ctx.beginPath();ctx.arc(0,0,7,0,Math.PI*2);
    ctx.moveTo(-11,0);ctx.lineTo(11,0);ctx.moveTo(0,-11);ctx.lineTo(0,11);ctx.stroke();
  }
  ctx.restore();
  ctx.font='700 10px system-ui';
  const label={water:'물에 닿을 곳',bounds:'전장 밖',range:'가장 먼 곳',anchor:'줄이 걸릴 곳',worm:'맞을 곳',fuse:'터질 곳',terrain:'떨어질 곳',limit:'예상 경로 끝'}[trace.end.event]||'도착할 곳';
  const contact=isDirectCpuBattle()&&trace.hitTeam===0?'아군에 닿을 곳':
    trace.blast?.self?(trace.blast.ally?'내 팀 폭발 위험':'내 봇 폭발 위험'):trace.blast?.ally?'아군 폭발 위험':label;
  const text=(outside&&(!direct||trace.end.event!=='bounds')?'화면 밖 · ':'')+contact;
  const width=Math.min(VW-24,ctx.measureText(text).width+18);
  const position=trajectoryLabelPosition(x,y,width,area?top+10:93,area?bottom-10:VH-149);
  if(position){
    ctx.fillStyle='#102a3bed';ctx.beginPath();ctx.roundRect(position.x-width/2,position.y-11,width,22,6);ctx.fill();
    ctx.fillStyle=outside?'#9edbff':'#ffe49b';ctx.textAlign='center';ctx.textBaseline='middle';
    ctx.fillText(text,position.x,position.y);
  }
  ctx.restore();
}
function drawGirderPreview(){
  if(targetMode!=='girder'||!targetPoint||paused||gameOver)return;
  const placement=girderPlacement(targetPoint.x,targetPoint.y),g=placement.girder;if(!g)return;
  const color=placement.valid?'#55e6a8':'#ff6677',label=placement.valid?'설치 가능':'설치 불가';
  ctx.save();ctx.translate(screenX(g.x),screenY(g.y));ctx.fillStyle=placement.valid?'#55e6a855':'#ff667755';ctx.strokeStyle=color;ctx.lineWidth=2/cameraZoom;
  ctx.fillRect(-g.w/2,-g.h/2,g.w,g.h);ctx.strokeRect(-g.w/2,-g.h/2,g.w,g.h);
  ctx.scale(1/cameraZoom,1/cameraZoom);ctx.font='700 12px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';
  const width=ctx.measureText(label).width+16,y=g.h*cameraZoom/2+16;ctx.fillStyle='#102a3bf2';ctx.fillRect(-width/2,y-10,width,20);ctx.fillStyle=color;ctx.fillText(label,0,y);ctx.restore();
}
function drawAirstrikePreview(){
  const forecast=getAirstrikeForecast();if(!forecast)return;
  ctx.save();
  ctx.fillStyle=forecast.ally?'#fd95773d':'#ffdc7933';
  ctx.strokeStyle=forecast.ally?'#ffbca5':'#ffe49b';
  ctx.lineWidth=1.8/cameraZoom;ctx.setLineDash([4/cameraZoom,3/cameraZoom]);
  for(const point of forecast.blasts){
    ctx.beginPath();ctx.arc(screenX(point.x),screenY(point.y),forecast.radius,0,Math.PI*2);ctx.fill();ctx.stroke();
  }
  ctx.setLineDash([]);
  const x=screenX(targetPoint.x),y=screenY(targetPoint.y),radius=9/cameraZoom;
  ctx.beginPath();ctx.arc(x,y,radius,0,Math.PI*2);
  ctx.moveTo(x-radius*1.5,y);ctx.lineTo(x+radius*1.5,y);
  ctx.moveTo(x,y-radius*1.5);ctx.lineTo(x,y+radius*1.5);ctx.stroke();
  ctx.restore();
}
function drawObjects(){
  for(const c of crates){if(c.taken)continue;const x=screenX(c.x),y=screenY(c.y);if(x<-20||x>VW+20)continue;ctx.save();ctx.translate(x,y);ctx.fillStyle=c.type==='health'?'#5bd17a':'#b88449';ctx.fillRect(-9,-9,18,18);ctx.strokeStyle='#fff8';ctx.strokeRect(-9,-9,18,18);ctx.fillStyle='#fff';ctx.font='10px system-ui';ctx.textAlign='center';ctx.fillText(c.type==='health'?'+':'?',0,4);ctx.restore()}
  for(const m of mines){if(!m.armed)continue;const x=screenX(m.x),y=screenY(m.y);const art=ART_MANIFEST.icons.mine;if(drawArt(art.file,art.bounds,x-10,y-7,20,12)){if(m.timer>0){ctx.fillStyle='#ff5757';ctx.beginPath();ctx.arc(x,y-5,3,0,Math.PI*2);ctx.fill()}continue}ctx.fillStyle=m.timer>0?'#ff5a5f':'#303845';ctx.beginPath();ctx.arc(x,y,6,0,Math.PI*2);ctx.fill();ctx.fillStyle='#eee';ctx.fillRect(x-1,y-10,2,5)}
  ctx.fillStyle='#778497';for(const g of girders){ctx.save();ctx.translate(screenX(g.x),screenY(g.y));ctx.fillRect(-g.w/2,-g.h/2,g.w,g.h);ctx.strokeStyle='#c5ced8';ctx.strokeRect(-g.w/2,-g.h/2,g.w,g.h);ctx.restore()}
  drawGirderPreview();drawAirstrikePreview();
  if(rope){const w=current();if(w){ctx.strokeStyle='#eee7cb';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(screenX(rope.ax),screenY(rope.ay));ctx.lineTo(screenX(w.x),screenY(w.y));ctx.stroke()}}
  for(const o of walkers){const x=screenX(o.x),y=screenY(o.y),a=ART_MANIFEST.icons.sheep;ctx.save();ctx.translate(x,y);ctx.scale(Math.sign(o.vx)||1,1);if(!drawArt(a.file,a.bounds,-16,-23,32,29)){ctx.fillStyle='#f5a443';ctx.fillRect(-12,-16,24,12);ctx.fillStyle='#133647';ctx.beginPath();ctx.arc(-7,-1,4,0,Math.PI*2);ctx.arc(7,-1,4,0,Math.PI*2);ctx.fill()}ctx.restore()}
}
function projectileFuse(p){return ['grenade','banana','sacred','cluster','dynamite'].includes(p.type)&&p.life>0?String(Math.max(1,Math.ceil(p.life))):null}
function drawProjectile(p){
  if(p.trail?.length>1){ctx.save();ctx.strokeStyle='rgba(255,223,154,.72)';ctx.lineWidth=3/cameraZoom;ctx.lineCap='round';ctx.beginPath();p.trail.forEach((q,i)=>i?ctx.lineTo(screenX(q.x),screenY(q.y)):ctx.moveTo(screenX(q.x),screenY(q.y)));ctx.lineTo(screenX(p.x),screenY(p.y));ctx.stroke();ctx.restore()}
  const x=screenX(p.x),y=screenY(p.y),scale=Math.max(1.6,6/(Math.max(1,p.r)*cameraZoom));ctx.save();ctx.translate(x,y);ctx.scale(scale,scale);ctx.rotate(Math.atan2(p.vy,p.vx));let col='#4c5668';
  if(p.type==='grenade')col='#35633d';if(p.type==='banana')col='#75d7b1';if(p.type==='sacred')col='#f7f7f2';if(p.type==='cluster')col='#cf6f4e';if(p.type==='homing')col='#b8c8db';if(p.type==='mortar')col='#d89c4c';if(p.type==='mini')col='#ff8353';if(p.type==='air')col='#2b3039';if(p.type==='dynamite')col='#d33f3f';if(p.type==='drill')col='#abb2bb';
  const art=['grenade','sacred','dynamite'].includes(p.type)?ART_MANIFEST.icons[p.type]:null;if(art&&artImages[art.file]){const h=Math.max(14,p.r*3),ww=h*art.bounds.w/art.bounds.h;drawArt(art.file,art.bounds,-ww/2,-h/2,ww,h)}else{ctx.fillStyle=col;ctx.beginPath();ctx.arc(0,0,p.r,0,Math.PI*2);ctx.fill();}if(['bazooka','air','homing'].includes(p.type)){ctx.fillStyle='#ffae44';ctx.beginPath();ctx.moveTo(-p.r,0);ctx.lineTo(-p.r-10,rand(-3,3));ctx.lineTo(-p.r-2,4);ctx.fill()}if(p.type==='sacred'){ctx.strokeStyle='#ffd84e';ctx.lineWidth=2;ctx.beginPath();ctx.arc(0,-7,5,0,Math.PI*2);ctx.stroke()}ctx.restore();const fuse=projectileFuse(p);if(fuse){ctx.save();ctx.translate(x,y);ctx.scale(1/cameraZoom,1/cameraZoom);ctx.font='900 12px system-ui';ctx.textAlign='center';ctx.lineWidth=3;ctx.strokeStyle='#102337';ctx.strokeText(fuse,0,-18);ctx.fillStyle='#ffec9e';ctx.fillText(fuse,0,-18);ctx.restore()}
}
function drawEffects(){
  for(const e of explosions){const r=lerp(2,Math.max(e.max,(e.kind==='death'?38:30)/cameraZoom),1-e.life),x=screenX(e.x),y=screenY(e.y);ctx.save();ctx.globalAlpha=clamp(e.life,0,1);const g=ctx.createRadialGradient(x,y,0,x,y,Math.max(1,r));g.addColorStop(0,'#fffce5');g.addColorStop(.32,e.kind==='death'?'#b9ffeb':'#ffdb6b');g.addColorStop(1,'#f9792500');ctx.fillStyle=g;ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fill();ctx.strokeStyle=e.kind==='death'?'#a2ffe7':'#ffdd86';ctx.lineWidth=2.5/cameraZoom;ctx.beginPath();ctx.arc(x,y,r*.88,0,Math.PI*2);ctx.stroke();ctx.restore()}
  for(const p of particles){ctx.save();ctx.globalAlpha=clamp(p.life,0,1)*(p.kind==='smoke'?.28:1);ctx.fillStyle=p.color;if(p.kind==='smoke'){const r=Math.max(p.size,6/cameraZoom)*(1+(1-p.life/1.25)*.8);ctx.beginPath();ctx.arc(screenX(p.x),screenY(p.y),r,0,Math.PI*2);ctx.fill()}else{const s=Math.max(p.size,1.6/cameraZoom);ctx.fillRect(screenX(p.x),screenY(p.y),s,s)}ctx.restore()}
  for(const label of damageLabels){ctx.save();const short=VH<=320,sx=clamp(screenX(label.w?.x??label.x)*cameraZoom+24,28,VW-28),sy=clamp(screenY(label.w?.y??label.y)*cameraZoom-(short?74:92)-Math.min(label.rise||0,short?12:36),short?84:112,Math.max(short?84:112,VH-142));ctx.translate(sx/cameraZoom,sy/cameraZoom);ctx.scale(1/cameraZoom,1/cameraZoom);ctx.globalAlpha=Math.min(1,label.life*2);ctx.font=(short?'900 18px':'900 22px')+' system-ui';ctx.textAlign='center';ctx.lineWidth=4;ctx.strokeStyle='#122333';ctx.fillStyle='#fff0a6';ctx.strokeText('−'+label.amount,0,0);ctx.fillText('−'+label.amount,0,0);ctx.restore()}
}
function drawMini(){
  const mw=mini.width,mh=mini.height;mctx.clearRect(0,0,mw,mh);mctx.fillStyle='#79c9f6';mctx.fillRect(0,0,mw,mh);
  mctx.drawImage(terrain,0,0,WW,WH,0,0,mw,mh);
  const wy=waterY/WH*mh;mctx.fillStyle='rgba(21,110,173,.72)';mctx.fillRect(0,wy,mw,mh-wy);
  for(let t=0;t<2;t++)for(const w of teams[t].worms)if(w.alive){mctx.fillStyle=teams[t].color;mctx.beginPath();mctx.arc(w.x/WW*mw,w.y/WH*mh,3,0,Math.PI*2);mctx.fill()}
  mctx.strokeStyle='#fff';mctx.lineWidth=2;mctx.strokeRect(camera.x/WW*mw,camera.y/WH*mh,VW/cameraZoom/WW*mw,VH/cameraZoom/WH*mh)
}
function render(dt){
  let sx=0,sy=0;if(cameraShake>0){sx=rand(-cameraShake,cameraShake);sy=rand(-cameraShake,cameraShake);}
  ctx.save();ctx.translate(sx,sy);drawSky();ctx.save();ctx.scale(cameraZoom,cameraZoom);drawTerrain();drawObjects();drawTrajectory();drawAimGuide();
  const active=isDirectCpuBattle()&&!isCPU()?current():null;
  for(const team of teams)for(const bot of team.worms)if(bot!==active)drawWorm(bot);
  if(active)drawWorm(active);
  for(const p of projectiles)drawProjectile(p);drawEffects(dt);ctx.restore();ctx.restore();drawMini();
  if(paused){ctx.fillStyle='rgba(5,8,14,.55)';ctx.fillRect(0,0,VW,VH);ctx.fillStyle='#fff';ctx.font='900 38px system-ui';ctx.textAlign='center';ctx.fillText('일시정지',VW/2,VH/2)}
}
