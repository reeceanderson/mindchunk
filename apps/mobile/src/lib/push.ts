import Constants, { ExecutionEnvironment } from "expo-constants";
import * as Device from "expo-device";
import { Platform } from "react-native";

/**
 * Expo Go can't receive push notifications, and merely importing expo-notifications
 * there prints warnings. So the module is loaded only in a development or production build.
 */
const inExpoGo = Constants.executionEnvironment === ExecutionEnvironment.StoreClient;
const load = () => import("expo-notifications");

/** Shows reminders that arrive while the app is open. Call once at startup. */
export function initPush() {
  if (inExpoGo || Platform.OS === "web") return;
  load()
    .then((N) =>
      N.setNotificationHandler({
        handleNotification: async () => ({
          shouldShowBanner: true,
          shouldShowList: true,
          shouldPlaySound: true,
          shouldSetBadge: false,
        }),
      }),
    )
    .catch(() => {});
}

/**
 * Asks for permission and returns this device's Expo push token, or a reason it couldn't.
 * Needs a real device, a development or production build, and an EAS project id
 * (run `npx eas-cli@latest init` once).
 */
export async function registerForPush(): Promise<{ token: string } | { error: string }> {
  if (inExpoGo) return { error: "Push notifications need a development build; Expo Go can't receive them. Reminders still come through Telegram." };
  if (!Device.isDevice) return { error: "Push needs a real phone, not a simulator." };
  const N = await load();
  if (Platform.OS === "android") {
    await N.setNotificationChannelAsync("reminders", {
      name: "Reminders",
      importance: N.AndroidImportance.HIGH,
    });
  }
  let { status } = await N.getPermissionsAsync();
  if (status !== "granted") status = (await N.requestPermissionsAsync()).status;
  if (status !== "granted") return { error: "Notifications are turned off for Mindchunk in Settings." };

  const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
  if (!projectId) return { error: "No EAS project id yet. Run `npx eas-cli@latest init` in apps/mobile." };
  try {
    const { data } = await N.getExpoPushTokenAsync({ projectId });
    return { token: data };
  } catch (e) {
    return { error: (e as Error).message };
  }
}
