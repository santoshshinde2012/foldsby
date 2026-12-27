import catalog from "../locales/en/messages.json";
import { TEST_MESSAGE_SOURCE } from "../src/i18n/runtime";

type Entry = { message: string; placeholders?: Record<string, { content: string }> };
const messages: Record<string, Entry> = catalog;
Object.defineProperty(globalThis, TEST_MESSAGE_SOURCE, {
  configurable: true,
  value: {
    getMessage(key: string, values: string[] = []) {
      const entry = messages[key];
      return (
        entry?.message.replace(/\$(\w+)\$/g, (_, name: string) => {
          const slot = entry.placeholders?.[name]?.content.slice(1);
          return values[Number(slot) - 1] ?? "";
        }) ?? ""
      );
    },
  },
});
