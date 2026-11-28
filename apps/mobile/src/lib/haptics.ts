import * as H from "expo-haptics";
import { userPrefs } from "./user-prefs";

/*
 * Vibration, through the person's preference (Settings → Vibration). The
 * same calls as expo-haptics; when vibration is off they do nothing.
 */
export const ImpactFeedbackStyle = H.ImpactFeedbackStyle;
export const NotificationFeedbackType = H.NotificationFeedbackType;
const on = () => userPrefs().haptics !== false;

export const selectionAsync = () => (on() ? H.selectionAsync() : Promise.resolve());
export const impactAsync = (style?: H.ImpactFeedbackStyle) => (on() ? H.impactAsync(style) : Promise.resolve());
export const notificationAsync = (type?: H.NotificationFeedbackType) => (on() ? H.notificationAsync(type) : Promise.resolve());
