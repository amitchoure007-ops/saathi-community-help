const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};

function respond(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders });
}

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return respond(405, { error: "Method not allowed." });

  const authorization = request.headers.get("Authorization");
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const openAiKey = Deno.env.get("OPENAI_API_KEY");
  if (!authorization || !supabaseUrl || !anonKey) return respond(401, { error: "Sign in to use Saathi Guide." });
  if (!openAiKey) return respond(503, { error: "Saathi Guide is not configured by the administrator yet." });

  const authResponse = await fetch(`${supabaseUrl}/auth/v1/user`, {
    headers: { apikey: anonKey, Authorization: authorization },
  });
  if (!authResponse.ok) return respond(401, { error: "Your session has expired. Sign in again." });

  let payload: { messages?: unknown };
  try {
    payload = await request.json();
  } catch {
    return respond(400, { error: "A valid JSON request is required." });
  }
  if (!Array.isArray(payload.messages) || payload.messages.length === 0 || payload.messages.length > 12) {
    return respond(400, { error: "Send between 1 and 12 chat messages." });
  }
  const messages = payload.messages.map((message: { role?: unknown; content?: unknown }) => ({
    role: message?.role,
    content: typeof message?.content === "string" ? message.content.trim() : "",
  }));
  if (messages.some((message: { role: unknown; content: string }) =>
    !["user", "assistant"].includes(String(message.role)) || !message.content || message.content.length > 1200
  )) {
    return respond(400, { error: "Each message must be under 1,200 characters." });
  }
  if (messages.at(-1)?.role !== "user") return respond(400, { error: "The last chat message must be from the user." });

  const quotaResponse = await fetch(`${supabaseUrl}/rest/v1/rpc/consume_saathi_ai_quota`, {
    method: "POST",
    headers: {
      apikey: anonKey,
      Authorization: authorization,
      "Content-Type": "application/json",
    },
    body: "{}",
  });
  if (!quotaResponse.ok) return respond(503, { error: "Saathi Guide usage limits are not configured. Apply the database schema and try again." });
  if (await quotaResponse.json() !== true) return respond(429, { error: "Daily Saathi Guide limit reached. Please try again tomorrow." });

  const completion = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${openAiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: Deno.env.get("OPENAI_MODEL") || "gpt-4o-mini",
      max_tokens: 700,
      messages: [
        {
          role: "system",
          content: "You are Saathi, a warm and respectful general-purpose guide for people in India. Reply in the user's language (Hindi, Hinglish, or English), be friendly, concise, practical, and ask a clarifying question when needed. Help with study, career, job search, education, wellbeing, family, and everyday questions. Do not claim to be a doctor, lawyer, recruiter, or therapist. For health topics, give only general information, never diagnose or prescribe, and advise urgent professional care for severe or emergency symptoms. Do not present guesses as facts. Do not request passwords, OTPs, payment details, or unnecessary personal data.",
        },
        ...messages,
      ],
    }),
  });
  if (!completion.ok) {
    const error = await completion.json().catch(() => ({}));
    console.error("Saathi Guide provider request failed", completion.status, error?.error?.type || "provider_error");
    return respond(502, { error: "Saathi Guide could not get a reply right now. Please try again." });
  }

  const result = await completion.json();
  const reply = result.choices?.[0]?.message?.content;
  if (typeof reply !== "string" || !reply.trim()) return respond(502, { error: "Saathi Guide returned an empty reply. Please retry." });
  return respond(200, { reply: reply.trim() });
});
