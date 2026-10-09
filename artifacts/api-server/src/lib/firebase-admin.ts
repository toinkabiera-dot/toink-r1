//Toink © 2026 — Original Creator: Toink — All Rights Reserved — Proof of Ownership of gerald jay abiera
/**
 * Firebase Admin SDK — lazy-initialized from FIREBASE_SERVICE_ACCOUNT_JSON secret.
 * Returns null silently if the secret is not yet configured, so all existing
 * API routes keep working without Firebase.
 */

import { getApps, initializeApp, cert } from "firebase-admin/app";
import { getAuth, type Auth } from "firebase-admin/auth";
import { getMessaging, type Messaging } from "firebase-admin/messaging";
import { getStorage } from "firebase-admin/storage";

let initialized = false;
let fbAuth: Auth | null = null;
let fbMessaging: Messaging | null = null;
let fbStorage: ReturnType<typeof getStorage> | null = null;

const storageBucketName =
  process.env.FIREBASE_STORAGE_BUCKET ??
  process.env.VITE_FIREBASE_STORAGE_BUCKET ??
  "r1loyalty-2c3e7.firebasestorage.app";

function initAdmin(): Auth | null {
  if (initialized) return fbAuth;
  initialized = true;

  const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (!raw) {
    console.warn(
      "[Firebase Admin] FIREBASE_SERVICE_ACCOUNT_JSON not set — Firebase features disabled.",
    );
    return null;
  }

  try {
    const serviceAccount = JSON.parse(raw);
    const app =
      getApps().length > 0
        ? getApps()[0]
        : initializeApp({
            credential: cert(serviceAccount),
            storageBucket: storageBucketName,
          });
    fbAuth = getAuth(app);
    fbMessaging = getMessaging(app);
    fbStorage = getStorage(app);
    console.info("[Firebase Admin] Initialized successfully.");
    return fbAuth;
  } catch (err) {
    console.warn("[Firebase Admin] Initialization failed:", err);
    return null;
  }
}

/** Returns the Firebase Admin Auth instance, or null if unconfigured. */
export function getFirebaseAuth(): Auth | null {
  return initAdmin();
}

/** Returns the Firebase Admin Messaging instance, or null if unconfigured. */
export function getFirebaseMessaging(): Messaging | null {
  initAdmin();
  return fbMessaging;
}

/** Returns the private Firebase Storage bucket, or null if Firebase is unavailable. */
export function getFirebaseStorageBucket() {
  initAdmin();
  return fbStorage?.bucket(storageBucketName) ?? null;
}
