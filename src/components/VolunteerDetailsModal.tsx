import { X, Star, Activity, Shield, MapPin, Zap, History, Clock } from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import { doc, updateDoc, collection, query, where, orderBy, limit, getDocs } from "firebase/firestore";
import { db } from "../lib/firebase";
import { useState, useEffect } from "react";

interface Volunteer {
  id: string;
  name: string;
  skill: string;
  rating: number;
  available: boolean;
  active_assignment_count: number;
  max_active_assignments: number;
  latitude?: number;
  longitude?: number;
}

interface Assignment {
  id: string;
  need_id: string;
  status: string;
  created_at: any;
}

interface VolunteerDetailsModalProps {
  volunteer: Volunteer | null;
  onClose: () => void;
}

export default function VolunteerDetailsModal({ volunteer, onClose }: VolunteerDetailsModalProps) {
  const [isUpdating, setIsUpdating] = useState(false);
  const [history, setHistory] = useState<Assignment[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);

  useEffect(() => {
    async function fetchHistory() {
      if (!volunteer) return;
      setLoadingHistory(true);
      try {
        const q = query(
          collection(db, "assignments"),
          where("volunteer_id", "==", volunteer.id),
          orderBy("created_at", "desc"),
          limit(3)
        );
        const snapshot = await getDocs(q);
        setHistory(snapshot.docs.map(d => ({ id: d.id, ...d.data() } as Assignment)));
      } catch (e) {
        console.error("History fetch error:", e);
      } finally {
        setLoadingHistory(false);
      }
    }
    fetchHistory();
  }, [volunteer?.id]);

  if (!volunteer) return null;

  const toggleAvailability = async () => {
    setIsUpdating(true);
    try {
      await updateDoc(doc(db, "volunteers", volunteer.id), {
        available: !volunteer.available
      });
    } catch (error) {
      console.error("Error updating availability:", error);
    } finally {
      setIsUpdating(false);
    }
  };

  const updateMaxAssignments = async (delta: number) => {
    const newVal = Math.max(1, (volunteer.max_active_assignments || 1) + delta);
    setIsUpdating(true);
    try {
      await updateDoc(doc(db, "volunteers", volunteer.id), {
        max_active_assignments: newVal
      });
    } catch (error) {
      console.error("Error updating max assignments:", error);
    } finally {
      setIsUpdating(false);
    }
  };

  const loadPercentage = (volunteer.active_assignment_count / (volunteer.max_active_assignments || 1)) * 100;

  return (
    <AnimatePresence>
      {volunteer && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="absolute inset-0 bg-black/60 backdrop-blur-md"
          />
          <motion.div
            initial={{ scale: 0.9, opacity: 0, y: 20 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            exit={{ scale: 0.9, opacity: 0, y: 20 }}
            className="bg-[#0a0a0a] border border-neutral-800 rounded-[2.5rem] w-full max-w-lg overflow-hidden shadow-2xl relative z-10"
          >
            {/* Header / Avatar Section */}
            <div className="relative h-48 bg-gradient-to-br from-blue-600/20 to-purple-600/20 flex items-center justify-center border-b border-neutral-800/50">
              <button 
                onClick={onClose}
                className="absolute top-6 right-6 p-2 bg-black/50 hover:bg-black/70 rounded-full text-white/50 hover:text-white transition-all z-20"
              >
                <X size={20} />
              </button>
              
              <div className="relative group">
                <div className="w-24 h-24 bg-neutral-900 rounded-[2rem] border border-neutral-800 flex items-center justify-center text-blue-400 shadow-2xl group-hover:scale-105 transition-transform duration-500">
                  <Shield size={48} strokeWidth={1.5} />
                </div>
                {volunteer.available && (
                  <div className="absolute -top-1 -right-1 w-6 h-6 bg-green-500 border-4 border-[#0a0a0a] rounded-full animate-pulse" />
                )}
              </div>
            </div>

            {/* Content */}
            <div className="p-8">
              <div className="flex justify-between items-start mb-6">
                <div>
                  <h2 className="text-3xl font-black text-white tracking-tighter mb-1 uppercase italic">
                    {volunteer.name}
                  </h2>
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] bg-blue-600 text-white px-2 py-0.5 rounded font-black uppercase tracking-widest italic">
                      {volunteer.skill}
                    </span>
                    <div className="flex items-center gap-1 text-yellow-500">
                      <Star size={12} fill="currentColor" />
                      <span className="text-xs font-mono font-bold tracking-tighter">{volunteer.rating}</span>
                    </div>
                  </div>
                </div>
                <div className="text-right">
                  <span className={`text-[10px] font-black px-3 py-1 rounded-full uppercase tracking-widest ${volunteer.available ? 'bg-green-500/10 text-green-500 border border-green-500/20' : 'bg-red-500/10 text-red-500 border border-red-500/20'}`}>
                    {volunteer.available ? 'Ready for Deployment' : 'Offline'}
                  </span>
                </div>
              </div>

              {/* Stats Grid */}
              <div className="grid grid-cols-2 gap-4 mb-8">
                <div className="bg-neutral-900/50 border border-neutral-800 p-4 rounded-3xl">
                  <div className="flex items-center gap-2 text-neutral-500 mb-2">
                    <Activity size={14} />
                    <span className="text-[10px] font-black uppercase tracking-widest">Active Load</span>
                  </div>
                  <div className="flex items-end gap-2">
                    <span className="text-2xl font-black text-white">{volunteer.active_assignment_count}</span>
                    <span className="text-neutral-600 text-xs font-mono mb-1">/ {volunteer.max_active_assignments}</span>
                  </div>
                  <div className="mt-3 h-1.5 bg-neutral-800 rounded-full overflow-hidden">
                    <motion.div 
                      initial={{ width: 0 }}
                      animate={{ width: `${loadPercentage}%` }}
                      className={`h-full ${loadPercentage >= 100 ? 'bg-red-500' : 'bg-blue-500'}`}
                    />
                  </div>
                </div>

                <div className="bg-neutral-900/50 border border-neutral-800 p-4 rounded-3xl">
                  <div className="flex items-center gap-2 text-neutral-500 mb-2">
                    <MapPin size={14} />
                    <span className="text-[10px] font-black uppercase tracking-widest">Base Coordinates</span>
                  </div>
                  <div className="flex flex-col">
                    <span className="text-xs font-mono font-bold text-neutral-300">LAT: {volunteer.latitude?.toFixed(4)}</span>
                    <span className="text-xs font-mono font-bold text-neutral-300">LNG: {volunteer.longitude?.toFixed(4)}</span>
                  </div>
                </div>
              </div>

              {/* Controls */}
              <div className="space-y-4">
                <div className="flex gap-4">
                  <button
                    disabled={isUpdating}
                    onClick={toggleAvailability}
                    className={`flex-1 py-4 rounded-2xl font-black uppercase tracking-[0.2em] text-[10px] transition-all flex items-center justify-center gap-2 ${
                      volunteer.available 
                      ? 'bg-red-500/10 text-red-500 border border-red-500/20 hover:bg-red-500 hover:text-white' 
                      : 'bg-green-500/10 text-green-500 border border-green-500/20 hover:bg-green-500 hover:text-white'
                    }`}
                  >
                    <Zap size={14} />
                    {volunteer.available ? 'Set Offline' : 'Set Online'}
                  </button>
                </div>

                <div className="flex items-center justify-between bg-neutral-900/50 border border-neutral-800 p-4 rounded-3xl">
                  <span className="text-[10px] font-black text-neutral-400 uppercase tracking-widest ml-2">Capacity Limit</span>
                  <div className="flex items-center gap-4">
                    <button 
                      onClick={() => updateMaxAssignments(-1)}
                      className="w-10 h-10 rounded-xl bg-neutral-800 border border-neutral-700 flex items-center justify-center text-white hover:bg-neutral-700 transition-all font-black"
                    >
                      -
                    </button>
                    <span className="text-xl font-black text-white w-4 text-center">{volunteer.max_active_assignments}</span>
                    <button 
                      onClick={() => updateMaxAssignments(1)}
                      className="w-10 h-10 rounded-xl bg-neutral-800 border border-neutral-700 flex items-center justify-center text-white hover:bg-neutral-700 transition-all font-black"
                    >
                      +
                    </button>
                  </div>
                </div>
              </div>

              {/* Response History */}
              <div className="mt-8 mb-4">
                <h3 className="text-[10px] font-black uppercase tracking-widest text-neutral-500 mb-4 flex items-center gap-2">
                  <History size={14} />
                  Response History
                </h3>
                <div className="space-y-2">
                  {loadingHistory ? (
                    <div className="h-20 bg-neutral-900/30 rounded-2xl animate-pulse" />
                  ) : history.length > 0 ? (
                    history.map(item => (
                      <div key={item.id} className="bg-neutral-900/50 border border-neutral-800 p-3 rounded-xl flex justify-between items-center">
                        <div className="flex items-center gap-3">
                          <div className={`w-2 h-2 rounded-full ${item.status === 'completed' ? 'bg-green-500' : 'bg-blue-500 animate-pulse'}`} />
                          <span className="text-[10px] font-mono font-bold text-neutral-300">#{item.id.slice(-6).toUpperCase()}</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <Clock size={10} className="text-neutral-600" />
                          <span className="text-[9px] text-neutral-500 font-bold uppercase tracking-wider">
                            {item.created_at?.toDate().toLocaleDateString()}
                          </span>
                        </div>
                      </div>
                    ))
                  ) : (
                    <div className="p-4 bg-neutral-900/30 border border-dashed border-neutral-800 rounded-2xl text-center">
                      <p className="text-[10px] text-neutral-600 font-bold uppercase tracking-widest italic">No prior incidents recorded</p>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Bottom Accent */}
            <div className="h-1 bg-gradient-to-r from-blue-600 via-purple-600 to-pink-600" />
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
