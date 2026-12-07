import { AGENT_INQUIRY_LANGS, AGENT_INQUIRY_LIMITS, AGENT_INQUIRY_MODES, buildCalcomPrefillUrl, DEFAULT_BOOKING_URL, resolveAllConsultationBookingUrls, resolveConsultationBookingUrl, validateAgentInquiryJson } from "../_lib/agent-inquiry.mjs";
import { resolveContactRecipient } from "../_lib/contact-recipient.mjs";
import { SITE_CONTACT } from "../_lib/inquiry-config.js";

const MAX_BODY_BYTES = 16384;
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET, POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type" };
function json(body, status = 200, extra = {}) { return new Response(JSON.stringify(body, null, 2), { status, headers: { "Content-Type": "application/json; charset=utf-8", ...CORS, ...extra } }); }
async function readBounded(request) {
  const len = Number(request.headers.get("content-length") || 0);
  if (len > MAX_BODY_BYTES) return null;
  const reader = request.body?.getReader();
  if (!reader) return await request.text();
  const chunks = []; let size = 0;
  while (true) { const { done, value } = await reader.read(); if (done) break; size += value.byteLength; if (size > MAX_BODY_BYTES) { await reader.cancel(); return null; } chunks.push(value); }
  const bytes = new Uint8Array(size); let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  return new TextDecoder().decode(bytes);
}

export async function onRequestGet() {
  return json({ endpoint: "https://senshac.com/api/inquiry", method: "POST", contentType: "application/json", maxBodyBytes: MAX_BODY_BYTES, booking: { url: resolveAllConsultationBookingUrls(SITE_CONTACT).es, bookingUrls: resolveAllConsultationBookingUrls(SITE_CONTACT), prefillParams: ["name", "email", "notes"] }, schema: { type: "object", required: ["name", "email", "message"], properties: { mode: { type: "string", enum: AGENT_INQUIRY_MODES, default: "direct" }, name: { type: "string", minLength: 1, maxLength: AGENT_INQUIRY_LIMITS.name }, email: { type: "string", format: "email", maxLength: AGENT_INQUIRY_LIMITS.email }, message: { type: "string", minLength: 1, maxLength: AGENT_INQUIRY_LIMITS.message }, phone: { type: "string", maxLength: AGENT_INQUIRY_LIMITS.phone }, company: { type: "string", maxLength: AGENT_INQUIRY_LIMITS.company }, lang: { type: "string", enum: AGENT_INQUIRY_LANGS, default: "es" }, situation: { type: "string", maxLength: AGENT_INQUIRY_LIMITS.situation }, service: { type: "string", maxLength: AGENT_INQUIRY_LIMITS.service }, agentName: { type: "string", maxLength: AGENT_INQUIRY_LIMITS.agentName }, website_hp: { type: "string", const: "" } } }, examples: { direct: { mode: "direct", name: "Laura Martín", email: "laura@example.com", company: "Café Brava", lang: "es", message: "We are planning a new hospitality space." }, guided: { mode: "guided", name: "Marc Soler", email: "marc@example.com", lang: "ca", situation: "existing-space", service: "decorative-restyling", message: "We want to update our shop." }, consultation: { mode: "consultation", name: "Elena Ruiz", email: "elena@example.com", lang: "en", service: "strategic-consultation", message: "Interested in a strategic consultation." } } }, 200, { "Cache-Control": "public, max-age=3600" });
}

export async function onRequestPost({ request, env }) {
  if (!(request.headers.get("content-type") || "").toLowerCase().includes("application/json")) return json({ ok: false, error: "unsupported-media-type" }, 415);
  const text = await readBounded(request);
  if (text === null) return json({ ok: false, error: "payload-too-large" }, 413);
  let payload;
  try { payload = JSON.parse(text); } catch { return json({ ok: false, error: "invalid-json" }, 400); }
  const result = validateAgentInquiryJson(payload);
  if (!result.ok) return json({ ok: false, error: result.error, ...(result.field ? { field: result.field } : {}) }, 400);
  const { data } = result;
  const apiKey = env.RESEND_API_KEY;
  const to = resolveContactRecipient(env.CONTACT_EMAIL);
  if (!apiKey || !to) return json({ ok: false, error: "delivery-unavailable", missing: [...(!apiKey ? ["RESEND_API_KEY"] : []), ...(!to ? ["CONTACT_EMAIL"] : [])] }, 503);
  const lines = ["New agent JSON inquiry from senshac.com (/api/inquiry)", `Mode: ${data.mode}`, `Name: ${data.name}`, `Email: ${data.email}`, `Company: ${data.company || "Not provided"}`, `Phone: ${data.phone || "Not provided"}`, `Language: ${data.lang}`, ...(data.situation ? [`Business situation: ${data.situation}`] : []), ...(data.service ? [`Desired service: ${data.service}`] : []), ...(data.agentName ? [`Agent: ${data.agentName}`] : []), "", "Message:", data.message];
  let id = null;
  try {
    const response = await fetch("https://api.resend.com/emails", { method: "POST", headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" }, body: JSON.stringify({ from: env.CONTACT_FROM?.trim() || "Senshac Web <noreply@senshac.com>", to, reply_to: data.email, subject: `[Agent Inquiry] (${data.mode}) ${data.name}`, text: lines.join("\n") }) });
    if (!response.ok) return json({ ok: false, error: "delivery-failed" }, 502);
    id = (await response.json().catch(() => null))?.id || null;
  } catch { return json({ ok: false, error: "delivery-failed" }, 502); }
  const configured = resolveConsultationBookingUrl(SITE_CONTACT, data.lang);
  const bookingUrl = configured ? buildCalcomPrefillUrl(configured, { name: data.name, email: data.email, notes: data.message.slice(0, 500) }) || null : null;
  return json({ ok: true, id, mode: data.mode, bookingUrl });
}

export function onRequestOptions() { return new Response(null, { status: 204, headers: CORS }); }
export function onRequest({ request }) { return json({ ok: false, error: "method-not-allowed" }, 405, { Allow: "GET, POST, OPTIONS" }); }
