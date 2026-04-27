import React, { useState, useEffect } from "react";
import {
  addDoc,
  collection,
  doc,
  getDoc,
  getDocs,
  increment,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  where,
} from "firebase/firestore";
import { db } from "../lib/firebase";
import { motion, AnimatePresence } from "motion/react";
import { Clock, MapPin, AlertTriangle, ShieldCheck, Play } from "lucide-react";

export default function LiveNeedsBoard({ onSelectNeed }: { onSelectNeed: (need: any) => void }) {
  const [needs, setNeeds] = useState<any[]>([]);
  const [assigningId, setAssigningId] = useState<string | null>(null);

  const scoreVolunteer = (volunteer: any, need: any) => {
    const skillScore = volunteer.skill === need.required_skill ? 50 : 0;
    const ratingScore = Math.min(50, (Number(volunteer.rating) || 0) * 10);
    const loadPenalty = Math.min(40, (Number(volunteer.active_assignment_count) || 0) * 10);
    const urgencyBoost = (Number(need.urgency_level) || 0) * 2;
    const totalScore = skillScore + ratingScore + urgencyBoost - loadPenalty;

    return {
      totalScore,
      breakdown: {
        skill: skillScore,
        rating: ratingScore,
        distance: 0,
        urgency: urgencyBoost,
        deadline: Math.min(100, Math.round(Number(need.priority_score || 0))),
        loadPenalty,
      },
    };
  };

  const assignFromClient = async (needId: string) => {
    try {
      const needRef = doc(db, "needs", needId);
      const needSnap = await getDoc(needRef);
      if (!needSnap.exists()) {
        return { success: false, message: "Need not found." };
      }

      const needData = needSnap.data() as any;
      if (needData.status !== "open" && needData.status !== "escalated") {
        return { success: false, message: "Need is not in an assignable state." };
      }

      const volunteersSnap = await getDocs(
        query(collection(db, "volunteers"), where("available", "==", true))
      );

      const candidates = volunteersSnap.docs
        .map((d) => ({ id: d.id, ...(d.data() as any) }))
        .filter((v) => (Number(v.active_assignment_count) || 0) < (Number(v.max_active_assignments) || 1));

      if (candidates.length === 0) {
        return { success: false, message: "No available volunteers found at this moment." };
      }

      const bestCandidate = candidates
        .map((v) => ({ volunteer: v, scoreResult: scoreVolunteer(v, needData) }))
        .sort((a, b) => b.scoreResult.totalScore - a.scoreResult.totalScore)[0];

      const best = bestCandidate?.volunteer;

      if (!best) {
        return { success: false, message: "Could not find a suitable match." };
      }

      const volunteerRef = doc(db, "volunteers", best.id);
      const assignmentRef = doc(collection(db, "assignments"));

      await runTransaction(db, async (transaction) => {
        const [latestNeed, latestVolunteer] = await Promise.all([
          transaction.get(needRef),
          transaction.get(volunteerRef),
        ]);

        if (!latestNeed.exists()) {
          throw new Error("Need disappeared before assignment");
        }

        const latestNeedData = latestNeed.data() as any;
        if (latestNeedData.status !== "open" && latestNeedData.status !== "escalated") {
          throw new Error("Need is no longer assignable");
        }

        if (!latestVolunteer.exists()) {
          throw new Error("Volunteer not found");
        }

        const latestVolunteerData = latestVolunteer.data() as any;
        if (!latestVolunteerData.available) {
          throw new Error("Volunteer is no longer available");
        }

        if ((Number(latestVolunteerData.active_assignment_count) || 0) >= (Number(latestVolunteerData.max_active_assignments) || 1)) {
          throw new Error("Volunteer is at capacity");
        }

        transaction.update(needRef, {
          status: "assigned",
          assigned_volunteer_id: best.id,
          assigned_volunteer_name: best.name || "Volunteer",
          score_breakdown: bestCandidate?.scoreResult.breakdown,
        });

        transaction.update(volunteerRef, {
          active_assignment_count: increment(1),
        });

        transaction.set(assignmentRef, {
          need_id: needId,
          volunteer_id: best.id,
          volunteer_name: best.name || "Volunteer",
          status: "active",
          created_at: serverTimestamp(),
        });
      });

      await addDoc(collection(db, "event_logs"), {
        type: "NEED_ASSIGNED",
        payload: {
          need_id: needId,
          volunteer_id: best.id,
          total_score: bestCandidate?.scoreResult.totalScore || 0,
        },
        timestamp: serverTimestamp(),
      });

      return { success: true, volunteer: best.name || "Volunteer" };
    } catch (error) {
      const code = (error as { code?: string })?.code;
      const message = (error as { message?: string })?.message || "Unknown error";
      if (code === "permission-denied" || /permission/i.test(message)) {
        return {
          success: false,
          message: "Permission denied while assigning. Firestore rules blocked this update.",
        };
      }

      return {
        success: false,
        message: `Assignment failed: ${message}`,
      };
    }
  };

  const sortNeedsForDisplay = (items: any[]) => {
    return [...items].sort((a, b) => {
      const aEscalated = a.status === "escalated" ? 1 : 0;
      const bEscalated = b.status === "escalated" ? 1 : 0;
      if (aEscalated !== bEscalated) return bEscalated - aEscalated;

      const aCreatedAt = a.createdAt?.toDate?.()?.getTime?.() || a.created_at?.toDate?.()?.getTime?.() || 0;
      const bCreatedAt = b.createdAt?.toDate?.()?.getTime?.() || b.created_at?.toDate?.()?.getTime?.() || 0;
      return bCreatedAt - aCreatedAt;
    });
  };

  useEffect(() => {
    const unsubscribe = onSnapshot(collection(db, "needs"), (snapshot) => {
      const items = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      setNeeds(sortNeedsForDisplay(items).slice(0, 20));
    }, (error) => {
      console.error("Needs Board Error:", error);
    });
    return () => unsubscribe();
  }, []);

  const handleAssignNow = async (e: React.MouseEvent, needId: string) => {
    e.stopPropagation();
    if (assigningId) return;
    
    setAssigningId(needId);
    try {
      let handledByApi = false;

      try {
        const response = await fetch("/api/dispatchNeed", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ need_id: needId })
        });

        const contentType = response.headers.get("content-type") || "";
        if (response.ok && contentType.includes("application/json")) {
          const data = await response.json();
          handledByApi = true;
          if (data.success) {
            console.log("Assigned via API:", data.volunteer);
            return;
          }
          alert(data.message || "Manual assignment failed");
          return;
        }
      } catch (apiError) {
        console.warn("API dispatch unavailable, switching to client-side assignment", apiError);
      }

      if (!handledByApi) {
        const result = await assignFromClient(needId);
        if (result.success) {
          console.log("Assigned via client fallback:", result.volunteer);
        } else {
          alert(result.message || "Manual assignment failed");
        }
      }
    } catch (error) {
      console.error("Manual Dispatch Error:", error);
      alert("Manual assignment failed. Please try again.");
    } finally {
      setAssigningId(null);
    }
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case "escalated": return "bg-red-500 text-white border-red-500/20 shadow-[0_0_8px_rgba(239,68,68,0.3)]";
      case "open": return "bg-orange-500/20 text-orange-400 border-orange-500/30";
      case "assigned": return "bg-green-500/20 text-green-400 border-green-500/30";
      case "resolved": return "bg-blue-500/20 text-blue-400 border-blue-500/30";
      default: return "bg-neutral-800 text-neutral-400 border-neutral-700";
    }
  };

  return (
    <div className="bg-neutral-900/30 border border-neutral-800 rounded-3xl p-6 h-full flex flex-col">
      <div className="flex justify-between items-center mb-6">
        <h2 className="text-xs font-bold uppercase tracking-widest text-neutral-400">Live Response Queue</h2>
        <div className="flex gap-4 text-[10px] font-bold uppercase tracking-widest">
          <span className="text-red-400">{needs.filter(n => n.status === 'escalated').length} Critical</span>
          <span className="text-orange-400">{needs.filter(n => n.status === 'open').length} Open</span>
        </div>
      </div>
      
      <div className="flex-1 overflow-y-auto pr-2 space-y-3">
        <AnimatePresence initial={false}>
          {needs.map((need) => (
            <motion.div
              key={need.id}
              layout
              initial={{ opacity: 0, x: -20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, scale: 0.95 }}
              onClick={() => onSelectNeed(need)}
              className={`group cursor-pointer rounded-2xl p-4 transition-all relative overflow-hidden border ${
                need.status === 'escalated'
                  ? 'bg-red-950/20 border-red-500/60 shadow-[0_0_20px_rgba(239,68,68,0.22)] hover:border-red-400/80'
                  : 'bg-neutral-900/40 border-neutral-800 hover:border-neutral-700'
              }`}
            >
              <div className="flex justify-between items-center mb-3">
                <span className={`text-[10px] uppercase font-black px-2 py-1 rounded border-b-2 flex items-center gap-1.5 ${getStatusColor(need.status)} ${need.status === 'escalated' ? 'animate-pulse' : ''}`}>
                  {need.status === 'escalated' ? '🚨 ESCALATED' : need.status}
                </span>
                <div className="flex items-center gap-3">
                  {need.status === 'escalated' && (
                    <span className="text-[9px] uppercase font-black px-2 py-1 rounded-full border border-red-400/40 bg-red-500/20 text-red-300 tracking-widest">
                      AI Escalated
                    </span>
                  )}
                  <div className={`text-[10px] font-black uppercase tracking-wider px-2 py-1 rounded border ${
                    need.status === 'escalated'
                      ? 'text-red-200 border-red-400/50 bg-red-500/20'
                      : 'text-neutral-300 border-neutral-700 bg-neutral-800/60'
                  }`}>
                    Priority {Math.round(Number(need.priority_score || 0))}
                  </div>
                  {need.deadline && need.status !== 'resolved' && (
                    <div className="flex items-center gap-1 text-[10px] font-bold text-red-500 animate-pulse">
                      <Clock size={10} />
                      {Math.max(0, Math.floor((need.deadline.toDate().getTime() - Date.now()) / 60000))}M REMAINING
                    </div>
                  )}
                  <span className="text-[10px] font-mono text-neutral-600 uppercase tracking-widest">
                    ID: {need.id.slice(-6)}
                  </span>
                </div>
              </div>

              <h3 className="font-bold text-white mb-2 line-clamp-2 leading-relaxed group-hover:text-blue-400 transition-colors">
                {need.description}
              </h3>

              <div className="flex flex-wrap gap-2 mb-4">
                <span className="text-[10px] bg-neutral-800 text-neutral-400 px-2 py-1 rounded h-5 flex items-center font-bold uppercase tracking-widest border border-neutral-700/50">
                  {need.required_skill}
                </span>
                {need.location_text && (
                  <span className="text-[10px] bg-neutral-800 text-neutral-400 px-2 py-1 rounded h-5 flex items-center font-bold uppercase tracking-widest border border-neutral-700/50">
                    <MapPin size={10} className="mr-1" />
                    {need.location_text}
                  </span>
                )}
                {(need.status === 'open' || need.status === 'escalated') && (
                  <button 
                    disabled={assigningId === need.id}
                    onClick={(e) => handleAssignNow(e, need.id)}
                    className="ml-auto flex items-center gap-1.5 text-[9px] bg-orange-600 text-white px-3 py-1 rounded-full font-black uppercase tracking-widest hover:bg-orange-500 transition-all shadow-lg shadow-orange-900/40 disabled:opacity-50 disabled:cursor-wait"
                  >
                    {assigningId === need.id ? (
                      "Assigning..."
                    ) : (
                      <>
                        <Play size={10} fill="currentColor" />
                        Assign Now
                      </>
                    )}
                  </button>
                )}
                {need.status === 'assigned' && (
                  <button 
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectNeed(need);
                    }}
                    className="ml-auto text-[9px] bg-blue-600 text-white px-2 py-1 rounded-full font-bold uppercase tracking-widest hover:bg-blue-500 shadow-lg shadow-blue-500/20"
                  >
                    Why this volunteer?
                  </button>
                )}
              </div>

              <div className="flex items-center gap-3">
                <div className="flex-1 bg-neutral-800 h-1 rounded-full overflow-hidden">
                  <motion.div
                    initial={{ width: 0 }}
                    animate={{ width: `${need.urgency_level * 10}%` }}
                    className={`h-full ${need.urgency_level > 7 ? 'bg-red-500 shadow-[0_0_8px_rgba(239,68,68,0.5)]' : 'bg-blue-500'}`}
                  />
                </div>
                <div className="flex items-center gap-1.5 text-[10px] font-mono text-neutral-500 uppercase">
                  <Clock size={10} />
                  {(need.createdAt || need.created_at)?.toDate?.()?.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </div>
              </div>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </div>
  );
}
