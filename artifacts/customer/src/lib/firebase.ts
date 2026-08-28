//Toink © 2026 — Original Creator: Toink — All Rights Reserved — Proof of Ownership of gerald jay abiera
/**
 * firebase.ts — Firebase app + auth initialisation
 *
 * In Facebook Messenger's in-app browser (and other restricted WebViews)
 * localStorage is blocked, which causes `setPersistence(browserLocalPersistence)`
 * to throw a SecurityError and can crash the entire app before React mounts.
 *
 * Fix: detect storage availability up-front and fall back to
 * inMemoryPersistence so Firebase Auth still works — the user will simply
 * need to re-authenticate after closing the tab (acceptable in a WebView).
 */

import { initializeApp, getApps } from "firebase/app";
import {
  getAuth,
  browserLocalPersistence,
  inMemoryPersistence,
  setPersistence,
} from "firebase/auth";
import { isLocalStorageAvailable } from "./browser";

const firebaseConfig = {
  apiKey:            import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain:        import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId:         import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket:     import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId:             import.meta.env.VITE_FIREBASE_APP_ID,
};

export const firebaseApp =
  getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);

export const firebaseAuth = getAuth(firebaseApp);

// Choose persistence based on what the environment actually supports.
// Messenger / Facebook WebViews block localStorage; falling back to
// inMemoryPersistence keeps auth working without crashing the app.
const persistence = isLocalStorageAvailable()
  ? browserLocalPersistence
  : inMemoryPersistence;

setPersistence(firebaseAuth, persistence).catch(() => {
  // Last-resort silent catch — never let auth setup crash the app.
});
