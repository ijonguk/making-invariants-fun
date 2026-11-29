import assert from "node:assert/strict";
import {socketEditor,complete,expressionTokens,restore} from "./sockets.mjs";
import {campaign} from "./campaign.mjs";
import {compile} from "./clinic.mjs";

for(let i=0;i<50;i++){
  const card=campaign(42,i);
  assert.ok(card.names.every(name=>card.blockLabels[name]));
  const tree=restore(card.witness);
  const compileForCard=tokens=>compile(tokens.flatMap(t=>card.shortcuts[t]??[t]),card.names);
  assert.ok(complete(tree));
  assert.equal(compileForCard(expressionTokens(tree)),compileForCard(card.witness));
}

// Exercise the same dragstart/drop handlers used by the HTML board.
class Element{
  children=[];dataset={};classList={add(){},remove(){},toggle(){}};
  append(...nodes){this.children.push(...nodes);}
  replaceChildren(){this.children=[];}
  setAttribute(){}
}
globalThis.document={createElement:()=>new Element(),createTextNode:text=>({textContent:text})};
const board=new Element(),supply=new Element(),history=[];
let tokens=[],editor;
const label=token=>({x:"오리",4:"목표 4"})[token]??token;
editor=socketEditor({board,supply,type:()=>"",label,history,save:(_,value)=>{tokens=value;editor.paint(false);}});
editor.reset(null,[],false);
editor.populate(["x","y","0","4","=","+","∧"]);
editor.paint(false);
const block=t=>supply.children.find(el=>el.dataset.token===t);
assert.equal(block("x").textContent,"오리");
function drag(from,to){
  const e={stopPropagation(){},preventDefault(){},dataTransfer:{setData(){}}};
  from.ondragstart(e);to.ondrop(e);
}
const root=()=>board.children[0];
drag(block("="),board);
assert.equal(editor.ready(),false);
drag(block("+"),root().children[0]);
drag(block("x"),root().children[0].children[0]);
drag(block("y"),root().children[0].children[2]);
drag(block("4"),root().children[2]);
assert.equal(root().children[0].children[0].textContent,"오리");
assert.equal(root().children[2].textContent,"목표 4");
assert.deepEqual(tokens,["x","+","y","=","4"]);
assert.ok(editor.ready());
root().children[0].children[2].children.at(-1).onclick({stopPropagation(){}});
assert.equal(editor.ready(),false);
drag(root().children[2],root().children[0].children[2]);
assert.deepEqual(tokens,["x","+","4","="]);
editor.undo();
editor.undo();
assert.ok(editor.ready());
history.length=0;
editor.reset(null,[],true);editor.paint(false);
assert.equal(root(),undefined);
assert.equal(block("=").disabled,true);
assert.equal(block("0").disabled,true);
drag(block("x"),board);
assert.deepEqual(tokens,["x"]);
assert.equal(block("x").disabled,true);
drag(block("="),board);drag(block("0"),board);
assert.deepEqual(tokens,["x","=","0"]);
editor.clear();
assert.deepEqual(tokens,[]);
assert.equal(root(),undefined);
editor.undo();
assert.ok(editor.ready());
console.log("Socket drag, move, remove, undo, tutorial and 50 formula round trips passed.");
