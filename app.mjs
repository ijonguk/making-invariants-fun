import {readSetting, writeSetting, readCampaign} from "./storage.mjs";
import {dialoguePlayer} from "./dialogue.mjs";
import {WorkerSolveService} from "z3-josh";
import {patient, check} from "./clinic.mjs";
import {campaign, campaignLineup, patientDay, validateCard, visitsPerDay} from "./campaign.mjs";
import {patients} from "./patients/index.mjs";
import {patientReply} from "./patient-replies.mjs";

import {socketEditor} from "./sockets.mjs";
import {tutorialOverlay} from "./tutorial.mjs";

const $ = id => document.getElementById(id);
const key = "invariant-clinic.campaign.v1";
const tutorialKey = "invariant-clinic.tutorial-completed";

const fresh = () => ({seed:crypto.getRandomValues(new Uint32Array(1))[0], number:0, tokens:[], solved:false, note:""});
const tutorialOnly=new URLSearchParams(location.search).get("tutorial")==="1";
const stored = tutorialOnly ? null : readCampaign(key);
const saved = stored ?? fresh();
const lineup = saved.lineup ??= campaignLineup(saved.seed, stored ? stored.number+1 : 0);
const visitId = number => lineup[number] ?? patients.length + number-lineup.length;
// Previous saves kept only the latest counterexample as a multiline solver message.
if(saved.note?.includes("\n"))saved.note="";
saved.counterexamples ??= [];
saved.unreadCounterexamples ??= 0;
// Older untouched first visits were saved with a prefilled duck and no editor state.
if(saved.number===0&&!saved.expression&&saved.tokens.length===1&&saved.tokens[0]==="x")saved.tokens=[];
if (!saved.drawVersion) {
  saved.drawId = ({9:7,18:17,23:22,33:32,38:37,42:41})[saved.number];
  saved.drawVersion = 2;
}
if (saved.drawVersion < 3) {
  saved.legacyPatient = [15,34].includes(saved.number);
  saved.drawVersion = 3;
}

const names = patients.map(patient=>patient.name);
const portraits = patients.map(patient=>patient.portrait);

let card, runtime, validated, storyPages, activePages, tutorialActive, busy=false, reviewStory=false, page=0;
const fallbackStory="힌트를 보고 처방해 주세요.";
const splitDialogue=text=>text.split("\n").map(line=>line.trim()).filter(Boolean);
const dialogueKey=(index,reply=false,solved=false)=>[saved.number,index,reply,solved].join("/");
const showingReply=()=>Boolean(saved.reply&&!reviewStory);
async function createSolver(){
  const response=await fetch(new URL("./z3-single.wasm",import.meta.url));
  if(!response.ok)throw Error("Z3 로드 실패: HTTP "+response.status);
  const wasm=response.headers.get("Content-Type")==="application/wasm" && WebAssembly.compileStreaming
    ? await WebAssembly.compileStreaming(response)
    : await WebAssembly.compile(await response.arrayBuffer());
  return new WorkerSolveService(
    ()=>new Worker(new URL("./z3-worker.js",import.meta.url),{type:"module"}),wasm
  );
}
function getCard(number){
  const id=visitId(number);
  return number<lineup.length ? campaign(saved.seed,id,number===saved.number?saved.drawId:undefined,
    number===saved.number&&saved.legacyPatient) : patient(saved.seed,id);
}
// A changing numeral is an operand, and a tuple shortcut represents the same tool across draws.
const toolKey = t => /^\d+$/.test(t) ? "" : /^\(\d+,/.test(t) ? "배치" : t;
function announceTools(){
  const seen=new Set(saved.learnedTools);
  const added=[];
  for(const block of card.blocks){
    if(block==="("||block===")")continue;
    const type=toolKey(block);
    if(type && !seen.has(type)){added.push(block);seen.add(type);}
  }
  saved.learnedTools=[...seen];
  if(!added.length||tutorialActive)return;
  playEffect("unlock");
  const tools=$('unlockTools');
  tools.replaceChildren();
  for(const token of added){
    const item=document.createElement("li");
    const block=document.createElement("span");
    block.className="block "+blockType(token,block);
    block.textContent=blockLabel(token);
    const badge=document.createElement("span");
    badge.className="unlock-badge";
    badge.textContent="NEW";
    badge.setAttribute("aria-hidden","true");
    item.append(block,badge);
    tools.append(item);
  }
  $('unlockDialog').showModal();
}
const showTutorial=tutorialOverlay($('tutorialOverlay'), document.querySelector(".game-table"));
function guideFirstPatient(storyRead,reveal){
  if(!tutorialActive||saved.solved||busy){showTutorial();return;}
  const bubble=document.querySelector(".conversation .bubble");
  if(!storyRead&&!showingReply()){
    const target=$('forwardPage').hidden||$('forwardPage').disabled?bubble:$('forwardPage');
    const message=page===0?$('tutorialIntro'):"환자의 사연을 끝까지 들어 보세요.";
    showTutorial(message,[target],{anchor:bubble});
    return;
  }
  if(saved.reply){
    const replyRead=splitDialogue(saved.reply).every((line,i)=>hasRead(line,dialogueKey(i,true)));
    if(!replyRead){
      const target=reviewStory?$('toggleRecord'):$('forwardPage').hidden||$('forwardPage').disabled?bubble:$('forwardPage');
      showTutorial("환자의 답변에서 처방이 어긋나는 상황을 확인하세요.",[target],{anchor:bubble});
      return;
    }
    if(saved.unreadCounterexamples&&!$('counterexamples').open){
      showTutorial("반례를 열어 어떤 상황에서 처방이 맞지 않았는지 확인하세요.",[$('counterexampleTab')]);
      return;
    }
    const undo=$('undo');
    showTutorial("처방을 되돌려 고쳐 보세요. 규칙이 헷갈리면 힌트를 열어 확인할 수 있어요.", [undo.disabled?$('clear'):undo], {reveal});
    return;
  }
  if(editor.ready()){
    showTutorial("처음에도 맞는지, 오리가 한 마리 더 붙을 수 있을 때도 식이 유지되는지 확인해요.", [$('submit')], {reveal});
    return;
  }
  const formula=$('formula');
  const step=Math.min(saved.tokens.length,2);
  const instructions=[
    "오리 블록을 빈 처방전으로 끌어 놓으세요.",
    "0~3마리를 모두 허용할 비교 블록을 처방전으로 끌어 놓아 오리 블록에 붙이세요.",
    "세 마리까지 허용하고 네 마리는 제외할 숫자를 처방전으로 끌어 놓아 빈칸을 채우세요."
  ];
  const destinations=[formula,formula.firstElementChild,formula.querySelector(".socket-hole")];
  showTutorial(instructions[step], $('pieces').querySelectorAll("button:enabled"), {reveal,destination:destinations[step]});
}
function saveProgress(){
  if(tutorialActive&&saved.solved&&!readSetting(tutorialKey))writeSetting(tutorialKey,"yes");
  if(!tutorialOnly)writeSetting(key,JSON.stringify(saved));
}
const {showDialogue, playEffect, hasRead} = dialoguePlayer($('story'), $('dialogueSound'), saved.readPages ??= [], ()=>{
  saveProgress();
  queueMicrotask(updateDialogueGuidance);
});
function updateDialogueGuidance(reveal=false){
  const storyRead=storyPages.every((line,i)=>hasRead(line,dialogueKey(i)));
  $('chart').hidden=!(storyRead&&(!tutorialActive||saved.counterexamples.length||saved.reply));
  $('notes').hidden=$('chart').hidden&&$('counterexamples').hidden;
  $('forwardPage').disabled=!hasRead(activePages[page],dialogueKey(page,showingReply(),saved.solved));
  guideFirstPatient(storyRead,reveal);
}
function render(revealTutorial=false){
  saveProgress();
  const {number,solved,tokens,note}=saved;
  const id=visitId(number), free=number>=lineup.length, day=patientDay(id);
  const dayIds=free?Array.from({length:visitsPerDay},(_,i)=>id+i):lineup.filter(candidate=>patientDay(candidate)===day);
  const slot=dayIds.indexOf(id), lastSlot=dayIds.length-1;
  const visitNumber=free?number-lineup.length+1:slot+1;
  $('weekText').textContent=free?"자유":"제"+(1+Math.floor(day/5))+"주";
  $('progressText').textContent=free?"진료":["월요일","화요일","수요일","목요일","금요일"][day%5];
  $('visitNumber').textContent=String(visitNumber).padStart(2,"0");
  $('visitTotal').textContent=" / "+String(dayIds.length).padStart(2,"0");
  $('visitTotal').hidden=free;
  $('caseName').setAttribute("aria-label",free?"자유 진료 "+visitNumber+"회":"오늘 "+visitNumber+"번째 환자, 대기 "+(lastSlot-slot)+"명");
  $('caseNo').textContent=String(number+1).padStart(3,"0");
  $('patientName').textContent=names[id]??(names[portraits.indexOf(id%10)]??"레미");
  const replyVisible=showingReply();
  activePages=solved?splitDialogue(card.successReply ?? "이제 마음 놓이네요."):replyVisible?splitDialogue(saved.reply):storyPages;
  page=Math.min(page,activePages.length-1);
  showDialogue(activePages[page], dialogueKey(page,replyVisible,solved), number);
  $('dots').textContent=activePages.length>1?(page+1)+" / "+activePages.length:"";
  $('backPage').hidden=page===0;
  $('forwardPage').hidden=page===activePages.length-1;
  $('toggleRecord').hidden=!saved.reply||!card.story;
  $('toggleRecord').textContent=reviewStory?"환자 답변 보기":"사연 다시 보기";
  const art=portraits[id]??id%10;
  const expression=solved?"-relief":replyVisible?"-talk":"";
  const src="./assets/case"+art+expression+".webp";
  if($('art').getAttribute("src")!==src)$('art').src=src;
  $('art').alt=$('patientName').textContent+(solved?"의 안심한 표정":"의 진료 모습");
  document.body.classList.toggle("case-solved",solved);
  const queue=$('queueMarks');
  if(queue.childElementCount!==dayIds.length){
    queue.replaceChildren(...dayIds.map(()=>document.createElement("img")));
  }
  dayIds.forEach((queuedId,i)=>{
    const dot=queue.children[i];
    dot.src="assets/face"+(portraits[queuedId]??queuedId%10)+".webp";
    dot.className=i<slot||(solved&&i===slot)?"done":i===slot?"current":"";
  });
  editor.paint(busy||solved);
  $('feedback').textContent=busy||solved?"":note;
  $('submitStatus').textContent=busy?"처방 확인 중":"";
  $('next').hidden=!solved;$('next').disabled=busy;
  $('next').textContent=tutorialOnly?"캠페인으로 돌아가기 →":number===lineup.length-1?"자유 진료 시작 →":!free&&slot===lastSlot?"다음 진료일 →":"다음 환자 →";
  $('submit').hidden=solved;
  $('submit').setAttribute("aria-busy", String(busy));
  $('undo').disabled=busy||solved||!editHistory.length;
  $('clear').disabled=busy||solved||!tokens.length;
  $('submit').disabled=busy||solved||!editor.ready();
  updateDialogueGuidance(revealTutorial);
}
function blockType(token, element, text=blockLabel(token)){
  const number=/^-?\d+$/.test(token);
  const type=number?"number":card.names.includes(token)?"variable":["=","≠","≤","≥","<",">"].includes(token)?"comparison":["⇒","∧","∨","←"].includes(token)?"connective":"arithmetic";
  // Reserve whole cells for longer labels. Korean syllables occupy a full em.
  const columns = Array.from(text).reduce((sum, char) => sum + (char.codePointAt(0) > 255 ? 2 : 1), 0);
  const span = /^-?\d+$/.test(text) ? Math.ceil(text.length / 2) : Math.max(1, Math.ceil(columns / 4));
  element.style.setProperty("--tile-span", span);
  return type+(text.length>3?" wide":"")+(text!==token?" named":"");
}
function blockLabel(token){
  if (/^-?\d+$/.test(token)) return token;
  return card.blockLabels?.[token] ?? token;
}
const hintTokens = /\[[^\]]+\]|[\p{L}\p{N}_]+|[^\s]/gu;
function labelFormula(text){
  return text.replace(hintTokens,blockLabel);
}
function tiles(tokens,label=blockLabel){
  const row=document.createElement("div");
  row.className="hint-tiles";
  for(const token of tokens){
    const tile=document.createElement("span");
    const text=label(token);
    tile.className="block "+blockType(token,tile,text);
    tile.textContent=text;
    row.append(tile);
  }
  return row;
}
function counterexampleState(state){
  const group=document.createElement("div");
  group.className="counterexample-state";
  for(const name of card.names){
    group.append(tiles([name,"=",state[name]],token=>token===name?blockLabel(name):token));
  }
  return group;
}
function renderCounterexamples(){
  $('counterexamples').hidden=!saved.counterexamples.length;
  const list=$('counterexampleList');
  list.replaceChildren();
  for(const [kind,title] of [["initial","PRE"],["step","TRANSITION"],["bad","BAD"]]){
    const examples=saved.counterexamples.filter(example=>example.kind===kind);
    if(!examples.length)continue;
    const header=document.createElement("small");
    header.textContent=title;
    list.append(header);
    for(const example of examples){
      const row=document.createElement("div");
      row.className="counterexample-row";
      row.append(counterexampleState(example.before));
      if(example.after){
        const arrow=document.createElement("span");
        arrow.className="counterexample-arrow";
        arrow.textContent="→";
        row.append(arrow,counterexampleState(example.after));
      }
      list.append(row);
    }
  }
  renderCounterexampleBadge();
}
function renderCounterexampleBadge(){
  const unread=saved.unreadCounterexamples;
  const badge=$('unreadCounterexamples');
  badge.hidden=!unread;
  badge.textContent=unread>99?"99+":unread;
  $('counterexampleTab').setAttribute("aria-label",unread?`반례, 새 반례 ${unread}개`:"반례");
}
function recordCounterexample(example){
  const id=JSON.stringify(example);
  if(saved.counterexamples.some(previous=>JSON.stringify(previous)===id))return;
  saved.counterexamples.push(example);
  saved.unreadCounterexamples++;
  renderCounterexamples();
  $('counterexampleAlert').textContent=`새 반례가 도착했어요. 확인하지 않은 반례 ${saved.unreadCounterexamples}개.`;
  if(!matchMedia("(prefers-reduced-motion: reduce)").matches){
    $('counterexampleTab').animate(
      [{transform:"scale(1)"},{transform:"scale(1.12)"},{transform:"scale(1)"}],
      {duration:330,iterations:2}
    );
  }
}
function edit(change){
  if(saved.reply)page=0;change();saved.note="";saved.reply="";reviewStory=false;render(true);
}
const editHistory=[];
const editor=socketEditor({
  board:$('formula'),supply:$('pieces'),type:blockType,label:blockLabel,history:editHistory,
  save(expression,tokens,effect){
    playEffect(effect);
    edit(()=>{
      saved.expression=expression;
      saved.tokens=tokens;
    });
  }
});
function load(){
  $('confetti').replaceChildren();
  validated=false;reviewStory=false;page=0;
  tutorialActive=saved.number===0&&(tutorialOnly||!readSetting(tutorialKey));
  $('chart').open=false;
  $('counterexamples').open=false;
  $('counterexampleAlert').textContent="";
  card=getCard(saved.number);
  storyPages=splitDialogue(card.story||fallbackStory);
  document.querySelectorAll('.hint').forEach((hint,i)=>{
    hint.replaceChildren();
    for(const line of card.display[i].split("\n")){
      hint.append(tiles(line.match(hintTokens)??[]));
    }
  });
  const meanings=Object.entries(card.shortcuts??{}).filter(([k])=>k.startsWith("[")).map(([k,v])=>k+" = ("+v.slice(1,-1).join(" ")+")");
  $('guide').textContent=[card.guide,...meanings].filter(Boolean).map(labelFormula).join(" · ");
  editHistory.length=0;
  editor.reset(saved.expression,saved.tokens,tutorialActive);
  editor.populate(card.blocks);
  if(!saved.learnedTools){
    const prior=new Set();
    for(let i=0;i<Math.min(saved.number,lineup.length);i++)for(const t of getCard(i).blocks)if(toolKey(t))prior.add(toolKey(t));
    saved.learnedTools=[...prior];
  }
  renderCounterexamples();
  announceTools();render();
}
$('backPage').onclick=()=>{playEffect("page");page=Math.max(0,page-1);render();};
$('forwardPage').onclick=()=>{playEffect("page");page++;render();};
$('toggleRecord').onclick=()=>{playEffect("page");reviewStory=!reviewStory;page=0;render();};
$('chart').ontoggle=()=>updateDialogueGuidance();
$('counterexamples').ontoggle=()=>{
  if(!$('counterexamples').open||!saved.unreadCounterexamples)return;
  saved.unreadCounterexamples=0;
  $('counterexampleAlert').textContent="";
  renderCounterexampleBadge();
  saveProgress();
  updateDialogueGuidance();
};
$('undo').onclick=()=>editor.undo();
$('clear').onclick=()=>editor.clear();
function celebrate(){
  if(matchMedia("(prefers-reduced-motion: reduce)").matches)return;
  const colors=["#368368","#e2a93d","#cf6d62","#7299bb"];
  const particles=document.createDocumentFragment();
  for(let i=0;i<32;i++){
    const piece=document.createElement("i");
    piece.style.left=(i+Math.random())*100/32+"%";
    piece.style.backgroundColor=colors[i%colors.length];
    piece.style.setProperty("--drift",(Math.random()-.5)*100+"px");
    piece.style.setProperty("--spin",(Math.random()-.5)*600+"deg");
    piece.style.animationDelay=Math.random()*.3+"s";
    piece.onanimationend=()=>piece.remove();
    particles.append(piece);
  }
  $('confetti').replaceChildren(particles);
}
$('submit').onclick=async()=>{
  if(busy||saved.solved)return;
  playEffect("submit");
  busy=true;render();
  try{
    runtime ??= createSolver().catch(error=>{runtime=null;throw error;});
    const ctx=await runtime;
    if(!validated&&card.witness){await validateCard(ctx,card);validated=true;}
    const result=await check(ctx,{...card,blocks:[...card.blocks,"(",")"]},saved.tokens);
    if(result.ok || result.counterexample)playEffect(result.ok?"success":"counterexample");
    saved.solved=!!result.ok;
    saved.note=result.ok||result.counterexample?"":result.message;
    if(result.counterexample)recordCounterexample(result.counterexample);
    saved.reply=result.counterexample?patientReply(visitId(saved.number),card,result):"";
    reviewStory=false;page=0;
  }catch(error){saved.note=error.message;saved.reply="";}
  busy=false;render(true);
  if(saved.solved){
    celebrate();
    $('next').focus({preventScroll:true});
  }
};
$('next').onclick=()=>{
  if(!saved.solved||busy)return;
  if(tutorialOnly){location.href="./";return;}
  delete saved.drawId;delete saved.legacyPatient;delete saved.expression;
  saved.counterexamples=[];saved.unreadCounterexamples=0;
  saved.readPages.length=0;
  saved.number++;saved.tokens=[];saved.solved=false;saved.note="";saved.reply="";load();
};
window.addEventListener("pageshow",event=>{
  // Browser Back can restore the campaign page from before a practice run.
  if(event.persisted&&!tutorialOnly&&tutorialActive&&!saved.solved&&readSetting(tutorialKey))location.reload();
});

load();
