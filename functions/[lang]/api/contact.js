import { parseBoundedFormData, validateConsultationPayload, validateDirectContactPayload, validateInquiryPayload } from "../../_lib/inquiry-contract.mjs";
import { resolveContactRecipient } from "../../_lib/contact-recipient.mjs";
import { INQUIRY_PATHS } from "../../_lib/inquiry-config.js";

const MAX_REQUEST_BYTES = 12 * 1024 * 1024;
const DEFAULT_FROM = "Senshac Web <noreply@senshac.com>";

async function verifyTurnstile(token, ip, env) {
  const secret = env.TURNSTILE_SECRET_KEY;
  if (!secret) return env.ALLOW_UNVERIFIED_TURNSTILE === "true";
  if (!token) return false;
  try {
    const body = new FormData();
    body.set("secret", secret);
    body.set("response", token);
    if (ip) body.set("remoteip", ip);
    const response = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", body });
    return response.ok && (await response.json()).success === true;
  } catch { return false; }
}

function encodeBase64(bytes) {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

function sendEmail(env, { reply_to, subject, text, attachments }) {
  const apiKey = env.RESEND_API_KEY;
  const to = resolveContactRecipient(env.CONTACT_EMAIL);
  if (!apiKey || !to) return Promise.resolve(null);
  return fetch("https://api.resend.com/emails", { method: "POST", headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" }, body: JSON.stringify({ from: env.CONTACT_FROM?.trim() || DEFAULT_FROM, to, reply_to, subject, text, ...(attachments?.length ? { attachments } : {}) }) });
}

function safeReturnUrl(request, lang, fallback = `/${lang}/contact`) {
  const origin = new URL(request.url).origin;
  const allowed = new Set([`/${lang}/contact`, `/${lang}/consultation`, `/${lang}/methods/consultation`]);
  try {
    const ref = new URL(request.headers.get("Referer"));
    return ref.origin === origin && allowed.has(ref.pathname) ? ref : new URL(fallback, origin);
  } catch { return new URL(fallback, origin); }
}

export async function onRequestPost({ request, params, env }) {
  const lang = ["es", "ca", "en"].includes(params.lang) ? params.lang : "es";
  let returnUrl = safeReturnUrl(request, lang);
  const redirect = (error, success = false, situation, service) => {
    returnUrl.searchParams.delete("contact_error");
    returnUrl.searchParams.delete("contact_success");
    returnUrl.searchParams.delete("path");
    returnUrl.searchParams.delete("package");
    if (error) returnUrl.searchParams.set("contact_error", error);
    if (success) returnUrl.searchParams.set("contact_success", "1");
    if (situation) returnUrl.searchParams.set("situation", situation);
    if (service) returnUrl.searchParams.set("service", service);
    return Response.redirect(returnUrl.toString(), 303);
  };
  if (Number(request.headers.get("content-length") || 0) > MAX_REQUEST_BYTES) return redirect("invalidFile");
  try {
    const parsed = await parseBoundedFormData(request, MAX_REQUEST_BYTES);
    if (!parsed.ok) return redirect(parsed.error === "body-too-large" ? "invalidFile" : "error");
    const form = parsed.formData;
    const token = String(form.get("cf-turnstile-response") || "").trim();
    const mode = String(form.get("mode") || "").trim();
    if (mode === "consultation") {
      returnUrl = safeReturnUrl(request, lang, `/${lang}/consultation`);
      const v = await validateConsultationPayload(form);
      if (!v.ok) return redirect(v.error === "invalid-file" ? "invalidFile" : v.error === "invalid-email" ? "invalidEmail" : "missingFields");
      if (!(await verifyTurnstile(token, request.headers.get("CF-Connecting-IP"), env))) return redirect("turnstileFailed");
      const response = await sendEmail(env, { reply_to: v.email, subject: `Consultoría Estratégica: ${v.name}`, text: ["New Strategic Consultation brief from senshac.com", `Name: ${v.name}`, `Company: ${v.company || "Not provided"}`, `Email: ${v.email}`, `Phone: ${v.phone || "Not provided"}`, `Business & main concerns: ${v.message}`, `Language: ${lang}`].join("\n"), attachments: v.files.map(f => ({ filename: f.name, content: encodeBase64(f.bytes) })) });
      if (!response) return new Response("Contact delivery unavailable", { status: 503 });
      return redirect(response.ok ? undefined : "error", response.ok);
    }
    if (mode === "direct") {
      const v = validateDirectContactPayload(form);
      if (!v.ok) return redirect(v.error === "invalid-email" ? "invalidEmail" : "missingFields");
      if (!(await verifyTurnstile(token, request.headers.get("CF-Connecting-IP"), env))) return redirect("turnstileFailed");
      const response = await sendEmail(env, { reply_to: v.email, subject: `New contact message: ${v.name}`, text: ["New direct contact message from senshac.com", `Name: ${v.name}`, `Company: ${v.company || "Not provided"}`, `Email: ${v.email}`, `Phone: ${v.phone || "Not provided"}`, `Message: ${v.message}`, `Language: ${lang}`].join("\n") });
      if (!response) return new Response("Contact delivery unavailable", { status: 503 });
      return redirect(response.ok ? undefined : "error", response.ok);
    }
    const name = String(form.get("name") || "").trim();
    const company = String(form.get("company") || "").trim();
    const email = String(form.get("email") || "").trim();
    const phone = String(form.get("phone") || "").trim();
    const situation = String(form.get("businessSituation") || "");
    const service = String(form.get("desiredService") || "");
    if (!name || name.length > 200 || !email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !company && form.get("company")?.length > 200 || phone.length > 80 || form.get("privacy") !== "accepted") return redirect("missingFields", false, situation, service);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return redirect("invalidEmail", false, situation, service);
    const config = INQUIRY_PATHS[lang];
    const v = await validateInquiryPayload(config, form);
    if (!v.ok) return redirect(v.error === "invalid-file" ? "invalidFile" : ["invalid-option", "unknown-path"].includes(v.error) ? "invalidSelection" : "missingFields", false, situation, service);
    if (!(await verifyTurnstile(token, request.headers.get("CF-Connecting-IP"), env))) return redirect("turnstileFailed", false, situation, service);
    const selected = config.paths.find(p => p.value === v.businessSituation);
    const fields = v.desiredService === "other-challenge" ? config.alternate : selected;
    const answers = fields.fields.map(f => { const val = v.values[f.name]; if (!val) return null; return `${f.label}: ${f.options?.find(o => o.value === val)?.label || val}`; }).filter(Boolean);
    const response = await sendEmail(env, { reply_to: email, subject: `New inquiry: ${selected.title}`, text: ["New inquiry from senshac.com", `Business situation: ${selected.title}`, `Desired service: ${v.serviceLabel}`, ...(v.serviceDescription ? [`Service context: ${v.serviceDescription}`] : []), `Name: ${name}`, `Company: ${company || "Not provided"}`, `Email: ${email}`, `Phone: ${phone || "Not provided"}`, ...answers, `Language: ${lang}`].join("\n"), attachments: v.files.map(f => ({ filename: f.name, content: encodeBase64(f.bytes) })) });
    if (!response) return new Response("Contact delivery unavailable", { status: 503 });
    return redirect(response.ok ? undefined : "error", response.ok, situation, service);
  } catch (error) {
    console.error("Contact submission processing failed", error instanceof Error ? error.name : "unknown");
    return redirect("error");
  }
}

export function onRequest({ request }) {
  return new Response("Method not allowed", { status: 405, headers: { Allow: "POST" } });
}
