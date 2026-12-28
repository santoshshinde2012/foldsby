import { expect, it } from "vitest";
import { evaluateHoldout, evaluateTune, measureLatency } from "./eval";

it("ranks held-out folders above the previous vote-only baseline", () => {
  const holdout = evaluateHoldout();
  const tune = evaluateTune();
  expect(tune.wrong).toBe(0);
  expect(holdout.wrong).toBe(0);
  expect(holdout.top1Accuracy).toBeGreaterThan(0.52);
  expect(holdout.top3Accuracy).toBeGreaterThanOrEqual(holdout.top1Accuracy);
  expect(holdout.cases).toBe(21);
});

it("ranks one save in a 6000-bookmark library within the interactive budget", () => {
  const latency = measureLatency(6000, 8);
  expect(latency.medianMs).toBeLessThan(250);
});
