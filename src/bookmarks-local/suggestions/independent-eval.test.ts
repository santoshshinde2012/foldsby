import { expect, it } from "vitest";
import { evaluateHoldout, evaluateTune } from "./eval";
import { evaluateIndependent } from "./independent-eval";
import { independentSize } from "./independent-corpus";

it("reports independent and holdout suggestion scores without treating them as a tuning target", { timeout: 60_000 }, () => {
  const independent = evaluateIndependent();
  const holdout = evaluateHoldout();
  const tune = evaluateTune();
  expect(independent.cases).toBe(independentSize());
  expect(independent.cases).toBeGreaterThan(90);
  expect(holdout.cases).toBeGreaterThan(140);
  expect(tune.cases).toBeGreaterThan(150);
  console.log(JSON.stringify({ independent, holdout, tune }, null, 2));
});
