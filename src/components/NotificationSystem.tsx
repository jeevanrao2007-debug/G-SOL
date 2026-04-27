import { useEffect, useRef } from "react";
import { collection, query, where, onSnapshot, orderBy, limit, Timestamp } from "firebase/firestore";
import { db } from "../lib/firebase";
import { toast, Toaster } from "sonner";
import { AlertTriangle, Bell, Info } from "lucide-react";

export default function NotificationSystem() {
  const initialLoadRef = useRef(true);
  const startTimeRef = useRef(Timestamp.now());

  useEffect(() => {
    // Request browser notification permission
    if ("Notification" in window && Notification.permission === "default") {
      Notification.requestPermission();
    }

    const q = query(
      collection(db, "needs"),
      where("status", "==", "escalated"),
      orderBy("created_at", "desc"),
      limit(5)
    );

    const unsubscribe = onSnapshot(q, (snapshot) => {
      if (initialLoadRef.current) {
        initialLoadRef.current = false;
        return;
      }

      snapshot.docChanges().forEach((change) => {
        if (change.type === "added" || (change.type === "modified" && change.doc.data().status === "escalated")) {
          const data = change.doc.data();
          
          // Only notify if it was created/escalated after we started listening
          // Firebase might delay initial snapshot timing, so we check timestamp
          if (data.created_at && data.created_at.toMillis() > startTimeRef.current.toMillis()) {
            triggerNotification(change.doc.id, data);
          }
        }
      });
    });

    return () => unsubscribe();
  }, []);

  const triggerNotification = (id: string, data: any) => {
    const title = "CRITICAL ESCALATION";
    const message = `Need #${id.slice(-4).toUpperCase()} is now at critical priority: ${data.description}`;

    // 1. Sonner Toast
    toast.error(title, {
      description: message,
      icon: <AlertTriangle className="text-red-500" />,
      duration: 8000,
      action: {
        label: "View Hub",
        onClick: () => console.log("Navigate to hub for", id),
      },
    });

    // 2. Browser Notification
    if ("Notification" in window && Notification.permission === "granted") {
      new Notification(title, {
        body: message,
        icon: "/vite.svg", // Or a specific icon if available
      });
    }

    // 3. Audio Signal (Optional but professional for crisis apps)
    try {
      const audio = new Audio("https://assets.mixkit.co/active_storage/sfx/2869/2869-preview.mp3");
      audio.volume = 0.3;
      audio.play().catch(() => {
        // Browser might block autoplay without user interaction
        console.log("Audio notification blocked by browser");
      });
    } catch (e) {
      console.warn("Failed to play notification sound");
    }
  };

  return <Toaster position="top-right" expand={true} richColors closeButton theme="dark" />;
}
