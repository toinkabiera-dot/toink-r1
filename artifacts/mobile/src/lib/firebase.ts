//Toink © 2026 — Original Creator: Toink — All Rights Reserved — Proof of Ownership of gerald jay abiera
import { initializeApp, getApps } from "firebase/app";
import {
  type Auth,
  getAuth,
  browserLocalPersistence,
  setPersistence,
} from "firebase/auth";

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};

const hasFirebaseConfig = Object.values(firebaseConfig).every(
  (value) => typeof value === "string" && value.trim().length > 0,
);

let firebaseAuth: Auth | null = null;

if (hasFirebaseConfig) {
  try {
    const firebaseApp =
      getApps().find((app) => app.name === "[DEFAULT]") ??
      initializeApp(firebaseConfig);
    firebaseAuth = getAuth(firebaseApp);

    // Persist auth across app closes, recents-swipes, and phone restarts.
    setPersistence(firebaseAuth, browserLocalPersistence).catch((error) => {
      console.warn("[Firebase] Browser persistence is unavailable:", error);
    });
  } catch (error) {
    // Firebase is only used as an optional persistence layer. The station's
    // server-issued JWT session must still let the rest of the app load.
    console.warn("[Firebase] Authentication is unavailable:", error);
  }
} else {
  console.warn(
    "[Firebase] Web configuration is incomplete; Firebase persistence is disabled.",
  );
}

export { firebaseAuth };
