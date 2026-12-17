# Mindchunk for iPhone and Android

Expo SDK 58 + Expo Router. It talks to your own Mindchunk server (`apps/web`) over its API.

**Tabs:** Capture (type and send, with recent chunks below) · Map (the radial mind map, pinch and pan) · Upcoming (reminders by day) · Settings (notifications, Telegram, sign out). Tap any chunk for its detail sheet: check off list items, change its kind, mark it done, re-sort it, delete it.

## Develop on Windows or Linux

```bash
npm install
npx expo start
```

- **iPhone:** install **Expo Go** from the App Store and scan the QR code with the Camera app.
- **Android:** install **Expo Go** from Play and scan the QR code in it, or press `a` with an emulator running.

On first launch, enter your server address (`http://192.168.1.10:3000` on your Wi-Fi, or your Tailscale/Cloudflare HTTPS address) and your email. The sign-in code comes by email, or appears in the server log if no email service is set up.

Phone and computer need to be on the same network for the QR code to work, or run `npx expo start --tunnel`.

## Build real apps in the cloud (no Mac)

```bash
npx eas-cli@latest login
npx eas-cli@latest init                       # links the project and adds its id (needed for push)
npx eas-cli@latest build -p android --profile preview      # an APK you can install directly
npx eas-cli@latest build -p ios --profile development      # dev build for your registered iPhone
npx eas-cli@latest build -p ios --profile production && npx eas-cli@latest submit -p ios   # TestFlight
```

- iOS builds outside Expo Go need an **Apple Developer Program** membership ($99/yr). EAS creates the certificates and profiles for you; no Xcode needed.
- Change `ios.bundleIdentifier` and `android.package` in `app.json` (currently `com.example.mindchunk`) before your first build.
- **Push notifications** for reminders need a development or production build. Expo Go on Android can't receive push. Turn them on under Settings → Turn on notifications.

## Plain-HTTP servers

iOS allows `http://` only to local-network addresses (set by `NSAllowsLocalNetworking` in `app.json`). Release builds on Android block plain HTTP. Use an HTTPS address for anything outside your Wi-Fi: `tailscale serve 3000` gives you one in a minute.
