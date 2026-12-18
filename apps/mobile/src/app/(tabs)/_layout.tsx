import { NativeTabs } from "expo-router/native-tabs";
import { C } from "@/lib/theme";

export default function TabsLayout() {
  return (
    <NativeTabs backgroundColor={C.surface} indicatorColor={C.surface2} tintColor={C.accent} labelStyle={{ selected: { color: C.text } }}>
      {/* Capture handles its own insets so its composer sits just above the tab bar. */}
      <NativeTabs.Trigger name="index" disableAutomaticContentInsets>
        <NativeTabs.Trigger.Label>Capture</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: "square.and.pencil", selected: "square.and.pencil" }} md="edit_note" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="map">
        <NativeTabs.Trigger.Label>Map</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: "circle.hexagongrid", selected: "circle.hexagongrid.fill" }} md="hub" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="upcoming">
        <NativeTabs.Trigger.Label>Upcoming</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: "bell", selected: "bell.fill" }} md="notifications" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="settings">
        <NativeTabs.Trigger.Label>Settings</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: "gearshape", selected: "gearshape.fill" }} md="settings" />
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
