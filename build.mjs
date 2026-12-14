import {build} from "esbuild";
import {mkdir,copyFile,cp,readdir,rm} from "node:fs/promises";
await rm("dist",{recursive:true,force:true});
await mkdir("dist",{recursive:true});
await build({entryPoints:["app.mjs"],bundle:true,outfile:"dist/app.js",platform:"browser",format:"esm",external:["node:fs/promises"]});
await copyFile("node_modules/z3-josh/dist/z3-built.wasm","dist/z3-single.wasm");
await copyFile("node_modules/z3-josh/dist/z3-worker.js","dist/z3-worker.js");
for(const file of ["Z3-LICENSE.txt","index.html","style.css","isolation-worker.js"])
  await copyFile(file,"dist/"+file);
await mkdir("dist/patients",{recursive:true});
for(const file of await readdir("patients"))if(file.endsWith(".json"))await copyFile("patients/"+file,"dist/patients/"+file);
await cp("assets","dist/assets",{recursive:true});
