import { t, uiDirection, uiLanguage } from "./index";
document.documentElement.lang = uiLanguage();
document.documentElement.dir = uiDirection();
document.title = t("bookmarks_local_title");
