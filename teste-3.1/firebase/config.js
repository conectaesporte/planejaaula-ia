// Public Firebase web app configuration only. Never add service-account keys.
export const cloudEnabled = false;
export const firebaseConfig = Object.freeze({
  apiKey: "",
  authDomain: "",
  projectId: "",
  appId: ""
});
export function cloudConfigured() {
  return cloudEnabled && Object.values(firebaseConfig).every(v => typeof v === "string" && v.trim().length > 0);
}
