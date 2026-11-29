// A single expression tree supplies the displayed formula and the solver input.
const symbols = {and:"∧", or:"∨", "=>":"⇒", distinct:"≠", ">=":"≥", "<=":"≤", "*":"×", "-":"−"};
function formula(tree, smt = false) {
  if (!Array.isArray(tree)) {
    const text = String(tree);
    return !smt && /^[A-Z]+$/.test(text) ? text.toLowerCase() + "′" : text;
  }
  const [operator, ...args] = tree;
  if (!smt && operator === "=" && typeof args[0] === "string" && /^[A-Z]+$/.test(args[0])) {
    return "(" + args[0].toLowerCase() + " ← " + formula(args[1]) + ")";
  }
  const parts = args.map(arg => formula(arg, smt));
  return smt ? `(${operator} ${parts.join(" ")})` : "(" + parts.join(" " + (symbols[operator] ?? operator) + " ") + ")";
}

const eq = (x,y) => ["=",x,y];
const add = (x,y) => ["+",x,y];
const sub = (x,y) => ["-",x,y];
const mul = (x,y) => ["*",x,y];
const and = (...items) => ["and",...items];
const or = (...items) => ["or",...items];
const update = (...values) => and(...values.map((v,i)=>eq(["X","Y","Z"][i],v)));
const start = (...values) => and(...values.map((v,i)=>eq(["x","y","z"][i],v)));

const families = [
  function difference(n,k) {
    return ["차의 보존", start(n,0), or(update(add("x",k),add("y",k)),update(sub("x",1),sub("y",1))),
      start(n,1), ["−"]];
  },
  function proportion(n,k) {
    return ["고정 비례", start(0,0), or(update(add("x",k),add("y",1)),update(mul(n,"x"),mul(n,"y"))),
      start(k,2), ["×"]];
  },
  function permutation(n,k) {
    const b = n+k;
    return ["순열과 대칭", start(n,b), update("y","x"), eq("x","y"), ["∧","∨"], [b]];
  },
  function phase(n,k) {
    return ["상대적 위상", start(1,0), or(update(add("x",n),add("y",n)),update(add("x",k),"y")),
      eq("x","y"), ["−","mod","(",")"]];
  },
  function permission(n) {
    // x records authorization and y counts uses since the last reset.
    return ["논리적 함의", start(0,0), or(update(1,"y"),and(eq("x",1),update("x",add("y",n))),update(0,0)),
      and(eq("x",0),["distinct","y",0]), ["⇒"]];
  },
  function weightedResidue(n,k) {
    return ["가중 나머지", start(0,0), or(update(add("x",1),sub("y",n)),update("x",add("y",k))),
      start(0,1), ["×","+","mod","(",")"]];
  },
  function phased(n,k) {
    return ["단계별 범위", start(0,0), or(and(eq("x",0),["<","y",n],update(0,add("y",1))),
      and(eq("x",0),eq("y",n),update(1,"y")),and(eq("x",1),update(1,add("y",k)))),
      or(and(eq("x",0),[">","y",n]),and(eq("x",1),["<","y",n])), ["⇒","∧","(",")"]];
  },
  function system(n,k) {
    return ["연립 선형 보존", start(n,0,k), or(update(sub("x",1),add("y",1),sub("z",1)),
      update(add("x",k),sub("y",k),add("z",k))),
      or(start(n,0,k+1),start(n+1,0,k)), ["+","∧"]];
  },
  function weightedSum(n,k,draw) {
    const names = ["x","y","z"];
    const weights = [k,1,2 + draw(4)];
    // Transfer between coordinates i and j along a vector orthogonal to weights.
    const pairs = [[0,1],[1,2],[2,0]];
    const offset = draw(3);
    const moves = Array.from({length:2 + draw(2)}, (_,index) => {
      let [i,j] = pairs[(offset + index) % pairs.length];
      if (draw(2)) [i,j] = [j,i];
      const values = [...names];
      values[i] = sub(names[i],weights[j]);
      values[j] = add(names[j],weights[i]);
      return update(...values);
    });
    const initial = [n,draw(4),draw(4)];
    const total = initial.reduce((sum,value,i)=>sum+value*weights[i],0);
    return ["세 변수 가중합", start(...initial), or(...moves), start(0,total+1,0),
      ["×","+"], [...weights,total]];
  }
];

export const advancedCount = families.length;
const familyLabels = [
  {x:"왼쪽",y:"오른쪽"}, {x:"수량",y:"묶음"}, {x:"왼자리",y:"오른자리"},
  {x:"앞 위치",y:"뒤 위치"}, {x:"승인",y:"사용 횟수"}, {x:"횟수",y:"잔액"},
  {x:"단계",y:"작업량"}, {x:"왼쪽",y:"가운데",z:"오른쪽"}, {x:"빨강",y:"노랑",z:"파랑"}
];
export function advanced(index,n,k,draw) {
  const [stage,pre,move,bad,ops,extras=[]] = families[index](n,k,draw);
  const names = pre.length === 4 ? ["x","y","z"] : ["x","y"];
  const blocks = [...new Set([...names,...[0,1,2,n,k,...extras].map(String),"=","≠","≤","≥",...ops])];
  return {stage,names,blocks,blockLabels:familyLabels[index],display:[pre,move,bad].map(t=>formula(t)),pre:formula(pre,true),move:formula(move,true),bad:formula(bad,true)};
}
