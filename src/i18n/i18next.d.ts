import "i18next";

import type en from "./en.json";

// t() takes only keys that exist.
declare module "i18next" {
  interface CustomTypeOptions {
    defaultNS: "translation";
    resources: { translation: typeof en };
  }
}
