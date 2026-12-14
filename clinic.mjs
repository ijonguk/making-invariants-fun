import {advanced, advancedCount} from "./families.mjs";
export const courseLength = 8 + advancedCount;
const stages = ["선형 범위", "합의 보존", "나머지", "가중합과 경계"];
const comparisons = ["=", "≠", "≤", "≥"];

export function patient(seed, number, legacy = false) {
  let state = (seed ^ Math.imul(number + 1, 2654435761)) >>> 0;
  function draw(count) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return Math.floor(state / 2 ** 32 * count);
  }
  const stage = number < 8 ? Math.floor(number / 2) : (number - 8) % 4;
  const n = 4 + draw(9), k = 2 + draw(5), r = draw(k);
  if (number >= 8 && !legacy) {
    const index = number < courseLength ? number - 8 : (number - courseLength + (seed >>> 0)) % (4 + advancedCount);
    if (number < courseLength || index >= 4) return advanced(number < courseLength ? index : index - 4,n,k,draw);
    return patient(seed ^ number, index * 2);
  }
  const target = r + n * k + 1;
  const names = stage === 1 || stage === 3 ? ["x", "y"] : ["x"];
  let pre, move, bad, display, extras, operators = [];
  if (stage === 0) {
    pre = "(= x 0)";
    move = `(and (< x ${n}) (= X (+ x 1)))`;
    bad = `(= x ${n+1})`;
    display = ["x = 0", `x < ${n} ⇒ x ← x + 1`, `x = ${n+1}`];
    extras = [n,n+1,1];
  } else if (stage === 2) {
    pre = `(= x ${r})`;
    move = `(or (= X (+ x ${k})) (= X (+ x ${2*k})))`;
    bad = `(= x ${target})`;
    display = [`x = ${r}`, `x ← x + ${k} ∨ x ← x + ${2*k}`, `x = ${target}`];
    extras = [k,r,target,2*k];
    operators = ["mod"];
  } else {
    const step = stage === 1 ? 1 : k;
    pre = `(and (= x ${n}) (= y 0))`;
    move = `(and (>= x 1) (= X (- x 1)) (= Y (+ y ${step})))`;
    bad = stage === 1 ? `(and (= x 1) (= y ${n}))` : `(> y ${n*k})`;
    display = [`x = ${n} ∧ y = 0`, `x ≥ 1 ⇒ (x, y) ← (x − 1, y + ${step})`,
      stage === 1 ? `x = 1 ∧ y = ${n}` : `y > ${n*k}`];
    extras = stage === 1 ? [1,n,n+1] : [1,n,k,n*k];
    operators = stage === 1 ? ["+", "−"] : ["+", "−", "×", "∧"];
  }
  const blocks = [...new Set([...names, "0", ...extras.map(String), ...comparisons, ...operators])];
  const blockLabels = [{x:"횟수"},{x:"남은 수",y:"옮긴 수"},{x:"위치"},{x:"교환 전",y:"교환 후"}][stage];
  return {stage: stages[stage], pre, move, bad, display, blocks, names, blockLabels};
}

export function compile(tokens, names, primed = false, arithmetic = false, suffix = false) {
  const invalid = () => { throw new SyntaxError("비교식 양쪽을 완성해 주세요. 곱셈에는 상수가, mod 뒤에는 양의 상수가 필요합니다."); };

  let i = 0;
  const literal = t => /^\d+$/.test(t);
  const precedence = {"⇒":1,"∨":2,"∧":3,"=":4,"≠":4,"≤":4,"≥":4,"+":5,"−":5,"×":6,mod:6};
  const smt = {"⇒":"=>","∨":"or","∧":"and","=":"=","≠":"distinct","≤":"<=","≥":">=","+":"+","−":"-","×":"*",mod:"mod"};
  function parse(minimum) {
    const token = tokens[i++];
    let left;
    if (token === "(") {
      left = parse(1);
      if (tokens[i++] !== ")") invalid();
    } else if (names.includes(token) || literal(token)) {
      left = {text:primed && names.includes(token) ? (suffix ? token+"_next" : token.toUpperCase()) : token, bool:false};
    } else invalid();
    while (precedence[tokens[i]] >= minimum) {
      const op = tokens[i++], level = precedence[op];
      const right = parse(op === "⇒" ? level : level + 1);
      if (left.bool !== (level < 4) || right.bool !== left.bool) invalid();
      if (op === "×" && !literal(left.text) && !literal(right.text)) invalid();
      if (op === "mod" && !(literal(right.text) && Number(right.text) > 0)) invalid();
      left = {text:`(${smt[op]} ${left.text} ${right.text})`, bool:level <= 4};
    }
    return left;
  }
  const root = parse(1);
  if (root.bool === arithmetic || i !== tokens.length) invalid();
  return root.text;
}

// Send a complete SMT-LIB script so the worker enforces the per-check timeout.
export async function solve(service,script,timeout) {
  const result=await service.check(`(set-option :timeout ${timeout})\n${script}\n(check-sat)`);
  if(result.output.includes("(error"))throw Error(result.output);
  return result;
}

// The game's symbols are identifiers and all model values are integers.
// Keep exact decimal strings, including Z3's parenthesized negative numerals.
async function readValues(service,epoch,symbols) {
  const output=await service.query(`(get-value (${symbols.join(" ")}))`,epoch);
  const values=new Map();
  for(const [,name,positive,negative] of output.matchAll(/\(([A-Za-z_]\w*)\s+(?:(\d+)|\(-\s+(\d+)\))\)/g)){
    values.set(name,positive ?? "-"+negative);
  }
  if(output.includes("(error") || symbols.some(name=>!values.has(name)))throw Error("반례를 읽지 못했습니다.");
  return values;
}

export async function check(context, card, tokens) {
  if (!tokens.length || tokens.length > 64 || !tokens.every(t => card.blocks.includes(t))) throw new SyntaxError("주어진 블록으로 처방을 완성해 주세요.");
  const expanded = tokens.flatMap(t => card.shortcuts?.[t] ?? [t]);
  const inv = compile(expanded, card.names), after = compile(expanded, card.names, true, false, card.suffix);
  const checks = [[card.pre, `(not ${inv})`], [inv,card.move,`(not ${after})`], [inv,card.bad]];
  const nextNames=card.names.map(n=>card.suffix ? n+"_next" : n.toUpperCase());
  const symbols=[...card.names,...nextNames];
  const declarations=symbols.map(n => `(declare-const ${n} Int)`).join("\n");
  for (const [i, conditions] of checks.entries()) {
    const script=declarations + `\n(assert (and ${conditions.join(" ")}))`;
    const {status,epoch}=await solve(context,script,1500);
    if(status==="unknown")return {message:"판정을 마치지 못했습니다. 다시 제출해 주세요."};
    if(status==="sat"){
      const values=await readValues(context,epoch,i===1?symbols:card.names);
      const state=keys=>Object.fromEntries(card.names.map((name,j)=>[name,values.get(keys[j])]));
      const counterexample={kind:["initial","step","bad"][i],before:state(card.names)};
      if(i===1)counterexample.after=state(nextNames);
      const format = state => "(" + card.names.map(name => (card.blockLabels?.[name] ?? name) + " = " + state[name]).join(", ") + ")";
      const message = ["처음부터 처방이 성립하지 않습니다.", "이 처방이 허용하는 상태에서 한 번 행동하면 처방이 깨집니다.", "처방이 위험 상태를 허용합니다."][i];
      const trace = format(counterexample.before) + (counterexample.after ? " → " + format(counterexample.after) : "");
      return {message:message + "\n" + trace, counterexample};
    }
  }
  return {ok:true};
}
