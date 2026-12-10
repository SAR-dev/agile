// Makes message keys type-checked: a missing or misspelled key fails `tsc`.
// Add a key to messages/en.json first; messages/ja.json must mirror it.
import type messages from "./messages/en.json";

declare module "next-intl" {
  interface AppConfig {
    Messages: typeof messages;
  }
}
