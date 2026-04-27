import { useState, useEffect } from "react";
import { collection, query, where, onSnapshot, limit, orderBy } from "firebase/firestore";
import { db } from "../lib/firebase";
import { AlertTriangle, ChevronRight } from "lucide-react";
import { motion, AnimatePresence } from "motion/react";

export default function EscalationAlert() {
  const [escalations, setEscalations] = useState<any[]>([]);

  useEffect(() => {
    const q = query(
      collection(db, "needs"), 
      where("status", "==", "escalated"),
      orderBy("created_at", "desc"),
      limit(1)
    );
    const unsubscribe = onSnapshot(q, (snapshot) => {
      setEscalations(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })));
    });
    return () => unsubscribe();
  }, []);

  return (
    <AnimatePresence>
      {escalations.length > 0 && (
        <motion.div
           initial={{ height: 0, opacity: 0 }}
           animate={{ height: "auto", opacity: 1 }}
           exit={{ height: 0, opacity: 0 }}
           className="bg-red-600 border-b-4 border-red-800 shadow-[0_0_100px_rgba(239,68,68,0.6)] relative z-50 overflow-hidden"
        >
          {/* Intense Animated Background Pulse */}
          <motion.div 
            animate={{ 
              opacity: [0.2, 0.8, 0.2],
              scale: [1, 1.05, 1]
            }}
            transition={{ duration: 0.8, repeat: Infinity, ease: "easeInOut" }}
            className="absolute inset-0 bg-red-400"
          />
          
          <div className="px-6 py-4 flex items-center justify-between relative z-10">
            <div className="flex items-center gap-8">
              <div className="flex items-center gap-3 text-white font-black uppercase tracking-[0.5em] text-[14px]">
                <motion.div
                  animate={{ rotate: [0, 10, -10, 0] }}
                  transition={{ duration: 0.2, repeat: Infinity }}
                >
                  <AlertTriangle size={24} fill="white" />
                </motion.div>
                CRITICAL SYSTEM ESCALATION
              </div>
              <div className="h-8 w-px bg-white/40 hidden md:block" />
              <div className="flex flex-col">
                <p className="text-lg font-black text-white tracking-tighter italic leading-none mb-1">
                  IMMEDIATE ACTION REQUIRED: Need #{escalations[0].id.slice(-4).toUpperCase()}
                </p>
                <p className="text-[10px] text-red-100 font-mono uppercase tracking-widest font-bold opacity-80">
                  Breached Response Threshold • AI Predictor Flagged Critical Latency
                </p>
              </div>
            </div>
            <div className="flex items-center gap-6 text-[10px] font-mono text-white/80 uppercase">
              <div className="hidden sm:flex flex-col items-end leading-none border-r border-white/20 pr-6">
                <span className="text-[9px] font-black tracking-widest opacity-70 mb-1 italic">Threat Level</span>
                <span className="text-2xl font-black text-white italic">CRITICAL</span>
              </div>
              <button className="bg-white text-red-600 font-black px-6 py-3 rounded-2xl hover:bg-neutral-100 transition-all flex items-center gap-3 shadow-[0_10px_20px_rgba(0,0,0,0.2)] active:scale-95 group">
                DE-ESCALATE HUB <ChevronRight size={18} className="group-hover:translate-x-1 transition-transform" />
              </button>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
