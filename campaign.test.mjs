import assert from "node:assert/strict";
import {init,LocalSolveService} from "z3-josh";
import {campaign,campaignLineup,lessons,patientDay,validateCard,visitsPerDay} from "./campaign.mjs";
import {check} from "./clinic.mjs";
import {patientReply} from "./patient-replies.mjs";
import {patients} from "./patients/index.mjs";

const lineups=new Set();
const encountered=new Set();
for(let seed=0;seed<32;seed++){
  const lineup=campaignLineup(seed);
  assert.deepEqual(lineup,campaignLineup(seed));
  assert.equal(lineup[0],0);
  assert.equal(lineup.at(-1),49);
  assert.equal(lineup.length,lessons.length*visitsPerDay);
  assert.equal(new Set(lineup).size,lineup.length);
  lineup.forEach((id,i)=>{
    assert.equal(patientDay(id),Math.floor(i/visitsPerDay));
    encountered.add(id);
  });
  lineups.add(lineup.join(","));
}
assert.ok(lineups.size>1);
assert.deepEqual([...encountered].sort((a,b)=>a-b),patients.map((_,id)=>id));
for(let visitsStarted=1;visitsStarted<=50;visitsStarted++){
  const migrated=campaignLineup(123,visitsStarted);
  assert.deepEqual(migrated.slice(0,visitsStarted),Array.from({length:visitsStarted},(_,id)=>id));
  assert.equal(new Set(migrated).size,migrated.length);
  for(let day=patientDay(visitsStarted-1)+1;day<lessons.length;day++){
    assert.equal(migrated.filter(id=>patientDay(id)===day).length,visitsPerDay);
  }
}

const api=await init();
const context=new LocalSolveService(api.Z3);
try {
  for (const seed of [0,123,4294967295]) {
    const cards=Array.from({length:50},(_,id)=>campaign(seed,id));
    for (const [id,card] of cards.entries()) {
      await validateCard(context,card);
      const variable=card.names[0];
      const failure=await check(context,card,[variable,"=",variable]);
      assert.match(failure.message,/위험 상태/);
      assert.equal(failure.counterexample.kind,"bad");
      const reply=patientReply(id,card,failure);
      for(const value of Object.values(failure.counterexample.before)) assert.ok(reply.includes(value));
      assert.doesNotMatch(reply,/undefined|\{[AB]\}/);
    }
  }
  const tutorial=campaign(0,0);
  const initialFailure=await check(context,tutorial,["x","=","1"]);
  assert.deepEqual(initialFailure.counterexample,{kind:"initial",before:{x:"0"}});
  assert.match(patientReply(0,tutorial,initialFailure),/오리 0마리/);
  const stepFailure=await check(context,tutorial,["x","=","0"]);
  assert.deepEqual(stepFailure.counterexample,{kind:"step",before:{x:"0"},after:{x:"1"}});
  assert.match(patientReply(0,tutorial,stepFailure),/오리 0마리.*오리 1마리/);
  const wallet=campaign(0,24);
  const missingBound=await check(context,wallet,["5","×","x","+","y","=","50"]);
  const money=missingBound.counterexample.before;
  assert.ok(BigInt(money.x)<0n && BigInt(money.y)>50n);
  assert.match(patientReply(24,wallet,missingBound),/마이너스 동전/);
  for (const [first,second] of [[7,9],[17,18],[22,23],[32,33],[37,38],[41,42]]) {
    assert.ok(Array.from({length:32},(_,i)=>Math.imul(i,2654435761) >>> 0).some(seed => {
      const fresh = campaign(seed,second);
      const shared = campaign(seed,second,first);
      return fresh.display.join() !== shared.display.join();
    }));
  }
  const fixed=[];
  for(let id=0;id<50;id++){
    const variants=new Set();
    for(let i=0;i<32;i++){
      const card=campaign(Math.imul(i,2654435761)>>>0,id);
      assert.ok(card.story?.trim());
      assert.doesNotMatch(card.story,/undefined|NaN|\$\{/);
      const sentences=card.story.split(/[.!?…]+/u).filter(part=>part.trim());
      assert.ok(sentences.length<=7,`환자 ${id+1}의 사연이 너무 깁니다.`);
      if(id>=25)for(const type of ["initial","step","bad"])assert.ok(card.replyVoice[type]?.trim());
      variants.add(JSON.stringify([card.pre,card.move,card.bad]));
    }
    if(variants.size===1)fixed.push(id);
  }
  assert.deepEqual(fixed,[0,24,49]);
  console.log("150 patients verified with Z3. Across 32 seeds: 3 fixed, 47 generated.");
} finally {
  context.terminate();
  api.terminate();
}
