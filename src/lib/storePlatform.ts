type StorePlatform = "ios" | "android" | "desktop";

export const IOS_UA = /iPhone|iPod|iPad/i;
export const ANDROID_UA = /Android/i;
// iPadOS 13+ Safari sends a Mac user agent; touch support is what tells it apart from a Mac.
export const IPADOS_DESKTOP_UA = /Macintosh/i;

export function storePlatform(userAgent: string, maxTouchPoints = 0): StorePlatform {
  if (IOS_UA.test(userAgent) || (IPADOS_DESKTOP_UA.test(userAgent) && maxTouchPoints > 1)) return "ios";
  if (ANDROID_UA.test(userAgent)) return "android";
  return "desktop";
}

export function browserStorePlatform(): StorePlatform {
  return storePlatform(navigator.userAgent, navigator.maxTouchPoints);
}
