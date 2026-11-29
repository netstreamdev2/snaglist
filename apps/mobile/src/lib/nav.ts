import { router } from "expo-router";

/** Back, or to Today when this screen was opened directly (a link, a notification, a reload). */
export function goBack() {
  if (router.canGoBack()) router.back();
  else router.replace("/");
}
