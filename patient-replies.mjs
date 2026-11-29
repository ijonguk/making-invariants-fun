import {fillText} from "./patient-config.mjs";
import {patients} from "./patients/index.mjs";

function matches(condition, values) {
  const match = /^(before\.\w+|after\.\w+)\s*(<|>|==)\s*(-?\d+)$/.exec(condition);
  if (!match) throw Error("Invalid counterexample condition: " + condition);
  const [, key, operator, limit] = match;
  if (!Object.hasOwn(values, key)) return false;
  const actual = BigInt(values[key]), target = BigInt(limit);
  if (operator === "<") return actual < target;
  if (operator === ">") return actual > target;
  return actual === target;
}

export function patientReply(id, card, result) {
  const visit = patients[id];
  if (!visit || !result.counterexample) return "";
  const {kind, before, after} = result.counterexample;
  const {replies, labels} = visit;
  const describe = state => replies.state ? fillText(replies.state, state)
    : card.names.map(name => (labels?.[name] ?? name) + " " + state[name]).join(", ");
  const values = {B:describe(before), A:after ? describe(after) : ""};
  for (const [phase, state] of Object.entries({before, after})) {
    for (const [name, value] of Object.entries(state ?? {})) values[phase + "." + name] = value;
  }
  const override = replies.overrides?.find(rule => rule.kind === kind && matches(rule.when, values));
  const template = override?.text ?? replies[kind];
  const quote = fillText(template, values);
  if (replies.state || /\{(?:[AB]|(?:before|after)\.\w+)\}/.test(template)) return quote;
  const evidence = kind === "initial" ? "처음 기록 · " + values.B
    : kind === "step" ? "처방에서 가능한 한 수 · " + values.B + " → " + values.A
    : "처방이 허용한 위험 상태 · " + values.B;
  return quote + "\n" + evidence;
}
