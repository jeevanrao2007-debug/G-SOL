import { initializeApp } from "firebase/app";
import { getFirestore, collection, addDoc, serverTimestamp } from "firebase/firestore";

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

const app = initializeApp(firebaseConfig);
const db = firestoreDatabaseId ? getFirestore(app, firestoreDatabaseId) : getFirestore(app);

const seedVolunteers = [
  { name: "Priya S", skill: "medical", rating: 4.8, available: true, active_assignment_count: 0, max_active_assignments: 3, latitude: 12.9716, longitude: 77.5946 },
  { name: "Arjun R", skill: "rescue", rating: 4.5, available: true, active_assignment_count: 0, max_active_assignments: 2, latitude: 12.9816, longitude: 77.6046 },
  { name: "Meena K", skill: "logistics", rating: 4.2, available: true, active_assignment_count: 0, max_active_assignments: 3, latitude: 12.9616, longitude: 77.5846 },
  { name: "Kiran T", skill: "logistics", rating: 4.6, available: true, active_assignment_count: 0, max_active_assignments: 3, latitude: 12.9916, longitude: 77.6146 },
  { name: "Divya M", skill: "medical", rating: 4.9, available: true, active_assignment_count: 0, max_active_assignments: 2, latitude: 12.9516, longitude: 77.5746 },
  { name: "Ravi N", skill: "rescue", rating: 4.1, available: true, active_assignment_count: 0, max_active_assignments: 3, latitude: 13.0016, longitude: 77.6246 }
];

const seedNeeds = [
  { description: "House collapse in Jayanagar, multiple families trapped. Urgent medical and heavy rescue needed.", required_skill: "rescue", urgency_level: 10, status: "open", location_text: "Jayanagar", latitude: 12.9250, longitude: 77.5938 },
  { description: "Elderly person needing urgent cardiac medication transport to remote shelter.", required_skill: "medical", urgency_level: 8, status: "open", location_text: "Koramangala", latitude: 12.9352, longitude: 77.6245 },
  { description: "Logistics support needed for distribution of clean water in flooded slums.", required_skill: "logistics", urgency_level: 7, status: "open", location_text: "Domlur", latitude: 12.9610, longitude: 77.6387 }
];

async function seed() {
  console.log("Seeding volunteers...");
  for (const v of seedVolunteers) {
    await addDoc(collection(db, "volunteers"), {
      ...v,
      active_assignment_count: 0,
      created_at: serverTimestamp()
    });
  }

  console.log("Seeding needs...");
  for (const n of seedNeeds) {
    const deadline = new Date();
    deadline.setMinutes(deadline.getMinutes() + 15);
    await addDoc(collection(db, "needs"), {
      ...n,
      priority_score: n.urgency_level * 10,
      deadline: deadline,
      created_at: serverTimestamp()
    });
  }
  console.log("Seeding complete.");
}

seed().then(() => process.exit(0)).catch(err => {
  console.error(err);
  process.exit(1);
});
