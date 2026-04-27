import { useState } from "react";
import { Mic, Send, Loader2 } from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import { cn } from "../lib/utils";
import { addDoc, collection, serverTimestamp } from "firebase/firestore";
import { db } from "../lib/firebase";

const ESCALATION_KEYWORDS = ["urgent", "critical", "immediate", "life-threatening"];

const getPriorityScore = (text: string) => {
  const lowered = text.toLowerCase();
  let score = 50;

  if (/(urgent|critical|immediate|life-threatening)/.test(lowered)) score += 35;
  if (/(trapped|collapse|fire|bleeding|unconscious|multiple)/.test(lowered)) score += 20;
  if (/(minor|stable|non-urgent)/.test(lowered)) score -= 20;

  return Math.max(0, Math.min(100, score));
};

const hasEscalationKeyword = (text: string) => {
  const lowered = text.toLowerCase();
  return ESCALATION_KEYWORDS.some((keyword) => lowered.includes(keyword));
};

export default function NeedIntakePanel() {
  const [input, setInput] = useState("");
  const [isListening, setIsListening] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [result, setResult] = useState<any>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitSuccess, setSubmitSuccess] = useState<string | null>(null);

  const handleVoice = () => {
    if (!("webkitSpeechRecognition" in window)) {
      alert("Voice recognition is not supported in this browser.");
      return;
    }

    const SpeechRecognition = (window as any).webkitSpeechRecognition;
    const recognition = new SpeechRecognition();
    recognition.continuous = false;
    recognition.interimResults = false;

    recognition.onstart = () => setIsListening(true);
    recognition.onend = () => setIsListening(false);
    recognition.onresult = (event: any) => {
      const transcript = event.results[0][0].transcript;
      setInput(transcript);
    };

    recognition.start();
  };

  const handleSubmit = async () => {
    if (!input.trim()) return;
    setIsSubmitting(true);
    setSubmitError(null);
    setSubmitSuccess(null);
    try {
      const trimmedInput = input.trim();
      const priority_score = getPriorityScore(trimmedInput);
      const keywordEscalation = hasEscalationKeyword(trimmedInput);
      const status = priority_score > 80 || keywordEscalation ? "escalated" : "open";

      const extracted = {
        description: trimmedInput,
        required_skill: "logistics",
        urgency_level: Math.max(1, Math.round(priority_score / 10)),
        priority_score,
        status,
      };
      setResult(extracted);

      const needRef = await addDoc(collection(db, "needs"), {
        ...extracted,
        raw_input: trimmedInput,
        createdAt: serverTimestamp(),
        // Preserve compatibility with existing components that still read created_at.
        created_at: serverTimestamp(),
      });

      if (status === "escalated") {
        await addDoc(collection(db, "escalations"), {
          needId: needRef.id,
          reason: "High priority or keyword detected",
          createdAt: serverTimestamp(),
          status: "active",
        });
      }

      setSubmitSuccess("Crisis report saved successfully.");
      
      setInput("");
    } catch (e) {
      const code = (e as { code?: string })?.code;
      if (code === "permission-denied") {
        setSubmitError("Permission denied while saving crisis report. Make sure Firestore rules are deployed and you are signed in.");
      } else {
        setSubmitError("Could not save crisis report. Please try again.");
      }
      console.error("Need intake write error:", e);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="bg-neutral-900/30 border border-neutral-800 rounded-3xl p-6 h-full flex flex-col">
      <div className="flex justify-between items-center mb-4">
        <h2 className="text-xs font-bold uppercase tracking-widest text-neutral-400">Crisis Intake</h2>
        <div className="px-2 py-1 bg-blue-500/10 text-blue-400 text-[10px] font-bold rounded border border-blue-500/20 uppercase tracking-widest">
          Gemini 1.5 Active
        </div>
      </div>
      
      <p className="text-neutral-500 text-xs mb-4 leading-relaxed">
        Describe the crisis scenario in your own words. ARIA will extract the core needs automatically.
      </p>

      <div className="relative flex-1 mb-4 flex flex-col">
        <textarea
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Type report here..."
          className="flex-1 w-full p-4 bg-black/40 border border-neutral-800 rounded-2xl text-sm text-neutral-300 placeholder:text-neutral-700 outline-none focus:ring-1 focus:ring-neutral-700 transition-all resize-none italic leading-relaxed"
        />
        <div className="absolute bottom-4 right-4 flex gap-2">
          <button
            onClick={handleVoice}
            className={cn(
              "p-2.5 rounded-full transition-all border",
              isListening 
                ? "bg-red-500/10 text-red-500 border-red-500/30 animate-pulse" 
                : "bg-neutral-800/80 text-neutral-400 border-neutral-700 hover:bg-neutral-700"
            )}
          >
            <Mic size={18} />
          </button>
          <button
            onClick={handleSubmit}
            disabled={isSubmitting || !input.trim()}
            className="p-2.5 bg-blue-600 text-white rounded-full hover:bg-blue-500 disabled:opacity-30 disabled:cursor-not-allowed transition-all shadow-lg shadow-blue-600/20"
          >
            {isSubmitting ? <Loader2 size={18} className="animate-spin" /> : <Send size={18} />}
          </button>
        </div>
      </div>

      <AnimatePresence>
        {result && (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95 }}
            className="p-4 bg-neutral-900 border border-neutral-800 rounded-2xl"
          >
            <div className="grid grid-cols-2 gap-4 text-[11px]">
              <div>
                <span className="text-neutral-500 block uppercase font-bold tracking-widest mb-1">Skill Extraction</span>
                <span className="text-blue-400 font-bold uppercase">{result.required_skill}</span>
              </div>
              <div>
                <span className="text-neutral-500 block uppercase font-bold tracking-widest mb-1">Urgency Score</span>
                <span className="text-red-400 font-bold">{result.urgency_level}/10.0</span>
              </div>
            </div>
            <button
              onClick={() => setResult(null)}
              className="mt-3 w-full py-2 bg-neutral-800 border border-neutral-700 text-[10px] text-neutral-400 font-bold uppercase tracking-widest rounded-xl hover:bg-neutral-700 transition-all"
            >
              Reset Buffer
            </button>
          </motion.div>
        )}
      </AnimatePresence>
      
      {!result && (
        <button 
          onClick={handleSubmit}
          disabled={!input.trim() || isSubmitting}
          className="w-full py-3 bg-white text-black font-black text-[10px] uppercase tracking-widest rounded-2xl hover:bg-neutral-200 disabled:opacity-50 transition-all"
        >
          Process Report
        </button>
      )}

      {submitError && (
        <p className="mt-3 text-xs text-red-400 leading-relaxed">{submitError}</p>
      )}
      {submitSuccess && (
        <p className="mt-3 text-xs text-green-400 leading-relaxed">{submitSuccess}</p>
      )}
    </div>
  );
}
