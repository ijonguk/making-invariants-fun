import {compile,check} from "./clinic.mjs";

import {patients} from "./patients/index.mjs";

import {readVisit} from "./patient-config.mjs";

export const lessons = [
  "경계 찾기 · = ≤ ≥", "합과 차 · + −", "교환비 · ×", "나머지 · mod ( )", "두 조건 · ∧",
  "가능한 배치 · ∨", "조건부 규칙 · ⇒", "절차 · 준비 / 실행 / 완료", "여러 변수의 관계", "종합 진료"
];
const unlocks = [["=","≤","≥"],["+","−"],["×"],["mod","(",")"],["∧"],["∨","≠"],["⇒"]];
const words = s => String(s).split(" ");

const patientsPerPool = 5;
export const visitsPerDay = 3;
export const patientDay = id => Math.floor(id / patientsPerPool);

// Each group supplies one visit, in order. Similar puzzles share a group.
const dailyGroups = [
  [[0], [1,2,3], [4]],
  [[5,6,7], [8], [9]],
  [[10,11,12], [13], [14]],
  [[15,16], [17,18], [19]],
  [[20], [21,22,23], [24]],
  [[26,27], [25,28], [29]],
  [[30], [31,32,33], [34]],
  [[35,36,37], [38], [39]],
  [[40,41,42], [43], [44]],
  [[45,46,47], [48], [49]]
];

export function campaignLineup(seed, visitsStarted=0) {
  let state = (seed ^ 0x2c9277b5) >>> 0;
  return dailyGroups.flatMap((groups, day) => {
    const picks = groups.map(group => {
      state = (Math.imul(state,1664525)+1013904223) >>> 0;
      return group[Math.floor(state / 2**32 * group.length)];
    });
    // In older saves, a started visit's position was also its patient ID.
    const start = day * patientsPerPool;
    const count = Math.max(0, Math.min(patientsPerPool, visitsStarted-start));
    const prior = Array.from({length:count}, (_,i) => start+i);
    const remaining = picks.filter(id => !prior.includes(id));
    return [...prior, ...remaining.slice(Math.max(0, remaining.length+count-visitsPerDay))];
  });
}

export function campaign(seed, id, drawId = id, legacyPatient = false) {
  let state = (seed ^ Math.imul(drawId+1,2654435761)) >>> 0;
  function roll(low,high) {
    state = (Math.imul(state,1664525)+1013904223) >>> 0;
    return low + Math.floor(state / 2**32 * (high-low+1));
  }
  const C=roll(4,12), L=roll(1,4), d=roll(1,3), k=roll(2,5), a=roll(1,C-1);
  const B=C+L, F=B+k, r=roll(0,2), risk=roll(1,C);
  const config=patients[id];
  const {names,initial,actions,shortcuts,blockLabels,bad,answer,guide,goal,traceLength,story,successReply} =
    readVisit(config,{C,L,d,k,a,B,F,r,risk},roll,legacyPatient);

  const expression=(s,math=false)=>compile(words(s).flatMap(t=>shortcuts[t]??[t]),names,false,math);
  const preText=names.map((name,i)=>name+" = "+initial[i]).join(" ∧ ");
  const moves=actions.map(({updates,guard})=>{
    const equalities=names.map(v=>`(= ${v}_next ${expression(updates[v]??v,true)})`);
    if(guard)equalities.push(expression(guard));return "(and "+equalities.join(" ")+")";
  });
  const transition=actions.map(({updates,guard})=>{
    const entries=Object.entries(updates);
    const tuple=values=>values.length===1?values[0]:"("+values.join(", ")+")";
    const changes=entries.length
      ?tuple(entries.map(([name])=>name))+" ← "+tuple(entries.map(([,value])=>value))
      :names[0]+" ← "+names[0];
    const branch=guard?guard+" ⇒ "+changes:changes;
    return actions.length>1?"("+branch+")":branch;
  }).join("\n∨ ");
  const display=[preText,transition,bad];
  const numbers=[...new Set([0,1,...(display.join(" ")+" "+answer).match(/\d+/g).map(Number)])].sort((a,b)=>a-b);
  const blocks=[...names,...numbers.map(String),...unlocks.slice(0,patientDay(id)+1).flat(),...Object.keys(shortcuts)];
  const replyVoice=config.labels?config.replies:undefined;
  return {story,successReply,replyVoice,goal,traceLength,names,initial,actions,shortcuts,blockLabels,display,blocks,guide,witness:words(answer),pre:expression(preText),move:"(or "+moves.join(" ")+")",bad:expression(bad),suffix:true};
}

// Accept generated cards through the same block parser and verifier as player answers.
export async function validateCard(context,card) {
  if (!(await check(context,card,card.witness)).ok) throw Error("대표 처방 검증 실패");
  const parts=[[]];
  let depth=0;
  if (!card.witness.includes("∨")) for (const token of card.witness) {
    if(token==="(")depth++;
    if(token===")")depth--;
    if(token==="∧" && depth===0)parts.push([]);
    else parts.at(-1).push(token);
  }
  if(parts.length>1)for(let i=0;i<parts.length;i++){
    const rest=parts.filter((_,j)=>i!==j).flatMap((part,j)=>j?["∧",...part]:part);
    if((await check(context,card,rest)).ok)throw Error("조합 처방 검증 실패");
  }
  // Check a concrete trace into each successive procedural phase.
  const bound=card.traceLength ?? 1;
  const names=card.names;
  const at=(expr,t)=>expr.replace(/[A-Za-z_][A-Za-z_0-9]*/g,word=>{
    if(names.includes(word))return word+"_"+t;
    if(word.endsWith("_next"))return word.slice(0,-5)+"_"+(t+1);
    return word;
  });
  const script=[];
  for(let t=0;t<=bound;t++)for(const v of names)script.push(`(declare-const ${v}_${t} Int)`);
  script.push("(assert "+at(card.pre,0)+")");
  for(let t=0;t<bound;t++)script.push("(assert "+at(card.move,t)+")");
  if(card.goal)script.push(`(assert (= ${card.goal[0]}_${bound} ${card.goal[1]}))`);
  const solver=new context.Solver();
  try{solver.set("timeout",3000);solver.fromString(script.join("\n"));
    if(await solver.check()!=="sat")throw Error("도달 경로 검증 실패");
  }finally{solver.release();}
}
