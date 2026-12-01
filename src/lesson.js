'use strict';

const LESSON_POWER=.35;
const LESSON_KEY='wormfront.lesson.v1';
const CLASS_CARD_KEY='wormfront.class-card.v1';
const CLASS_CARD_ARCHIVE_KEY='wormfront.class-cards.v1';
const CLASS_CARD_LIMIT=12;
const lessonIntro=document.getElementById('lessonIntro');
const practiceResult=document.getElementById('practiceResult');
const classCardArchive=document.getElementById('classCardArchive');
const lessonBegin=document.getElementById('lessonBegin');
const observationInput=document.getElementById('practiceObservation');
const observationGroup=document.getElementById('practiceObservationGroup');
const soloObservationDone=document.getElementById('soloObservationDone');
const soloObservationStatus=document.getElementById('soloObservationStatus');
const soloObservationToggle=document.getElementById('soloObservationToggle');
const practiceResultScroll=document.getElementById('practiceResultScroll');
const soloResultMore=document.getElementById('soloResultMore');
const previousTrack={color:'#e3bbff',dash:[5,6],shape:'diamond'};
const currentTrack={color:'#72e4ff',dash:[],shape:'circle'};
let openSharedLesson=false;
let soloArchiveBack=null;
let pairAfterClose=false,nextGroupAfterCard=false;
let sharedLessonLink=false,sharedPairLimit=null,recentLesson=null,lessonStored=true;
let recentClassCard=null,classCards=[],unstoredClassCards=new Set();
let archiveSelectedCard=null,archiveFromLesson=false,returnToCardArchive=false;
let afterLessonIntro=null,shownResult=null,shownClassCard=null;
let afterPracticeResult=null;
let cardAfterPractice=null;

function readingLessonAngle(){
  return !!practice?.lesson&&!practice.previous&&!practice.prediction;
}
function validPracticeShot(shot,angle){
  const point=p=>p&&Number.isFinite(p.x)&&Number.isFinite(p.y)&&Math.abs(p.x)<=10000&&Math.abs(p.y)<=10000;
  const list=points=>Array.isArray(points)&&points.length>0&&points.length<=500&&points.every(point);
  const prediction=shot?.prediction,power=prediction?.powerValue;
  return prediction?.angle===angle&&Number.isFinite(power)&&power>=.12&&power<=1&&prediction.power===Math.round(power*100)&&
    point(shot.origin)&&point(shot.impact)&&point(shot.prediction.end)&&list(shot.path)&&list(shot.prediction.points);
}
function validLessonShot(shot,angle){return validPracticeShot(shot,angle)&&shot.prediction.powerValue===LESSON_POWER}
function validLessonDraft(saved){
  const guesses=[...lessonIntro.querySelectorAll('input')].map(choice=>choice.value);
  return saved?.version===1&&guesses.includes(saved.guess)&&Array.isArray(saved.shots)&&saved.shots.length<=2&&
    saved.shots.every((shot,i)=>validLessonShot(shot,[30,60][i]))&&typeof saved.observation==='string';
}
function readLessonCheckpoint(){
  const saved=readSaved(LESSON_KEY);
  if(!validLessonDraft(saved))return null;
  return {version:1,guess:saved.guess,shots:saved.shots,observation:saved.observation.slice(0,100)};
}
function validateClassCard(card){
  const labels=(list,min=2,max=min)=>Array.isArray(list)&&list.length>=min&&list.length<=max&&
    list.every(label=>typeof label==='string'&&label.length<=300);
  const validMark=mark=>mark&&[1,2,3,4].includes(mark.turn)&&validPairPoint(mark.landing)&&
    Object.hasOwn(PAIR_LANDING_LABELS,mark.landing.event);
  if(card?.version!==1||typeof card.id!=='string'||!/^[a-z0-9-]{1,80}$/i.test(card.id)||
    !Number.isFinite(Date.parse(card.completedAt))||!validLessonDraft(card.lesson)||card.lesson.shots.length!==2||
    typeof card.report?.title!=='string'||card.report.title.length>100||
    !labels(card.report.lines)||!labels(card.report.summary)||
    (card.report.turns!==undefined&&!labels(card.report.turns,1,4))||
    (card.report.map!==undefined&&(!validPairMapField(card.report.map?.field)||
      !Array.isArray(card.report.map.marks)||card.report.map.marks.length>4||!card.report.map.marks.every(validMark))))return null;
  card.lesson.observation=card.lesson.observation.slice(0,100);
  return card;
}
function readClassCards(){
  const archive=readSaved(CLASS_CARD_ARCHIVE_KEY);
  const cards=Array.isArray(archive)?archive.slice(0,CLASS_CARD_LIMIT):[readSaved(CLASS_CARD_KEY)];
  return cards.map(validateClassCard).filter(Boolean);
}
function persistClassCard(card){
  const previous=classCards.findIndex(existing=>existing.id===card.id);
  if(previous===-1)classCards=[card,...classCards].slice(0,CLASS_CARD_LIMIT);
  else classCards[previous]=card;
  recentClassCard=classCards[0];
  if(writeSaved(CLASS_CARD_ARCHIVE_KEY,classCards))unstoredClassCards.clear();
  else unstoredClassCards.add(card.id);
  updateClassCardAccess();
}
function saveClassCard(){
  if(!recentLesson?.shots[1])return;
  persistClassCard({
    version:1,id:matchId,completedAt:new Date().toISOString(),lesson:{...recentLesson},
    report:{
      title:'짝 대전 · 마지막 조준 발사 ('+turnNo+'/'+pairTurnLimit+'턴)',
      lines:pairLastShots.map(formatPairShot),
      summary:pairLastShots.map(formatPairShotSummary),
      ...(pairTurnLimit===4&&{turns:pairTurnHistory()}),
      ...(pairMapField&&{map:{field:pairMapField,marks:pairMapMarks()}})
    }
  });
}
function updateClassCardAccess(){
  document.getElementById('homeClassCard').hidden=!recentClassCard;
}
function openCardArchive(fromLesson=false){
  if(!classCards.length)return;
  archiveFromLesson=fromLesson;
  archiveSelectedCard=null;
  const list=document.getElementById('classCardList');
  list.replaceChildren();
  const format=new Intl.DateTimeFormat('ko-KR',{dateStyle:'medium',timeStyle:'medium'});
  for(const card of classCards){
    const item=document.createElement('li'),time=document.createElement('time'),button=document.createElement('button');
    time.dateTime=card.completedAt;time.textContent=format.format(new Date(card.completedAt));
    button.type='button';button.className='btn ghost';button.textContent='카드 열기';
    button.setAttribute('aria-label',time.textContent+' 결과 카드 열기');button.dataset.cardId=card.id;
    button.addEventListener('click',()=>{archiveSelectedCard=card;classCardArchive.close()});
    item.append(time,button);list.append(item);
  }
  openGameDialog(classCardArchive);
}
function persistLesson(draft){
  recentLesson=draft;
  lessonStored=writeSaved(LESSON_KEY,draft);
}
function saveLessonCheckpoint(){
  if(!practice?.lesson)return;
  const shots=[practice.previous,practice.complete?practice:null].filter(Boolean).map(serializePracticeShot);
  persistLesson({version:1,guess:practice.lesson.guess,shots,observation:practice.observation});
}
function serializePracticeShot({origin,impact,path,prediction}){return {origin,impact,path,prediction}}
function restorePracticeShot(shot,fieldHeight=820){
  const {origin,impact,path,prediction}=shot;
  return {origin,impact,path,prediction,fieldHeight,stats:measureTrajectory(shot)};
}
function openLessonDraft(draft){
  const previous=draft.shots[0]?restorePracticeShot(draft.shots[0]):null;
  startGame({
    training:true,previous,lockedPower:LESSON_POWER,startingAngle:previous?60:30,
    lesson:{guess:draft.guess,shared:sharedLessonLink}
  });
  practice.observation=draft.observation;
  if(draft.shots[1]){
    Object.assign(practice,restorePracticeShot(draft.shots[1]));
    turnLocked=true;
    finishPractice();
    showPracticeResult();
  }else saveLessonCheckpoint();
}

function showLessonChoice(fresh=false){
  const saved=!fresh&&!!recentLesson;
  const resumePair=!fresh&&!!recentPair;
  const differentLimit=resumePair&&sharedPairLimit&&sharedPairLimit!==recentPair.limit;
  document.getElementById('lessonSaved').hidden=!saved&&!resumePair;
  document.getElementById('lessonPrediction').hidden=saved||resumePair;
  document.getElementById('lessonClassCard').hidden=fresh||!recentClassCard;
  const replaceActivity=fresh&&(recentPair||(recentLesson&&recentLesson.shots.length<2));
  document.getElementById('lessonReplaceActivity').hidden=!replaceActivity;
  document.getElementById('lessonReplacementStatus').textContent='';
  if(replaceActivity){
    document.getElementById('lessonReplaceText').textContent=recentPair
      ?'첫 발 준비를 누르면 저장된 '+recentPair.limit+'턴 대전('+recentPair.turn+'턴 · '+(recentPair.team+1)+'P 차례)이 새 활동으로 바뀌어요.'
      :'첫 발 준비를 누르면 진행 중인 각도 탐구가 새 활동으로 바뀌어요.';
    document.getElementById('lessonKeepActivity').textContent=recentPair?'이전 대전으로 돌아가기':'이전 탐구로 돌아가기';
  }
  document.getElementById('pairSaved').hidden=!resumePair;
  pairResume.hidden=!resumePair;
  document.getElementById('lessonSavedText').hidden=!saved;
  document.getElementById('lessonResume').hidden=!saved;
  document.getElementById('lessonRestart').textContent=sharedPairLimit?'새 '+sharedPairLimit+'턴 활동 시작':'새 모둠 시작';
  if(sharedPairLimit)document.getElementById('lessonPairPreset').textContent=differentLimit
    ?'이 수업 링크의 새 활동은 '+sharedPairLimit+'턴으로 진행해요.'
    :'수업 링크 · 탐구를 마치면 '+sharedPairLimit+'턴 짝 대전을 해요.';
  if(resumePair){
    document.getElementById('pairSavedText').textContent='저장된 준비 화면 · '+recentPair.turn+'/'+recentPair.limit+'턴 · '+(recentPair.team+1)+'P 차례';
    pairResume.textContent=differentLimit?'이전 '+recentPair.limit+'턴 이어하기':(recentPair.team+1)+'P 준비부터 이어하기';
    document.getElementById('pairResumeStatus').textContent='';
  }
  if(saved){
    const howFar=['30° 발사 준비','30° 완료 · 60°부터 이어할 수 있어요.','30°·60° 비교 완료 · 관찰 내용을 다시 볼 수 있어요.'][recentLesson.shots.length];
    document.getElementById('lessonSavedText').textContent=howFar+(lessonStored?'':' 이 창에서만 이어할 수 있어요.');
    document.getElementById('lessonResume').textContent=recentLesson.shots.length===2?'탐구 결과 다시 보기':'이어하기';
  }
}
function openLessonIntro(fresh=false){
  if(orientationBlocked||lessonIntro.open)return;
  for(const choice of lessonIntro.querySelectorAll('input'))choice.checked=false;
  lessonBegin.disabled=true;
  showLessonChoice(fresh);
  openGameDialog(lessonIntro);
  lessonIntro.scrollTop=0;
}
function maybeOpenSharedLesson(){
  if(!openSharedLesson||orientationBlocked||started)return;
  openSharedLesson=false;
  openLessonIntro();
}
function initLessonSharing(){
  recentLesson=readLessonCheckpoint();
  recentPair=loadPairCheckpoint();
  classCards=readClassCards();recentClassCard=classCards[0]??null;updateClassCardAccess();
  const params=new URL(location.href).searchParams;
  sharedLessonLink=params.get('lesson')==='angle';
  const limit=params.get('turns');
  if(sharedLessonLink&&['2','4'].includes(limit)){
    sharedPairLimit=Number(limit);
    const preset=document.getElementById('lessonPairPreset');
    preset.hidden=false;
  }
  openSharedLesson=sharedLessonLink;
  maybeOpenSharedLesson();
  addEventListener('resize',maybeOpenSharedLesson);
  addEventListener('orientationchange',maybeOpenSharedLesson);
  window.visualViewport?.addEventListener('resize',maybeOpenSharedLesson);
}
function startPairBattle(){
  if(!practice?.complete||!practice.lesson||!practice.previous)return;
  if(practiceResult.open){
    pairAfterClose=true;
    practiceResult.close();
    return;
  }
  if(sharedPairLimit)startGame({pairPractice:true,pairTurns:sharedPairLimit});
  else openPairSetup();
}

function measureTrajectory(shot){
  const peak=shot.path.reduce((highest,point)=>point.y<highest.y?point:highest,shot.path[0]);
  return {
    peak,
    height:Math.max(0,shot.origin.y-peak.y)/10,
    distance:Math.abs(shot.impact.x-shot.origin.x)/10
  };
}
function arcMarker(context,x,y,shape,size){
  context.beginPath();
  if(shape==='diamond'){
    context.moveTo(x,y-size);context.lineTo(x+size,y);
    context.lineTo(x,y+size);context.lineTo(x-size,y);context.closePath();
  }else context.arc(x,y,size,0,Math.PI*2);
  context.fill();context.stroke();
}
function drawPracticeTrack(shot,previous){
  const {color,dash,shape}=previous?previousTrack:currentTrack;
  ctx.save();
  strokeShotPath(shot.path,color,3,dash);
  ctx.scale(1/cameraZoom,1/cameraZoom);
  const x=point=>screenX(point.x)*cameraZoom,y=point=>screenY(point.y)*cameraZoom;
  ctx.fillStyle=color;ctx.strokeStyle='#102b41';ctx.lineWidth=2;
  arcMarker(ctx,x(shot.impact),y(shot.impact),shape,previous?8:5);
  const peak=shot.stats.peak,px=x(peak)+(previous?-16:16),py=y(peak)-11;
  if(px>16&&px<VW-16&&py>48&&py<VH-18){
    ctx.font='800 12px system-ui';ctx.textAlign='center';
    ctx.lineWidth=4;ctx.strokeText(shot.prediction.angle+'°',px,py);ctx.fillText(shot.prediction.angle+'°',px,py);
  }
  ctx.restore();
}

function trajectoryRows(result){
  const shots=result.previous?[result.previous,result]:[result];
  return shots.map(shot=>({
    shot,
    angle:shot.prediction.angle,
    power:shot.prediction.power,
    powerValue:shot.prediction.powerValue,
    ...shot.stats,
    matched:dist(shot.prediction.end.x,shot.prediction.end.y,shot.impact.x,shot.impact.y)<2,
    style:shot===result?currentTrack:previousTrack
  }));
}
const cellTenths=value=>Math.round(value*10);
const cells=value=>(cellTenths(value)/10).toFixed(1)+'칸';
function resultCondition(rows){
  const equal=rows.every(row=>row.powerValue===rows[0].powerValue);
  return (equal?'공통 발사력 '+rows[0].power+'%':'발사력 '+rows.map(row=>row.power+'%').join(' / '))+' · 평지 · 바람 없음';
}
function explainLessonFinding(rows,guess){
  return '내 예상 '+guess+' · '+lessonComparison(rows);
}
function lessonComparison([a,b]){
  const heightDifference=cellTenths(a.height)-cellTenths(b.height);
  const distanceDifference=cellTenths(a.distance)-cellTenths(b.distance);
  const muchHigher=Math.max(a.height,b.height)>=1.5*Math.min(a.height,b.height);
  const height=heightDifference===0?'두 발의 높이가 같았어요':(heightDifference>0?a.angle:b.angle)+'°가 '+(muchHigher?'훨씬':'더')+' 높이 올라갔어요';
  if(distanceDifference!==0&&Math.abs(distanceDifference)<=.05*Math.max(cellTenths(a.distance),cellTenths(b.distance))){
    return '이번에는 '+height+'. 옆으로 간 거리는 비슷했어요.';
  }
  const distance=distanceDifference===0?'가로 거리는 같았어요':
    (distanceDifference>0?a.angle:b.angle)+'°가 가로로 '+cells(Math.abs(distanceDifference)/10)+' 더 멀리 갔어요';
  return '이번 발사에서는 '+height+'. '+distance+'.';
}
function wrapResultText(pen,text){
  const lines=[];
  let line='';
  for(const char of text){
    if(line&&pen.measureText(line+char).width>890){
      const lastSpace=line.lastIndexOf(' ');
      const end=lastSpace>0?lastSpace:line.length;
      lines.push(line.slice(0,end));
      line=line.slice(end).trimStart();
    }
    line+=char;
  }
  if(line)lines.push(line);
  return lines;
}
function drawLaunchAngles(pen,rows,left,top,bottom){
  const width=960-left,height=bottom-top;
  const directions=rows.map(({shot})=>shot.prediction.face??1);
  const sameDirection=directions.every(face=>face===directions[0]);
  const x=sameDirection?(directions[0]===1?left+22:936):left+width/2;
  const y=bottom-10,length=Math.min(height-38,sameDirection?width-66:width/2-24);
  pen.save();
  pen.strokeStyle='#52758a';pen.lineWidth=1.5;
  pen.beginPath();pen.moveTo(left,top);pen.lineTo(left,bottom+15);pen.stroke();
  pen.textAlign='center';pen.fillStyle='#fff2c2';pen.font='800 23px system-ui';
  pen.fillText('발사각 확대',left+width/2,top+19);
  pen.strokeStyle='#acbfcc';pen.lineWidth=2;
  pen.beginPath();pen.moveTo(left+12,y);pen.lineTo(944,y);pen.stroke();
  pen.font='700 19px system-ui';pen.fillStyle='#c7dbe9';
  pen.fillText('0°',sameDirection&&directions[0]===-1?left+22:934,y+23);
  rows.forEach(({angle,style},i)=>{
    const dx=directions[i]*Math.cos(angle*Math.PI/180),dy=-Math.sin(angle*Math.PI/180);
    pen.strokeStyle=style.color;pen.fillStyle=style.color;pen.lineWidth=4;pen.setLineDash(style.dash);
    pen.beginPath();pen.moveTo(x,y);pen.lineTo(x+dx*length,y+dy*length);pen.stroke();pen.setLineDash([]);
    pen.font='800 22px system-ui';pen.textAlign=directions[i]===1?'left':'right';
    pen.fillText(angle+'°',x+dx*length+directions[i]*5,y+dy*length+6);
  });
  pen.restore();
}
function drawResultFigure(surface,rows,note=null,pairReport=null,previewHeight=228){
  const preview=note===null&&!pairReport;
  surface.width=960;
  const pen=surface.getContext('2d');
  pen.font='600 20px system-ui';
  const pairLines=(pairReport?.turns??pairReport?.lines??[]).map(line=>wrapResultText(pen,line));
  const pairTextHeight=pairLines.reduce((height,lines)=>height+lines.length*26+10,0);
  surface.height=preview?previewHeight:pairReport?635+pairTextHeight+(pairReport.map?138:0):555;
  pen.fillStyle='#0c2639';pen.fillRect(0,0,surface.width,surface.height);
  if(!preview){
    pen.fillStyle='#fff2c2';pen.font='800 28px system-ui';pen.fillText('조준! 각도왕 · '+(pairReport?'수업 결과 카드':'탄도 비교'),30,41);
    pen.fillStyle='#d6e8f2';pen.font='600 19px system-ui';pen.fillText(resultCondition(rows)+' · 단위: 게임 칸',30,72);
    if(rows.length===2)pen.fillText(lessonComparison(rows),30,98,900);
  }

  const smallPlot=preview&&previewHeight<210;
  const top=preview?(smallPlot?29:37):rows.length===2?139:113;
  const bottom=preview?previewHeight-(smallPlot?32:64):295;
  const angleInset=rows.length===2&&rows.every(row=>[30,60].includes(row.angle));
  const right=angleInset?684:925,left=30;
  const xs=rows.flatMap(({shot})=>shot.path.map(p=>p.x-shot.origin.x));
  const ys=rows.flatMap(({shot})=>shot.path.map(p=>p.y-shot.origin.y));
  const minX=Math.min(0,...xs),maxX=Math.max(0,...xs),minY=Math.min(0,...ys),maxY=Math.max(0,...ys);
  const scale=Math.min((right-left-32)/Math.max(1,maxX-minX),(bottom-top)/Math.max(1,maxY-minY));
  const start=(left+right-(minX+maxX)*scale)/2,ground=bottom-maxY*scale;
  const getX=(point,shot)=>start+(point.x-shot.origin.x)*scale;
  const getY=(point,shot)=>ground+(point.y-shot.origin.y)*scale;
  pen.strokeStyle='#6c8799';pen.lineWidth=1.5;pen.beginPath();
  pen.moveTo(left,ground);pen.lineTo(right,ground);pen.stroke();
  pen.fillStyle='#c7dbe9';pen.font=preview?'600 20px system-ui':'600 15px system-ui';pen.fillText('출발',start-14,bottom+22);
  if(angleInset)drawLaunchAngles(pen,rows,712,top-20,bottom);
  rows.forEach(({shot,angle,peak,style},i)=>{
    const {color,dash,shape}=style;
    pen.strokeStyle=color;pen.lineWidth=4;pen.setLineDash(dash);
    pen.beginPath();pen.moveTo(start,ground);
    shot.path.forEach(point=>pen.lineTo(getX(point,shot),getY(point,shot)));
    pen.stroke();pen.setLineDash([]);
    const x=getX(shot.impact,shot),y=getY(shot.impact,shot);
    const labelX=clamp(x+(smallPlot?(i?15:-110):-25+i*45),left+15,right-25);
    const labelY=bottom+(!smallPlot&&i?44:22);
    pen.strokeStyle=color;pen.lineWidth=1.5;pen.beginPath();pen.moveTo(x,y);pen.lineTo(labelX,labelY-8);pen.stroke();
    pen.strokeStyle='#0c2639';pen.fillStyle=color;
    arcMarker(pen,x,y,shape,shape==='diamond'?9:5);
    pen.font=preview?'800 23px system-ui':'800 16px system-ui';
    const endLabel=angle+(smallPlot?'° 도착':'° 떨어진 곳');
    pen.fillText(endLabel,Math.min(labelX+4,right-pen.measureText(endLabel).width),labelY);
    const topLabel=angle+(smallPlot?'°':'° 가장 높은 곳');
    const peakX=clamp(getX(peak,shot)+(i?18:-18),left,right-pen.measureText(topLabel).width),peakY=getY(peak,shot)-11;
    pen.lineWidth=5;pen.strokeText(topLabel,peakX,peakY);pen.fillText(topLabel,peakX,peakY);
  });
  if(!preview)rows.forEach(({angle,power,height,distance,style},i)=>{
    const x=30+i*450;
    pen.fillStyle=style.color;pen.font='800 21px system-ui';pen.fillText(angle+'° · 힘 '+power+'%',x,365);
    pen.fillStyle='#eef6fc';pen.font='600 18px system-ui';pen.fillText('최고 높이 '+cells(height)+'   가로 거리 '+cells(distance),x,393);
  });
  if(note!==null){
    pen.fillStyle='#fff2c2';pen.font='800 21px system-ui';pen.fillText('내가 발견한 점',30,444);
    pen.fillStyle='#e3edf3';pen.font='500 22px system-ui';
    wrapResultText(pen,note||'________________________________').forEach((line,i)=>pen.fillText(line,30,475+26*i));
  }
  if(pairReport){
    pen.strokeStyle='#6c8799';pen.lineWidth=1;pen.beginPath();pen.moveTo(30,548);pen.lineTo(930,548);pen.stroke();
    pen.fillStyle='#fff2c2';pen.font='800 21px system-ui';pen.fillText(pairReport.turns?'짝 대전 · 차례별 조준 발사':pairReport.title,30,580);
    pen.fillStyle='#e3edf3';pen.font='600 20px system-ui';
    let y=618;
    for(const lines of pairLines){
      for(const line of lines){pen.fillText(line,30,y);y+=26}
      y+=10;
    }
    if(pairReport.map)drawPairReferenceMap(pen,30,y,900,132,pairReport.map.field,pairReport.map.marks);
  }
}
function setSoloResultMenu(expanded){
  practiceResult.classList.toggle('showSoloResultActions',expanded);
  soloResultMore.setAttribute('aria-expanded',String(expanded));
  soloResultMore.textContent=expanded?'접기':'더 보기';
}
function updateSoloResultViewport(){
  if(!practiceResult.open||!practiceResult.classList.contains('soloComparison'))return;
  const height=window.visualViewport?.height??innerHeight;
  const editing=!observationGroup.hidden&&(document.activeElement===observationInput||document.activeElement===soloObservationDone);
  const compact=height<=450;
  practiceResult.classList.toggle('compactSoloResult',compact);
  practiceResult.classList.toggle('editingSoloResult',editing&&height<=280);
  if(!editing&&shownResult){
    const figure=document.getElementById('trajectoryFigure');
    let previewHeight=228;
    if(compact){
      const box=figure.getBoundingClientRect();
      const room=Math.max(48,Math.floor(practiceResultScroll.getBoundingClientRect().bottom-box.top-practiceResultScroll.scrollTop-5));
      figure.style.setProperty('--solo-chart-room',room+'px');
      previewHeight=clamp(Math.floor(960*(room-2)/Math.max(1,box.width-2)),128,228);
    }
    if(figure.height!==previewHeight)drawResultFigure(figure,trajectoryRows(shownResult),null,null,previewHeight);
  }
  if(!editing)return;
  const area=practiceResultScroll.getBoundingClientRect();
  const labelAndInput=observationGroup.getBoundingClientRect();
  const field=labelAndInput.height+4<area.height?labelAndInput:observationInput.getBoundingClientRect();
  if(field.bottom>area.bottom-2)practiceResultScroll.scrollTop+=Math.ceil(field.bottom-area.bottom)+2;
  else if(field.top<area.top+2)practiceResultScroll.scrollTop-=Math.ceil(area.top-field.top)+2;
}
function showPracticeResult(result=practice,{quickReview=false,classCard=null,soloReview=false,reviewingPrevious=false,fromSoloArchive=false}={}){
  if(!result?.complete)return;
  shownResult=result;shownClassCard=classCard;
  soloArchiveBack=fromSoloArchive?{reviewingPrevious,id:result.soloId}:null;
  document.getElementById('practiceResultClose').textContent=fromSoloArchive?'기록 목록으로':'닫기';
  const pairReport=classCard?.report;
  document.getElementById('practiceDownloadStatus').textContent=result.archiveConflict?'다른 창에서 최근 기록이 바뀌었어요. 이번 비교는 그림으로 저장할 수 있어요.':
    unstoredClassCards.has(classCard?.id)?'이 카드가 브라우저에 저장되지 않았어요. PNG로 남길 수 있어요.':'';
  practiceResultScroll.scrollTop=0;
  const rows=trajectoryRows(result),summary=document.getElementById('trajectoryDetails');
  const soloComparison=!!result.firstPlay&&rows.length===2;
  document.getElementById('practiceResultTitle').textContent=pairReport?'수업 결과 카드':
    soloComparison?(reviewingPrevious?'이전 30°·60° 연습 결과':'30°·60° 연습 결과'):'포탄이 날아간 길';
  practiceResult.classList.toggle('soloComparison',soloComparison);
  practiceResult.classList.remove('compactSoloResult','editingSoloResult');
  setSoloResultMenu(false);
  const condition=document.getElementById('practiceCondition');
  document.getElementById('practiceConditionBar').hidden=!quickReview&&!soloComparison;
  if(soloComparison)condition.textContent='같은 위치 · 힘 '+rows[0].power+'% 고정 · 바람 없음';
  else if(quickReview)condition.textContent=resultCondition(rows);
  const measurements=document.getElementById('soloMeasurements');
  measurements.hidden=!soloComparison;
  if(soloComparison){
    rows.forEach((row,index)=>{
      const [height,distance]=measurements.tBodies[0].rows[index].querySelectorAll('td');
      height.textContent=cells(row.height);
      distance.textContent=cells(row.distance);
    });
  }
  const figure=document.getElementById('trajectoryFigure');
  drawResultFigure(figure,rows);
  figure.setAttribute('aria-label',rows.map(({shot,angle})=>(shot.prediction.face===-1?'왼쪽':'오른쪽')+' '+angle+'° 발사 경로').join(', '));
  summary.hidden=soloComparison;
  summary.textContent=rows.map(row=>row.angle+'° · 가장 높은 곳 '+cells(row.height)+' · 옆으로 간 거리 '+cells(row.distance)+
    (row.matched?' · 예상한 곳에 떨어졌어요.':' · 예상한 곳과 떨어진 곳을 비교해요.')).join(' ');
  const finding=document.getElementById('lessonFinding'),paired=!!result.lesson&&rows.length===2;
  const canContinueAlone=(result===practice||soloReview)&&rows.length===2&&!result.lesson?.shared;
  const reviewingBattle=started&&gameOver&&beginnerBattle&&soloReview;
  document.getElementById('lessonQuickSummary').hidden=rows.length!==2||quickReview;
  document.getElementById('lessonQuickShots').hidden=!pairReport;
  if(rows.length===2)finding.textContent=paired?explainLessonFinding(rows,result.lesson.guess):lessonComparison(rows);
  document.getElementById('resultPair').hidden=!paired||result!==practice;
  document.getElementById('resultSoloBattle').hidden=!canContinueAlone||reviewingBattle;
  document.getElementById('resultRetryComparison').hidden=!canContinueAlone;
  document.getElementById('resultFinishLesson').hidden=!canContinueAlone;
  document.getElementById('cardNextGroup').hidden=!classCard;
  document.getElementById('practiceResultReturnCard').hidden=!result.returnCardId;
  document.getElementById('resultPair').textContent=sharedPairLimit
    ?'짝 대전 '+sharedPairLimit+'차례 시작':'같은 기기에서 둘이 대전';
  observationGroup.hidden=quickReview||soloComparison;
  soloObservationToggle.hidden=quickReview||!soloComparison;
  soloObservationDone.hidden=quickReview||!soloComparison;
  soloObservationStatus.textContent='';
  soloObservationToggle.setAttribute('aria-expanded','false');
  soloObservationToggle.textContent=result.observation?'내가 발견한 점 보기':'내가 발견한 점 쓰기';
  document.getElementById('practiceResultFooter').hidden=quickReview;
  document.getElementById('practicePairReport').hidden=!pairReport;
  if(pairReport){
    document.getElementById('practicePairReportTitle').textContent=pairReport.title;
    pairReport.lines.forEach((line,i)=>{document.getElementById('practicePairShot'+(i+1)).textContent=line});
    pairReport.summary.forEach((line,i)=>{document.getElementById('lessonQuickShot'+(i+1)).textContent=line});
    const map=document.getElementById('classCardShotMap'),details=document.getElementById('classCardTurnDetails');
    map.hidden=!pairReport.map;details.hidden=!pairReport.turns;details.open=false;
    if(pairReport.map)drawPairReferenceMap(map.getContext('2d'),0,0,map.width,map.height,pairReport.map.field,pairReport.map.marks);
    if(pairReport.turns){
      const list=document.getElementById('classCardTurnShots');
      list.replaceChildren(...pairReport.turns.map(line=>{
        const item=document.createElement('li');item.textContent=line;return item;
      }));
    }
  }
  observationInput.value=result.observation;
  openGameDialog(practiceResult);
  practiceResultScroll.scrollTop=0;
  updateSoloResultViewport();
}

document.getElementById('lessonStart').addEventListener('click',()=>openLessonIntro());
document.getElementById('lessonClose').addEventListener('click',()=>lessonIntro.close());
lessonIntro.addEventListener('change',()=>{lessonBegin.disabled=!lessonIntro.querySelector('input:checked')});
lessonIntro.addEventListener('close',()=>{
  closeGameDialog();
  const resume=afterLessonIntro;
  afterLessonIntro=null;
  if(resume)resume();
});
function launchLessonDraft(draft){
  requestGameFullscreen();
  applyClassroomAudio(sharedLessonLink);
  ensureAudio();
  afterLessonIntro=()=>openLessonDraft(draft);
  lessonIntro.close();
}
lessonBegin.addEventListener('click',()=>{
  const choice=lessonIntro.querySelector('input:checked');
  if(!choice)return;
  blockedStorageKeys.delete(LESSON_KEY);
  clearPairCheckpoint();
  launchLessonDraft({version:1,guess:choice.value,shots:[],observation:''});
});
document.getElementById('lessonRestart').addEventListener('click',()=>{
  showLessonChoice(true);
  const warning=document.getElementById('lessonReplaceActivity');
  const firstControl=warning.hidden?lessonIntro.querySelector('input'):document.getElementById('lessonKeepActivity');
  firstControl.focus({preventScroll:true});
  lessonIntro.scrollTop=0;
});
document.getElementById('lessonKeepActivity').addEventListener('click',()=>{
  if(recentPair)resumeSavedPair({fromReplacement:true});
  else if(recentLesson)launchLessonDraft(recentLesson);
});
document.getElementById('lessonResume').addEventListener('click',()=>{if(recentLesson)launchLessonDraft(recentLesson)});
document.getElementById('lessonRevealAngle').addEventListener('click',()=>{
  if(!readingLessonAngle())return;
  practice.angleRevealed=true;
  updateHUD();
});
document.getElementById('practiceLarge').addEventListener('click',()=>showPracticeResult());
function showSavedLessonResult({quickReview=false,classCard=null}={}){
  const draft=classCard?.lesson??recentLesson;
  if(!draft?.shots[1])return;
  showPracticeResult({
    ...restorePracticeShot(draft.shots[1]),previous:restorePracticeShot(draft.shots[0]),
    lesson:{guess:draft.guess},observation:draft.observation,complete:true
  },{quickReview,classCard});
}
function openClassCard(){if(recentClassCard)showSavedLessonResult({classCard:recentClassCard})}
document.getElementById('pairLessonReview').addEventListener('click',openClassCard);
document.getElementById('homeClassCard').addEventListener('click',()=>openCardArchive());
document.getElementById('lessonClassCard').addEventListener('click',()=>{
  afterLessonIntro=()=>openCardArchive(true);
  lessonIntro.close();
});
document.getElementById('classCardArchiveClose').addEventListener('click',()=>classCardArchive.close());
classCardArchive.addEventListener('close',()=>{
  closeGameDialog();
  if(archiveSelectedCard){
    returnToCardArchive=true;
    showSavedLessonResult({classCard:archiveSelectedCard});
    archiveSelectedCard=null;
  }else if(archiveFromLesson){
    archiveFromLesson=false;
    openLessonIntro();
  }
});
document.getElementById('pairReadyStudy').addEventListener('click',()=>{if(pairNeedsReady)showSavedLessonResult({quickReview:true})});
document.getElementById('pairNextGroup').addEventListener('click',()=>openLessonIntro(true));
document.getElementById('practicePair').addEventListener('click',startPairBattle);
document.getElementById('resultPair').addEventListener('click',startPairBattle);
document.getElementById('practiceResultClose').addEventListener('click',()=>practiceResult.close());
document.getElementById('resultSoloBattle').addEventListener('click',()=>{
  const compared=shownResult;
  afterPracticeResult=()=>startFirstBattle(compared);
  practiceResult.close();
});
document.getElementById('resultRetryComparison').addEventListener('click',()=>{
  const result=shownResult,archive=soloArchiveBack;
  afterPracticeResult=()=>requestFreshSoloPlay({guide:false,
    onCancel:()=>showPracticeResult(result,{soloReview:result!==practice,fromSoloArchive:!!archive,
      reviewingPrevious:archive?.reviewingPrevious})});
  practiceResult.close();
});
document.getElementById('resultFinishLesson').addEventListener('click',()=>{
  afterPracticeResult=returnToStart;
  practiceResult.close();
});
document.getElementById('classCardTurnDetails').addEventListener('toggle',event=>{
  if(event.currentTarget.open)event.currentTarget.scrollIntoView({block:'start'});
});
function returnToPracticeCard(){
  const card=classCards.find(card=>card.id===practice?.returnCardId);
  if(!card)return;
  if(practiceResult.open){
    cardAfterPractice=card;
    practiceResult.close();
  }else showSavedLessonResult({classCard:card});
}
document.getElementById('practiceReturnCard').addEventListener('click',returnToPracticeCard);
document.getElementById('practiceResultReturnCard').addEventListener('click',returnToPracticeCard);
document.getElementById('cardNextGroup').addEventListener('click',()=>{
  nextGroupAfterCard=true;
  practiceResult.close();
});
practiceResult.addEventListener('close',()=>{
  const archive=soloArchiveBack;
  soloArchiveBack=null;
  shownResult=null;shownClassCard=null;
  closeGameDialog();
  if(pairAfterClose){pairAfterClose=false;startPairBattle()}
  if(nextGroupAfterCard){nextGroupAfterCard=false;returnToCardArchive=false;openLessonIntro(true)}
  else if(returnToCardArchive){returnToCardArchive=false;openCardArchive(archiveFromLesson)}
  else if(cardAfterPractice){
    const card=cardAfterPractice;
    cardAfterPractice=null;
    showSavedLessonResult({classCard:card});
  }
  if(afterPracticeResult){
    const action=afterPracticeResult;
    afterPracticeResult=null;
    action();
  }else if(archive)openSoloResultArchive(archive.reviewingPrevious,archive.id);
});
function finishSoloObservation(){
  if(!shownResult?.firstPlay||observationGroup.hidden)return;
  shownResult.observation=observationInput.value;
  const saved=saveSoloObservation(shownResult);
  observationGroup.hidden=true;
  soloObservationToggle.setAttribute('aria-expanded','false');
  soloObservationToggle.textContent=shownResult.observation?'내가 발견한 점 보기':'내가 발견한 점 쓰기';
  soloObservationStatus.textContent=saved?'저장됨':'이번 화면에 작성됨';
  soloObservationToggle.focus({preventScroll:true});
  updateSoloResultViewport();
  practiceResultScroll.scrollTop=0;
}
soloObservationToggle.addEventListener('click',()=>{
  if(!shownResult)return;
  if(!observationGroup.hidden){finishSoloObservation();return}
  observationGroup.hidden=false;
  soloObservationStatus.textContent='';
  soloObservationToggle.setAttribute('aria-expanded','true');
  soloObservationToggle.textContent='관찰 문장 접기';
  observationInput.focus({preventScroll:true});
});
soloObservationDone.addEventListener('click',finishSoloObservation);
observationInput.addEventListener('keydown',event=>{
  if(event.key!=='Enter'||event.isComposing||event.keyCode===229||!shownResult?.firstPlay)return;
  event.preventDefault();
  finishSoloObservation();
});
soloResultMore.addEventListener('click',()=>setSoloResultMenu(soloResultMore.getAttribute('aria-expanded')!=='true'));
observationInput.addEventListener('focus',updateSoloResultViewport);
observationInput.addEventListener('blur',()=>requestAnimationFrame(updateSoloResultViewport));
addEventListener('resize',updateSoloResultViewport);
window.visualViewport?.addEventListener('resize',updateSoloResultViewport);
observationInput.addEventListener('input',()=>{
  if(!shownResult)return;
  shownResult.observation=observationInput.value;
  if(shownClassCard){
    shownClassCard.lesson.observation=shownResult.observation;
    persistClassCard(shownClassCard);
  }else if(shownResult.firstPlay)saveSoloObservation(shownResult);
  else if(shownResult===practice)saveLessonCheckpoint();
  else if(recentLesson)persistLesson({...recentLesson,observation:shownResult.observation});
});
function classCardFilename(card){
  const time=new Date(card.completedAt);
  const stamp=new Date(time.getTime()-time.getTimezoneOffset()*60000).toISOString().slice(0,19).replace('T','_').replaceAll(':','');
  return '조준-각도왕-수업-결과_'+stamp+'_'+card.id.slice(0,6)+'.png';
}
function downloadLessonFigure(rows,observation,classCard,status){
  try{
    const image=document.createElement('canvas'),link=document.createElement('a');
    drawResultFigure(image,rows,observation.trim(),classCard?.report);
    link.download=classCard?classCardFilename(classCard):'조준-각도왕-탄도-결과.png';
    link.href=image.toDataURL('image/png');
    document.body.append(link);link.click();link.remove();
    status.textContent='다운로드를 시작했어요. 기기의 다운로드에서 확인해요.';
  }catch{
    status.textContent='PNG를 만들지 못했어요. 다시 눌러 주세요.';
  }
}
document.getElementById('practiceDownload').addEventListener('click',()=>{
  if(!shownResult?.complete)return;
  downloadLessonFigure(trajectoryRows(shownResult),shownResult.observation,shownClassCard,document.getElementById('practiceDownloadStatus'));
});
document.getElementById('pairDownload').addEventListener('click',()=>{
  if(recentClassCard?.id!==matchId)return;
  const draft=recentClassCard.lesson;
  const previous=restorePracticeShot(draft.shots[0]),lastShot=restorePracticeShot(draft.shots[1]);
  downloadLessonFigure(trajectoryRows({...lastShot,previous}),draft.observation,recentClassCard,document.getElementById('pairDownloadStatus'));
});
