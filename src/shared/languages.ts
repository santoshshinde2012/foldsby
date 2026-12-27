export const UI_LOCALES = [
  { chrome: "en", language: "en", bcp47: "en" },
  { chrome: "fr", language: "fr", bcp47: "fr" },
  { chrome: "de", language: "de", bcp47: "de" },
  { chrome: "es", language: "es", bcp47: "es" },
  { chrome: "it", language: "it", bcp47: "it" },
  // Chrome has no bare `pt`. Both variants exist so a Portuguese browser in
  // either region gets Portuguese; they may share wording until a native
  // reviewer separates them.
  { chrome: "pt_BR", language: "pt", bcp47: "pt-BR" },
  { chrome: "pt_PT", language: "pt", bcp47: "pt-PT" },
  { chrome: "nl", language: "nl", bcp47: "nl" },
  { chrome: "pl", language: "pl", bcp47: "pl" },
  { chrome: "ru", language: "ru", bcp47: "ru" },
  { chrome: "ja", language: "ja", bcp47: "ja" },
  { chrome: "zh_CN", language: "zh-Hans", bcp47: "zh-CN" },
  { chrome: "zh_TW", language: "zh-Hant", bcp47: "zh-TW" },
  { chrome: "ko", language: "ko", bcp47: "ko" },
  { chrome: "ar", language: "ar", bcp47: "ar" },
  { chrome: "hi", language: "hi", bcp47: "hi" },
] as const;
export type LanguageId = (typeof UI_LOCALES)[number]["language"];
