import { useState, useEffect } from 'react';
import { auth } from './lib/firebase';
import { signInWithPopup, signInWithRedirect, GoogleAuthProvider, onAuthStateChanged, User } from 'firebase/auth';
import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import { db } from './lib/firebase';
import { LayoutDashboard, PlusCircle, Users, BarChart2, ShieldAlert, LogOut, LogIn, Loader2 } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';

// Components
import NeedIntakePanel from './components/NeedIntakePanel';
import LiveNeedsBoard from './components/LiveNeedsBoard';
import VolunteerGrid from './components/VolunteerGrid';
import ExplainabilityPanel from './components/ExplainabilityPanel';
import EscalationAlert from './components/EscalationAlert';
import EventTimeline from './components/EventTimeline';
import KPICards from './components/KPICards';
import NotificationSystem from './components/NotificationSystem';

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [seedMessage, setSeedMessage] = useState<string | null>(null);
  const [selectedNeed, setSelectedNeed] = useState<any>(null);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (u) => {
      setUser(u);
      setLoading(false);
    });
    return () => unsubscribe();
  }, []);

  const handleLogin = async () => {
    setAuthError(null);
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });

    try {
      await signInWithPopup(auth, provider);
    } catch (e) {
      const code = (e as { code?: string })?.code;

      if (code === 'auth/popup-blocked' || code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        await signInWithRedirect(auth, provider);
        return;
      }

      if (code === 'auth/unauthorized-domain') {
        setAuthError('This domain is not authorized in Firebase Auth. Add it in Firebase Console > Authentication > Settings > Authorized domains.');
        console.error(e);
        return;
      }

      if (code === 'auth/operation-not-allowed') {
        setAuthError('Google sign-in is disabled for this Firebase project. Enable Google provider in Firebase Console > Authentication > Sign-in method.');
        console.error(e);
        return;
      }

      setAuthError('Unable to sign in right now. Please try again.');
      console.error(e);
    }
  };

  const handleLogout = () => auth.signOut();

  const handleBootstrapData = async () => {
    setSeedMessage(null);
    try {
      const volunteers = [
        { name: 'Dr. Elena Vance', skill: 'medical', rating: 4.9, available: true, active_assignment_count: 0, max_active_assignments: 3, latitude: 12.9716, longitude: 77.5946 },
        { name: 'Unit 404 (Rescue)', skill: 'rescue', rating: 4.5, available: true, active_assignment_count: 0, max_active_assignments: 2, latitude: 12.9816, longitude: 77.6046 },
        { name: 'Sam Porter', skill: 'logistics', rating: 4.2, available: true, active_assignment_count: 0, max_active_assignments: 5, latitude: 12.9616, longitude: 77.5846 }
      ];

      const needs = [
        { description: 'House collapse in Jayanagar, multiple families trapped.', required_skill: 'rescue', urgency_level: 10, status: 'open', priority_score: 95, location_text: 'Jayanagar' },
        { description: 'Elderly person needing urgent cardiac medication transport.', required_skill: 'medical', urgency_level: 8, status: 'open', priority_score: 82, location_text: 'Koramangala' },
      ];

      await Promise.all(
        volunteers.map((volunteer) =>
          addDoc(collection(db, 'volunteers'), {
            ...volunteer,
            created_at: serverTimestamp(),
          })
        )
      );

      await Promise.all(
        needs.map((need) =>
          addDoc(collection(db, 'needs'), {
            ...need,
            raw_input: need.description,
            created_at: serverTimestamp(),
            createdAt: serverTimestamp(),
          })
        )
      );

      setSeedMessage('Demo volunteers and crisis reports added.');
    } catch (e) {
      const code = (e as { code?: string })?.code;
      if (code === 'permission-denied') {
        setSeedMessage('Could not write demo data: permission denied. Deploy Firestore rules and retry.');
      } else {
        setSeedMessage('Could not write demo data. Please retry.');
      }
      console.error(e);
    }
  };

  if (loading) {
    return (
      <div className="h-screen w-screen flex items-center justify-center bg-gray-50">
        <Loader2 className="animate-spin text-blue-600" size={48} />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="h-screen w-screen flex flex-col items-center justify-center bg-[#050505] p-6 text-neutral-200">
        <motion.div 
          initial={{ opacity: 0, scale: 0.9 }}
          animate={{ opacity: 1, scale: 1 }}
          className="text-center max-w-md w-full"
        >
          <div className="w-20 h-20 bg-blue-600 rounded-3xl mx-auto mb-8 flex items-center justify-center shadow-2xl shadow-blue-500/20">
            <ShieldAlert size={40} className="text-white" />
          </div>
          <h1 className="text-5xl font-black text-white mb-4 tracking-tighter italic">ARIA</h1>
          <p className="text-neutral-400 mb-8 text-lg font-medium leading-relaxed">
            Adaptive Resource Intelligence Agent.<br/> 
            Real-time crisis coordination platform powered by Google Gemini.
          </p>
          <div className="space-y-3">
            <button
              onClick={handleLogin}
              className="w-full py-4 bg-white text-black rounded-2xl font-bold flex items-center justify-center gap-3 hover:bg-neutral-200 transition-all shadow-lg hover:shadow-xl active:scale-95"
            >
              <LogIn size={20} />
              Sign in with Google
            </button>

            <button
              onClick={handleBootstrapData}
              className="w-full py-3 bg-neutral-900 border border-neutral-800 text-neutral-400 rounded-2xl font-bold text-xs uppercase tracking-widest hover:bg-neutral-800 transition-all"
            >
              Bootstrap Demo Data
            </button>
          </div>
          {authError && (
            <p className="mt-4 text-sm text-red-400 leading-relaxed">{authError}</p>
          )}
          {seedMessage && (
            <p className="mt-3 text-sm text-neutral-300 leading-relaxed">{seedMessage}</p>
          )}
          <p className="mt-12 text-[10px] text-neutral-600 uppercase font-black tracking-widest px-6 py-2 border border-neutral-800 rounded-full inline-block">
            Production Grade Emergency Stack
          </p>
        </motion.div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#050505] text-neutral-200 flex flex-col font-sans">
      {/* Real-time Notification System */}
      <NotificationSystem />

      {/* Global Alert Bar */}
      <EscalationAlert />

      {/* Header */}
      <header className="bg-neutral-900/50 border border-neutral-800 rounded-2xl mx-6 mt-6 px-6 py-3 flex items-center justify-between sticky top-6 z-40 backdrop-blur-md">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 bg-blue-600 rounded-lg flex items-center justify-center shadow-lg shadow-blue-500/20">
            <ShieldAlert size={18} className="text-white" />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-white flex items-center gap-2 italic">
              ARIA
              <span className="text-[10px] font-mono text-blue-500 opacity-80 font-medium tracking-widest uppercase ml-1">v1.5 FLASH</span>
            </h1>
          </div>
        </div>

        <div className="flex items-center gap-8">
          <div className="hidden md:flex flex-col items-end border-r border-neutral-800 pr-8">
            <span className="text-[10px] uppercase text-neutral-500 font-semibold tracking-wider">Node Status</span>
            <span className="text-xs text-green-400 font-mono flex items-center gap-2 uppercase">
              <span className="w-1.5 h-1.5 rounded-full bg-green-500 animate-pulse"></span> Gemini Active
            </span>
          </div>

          <div className="flex items-center gap-3">
            <div className="text-right hidden sm:block">
              <p className="text-xs font-bold text-white">{user.displayName}</p>
              <p className="text-[10px] text-neutral-500 font-semibold uppercase tracking-wider">Regional Lead</p>
            </div>
            <img src={user.photoURL || ""} alt={user.displayName || ""} className="w-10 h-10 rounded-full border border-neutral-800" />
            <button onClick={handleLogout} className="p-2 hover:bg-neutral-800 text-neutral-500 hover:text-white rounded-full transition-all">
              <LogOut size={18} />
            </button>
          </div>
        </div>
      </header>

      {/* Main Content: Bento Grid */}
      <main className="flex-1 p-6 space-y-4">
        
        {/* Top KPIs */}
        <KPICards />

        <div className="grid grid-cols-12 grid-rows-6 gap-4 min-h-[800px] h-screen max-h-[1000px]">
          
          {/* Intake Module (Top Left) */}
          <div className="col-span-12 lg:col-span-3 row-span-3">
            <NeedIntakePanel />
          </div>

          {/* Response Queue (Center Large) */}
          <div className="col-span-12 lg:col-span-6 row-span-6 overflow-hidden">
            <LiveNeedsBoard onSelectNeed={setSelectedNeed} />
          </div>

          {/* Volunteers (Right Column) */}
          <div className="col-span-12 lg:col-span-3 row-span-4 overflow-hidden">
            <VolunteerGrid />
          </div>

          {/* Event Timeline (Bottom Left) */}
          <div className="col-span-12 lg:col-span-3 row-span-3 overflow-hidden">
            <EventTimeline />
          </div>

          {/* Scoring Engine Callout? (Bottom Right) */}
          <div className="col-span-12 lg:col-span-3 row-span-2 bg-neutral-900/30 border border-neutral-800 rounded-3xl p-5 flex flex-col justify-center">
            <h2 className="text-[10px] font-bold uppercase tracking-widest text-neutral-500 mb-2">Internal Health</h2>
            <div className="space-y-3">
              <div className="flex justify-between items-center text-xs">
                <span className="text-neutral-400">Memory Load</span>
                <span className="text-blue-500 font-mono">12%</span>
              </div>
              <div className="w-full bg-neutral-800 h-1 rounded-full overflow-hidden">
                <div className="w-[12%] h-full bg-blue-500"></div>
              </div>
              <div className="flex justify-between items-center text-xs">
                <span className="text-neutral-400">Sync Latency</span>
                <span className="text-green-400 font-mono">42ms</span>
              </div>
              <div className="w-full bg-neutral-800 h-1 rounded-full overflow-hidden">
                <div className="w-[8%] h-full bg-green-500"></div>
              </div>
            </div>
          </div>

        </div>
      </main>

      {/* Slide-over Panels */}
      <AnimatePresence>
        {selectedNeed && (
          <ExplainabilityPanel 
            need={selectedNeed} 
            onClose={() => setSelectedNeed(null)} 
          />
        )}
      </AnimatePresence>

      <footer className="px-6 py-4 flex items-center justify-between text-[10px] text-neutral-600 font-bold uppercase tracking-[0.2em]">
        <div>© 2026 ARIA SYSTEMS • CRITICAL INFRASTRUCTURE</div>
        <div className="flex gap-6 italic opacity-50">
          <span>LATENCY: 42MS</span>
          <span>UPTIME: 99.99%</span>
        </div>
      </footer>
    </div>
  );
}
