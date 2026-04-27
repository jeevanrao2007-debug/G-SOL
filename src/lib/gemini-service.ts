type GeminiAction = "extractNeedFromText" | "getVolunteerExplanation" | "predictEscalation";

async function callGemini(action: GeminiAction, payload: Record<string, unknown>) {
  const response = await fetch("/api/gemini", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action, payload }),
  });

  const responseText = await response.text();
  let data: any = null;

  try {
    data = responseText ? JSON.parse(responseText) : null;
  } catch {
    data = null;
  }

  if (!response.ok) {
    throw new Error(data?.error || `Gemini request failed (${response.status})`);
  }

  if (!data) {
    throw new Error("Gemini endpoint returned a non-JSON response");
  }

  return data;
}

export async function extractNeedFromText(rawInput: string) {
  return callGemini("extractNeedFromText", { rawInput });
}

export async function getVolunteerExplanation(need: any, volunteer: any, scoreResult: any) {
  return callGemini("getVolunteerExplanation", { need, volunteer, scoreResult });
}

export async function predictEscalation(need: any, minutesOpen: number, volunteerCount: number) {
  return callGemini("predictEscalation", { need, minutesOpen, volunteerCount });
}
