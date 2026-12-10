// Public Firebase web app configuration. Never add service-account credentials.
export const cloudEnabled = false;
export const firebaseSdkVersion = "13.5.0";
export const firebaseConfig = Object.freeze({
  apiKey: "AIzaSyCno5pYMh7J9A2vy4wDTvSEeOXcVIhQukw",
  authDomain: "planejaaula-ia.firebaseapp.com",
  projectId: "planejaaula-ia",
  storageBucket: "planejaaula-ia.firebasestorage.app",
  messagingSenderId: "586214459731",
  appId: "1:586214459731:web:de730c39f0feeaa79fb9a6",
  measurementId: "G-XD4ZQZ3HZY"
});
export function cloudConfigured() {
  return cloudEnabled && Object.values(firebaseConfig).every(v => typeof v === "string" && v.trim().length > 0);
}
