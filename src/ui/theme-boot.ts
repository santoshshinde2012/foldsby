// Apply the saved theme before React renders the library.
import { applyTheme, readTheme } from "../lib/theme-state";
applyTheme(readTheme());
