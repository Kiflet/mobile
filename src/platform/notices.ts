// The one file that knows expo-notifications: what stands among the phone's
// notifications beside the trip's, which expo-location shows. Pushes that come
// while the app is off screen, Android shows by itself.
import Constants from "expo-constants";
import * as Notifications from "expo-notifications";
import {
  AndroidImportance,
  AndroidNotificationVisibility,
  PermissionStatus,
} from "expo-notifications";
import { Linking } from "react-native";

import { resources, type Language } from "@/i18n";
import { pushOf, type Push } from "@/push/push";

const { DEFAULT, HIGH } = AndroidImportance;
/** Android's channels. The server names the first two in what it sends. */
const channels = { work: HIGH, messages: HIGH, app: DEFAULT } as const;

/**
 * Makes the channels, or names them in another language. Without its channel, a
 * notification isn't shown. How each sounds and vibrates is the driver's to
 * change, in Android's settings: an app can say so only when it makes one.
 */
export async function nameChannels(language: Language): Promise<void> {
  const words = resources[language].translation.notices;
  for (const id of ["work", "messages", "app"] as const) {
    await Notifications.setNotificationChannelAsync(id, {
      name: words[id],
      description: words[`${id}Help`],
      importance: channels[id],
      enableVibrate: true,
      // They name no customer, so a locked screen may show them.
      lockscreenVisibility: AndroidNotificationVisibility.PUBLIC,
    });
  }
}

/** Calls `arrived` with each push that comes while the app is on screen, and shows it. */
export function onPush(arrived: (push: Push | null) => void): void {
  Notifications.setNotificationHandler({
    handleNotification: async ({ request }) => {
      arrived(pushOf(request.content.data));
      return {
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: true,
        shouldSetBadge: false,
      };
    },
  });
}

/**
 * Calls `open` with each notification that is tapped, the one that started the
 * app too. `id` is the same when Android brings one again, as it does to an app
 * opened from its list of recent ones.
 */
export function onTap(open: (push: Push | null, id: string) => void): () => void {
  const take = ({ notification }: Notifications.NotificationResponse) => {
    Notifications.clearLastNotificationResponse();
    const { date, request } = notification;
    open(pushOf(request.content.data), `${request.identifier} ${date}`);
  };
  const taps = Notifications.addNotificationResponseReceivedListener(take);
  const first = Notifications.getLastNotificationResponse();
  if (first) take(first);
  return () => taps.remove();
}

/** Where Expo finds this phone; null without a project there (docs/migration.md, M0). */
export async function pushAddress(): Promise<string | null> {
  const projectId: string | undefined = Constants.expoConfig?.extra?.eas?.projectId;
  if (!projectId) return null;
  return (await Notifications.getExpoPushTokenAsync({ projectId })).data;
}

const { GRANTED } = PermissionStatus;

export const mayNotify = async (): Promise<boolean> =>
  (await Notifications.getPermissionsAsync()).status === GRANTED;

/** Asks to be allowed, or opens the settings where Android asks no more. */
export async function allowNotices(): Promise<void> {
  const { status, canAskAgain } = await Notifications.getPermissionsAsync();
  if (status === GRANTED) return;
  if (canAskAgain) {
    await Notifications.requestPermissionsAsync();
    return;
  }
  try {
    await Linking.sendIntent("android.settings.APP_NOTIFICATION_SETTINGS", [
      {
        key: "android.provider.extra.APP_PACKAGE",
        value: Constants.expoConfig?.android?.package ?? "",
      },
    ]);
  } catch {
    await Linking.openSettings(); // before Android 8
  }
}

/** Tells a driver who isn't looking that their session was ended. */
export async function tellSignedOut(language: Language, waiting: number): Promise<void> {
  const words = resources[language].translation.signIn;
  const n = String(waiting);
  const [title, body] =
    waiting === 0
      ? [words.ended, words.endedHelp]
      : [
          waiting === 1 ? words.waitingOne : words.waitingMany.replace("{{n}}", n),
          words.waitingHelp,
        ];
  await Notifications.scheduleNotificationAsync({
    content: { title, body },
    trigger: { channelId: "app" },
  });
}

/** Takes them away, but the trip's: they were for the driver who has left. */
export const clearNotices = (): Promise<void> =>
  Notifications.dismissAllNotificationsAsync();
