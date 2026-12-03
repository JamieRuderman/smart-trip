export type StorePlatform = "ios" | "android" | "desktop";

export const IOS_UA = /iPhone|iPod|iPad/i;
export const ANDROID_UA = /Android/i;

export function storePlatform(userAgent: string): StorePlatform {
  if (IOS_UA.test(userAgent)) return "ios";
  if (ANDROID_UA.test(userAgent)) return "android";
  return "desktop";
}
