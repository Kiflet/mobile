// What Android is told about the app: exactly the permissions of
// docs/architecture.md, section 12, and no backup of the database.
//
//   node scripts/check-manifest.mjs            what `expo prebuild` would write
//   node scripts/check-manifest.mjs <file>     a built APK, from the output of
//                                              `aapt2 dump xmltree` for its
//                                              AndroidManifest.xml: also what
//                                              the libraries add by themselves
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const ours = [
  "android.permission.ACCESS_COARSE_LOCATION",
  "android.permission.ACCESS_FINE_LOCATION",
  "android.permission.CAMERA",
  "android.permission.FOREGROUND_SERVICE",
  "android.permission.FOREGROUND_SERVICE_LOCATION",
  "android.permission.INTERNET",
  "android.permission.POST_NOTIFICATIONS",
  "android.permission.RECEIVE_BOOT_COMPLETED",
  "android.permission.VIBRATE",
];

// What the libraries add by themselves. Android grants each without asking
// the driver: whether there is a network, staying awake to handle a push,
// receiving it, and (expo-notifications) the number some launchers show on
// an app's icon.
const libraries = [
  "android.permission.ACCESS_NETWORK_STATE",
  "android.permission.WAKE_LOCK",
  "com.google.android.c2dm.permission.RECEIVE",
  "et.kiflet.driver.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION",
  "android.permission.READ_APP_BADGE",
  "com.anddoes.launcher.permission.UPDATE_COUNT",
  "com.htc.launcher.permission.READ_SETTINGS",
  "com.htc.launcher.permission.UPDATE_SHORTCUT",
  "com.huawei.android.launcher.permission.CHANGE_BADGE",
  "com.huawei.android.launcher.permission.READ_SETTINGS",
  "com.huawei.android.launcher.permission.WRITE_SETTINGS",
  "com.majeur.launcher.permission.UPDATE_BADGE",
  "com.oppo.launcher.permission.READ_SETTINGS",
  "com.oppo.launcher.permission.WRITE_SETTINGS",
  "com.sec.android.provider.badge.permission.READ",
  "com.sec.android.provider.badge.permission.WRITE",
  "com.sonyericsson.home.permission.BROADCAST_BADGE",
  "com.sonymobile.home.permission.PROVIDER_INSERT_BADGE",
  "me.everything.badger.permission.BADGE_COUNT_READ",
  "me.everything.badger.permission.BADGE_COUNT_WRITE",
];

function fromConfig() {
  const out = execFileSync("npx", ["expo", "config", "--type", "introspect", "--json"], {
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
  const { manifest } = JSON.parse(out)._internal.modResults.android.manifest;
  return {
    permissions: (manifest["uses-permission"] ?? [])
      .filter((p) => p.$["tools:node"] !== "remove")
      .map((p) => p.$["android:name"]),
    backup: manifest.application[0].$["android:allowBackup"] !== "false",
  };
}

function fromApk(file) {
  const tree = readFileSync(file, "utf8");
  const permissions = [
    ...tree.matchAll(/E: uses-permission[^\n]*\n\s*A: [^\n]*:name\([^)]*\)="([^"]+)"/g),
  ];
  return {
    permissions: permissions.map((m) => m[1]),
    backup: !/:allowBackup\([^)]*\)=(false|\(type 0x12\)0x0)\b/.test(tree),
  };
}

const apk = process.argv[2];
const { permissions, backup } = apk ? fromApk(apk) : fromConfig();
const allowed = apk ? [...ours, ...libraries] : ours;
const problems = [
  ...permissions.filter((p) => !allowed.includes(p)).map((p) => `asks for ${p}`),
  ...ours.filter((p) => !permissions.includes(p)).map((p) => `doesn't ask for ${p}`),
  ...(backup ? ["lets Android back the database up"] : []),
];
if (problems.length > 0) {
  console.error(problems.map((p) => `The app ${p}.`).join("\n"));
  process.exit(1);
}
console.log(
  `The app asks for the ${ours.length} permissions it should, and isn't backed up.`,
);
