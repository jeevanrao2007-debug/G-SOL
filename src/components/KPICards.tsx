import { useState, useEffect } from "react";
import { doc, onSnapshot, collection, query, where, getCountFromServer } from "firebase/firestore";
import { db } from "../lib/firebase";
import { Activity, Shield, Users, Clock } from "lucide-react";
import { motion } from "motion/react";

export default function KPICards() {
  const [stats, setStats] = useState({
    total: 0,
    open: 0,
    assigned: 0,
    escalated: 0
  });

  useEffect(() => {
    // Basic stats via onSnapshot for demo simplicity instead of system_metrics doc
    const q = collection(db, "needs");
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const docs = snapshot.docs.map(d => d.data());
      setStats({
        total: docs.length,
        open: docs.filter(d => d.status === "open").length,
        assigned: docs.filter(d => d.status === "assigned").length,
        escalated: docs.filter(d => d.status === "escalated").length
      });
    });
    return () => unsubscribe();
  }, []);

  const cards = [
    { label: "Total Reports", value: stats.total, color: "text-blue-600", bg: "bg-blue-50", icon: Activity },
    { label: "Awaiting Dispatch", value: stats.open, color: "text-orange-600", bg: "bg-orange-50", icon: Clock },
    { label: "Active Missions", value: stats.assigned, color: "text-green-600", bg: "bg-green-50", icon: Shield },
    { label: "Escalated Needs", value: stats.escalated, color: "text-red-600", bg: "bg-red-50", icon: Users },
  ];

  return (
    <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
      {cards.map((card, idx) => (
        <motion.div
          key={card.label}
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: idx * 0.1 }}
          className="bg-neutral-900/30 border border-neutral-800 rounded-3xl p-5 flex flex-col justify-between"
        >
          <div className="flex justify-between items-center mb-3">
            <span className="text-[10px] font-bold text-neutral-500 uppercase tracking-widest leading-none">{card.label}</span>
            <card.icon size={14} className={card.color} strokeWidth={3} />
          </div>
          <div className="flex items-baseline gap-2">
            <p className={`text-3xl font-black italic tracking-tighter ${card.color}`}>{card.value}</p>
            <span className="text-[10px] text-neutral-600 font-bold uppercase tracking-widest">Global Units</span>
          </div>
        </motion.div>
      ))}
    </div>
  );
}
