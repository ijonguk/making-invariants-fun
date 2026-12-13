import {build} from "esbuild";
import {mkdir, copyFile,writeFile,cp,readdir,rm} from "node:fs/promises";
await rm("dist",{recursive:true,force:true});
await mkdir("dist",{recursive:true});
await build({entryPoints:["app.mjs"],bundle:true,outfile:"dist/app.js",define:{global:"globalThis"},platform:"browser",format:"esm",external:["node:fs/promises"]});
for(const file of ["z3-built.js","z3-built.wasm"])
  await copyFile("node_modules/z3-solver/build/"+file,"dist/"+file);
await copyFile("node_modules/z3-solver/LICENSE.txt","dist/Z3-LICENSE.txt");
await copyFile("index.html","dist/index.html");
await copyFile("style.css","dist/style.css");
await copyFile("isolation-worker.js","dist/isolation-worker.js");
await mkdir("dist/patients",{recursive:true});
for(const file of await readdir("patients"))if(file.endsWith(".json"))await copyFile("patients/"+file,"dist/patients/"+file);
await cp("assets","dist/assets",{recursive:true});
await writeFile("dist/_headers","/*\n  Cross-Origin-Opener-Policy: same-origin\n  Cross-Origin-Embedder-Policy: require-corp\n");
