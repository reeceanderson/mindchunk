import Constants from "expo-constants";
import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import { AndroidImportance } from "expo-notifications";
import { Platform } from "react-native";

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

/**
 * Asks for permission and returns this device's Expo push token, or a reason it couldn't.
 * Needs a real device and an EAS project id (run `npx eas-cli@latest init` once).
 * On Android, push needs a development or production build; Expo Go can't receive it.
 */
export async function registerForPush(): Promise<{ token: string } | { error: string }> {
  if (!Device.isDevice) return { error: "Push needs a real phone, not a simulator." };
  if (Platform.OS === "android") {
    await Notifications.setNotificationChannelAsync("reminders", {
      name: "Reminders",
      importance: AndroidImportance.HIGH,
    });
  }
  let { status } = await Notifications.getPermissionsAsync();
  if (status !== "granted") status = (await Notifications.requestPermissionsAsync()).status;
  if (status !== "granted") return { error: "Notifications are turned off for Mindchunk in Settings." };

  const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
  if (!projectId) return { error: "No EAS project id yet. Run `npx eas-cli@latest init` in apps/mobile." };
  try {
    const { data } = await Notifications.getExpoPushTokenAsync({ projectId });
    return { token: data };
  } catch (e) {
    return { error: (e as Error).message };
  }
}
