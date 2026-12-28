import { expect, it } from "vitest";
import { evaluateHoldout, evaluateTune, measureLatency } from "./eval";

it("ranks held-out folders above the previous vote-only baseline", { timeout: 60_000 }, () => {
  const holdout = evaluateHoldout();
  const tune = evaluateTune();
  expect(tune.wrong).toBe(0);
  expect(holdout.wrong).toBe(0);
  expect(holdout.top1Accuracy).toBeGreaterThan(0.4);
  expect(holdout.top1Accuracy).toBeGreaterThan(0.225);
  expect(holdout.top3Accuracy).toBeGreaterThanOrEqual(holdout.top1Accuracy);
  expect(holdout.cases).toBeGreaterThan(140);
  expect(tune.cases).toBeGreaterThan(150);
  expect(tune.cases + holdout.cases).toBeGreaterThan(280);
});

it(
  "ranks one save in a 6000-bookmark library within the interactive budget",
  { timeout: 60_000 },
  () => {
    const latency = measureLatency(6000, 15);
    expect(latency.medianMs).toBeLessThan(250);
  },
);
