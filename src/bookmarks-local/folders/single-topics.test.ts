import { expect, it } from "vitest";
import { singleSignals } from "./single-signals";
import { subjectOf } from "./single-topics";
function topic(title: string, path: string, host = "writer.test") {
  return subjectOf(singleSignals({ title, url: "https://" + host + path })!)?.name;
}
it("counts distinct topic clues without overcounting a repeated term", () => {
  expect(topic("React JSX and ES6", "/react-jsx-es6")).toBe("React");
  expect(topic("Vue Vue or React", "/vue-react")).toBeUndefined();
  expect(topic("Angular unit testing", "/angular/unit-testing")).toBe("Angular");
});
it("respects the page subject before its publisher", () => {
  expect(topic("JavaScript basics", "/intro", "w3schools.com")).toBe("JavaScript");
  expect(topic("Gardening", "/start", "bookshop.slack.com")).toBeUndefined();
});
it("requires actual phrase evidence for ambiguous nouns", () => {
  expect(topic("What does this mean?", "/stack")).toBeUndefined();
  expect(topic("A MEAN stack tutorial", "/mean-stack")).toBe("MEAN Stack");
  expect(topic("Compose better introductions", "/editor")).toBeUndefined();
});
