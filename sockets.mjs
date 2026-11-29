// Input order defines the sockets. Arithmetic expressions and propositions have distinct shapes.
const int="integer", bool="predicate";
export const operators={
  "⇒":{inputs:[bool,bool],out:bool,rank:1}, "∨":{inputs:[bool,bool],out:bool,rank:2},
  "∧":{inputs:[bool,bool],out:bool,rank:3},
  ...Object.fromEntries(["=","≠","≤","≥"].map(op=>[op,{inputs:[int,int],out:bool,rank:4}])),
  ...Object.fromEntries(["+","−","×","mod"].map((op,i)=>[op,{inputs:[int,int],out:int,rank:i<2?5:6}]))
};
const leaf=token=>({token,args:[]});
export const makeBlock=token=>({token,args:Array(operators[token]?.inputs.length??0).fill(null)});
export const output=node=>operators[node.token]?.out??(/^[[(]/.test(node.token)?bool:int);
export function accepts(parent,i,node){
  if(!parent)return true;
  if(operators[parent.token]?.inputs[i]!==output(node))return false;
  if(parent.token==="mod"&&i===1)return /^[1-9]\d*$/.test(node.token);
  if(parent.token==="×"&&parent.args[1-i]&&!/^\d+$/.test(parent.args[1-i].token))return /^\d+$/.test(node.token);
  return true;
}
export function expressionTokens(node){
  if(!node)return [];
  if(!node.args.length)return [node.token];
  const rank=operators[node.token].rank;
  function operand(child,i){
    const tokens=expressionTokens(child),other=operators[child?.token];
    const group=other&&(other.rank<rank||(other.rank===rank&&(node.token==="⇒"?i===0:i>0)));
    return group?["(",...tokens,")"]:tokens;
  }
  return [...operand(node.args[0],0),node.token,...operand(node.args[1],1)];
}
export const complete=node=>!!node&&node.args.every(complete);
export function restore(tokens){
  let i=0;
  function read(min){
    if(i===tokens.length)return null;
    const t=tokens[i++];
    let left;
    if(t==="("){left=read(1);if(tokens[i++]!==")")throw Error();}
    else {if(t===")"||operators[t])throw Error();left=leaf(t);}
    while(operators[tokens[i]]?.rank>=min){
      const op=tokens[i++];left={token:op,args:[left,read(operators[op].rank+(op==="⇒"?0:1))]};
    }
    return left;
  }
  const result=read(1);if(i!==tokens.length)throw Error();return result;
}

export function socketEditor({board,supply,type,label=token=>token,save,history}){
  let root,legacy,selection=null,drag=null,locked=false,tutorial=false;
  const at=(tree,path)=>path.reduce((n,i)=>n?.args[i],tree);
  function replace(tree,path,node){
    if(!path.length)return node;
    at(tree,path.slice(0,-1)).args[path.at(-1)]=node;
    return tree;
  }
  function state(){return {root,legacy};}
  function commit(tree,old=null,effect="remove"){
    history.push(structuredClone(state()));if(history.length>64)history.shift();
    root=tree;legacy=old;selection=null;
    save(state(),legacy??expressionTokens(root),effect);
  }
  function reset(data,tokens,first){
    tutorial=first;selection=null;legacy=data?.legacy??null;
    if(data)root=data.root;
    else try{root=restore(tokens);}catch{root=null;legacy=[...tokens];}
  }
  function hole(tree,node,path=[]){
    if(!tree)return path;
    for(const [i,child] of tree.args.entries()){
      if(!child&&accepts(tree,i,node))return [...path,i];
      if(child){const p=hole(child,node,[...path,i]);if(p)return p;}
    }
    return null;
  }
  function plan(source,target){
    if(locked||legacy)return null;
    const tree=structuredClone(root);
    const node=source.path?at(tree,source.path):makeBlock(source.token);
    if(!node)return null;
    if(tutorial){
      if(source.path)return null;
      if(!root&&node.token!=="x")return null;
      if(root?.token==="x"&&!["=","≤","≥"].includes(node.token))return null;
      if(root?.args.length&&(!/^\d+$/.test(node.token)||complete(root)))return null;
    }
    const path=target??selection??hole(tree,node)??[];
    if(source.path&&path.slice(0,source.path.length).join(".")===source.path.join("."))return null;
    const parent=path.length?at(tree,path.slice(0,-1)):null;
    const existing=at(tree,path);
    if(tutorial&&existing&&existing!==tree)return null;
    if(path.length&&(!parent||!accepts(parent,path.at(-1),node)))return null;
    // Dropping an operator on a block wraps it; drag a placed block onto an empty socket to move it.
    if(existing){
      const i=node.args.findIndex((arg,i)=>!arg&&accepts(node,i,existing));
      if(i<0||source.path)return null;
      node.args[i]=existing;
    }
    if(source.path)replace(tree,source.path,null);
    return replace(tree,path,node);
  }
  function place(source,target){
    const tree=plan(source,target);
    if(tree&&expressionTokens(tree).length<=64)commit(tree,null,"place");
  }
  function targetEvents(el,path){
    el.ondragover=e=>{e.stopPropagation();if(drag&&plan(drag,path)){e.preventDefault();el.classList.add("drop-ready");}};
    el.ondragleave=()=>el.classList.remove("drop-ready");
    el.ondrop=e=>{e.preventDefault();e.stopPropagation();el.classList.remove("drop-ready","tutorial-dragging");if(drag)place(drag,path);drag=null;};
  }
  function draggable(el,payload){
    el.draggable=!locked;
    el.ondragstart=e=>{
      e.stopPropagation();drag=payload;
      if(tutorial)board.classList.add("tutorial-dragging");
      e.dataTransfer.setData("text/plain",payload.token??"block");
      e.dataTransfer.effectAllowed=payload.path?"move":"copy";
    };
    el.ondragend=()=>{
      drag=null;
      board.classList.remove("drop-ready","tutorial-dragging");
      board.querySelectorAll(".drop-ready").forEach(s=>s.classList.remove("drop-ready"));
    };
  }
  function removeButton(el,action){
    const x=document.createElement("button");x.className="socket-remove";x.textContent="×";x.setAttribute("aria-label","블록 제거");
    x.onclick=e=>{e.stopPropagation();action();};el.append(x);
  }
  function draw(node,path){
    const el=document.createElement("span");
    if(!node){
      const kind=operators[at(root,path.slice(0,-1)).token].inputs[path.at(-1)];
      el.className="socket-hole "+kind;el.tabIndex=locked?-1:0;el.setAttribute("role","button");
      el.setAttribute("aria-label",kind===bool?"조건 넣기":"값 넣기");
      el.classList.toggle("chosen",selection?.join(".")===path.join("."));
      el.onclick=e=>{e.stopPropagation();if(!locked){selection=path;paint(locked);}};
      el.onkeydown=e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();el.click();}};
    }else{
      el.className="socket-block block "+type(node.token,el);el.tabIndex=locked?-1:0;
      if(node.args.length)el.classList.add("socket-template");
      node.args.forEach((child,i)=>{if(i===1)el.append(document.createTextNode(node.token));el.append(draw(child,[...path,i]));});
      if(!node.args.length)el.textContent=label(node.token);
      if(!locked&&!(tutorial&&node.token==="x"&&path.length)){
        draggable(el,{path});
        removeButton(el,()=>commit(tutorial&&!path.length?node.args[0]??null:replace(structuredClone(root),path,null)));
      }
    }
    if(!tutorial)targetEvents(el,path);
    return el;
  }
  function paint(disabled){
    locked=disabled;board.replaceChildren();
    // The tutorial has one compatible destination at a time. Accept drops across the prescription.
    targetEvents(board,tutorial?undefined:[]);
    if(legacy){
      legacy.forEach((t,i)=>{const el=document.createElement("span");el.className="socket-block block "+type(t,el);el.textContent=label(t);
        if(!locked)removeButton(el,()=>{const rest=legacy.filter((_,j)=>i!==j);try{commit(restore(rest));}catch{commit(null,rest);}});board.append(el);});
    }else if(root)board.append(draw(root,[]));
    for(const b of supply.children){
      const token=b.dataset.token;
      b.disabled=locked||!!legacy||(tutorial&&!plan({token},null));
      b.draggable=!b.disabled;
    }
  }
  function populate(tokens){
    supply.replaceChildren();
    for(const token of tokens.filter(t=>t!=="("&&t!==")")){
      const b=document.createElement("button");b.className="block "+type(token,b);b.dataset.token=token;b.setAttribute("aria-label",label(token));
      const sig=operators[token];
      if(sig){b.classList.add("socket-template");for(let i=0;i<sig.inputs.length;i++){
        if(i)b.append(document.createTextNode(token));
        const slot=document.createElement("i");slot.className="socket-mini "+sig.inputs[i];b.append(slot);
      }}else b.textContent=label(token);
      b.onclick=()=>place({token});draggable(b,{token});supply.append(b);
    }
  }
  return {reset,paint,populate,ready:()=>!legacy&&complete(root)&&output(root)===bool,
    clear:()=>commit(null),
    undo:()=>{const last=history.pop();if(last){root=last.root;legacy=last.legacy;selection=null;save(state(),legacy??expressionTokens(root),"remove");}}};
}
