import { GoogleGenAI } from "@google/genai";

let aiInstance: GoogleGenAI | null = null;

function getAI() {
  if (!aiInstance) {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      throw new Error("GEMINI_API_KEY is not set. Please ensure it is present in the environment.");
    }
    aiInstance = new GoogleGenAI({ apiKey });
  }
  return aiInstance;
}

export async function extractNeedFromText(rawInput: string) {
  const ai = getAI();
  const response = await ai.models.generateContent({
    model: "gemini-3-flash-preview",
    contents: `
      You are an emergency response AI. A field worker has submitted the following crisis report:

      "${rawInput}"

      Extract structured information and respond ONLY with valid JSON. No explanation. No markdown.

      {
        "description": "clean 1-2 sentence description of the need",
        "required_skill": "one of: medical, rescue, logistics, counseling",
        "urgency_level": <integer 1-10, 10 being life-threatening>,
        "location_text": "location name if mentioned, else null",
        "estimated_deadline_minutes": <integer, how many minutes before this becomes critical>,
        "key_factors": ["factor1", "factor2", "factor3"]
      }
    `,
    config: {
      responseMimeType: "application/json"
    }
  });

  return JSON.parse(response.text?.trim() || "{}");
}

export async function getVolunteerExplanation(need: any, volunteer: any, scoreResult: any) {
  const ai = getAI();
  const response = await ai.models.generateContent({
    model: "gemini-3-flash-preview",
    contents: `
      You are an AI coordinator explaining a volunteer dispatch decision.

      NEED: ${need.description}
      URGENCY: ${need.urgency_level}/10
      REQUIRED SKILL: ${need.required_skill}

      SELECTED VOLUNTEER: ${volunteer.name}
      SCORE BREAKDOWN:
      - Skill match: ${scoreResult.breakdown.skill}
      - Rating score: ${scoreResult.breakdown.rating}
      - Distance score: ${scoreResult.breakdown.distance}
      - Urgency bonus: ${scoreResult.breakdown.urgency}
      - Deadline pressure: ${scoreResult.breakdown.deadline}
      - Load penalty: -${scoreResult.breakdown.loadPenalty}
      - TOTAL: ${scoreResult.totalScore}

      Write a 2-sentence human-readable explanation of why this volunteer was chosen.
      Be specific. Use the score data. Sound confident and professional.
      Respond with plain text only. No JSON. No markdown.
    `
  });

  return response.text?.trim() || "No explanation provided.";
}

export async function predictEscalation(need: any, minutesOpen: number, volunteerCount: number) {
  const ai = getAI();
  const response = await ai.models.generateContent({
    model: "gemini-3-flash-preview",
    contents: `
      You are an AI crisis predictor. Analyze this open need:

      DESCRIPTION: ${need.description}
      URGENCY: ${need.urgency_level}/10
      TIME OPEN: ${minutesOpen} minutes
      DEADLINE: ${need.deadline}
      VOLUNTEERS AVAILABLE WITH SKILL: ${volunteerCount}

      Should this need be escalated now? Respond ONLY with JSON:
      {
        "should_escalate": true,
        "confidence": 0.9,
        "reason": "one sentence reason",
        "predicted_critical_in_minutes": 5
      }
    `,
    config: {
      responseMimeType: "application/json"
    }
  });

  return JSON.parse(response.text?.trim() || "{}");
}

export async function predictEscalationRisk(text: string): Promise<{ risk: "low" | "medium" | "high" }> {
  const ai = getAI();
  const response = await ai.models.generateContent({
    model: "gemini-3-flash-preview",
    contents: `
      You are a crisis triage classifier.

      Analyze this report text and classify escalation risk.

      REPORT:
      "${text}"

      Return ONLY valid JSON in this shape:
      {
        "risk": "low" | "medium" | "high"
      }
    `,
    config: {
      responseMimeType: "application/json"
    }
  });

  const parsed = JSON.parse(response.text?.trim() || "{}");
  const risk = parsed?.risk;
  if (risk === "low" || risk === "medium" || risk === "high") {
    return { risk };
  }
  return { risk: "low" };
}
