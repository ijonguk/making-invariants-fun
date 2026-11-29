// Draw cues over the live controls so clicks and drags still reach the game.
export function tutorialOverlay(overlay, board){
  const callout=overlay.querySelector(".tutorial-callout");
  const rings=overlay.querySelector(".tutorial-rings");
  const dropRing=document.createElement("i");
  dropRing.className="tutorial-destination";
  overlay.append(dropRing);
  let targets=[], destination, anchor, message, frame=0;

  function placeRing(ring,box){
    ring.hidden=!box?.width||!box?.height;
    if(!ring.hidden)Object.assign(ring.style,{
      left:`${box.left-3}px`,top:`${box.top-3}px`,
      width:`${box.width+6}px`,height:`${box.height+6}px`
    });
  }

  function position(){
    frame=0;
    const {clientWidth:width,clientHeight:height}=document.documentElement;
    const boxes=targets.map(target=>target.getBoundingClientRect())
      .filter(box=>box.width&&box.height&&box.bottom>0&&box.top<height);
    overlay.classList.toggle("visible",boxes.length>0);
    if(!boxes.length)return;

    for(const [i,ring] of Array.from(rings.children).entries()){
      placeRing(ring,boxes[i]);
    }
    const drop=destination?.getBoundingClientRect();
    placeRing(dropRing,drop);
    const anchors=anchor?[anchor.getBoundingClientRect()]:boxes;
    const top=Math.min(...anchors.map(box=>box.top));
    const bottom=Math.max(...anchors.map(box=>box.bottom));
    let above=top>=callout.offsetHeight+22||top>height-bottom;
    if(drop&&drop.bottom>top-callout.offsetHeight-18&&drop.top<top&&height-bottom>=callout.offsetHeight+22){
      above=false;
    }
    const row=anchors.filter(box=>above?box.top<top+8:box.bottom>bottom-8);
    const center=(Math.min(...row.map(box=>box.left))+Math.max(...row.map(box=>box.right)))/2;
    const left=Math.max(12,Math.min(center-callout.offsetWidth/2,width-callout.offsetWidth-12));
    callout.classList.toggle("below",!above);
    callout.style.left=`${left}px`;
    callout.style.top=`${above?top-callout.offsetHeight-15:bottom+15}px`;
    callout.style.setProperty("--arrow-x",`${Math.max(14,Math.min(center-left,callout.offsetWidth-14))}px`);
  }

  function schedule(){
    if(targets.length&&!frame)frame=requestAnimationFrame(position);
  }
  window.addEventListener("resize",schedule);
  window.addEventListener("scroll",schedule,{passive:true});
  new ResizeObserver(schedule).observe(board);

  return function show(content="",controls=[],options={}){
    const changed=message!==content;
    message=content;
    targets=Array.from(controls);
    ({destination,anchor}=options);
    if(changed){
      callout.replaceChildren(typeof content==="string"?content:content.content.cloneNode(true));
    }
    if(!targets.length){overlay.classList.remove("visible");return;}
    while(rings.childElementCount<targets.length)rings.append(document.createElement("i"));
    if(changed&&options.reveal){
      const target=targets[0], box=target.getBoundingClientRect();
      if(box.height&&(box.top<0||box.bottom+8>document.documentElement.clientHeight)){
        target.scrollIntoView({block:"center",inline:"nearest"});
      }
    }
    schedule();
  };
}
