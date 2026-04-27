import { useState, useEffect } from "react";
import { addDoc, collection, onSnapshot, query, serverTimestamp } from "firebase/firestore";
import { db } from "../lib/firebase";
import { User, Star, Activity } from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import VolunteerDetailsModal from "./VolunteerDetailsModal";

export default function VolunteerGrid() {
  const [volunteers, setVolunteers] = useState<any[]>([]);
  const [selectedVolunteer, setSelectedVolunteer] = useState<any | null>(null);
  const [name, setName] = useState("");
  const [skill, setSkill] = useState("logistics");
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveSuccess, setSaveSuccess] = useState<string | null>(null);

  useEffect(() => {
    const q = query(collection(db, "volunteers"));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      setVolunteers(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })));
    }, (error) => {
      console.error("Volunteer Grid Error:", error);
    });
    return () => unsubscribe();
  }, []);

  // Update selected volunteer if the data changes in firestore while modal is open
  useEffect(() => {
    if (selectedVolunteer) {
      const updated = volunteers.find(v => v.id === selectedVolunteer.id);
      if (updated) setSelectedVolunteer(updated);
    }
  }, [volunteers]);

  const handleAddVolunteer = async () => {
    const trimmedName = name.trim();
    if (!trimmedName) return;

    setIsSaving(true);
    setSaveError(null);
    setSaveSuccess(null);

    try {
      await addDoc(collection(db, "volunteers"), {
        name: trimmedName,
        skill,
        available: true,
        rating: 5,
        active_assignment_count: 0,
        max_active_assignments: 3,
        created_at: serverTimestamp(),
      });

      setName("");
      setSkill("logistics");
      setSaveSuccess("Volunteer added.");
    } catch (e) {
      const code = (e as { code?: string })?.code;
      if (code === "permission-denied") {
        setSaveError("Permission denied while adding volunteer. Deploy Firestore rules and ensure you are signed in.");
      } else {
        setSaveError("Could not add volunteer. Please try again.");
      }
      console.error("Volunteer create error:", e);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <>
      <div className="bg-neutral-900/30 border border-neutral-800 rounded-3xl p-6 flex flex-col h-full">
        <div className="flex justify-between items-center mb-6">
          <h2 className="text-xs font-bold uppercase tracking-widest text-neutral-400">Available Units</h2>
          <div className="flex gap-2">
            <div className="w-1.5 h-1.5 rounded-full bg-green-500 animate-pulse self-center" />
            <span className="text-[10px] font-mono text-green-500 font-bold uppercase tracking-widest">
              {volunteers.length} Active
            </span>
          </div>
        </div>

        <div className="mb-4 grid grid-cols-1 sm:grid-cols-7 gap-2">
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Volunteer name"
            className="sm:col-span-3 px-3 py-2 rounded-xl bg-black/40 border border-neutral-800 text-sm text-neutral-300 placeholder:text-neutral-600 outline-none focus:ring-1 focus:ring-neutral-700"
          />
          <select
            value={skill}
            onChange={(e) => setSkill(e.target.value)}
            className="sm:col-span-2 px-3 py-2 rounded-xl bg-black/40 border border-neutral-800 text-sm text-neutral-300 outline-none focus:ring-1 focus:ring-neutral-700"
          >
            <option value="medical">medical</option>
            <option value="rescue">rescue</option>
            <option value="logistics">logistics</option>
            <option value="counseling">counseling</option>
          </select>
          <button
            onClick={handleAddVolunteer}
            disabled={!name.trim() || isSaving}
            className="sm:col-span-2 px-3 py-2 rounded-xl bg-blue-600 text-white text-xs font-black uppercase tracking-widest hover:bg-blue-500 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {isSaving ? "Saving..." : "Add Volunteer"}
          </button>
        </div>

        {saveError && <p className="text-xs text-red-400 mb-3">{saveError}</p>}
        {saveSuccess && <p className="text-xs text-green-400 mb-3">{saveSuccess}</p>}

        <div className="flex-1 overflow-y-auto space-y-2 pr-1 custom-scrollbar">
          <AnimatePresence>
            {volunteers.map((v) => (
              <motion.div
                key={v.id}
                layout
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                onClick={() => setSelectedVolunteer(v)}
                className="bg-neutral-900/50 border border-neutral-800/60 rounded-2xl p-3 flex items-center gap-4 hover:border-blue-500/50 hover:bg-neutral-800 transition-all group cursor-pointer"
              >
                <div className="relative">
                  <div className="w-10 h-10 bg-neutral-800 rounded-xl flex items-center justify-center text-neutral-500 group-hover:text-blue-400 transition-colors">
                    <User size={20} />
                  </div>
                  {v.available && (
                    <div className="absolute -top-1 -right-1 w-3 h-3 bg-green-500 border-2 border-neutral-900 rounded-full" />
                  )}
                </div>

                <div className="flex-1 min-w-0">
                  <div className="flex justify-between items-start mb-1">
                    <h3 className="text-sm font-bold text-white truncate">{v.name}</h3>
                    <div className="flex items-center gap-1 opacity-60">
                      <Star size={10} className="text-yellow-500 fill-yellow-500" />
                      <span className="text-[10px] font-mono font-bold text-neutral-500">{v.rating || "5.0"}</span>
                    </div>
                  </div>
                  
                  <div className="flex items-center gap-2">
                    <div className="flex-1 bg-neutral-800 h-1 rounded-full overflow-hidden">
                      <motion.div 
                        initial={{ width: 0 }}
                        animate={{ width: `${(v.active_assignment_count / (v.max_active_assignments || 1)) * 100}%` }}
                        className="h-full bg-blue-500"
                      />
                    </div>
                    <span className="text-[9px] font-mono text-neutral-600 uppercase font-black">
                      {v.active_assignment_count}/{v.max_active_assignments} Load
                    </span>
                  </div>
                </div>
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
      </div>

      <VolunteerDetailsModal 
        volunteer={selectedVolunteer} 
        onClose={() => setSelectedVolunteer(null)} 
      />
    </>
  );
}
