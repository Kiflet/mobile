import type { ExpoConfig } from "expo/config";

// Permanent once the app is on Google Play, and until then provisional: it is
// this only if Kiflet holds kiflet.et (docs/migration.md, M0).
const id = "et.kiflet.driver";

// Where the backend is; a build for trying the app out can name another.
const apiUrl = process.env.KIFLET_API_URL ?? "https://app.kiflet.et";

// Pushes reach a phone through Expo's project and Firebase's, neither of which
// is there yet (docs/migration.md, M0). Without them the app asks for none.
const expoProject = process.env.KIFLET_EXPO_PROJECT;
const firebase = process.env.GOOGLE_SERVICES_JSON;

const barlow = "node_modules/@expo-google-fonts/barlow";
const condensed = "node_modules/@expo-google-fonts/barlow-condensed";

const config: ExpoConfig = {
  name: "Kiflet Driver",
  slug: "kiflet-driver",
  scheme: "kiflet",
  version: "0.1.0",
  // An update reaches only the builds whose native side it fits.
  runtimeVersion: { policy: "fingerprint" },
  platforms: ["android", "ios"],
  orientation: "portrait",
  userInterfaceStyle: "automatic",
  icon: "./assets/icon.png",
  backgroundColor: "#edf1ed",
  android: {
    package: id,
    versionCode: 1,
    ...(firebase && { googleServicesFile: firebase }),
    // The database stays on the phone: not in Google Drive, nor copied to a
    // new phone (docs/architecture.md, section 10).
    allowBackup: false,
    adaptiveIcon: {
      foregroundImage: "./assets/icon-foreground.png",
      monochromeImage: "./assets/icon-foreground.png",
      backgroundColor: "#00663a",
    },
    // docs/architecture.md, section 12, says why the app has each. What
    // libraries add beyond them is blocked; scripts/check-manifest.mjs checks.
    permissions: [
      "ACCESS_COARSE_LOCATION",
      "ACCESS_FINE_LOCATION",
      "FOREGROUND_SERVICE",
      "FOREGROUND_SERVICE_LOCATION",
      "POST_NOTIFICATIONS",
      "CAMERA",
      "RECEIVE_BOOT_COMPLETED",
      "VIBRATE",
    ],
    blockedPermissions: [
      "android.permission.ACCESS_BACKGROUND_LOCATION",
      "android.permission.RECORD_AUDIO",
      "android.permission.READ_EXTERNAL_STORAGE",
      "android.permission.WRITE_EXTERNAL_STORAGE",
      "android.permission.SYSTEM_ALERT_WINDOW",
      // SecureStore's fingerprint lock and expo-application's install source,
      // neither of which the app uses.
      "android.permission.USE_BIOMETRIC",
      "android.permission.USE_FINGERPRINT",
      // NetInfo's, for the Wi-Fi's name and strength, which the app never asks.
      "android.permission.ACCESS_WIFI_STATE",
      "com.google.android.finsky.permission.BIND_GET_INSTALL_REFERRER_SERVICE",
    ],
  },
  ios: {
    bundleIdentifier: id,
    supportsTablet: false,
  },
  plugins: [
    "expo-router",
    "expo-localization",
    "expo-sqlite",
    ["expo-secure-store", { configureAndroidBackup: false }],
    [
      "expo-font",
      {
        android: {
          fonts: [
            {
              fontFamily: "Barlow",
              fontDefinitions: [
                { path: `${barlow}/400Regular/Barlow_400Regular.ttf`, weight: 400 },
                { path: `${barlow}/600SemiBold/Barlow_600SemiBold.ttf`, weight: 600 },
              ],
            },
            {
              fontFamily: "Barlow Condensed",
              fontDefinitions: [
                {
                  path: `${condensed}/600SemiBold/BarlowCondensed_600SemiBold.ttf`,
                  weight: 600,
                },
              ],
            },
          ],
        },
        ios: {
          fonts: [
            `${barlow}/400Regular/Barlow_400Regular.ttf`,
            `${barlow}/600SemiBold/Barlow_600SemiBold.ttf`,
            `${condensed}/600SemiBold/BarlowCondensed_600SemiBold.ttf`,
          ],
        },
      },
    ],
    [
      "expo-splash-screen",
      {
        image: "./assets/splash.png",
        imageWidth: 96,
        backgroundColor: "#edf1ed",
        dark: { image: "./assets/splash.png", backgroundColor: "#0d1210" },
      },
    ],
    [
      "expo-location",
      {
        locationWhenInUsePermission:
          "Kiflet records your trip while a load is assigned to you, so the office sees where the truck is.",
        // GPS with the screen off is a foreground service, started while the
        // app is open. "Allow all the time" is not asked for unless the field
        // test (M4) shows it is needed.
        isAndroidForegroundServiceEnabled: true,
        isAndroidBackgroundLocationEnabled: false,
      },
    ],
    [
      "expo-camera",
      {
        cameraPermission: "Kiflet needs the camera to photograph the delivery.",
        recordAudioAndroid: false,
        // Google's scanner adds 6 MB to the APK, and Kiflet scans nothing.
        // This works only because package.json has expo-camera built from
        // source: Expo's prebuilt one always brings the scanner.
        barcodeScannerEnabled: false,
      },
    ],
    // The letter alone, in white: Android draws it in one colour. The trip's
    // notification has it too.
    ["expo-notifications", { icon: "./assets/icon-notification.png", color: "#00663a" }],
  ],
  experiments: { typedRoutes: true },
  extra: {
    apiUrl,
    ...(expoProject && { eas: { projectId: expoProject } }),
    // Where the update screen sends the driver. Both have to be there before a
    // minimum version is ever asked for (docs/migration.md, M6).
    updateUrls: {
      store: `market://details?id=${id}`,
      website: "https://kiflet.et/driver-app",
    },
    // The sync engine's debug screen (src/ui/Debug.tsx), in every build but
    // the store's.
    debugScreen: process.env.EAS_BUILD_PROFILE !== "production",
  },
};

export default config;
