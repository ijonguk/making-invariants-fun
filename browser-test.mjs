// Run with node browser-test.mjs after npm run build. Open the printed URL
// in each browser. The test uses a temporary origin and blocks service workers.
import {createServer} from "node:http";
import {readFile} from "node:fs/promises";
import {extname} from "node:path";

async function exerciseGame(){
  const result={browser:navigator.userAgent, isolated:window.crossOriginIsolated};
  const $=id=>document.getElementById(id);
  async function waitFor(condition){
    for(let i=0;i<400;i++){
      if(condition())return;
      if($("feedback")?.textContent)throw Error($("feedback").textContent);
      await new Promise(resolve=>setTimeout(resolve,50));
    }
    throw Error("Timed out at "+result.stage);
  }
  function click(element){
    if(!element||element.disabled||element.hidden)throw Error("Unavailable control at "+result.stage);
    element.click();
  }
  function prescribe(tokens){
    for(const token of tokens)click(document.querySelector(`#pieces [data-token="${token}"]`));
    click($("submit"));
  }
  try {
    Object.defineProperty(navigator,"serviceWorker",{value:undefined});
    if(result.isolated || navigator.serviceWorker)throw Error("Expected no isolation or service workers");
    result.stage="startup";
    await waitFor(()=>$("patientName")?.textContent);
    click($("story"));
    await waitFor(()=>!$("forwardPage").disabled);
    click($("forwardPage"));
    click($("story"));
    result.stage="counterexample";
    prescribe(["x","=","0"]);
    await waitFor(()=>document.querySelector(".counterexample-row"));
    result.example=$("counterexampleList").textContent;
    if(!/0.*1/s.test(result.example))throw Error("Wrong counterexample");
    result.stage="proof";
    click($("clear"));
    prescribe(["x","≤","3"]);
    await waitFor(()=>!$("next").hidden);
    result.stage="passed";
  } catch(error) {result.error=String(error);}
  document.title=result.stage==="passed"?"PASS":"FAIL";
  const output=document.createElement("pre");
  output.textContent=JSON.stringify(result,null,2);
  document.body.replaceChildren(output);
  await fetch("./result",{method:"POST",body:JSON.stringify(result)});
}

const types={".html":"text/html; charset=utf-8",".js":"text/javascript",".wasm":"application/wasm",".css":"text/css",".json":"application/json",".webp":"image/webp",".ttf":"font/ttf"};
const server=createServer(async(req,res)=>{
  const {pathname}=new URL(req.url,"http://localhost");
  if(req.method==="POST"&&pathname==="/result"){
    let data="";
    for await(const chunk of req){data+=chunk;if(data.length>4096)return res.writeHead(413).end();}
    console.log(data);
    return res.writeHead(204).end();
  }
  const file=pathname==="/"?"/index.html":pathname;
  const type=types[extname(file)];
  if(!type||!/^\/[\w./-]+$/.test(file)||req.headers["service-worker"])return res.writeHead(404).end();
  try{
    let body=await readFile(new URL("./dist"+file,import.meta.url));
    if(file==="/index.html")body=body.toString().replace("</head>",`<script>(${exerciseGame})();</script></head>`);
    res.writeHead(200,{"Content-Type":type}).end(body);
  }catch{res.writeHead(404).end();}
});
server.listen(0,"127.0.0.1",()=>console.log(`http://127.0.0.1:${server.address().port}/?tutorial=1`));
