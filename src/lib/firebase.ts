import { getApp, getApps, initializeApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import { getFirestore } from "firebase/firestore";

function requireEnv(name: keyof ImportMetaEnv) {
  const value = import.meta.env[name];
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

const firebaseConfig = {
	apiKey: requireEnv("VITE_FIREBASE_API_KEY"),
	authDomain: requireEnv("VITE_FIREBASE_AUTH_DOMAIN"),
	projectId: requireEnv("VITE_FIREBASE_PROJECT_ID"),
	storageBucket: requireEnv("VITE_FIREBASE_STORAGE_BUCKET"),
	messagingSenderId: requireEnv("VITE_FIREBASE_MESSAGING_SENDER_ID"),
	appId: requireEnv("VITE_FIREBASE_APP_ID")
};

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);

export const auth = getAuth(app);
export const db = import.meta.env.VITE_FIRESTORE_DATABASE_ID
	? getFirestore(app, import.meta.env.VITE_FIRESTORE_DATABASE_ID)
	: getFirestore(app);
export default app;