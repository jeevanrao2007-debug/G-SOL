import { useState, useEffect } from "react";
import { collection, query, orderBy, limit, onSnapshot } from "firebase/firestore";
import { db } from "../lib/firebase";
import { motion, AnimatePresence } from "motion/react";
import { MessageSquare, GitCommit, CheckSquare, Zap, AlertCircle } from "lucide-react";

export default function EventTimeline() {
  const [events, setEvents] = useState<any[]>([]);

  useEffect(() => {
    const q = query(collection(db, "event_logs"), orderBy("timestamp", "desc"), limit(15));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      setEvents(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })));
    });
    return () => unsubscribe();
  }, []);

  const getIcon = (type: string) => {
    switch (type) {
      case "NEED_CREATED": return <MessageSquare size={14} className="text-blue-500" />;
      case "NEED_ASSIGNED": return <GitCommit size={14} className="text-green-500" />;
      case "RESOLVED": return <CheckSquare size={14} className="text-blue-600" />;
      case "PREDICTED_ESCALATION": return <Zap size={14} className="text-orange-500" />;
      case "ESCALATED": return <AlertCircle size={14} className="text-red-500" />;
      default: return <MessageSquare size={14} />;
    }
  };

  const getLabel = (event: any) => {
    switch (event.type) {
      case "NEED_CREATED": return `New crisis report received`;
      case "NEED_ASSIGNED": return `Assigned to ${event.payload?.volunteer_id?.slice(-4) || 'V'}`;
      case "RESOLVED": return `Mission successfully completed`;
      case "PREDICTED_ESCALATION": return `Potential escalation detected`;
      default: return event.type;
    }
  };

  return (
    <div className="bg-neutral-900/30 border border-neutral-800 rounded-3xl p-6 flex flex-col h-full overflow-hidden relative">
      <div className="flex justify-between items-center mb-4 relative z-10">
        <h2 className="text-[10px] font-black uppercase tracking-[0.2em] text-neutral-500">Live Mission Feed</h2>
        <div className="flex items-center gap-2">
           <span className="text-[8px] font-mono text-blue-500 font-bold uppercase animate-pulse">Streaming</span>
           <div className="w-1.5 h-1.5 rounded-full bg-blue-500 shadow-[0_0_8px_rgba(59,130,246,0.5)]" />
        </div>
      </div>

      <div className="flex-1 overflow-y-auto pr-2 space-y-4 custom-scrollbar relative z-10">
        <AnimatePresence initial={false}>
          {events.map((event) => (
            <motion.div
              key={event.id}
              initial={{ opacity: 0, x: 20, height: 0 }}
              animate={{ opacity: 1, x: 0, height: "auto" }}
              className="flex gap-4 relative group border-l border-neutral-800 pl-4 py-1"
            >
              <div className="absolute left-[-5px] top-2 w-2 h-2 rounded-full bg-neutral-800 border border-neutral-700 group-hover:bg-blue-500 transition-colors" />
              
              <div className="mt-0.5 w-6 h-6 rounded-lg bg-neutral-900 border border-neutral-800 flex items-center justify-center shrink-0 group-hover:border-blue-500/50 transition-colors">
                {getIcon(event.type)}
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex justify-between items-center">
                  <p className="text-[11px] font-bold text-neutral-300 truncate tracking-tight">{getLabel(event)}</p>
                  <p className="text-[9px] font-mono text-neutral-600 font-black ml-2 opacity-50">
                    {event.timestamp?.toDate().toLocaleTimeString([], { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                  </p>
                </div>
                <div className="flex items-center gap-2 mt-1">
                  <span className="text-[8px] font-black text-neutral-600 uppercase tracking-widest italic">
                    {event.type.replace('_', ' ')}
                  </span>
                  <span className="text-[8px] font-mono text-neutral-700 select-none">•</span>
                  <span className="text-[8px] font-mono text-neutral-700">HASH:{event.id.slice(-4).toUpperCase()}</span>
                </div>
              </div>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>

      {/* Vignette effect */}
      <div className="absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-[#0a0a0a] to-transparent pointer-events-none z-20" />
    </div>
  );
}
