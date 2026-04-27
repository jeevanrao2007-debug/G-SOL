// Import necessary modular functions from firebase/firestore
import { 
  getFirestore, 
  Timestamp, 
  collection, 
  addDoc, 
  serverTimestamp, 
  query, 
  where, 
  orderBy,
  limit,
  getDocs, 
  doc, 
  getDoc, 
  updateDoc, 
  increment, 
  runTransaction,
  setDoc
} from "firebase/firestore";
import { initializeApp } from "firebase/app";

function getRequiredEnv(name: string, fallback?: string) {
  const value = process.env[name] || fallback;
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

const firebaseConfig = {
  apiKey: getRequiredEnv("FIREBASE_API_KEY", process.env.VITE_FIREBASE_API_KEY),
  authDomain: getRequiredEnv("FIREBASE_AUTH_DOMAIN", process.env.VITE_FIREBASE_AUTH_DOMAIN),
  projectId: getRequiredEnv("FIREBASE_PROJECT_ID", process.env.VITE_FIREBASE_PROJECT_ID),
  storageBucket: getRequiredEnv("FIREBASE_STORAGE_BUCKET", process.env.VITE_FIREBASE_STORAGE_BUCKET),
  messagingSenderId: getRequiredEnv("FIREBASE_MESSAGING_SENDER_ID", process.env.VITE_FIREBASE_MESSAGING_SENDER_ID),
  appId: getRequiredEnv("FIREBASE_APP_ID", process.env.VITE_FIREBASE_APP_ID),
};

const firestoreDatabaseId = process.env.FIRESTORE_DATABASE_ID || process.env.VITE_FIRESTORE_DATABASE_ID;

// Initialize Firebase SDK
const app = initializeApp(firebaseConfig);
export const db = firestoreDatabaseId ? getFirestore(app, firestoreDatabaseId) : getFirestore(app);

// Export modular functions for easy access in server.ts
export { 
  Timestamp, 
  collection, 
  addDoc, 
  serverTimestamp, 
  query, 
  where, 
  orderBy,
  limit,
  getDocs, 
  doc, 
  getDoc, 
  updateDoc, 
  increment, 
  runTransaction,
  setDoc
};

export interface VolunteerScoreResult {
  totalScore: number;
  breakdown: {
    rating: number;
    skill: number;
    distance: number;
    urgency: number;
    deadline: number;
    loadPenalty: number;
  };
}

const WEIGHTS = {
  rating: 1.0,
  skill: 2.0,
  distance: 1.5,
  urgency: 1.8,
  deadline: 2.2,
  load: 1.3
};

function haversineDistance(lat1: number, lon1: number, lat2: number, lon2: number) {
  const R = 6371; // km
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
    Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

export function scoreVolunteer(volunteer: any, need: any, now: number): VolunteerScoreResult {
  const rating = (volunteer.rating || 0) * 10;
  const skill = volunteer.skill === need.required_skill ? 50 : 0;

  let distance = 0;
  if (volunteer.latitude && volunteer.longitude && need.latitude && need.longitude) {
    const d = haversineDistance(volunteer.latitude, volunteer.longitude, need.latitude, need.longitude);
    distance = Math.max(0, 50 - (d * 5));
  }

  const urgency = (need.urgency_level || 0) * 5;
  
  const deadlineDate = need.deadline instanceof Timestamp ? need.deadline.toDate() : new Date(need.deadline);
  const minutesLeft = (deadlineDate.getTime() - now) / 60000;
  const deadline = minutesLeft <= 0 ? 100
    : minutesLeft <= 10 ? 80
    : minutesLeft <= 30 ? 50
    : 20;

  const loadRatio = volunteer.active_assignment_count / (volunteer.max_active_assignments || 1);
  const loadPenalty = loadRatio * 30;

  const totalScore =
    (rating * WEIGHTS.rating) +
    (skill * WEIGHTS.skill) +
    (distance * WEIGHTS.distance) +
    (urgency * WEIGHTS.urgency) +
    (deadline * WEIGHTS.deadline) -
    (loadPenalty * WEIGHTS.load);

  return {
    totalScore,
    breakdown: { rating, skill, distance, urgency, deadline, loadPenalty }
  };
}
