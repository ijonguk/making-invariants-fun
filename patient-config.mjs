// Patient parameters use integer arithmetic and named values. No host-language evaluation.
function integer(source, values) {
  const tokens = String(source).match(/[A-Za-z_]\w*|\d+|[^\s]/g) ?? [];
  let index = 0;
  function atom() {
    const token = tokens[index++];
    if (token === "-") return -atom();
    if (token === "(") {
      const value = sum();
      if (tokens[index++] !== ")") throw Error("Missing ) in " + source);
      return value;
    }
    if (/^\d+$/.test(token)) return Number(token);
    if (Object.hasOwn(values, token) && Number.isSafeInteger(values[token])) return values[token];
    throw Error("Unknown integer in " + source);
  }
  function product() {
    let value = atom();
    while (["*", "%"].includes(tokens[index])) {
      const operator = tokens[index++];
      const right = atom();
      value = operator === "*" ? value * right : value % right;
    }
    return value;
  }
  function sum() {
    let value = product();
    while (["+", "-"].includes(tokens[index])) {
      const operator = tokens[index++];
      const right = product();
      value += operator === "+" ? right : -right;
    }
    return value;
  }
  const value = sum();
  if (index !== tokens.length || !Number.isSafeInteger(value)) throw Error("Invalid integer: " + source);
  return value;
}

export function fillText(text, values) {
  return String(text).replace(/\{([^{}]+)\}/g, (_, key) =>
    Object.hasOwn(values, key) ? values[key] : integer(key, values));
}

function parameter(spec, values, roll, legacy) {
  if (typeof spec !== "object") return integer(spec, values);
  if (legacy && Object.hasOwn(spec, "legacy")) return spec.legacy;
  if (spec.roll) {
    const [low, high] = spec.roll.map(limit => integer(limit, values));
    if (low > high) throw Error("Empty random range");
    return roll(low, high);
  }
  if (spec.shuffle) {
    const items = [...spec.shuffle];
    for (let i = items.length - 1; i > 0; i--) {
      const j = roll(0, i);
      [items[i], items[j]] = [items[j], items[i]];
    }
    return items;
  }
  if (spec.at || spec.lookup) {
    const [source, key] = spec.at ?? spec.lookup;
    const items = typeof source === "string" ? values[source] : source;
    const index = spec.at ? integer(key, values) : values[key];
    if (!items || !Object.hasOwn(items, index)) throw Error("Missing entry: " + index);
    const item = items[index];
    return typeof item === "string" ? fillText(item, values) : item;
  }
  throw Error("Unknown parameter specification");
}

const symbols = {"==":"=", "!=":"≠", "<=":"≤", ">=":"≥", "==>":"⇒", "&&":"∧", "||":"∨", "*":"×", "-":"−", "%":"mod"};
function formula(source) {
  const tokens = source.match(/\(\d+(?:,\d+)+\)|\[[^\]]+\]|==>|==|!=|<=|>=|&&|\|\||\w+|[^\s]/g);
  if (!tokens) throw Error("Empty formula");
  return tokens.map(token => symbols[token] ?? token).join(" ");
}

function assignment(source) {
  const parts = source.split(":=");
  if (parts.length !== 2) throw Error("Expected assignment: " + source);
  const [names, expressions] = parts.map(part => part.split(",").map(item => item.trim()));
  if (names.length !== expressions.length || names.some(n => !/^[A-Za-z_]\w*$/.test(n)) || new Set(names).size !== names.length) {
    throw Error("Invalid assignment: " + source);
  }
  return Object.fromEntries(names.map((name, i) => [name, expressions[i]]));
}

export function readVisit(record, shared, roll, legacy) {
  const values = {...shared};
  for (const [key, spec] of Object.entries(record.parameters ?? {})) {
    values[key] = parameter(spec, values, roll, legacy);
  }
  const variant = record.variants ? record.variants[roll(0, record.variants.length - 1)] : {};
  const visit = {...record, ...variant};
  const fill = text => fillText(text, values);
  const pre = fill(visit.pre);
  if (!pre.startsWith("var ")) throw Error("Expected var declaration");
  const starts = assignment(pre.slice(4));
  const names = visit.variableOrder ?? Object.keys(starts);
  const initial = names.map(name => integer(starts[name], values));
  const actions = visit.steps.map(step => {
    const [, condition, update] = /^(?:if (.+?) then )?(.+)$/.exec(fill(step));
    const updates = update === "skip" ? {} : assignment(update);
    for (const [name, text] of Object.entries(updates)) {
      if (!names.includes(name)) throw Error("Assignment to undeclared variable: " + name);
      updates[name] = /^\d+$/.test(text) ? Number(text) : formula(text);
    }
    return {updates, guard: condition ? formula(condition) : ""};
  });
  const shortcuts = Object.fromEntries(Object.entries(visit.aliases ?? {}).map(([key, expr]) =>
    [fill(key), formula(fill(expr)).split(" ")]));
  const blockLabels = Object.fromEntries(Object.entries(visit.blockLabels ?? {}).map(([key, label]) =>
    [fill(key), fill(label)]));
  return {names, initial, actions, shortcuts, blockLabels, bad:formula(fill(visit.bad)), answer:formula(fill(visit.invariant)),
    goal:visit.goal ? [fill(visit.goal[0]), integer(fill(visit.goal[1]), values)] : null,
    traceLength:integer(fill(visit.traceLength ?? 1), values), guide:fill(visit.guide ?? ""),
    successReply:fill(visit.replies.success), story:visit.story.map(fill).join("\n")};
}
