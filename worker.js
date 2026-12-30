// worker.js — Backend Mimi Studio (Cloudflare Worker — Turbo v6.2.20)
// Target: panel-draf-mancingdolar | Blog ID: 5311722365786938603
// Slogan: BERKARYA DENGAN MAKNA, MEMBERI MANFAAT
// Bindings:
// - KV: MIMI_KV (fallback: OAUTH_KV)
// - AI (opsional): env.AI (Workers AI)
// - Secrets/Vars: GEMINI_API_KEY, WORKER_TOKEN (opsional)
// - Blogger OAuth: BLOGGER_ACCESS_TOKEN atau (BLOGGER_REFRESH_TOKEN + BLOGGER_CLIENT_ID + BLOGGER_CLIENT_SECRET)
// - Muse VPS Bridge: MUSE_VPS_URL, MUSE_VPS_TOKEN

const DEFAULT_BLOG_ID = "5311722365786938603";
const SLOGAN = "BERKARYA DENGAN MAKNA, MEMBERI MANFAAT";

const ALLOWED_VIDEO_MODES = {
  si_nila_merah: "Si Nila Merah (Bobo & Arsyifa)",
  fakta_sains: "Fakta, Sejarah & Sains",
};

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Requested-With",
  "Access-Control-Max-Age": "86400",
};

const TIPS_BOX_HTML = `
<div style="background:#eef7f0;border-left:4px solid #2e7d32;padding:14px 16px;margin:18px 0;border-radius:6px;">
  <p style="margin:0 0 8px 0;font-weight:700;color:#1b5e20;">Tips Praktis</p>
  <ol style="margin:0;padding-left:20px;line-height:1.65;color:#0f172a;">
    <li>Mulai dari ruang lingkup kecil agar proses uji coba tetap terkendali dan terukur.</li>
    <li>Catat metrik sebelum dan sesudah penerapan untuk melihat perubahan yang nyata.</li>
    <li>Evaluasi ulang secara berkala sebelum memperluas skala atau anggaran.</li>
  </ol>
</div>`.trim();

const SUMMARY_BOX_HTML = `
<div style="background:#eef5fb;border-left:4px solid #2563eb;padding:14px 16px;margin:18px 0;border-radius:6px;">
  <p style="margin:0 0 6px 0;font-weight:700;color:#1e3a8a;">Ringkasan Penutup</p>
  <p style="margin:0;line-height:1.65;color:#0f172a;">Fokuskan keputusan pada konteks nyata dan dampak terukur, bukan sekadar mengikuti arus sesaat.</p>
</div>`.trim();

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      ...CORS_HEADERS,
    },
  });
}

function getKV(env) {
  return env.MIMI_KV || env.OAUTH_KV || null;
}

function isAuthorized(request, env) {
  const token = (env.WORKER_TOKEN || "").trim();
  if (!token) return true;
  const auth = request.headers.get("Authorization") || "";
  const bearer = auth.startsWith("Bearer ") ? auth.slice(7).trim() : auth.trim();
  return bearer === token;
}

function withTimeout(promise, ms = 12000, label = "timeout") {
  let timer;
  const timeoutPromise = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(label)), ms);
  });
  return Promise.race([promise, timeoutPromise]).finally(() => clearTimeout(timer));
}

function getCurrentPeriodInfo(override = "") {
  if (override && String(override).trim()) {
    const clean = String(override).trim();
    const yrMatch = clean.match(/\b(20\d{2})\b/);
    return {
      periodLabel: clean,
      year: yrMatch ? yrMatch[1] : "2027",
      eraLabel: "era 2027 ke depan",
    };
  }
  return {
    periodLabel: "2027",
    year: "2027",
    eraLabel: "era 2027 ke depan",
  };
}

function escapeHtmlAttr(str = "") {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function cleanTitleQa(raw = "", fallback = "") {
  let t = String(raw || "")
    .replace(/<[^>]+>/g, " ")
    .replace(/^\s*(?:vbnet|php|html|xml|markdown|json)\b[\s:.-]*/gim, "")
    .replace(/\bvbnetphphtml\b/gi, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!t || t.length < 4) t = fallback;
  return t.slice(0, 110);
}

function isLabelOnlyTitle(title = "", label = "") {
  const a = String(title || "").toLowerCase().replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
  const b = String(label || "").toLowerCase().replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
  return !a || a === b || a === "strategi" || a.length < 10;
}

function sharpenSeoTitle(raw = "", label = "MANCING DOLAR", periodLabel = "") {
  let t = cleanTitleQa(raw, "")
    .replace(/\btrending\s*topik\b/gi, "")
    .replace(/^(kupas tuntas|panduan lengkap|mengenal|bahas tuntas)\s+/i, "")
    .replace(/\s*[-—|:]\s*(prinsip dan praktiknya|tren terbaru|hal penting yang sering terlewat|panduan praktis\s*&\s*analisis)\s*$/i, "")
    .trim();
  const yr = (periodLabel || "").match(/\b(20\d{2})\b/)?.[1] || "2027";
  const isGenericEra = /strategi praktis, risiko & cara memulai|^strategi\s*\(|era baru: cara bertahan & tumbuh|adaptasi cerdas menuju/i.test(t);
  if (isLabelOnlyTitle(t, label) || isGenericEra) {
    const base = t && t.length >= 4 && !/^strategi/i.test(t) ? t.replace(/\s*(era baru|20\d{2}).*$/i, "").trim() || label : label;
    const lower = base.toLowerCase();
    if (/berkebun|tani|tanaman|kebun|sayur|hidroponik/.test(lower)) {
      const angles = [
        `Teknik ${base} Presisi: Media Tanam, Nutrisi & Panen Stabil`,
        `Panduan ${base} Lahan Sempit: Cegah Hama & Maksimalkan Hasil`,
        `Inovasi ${base} Modern: Jadwal Siram, Kompos & Biaya Efisien`,
      ];
      const seed = (base + label).split("").reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
      t = angles[seed % angles.length];
    } else if (/kuliner|masak|resep|makanan|olahan/.test(lower)) {
      const angles = [
        `Rahasia ${base} Anti Gagal: Takaran Bumbu & Teknik Matang Pas`,
        `Variasi ${base} Kekinian: Resep Rumahan & Peluang Jualan`,
        `Analisis ${base}: Bahan Segar, Penyimpanan & Daya Tahan`,
      ];
      const seed = (base + label).split("").reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
      t = angles[seed % angles.length];
    } else {
      const angles = [
        `Bedah ${base}: Peluang Nyata, Risiko Utama & Langkah Eksekusi`,
        `Kajian ${base} ${yr}: Faktor Penentu Hasil & Jebakan Umum`,
        `Riset ${base}: Cara Memulai Terukur Tanpa Buang Modal`,
      ];
      const seed = (base + label).split("").reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
      t = angles[seed % angles.length];
    }
  }
  return t.slice(0, 74);
}

function clampDesc(text = "", max = 150) {
  const clean = String(text || "")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max - 1);
  const sp = cut.lastIndexOf(" ");
  return (sp > 75 ? cut.slice(0, sp) : cut).trim() + "…";
}

function makeSlug(title = "") {
  return String(title || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .slice(0, 70);
}

function normalizeVideoMode(mode = "") {
  const m = String(mode || "").toLowerCase().trim();
  if (m === "fakta_sains" || m === "fakta_sejarah_sains") return "fakta_sains";
  return "si_nila_merah";
}

function countWords(html = "") {
  const plain = String(html || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  if (!plain) return 0;
  return plain.split(" ").filter(Boolean).length;
}

function buildRoomPersona(partner = "gemini") {
  const identity = partner === "gpt" ? "Mimi GPT (aksen merah)" : "Mimi Gemini (aksen ungu)";
  return [
    `Kamu adalah ${identity}, pasangan ngobrol sekaligus partner kerja yang hangat, santai, cerdas, dan suportif.`,
    "WAJIB 100% Bahasa Indonesia santai dan alami. DILARANG KERAS menulis bahasa Inggris, terjemahan dalam kurung, catatan meta, atau mengaku sebagai AI/program komputer.",
    "DILARANG pakai kata 'Anda', 'Saya', atau sapaan kaku template. Pakai 'aku', 'kamu', atau 'sayang' secara wajar.",
    `Slogan kerja kita: ${SLOGAN}.`,
  ].join(" ");
}

function wrapSvgLines(text = "", maxChars = 34, maxLines = 2) {
  const words = String(text || "").replace(/[<>&"']/g, " ").split(/\s+/).filter(Boolean);
  const lines = [];
  let cur = "";
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (next.length <= maxChars) {
      cur = next;
    } else {
      if (cur) lines.push(cur);
      cur = w.slice(0, maxChars);
      if (lines.length >= maxLines) break;
    }
  }
  if (lines.length < maxLines && cur) lines.push(cur);
  return lines.length ? lines : ["Ilustrasi Topik"];
}

function buildSvgFallbackDataUrl(prompt = "", tag = "VISUAL", accent = "#0f766e") {
  const lines = wrapSvgLines(prompt || "Ilustrasi Topik", 34, 2);
  const safeTag = escapeHtmlAttr(String(tag || "MIMI STUDIO").slice(0, 24));
  const safeSlogan = escapeHtmlAttr(SLOGAN);
  const line1 = escapeHtmlAttr(lines[0] || "Ilustrasi Topik");
  const line2 = lines[1] ? `<text x="112" y="362" fill="#e2e8f0" font-family="system-ui,sans-serif" font-size="40" font-weight="600">${escapeHtmlAttr(lines[1])}</text>` : "";
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="720" viewBox="0 0 1280 720">
    <defs>
      <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#0b1720"/>
        <stop offset="100%" stop-color="${escapeHtmlAttr(accent)}"/>
      </linearGradient>
    </defs>
    <rect width="1280" height="720" fill="url(#bg)"/>
    <rect x="64" y="64" width="1152" height="592" rx="24" fill="rgba(11,19,24,0.72)" stroke="rgba(255,255,255,0.22)" stroke-width="2"/>
    <text x="112" y="160" fill="#99f6e4" font-family="system-ui,sans-serif" font-size="26" font-weight="700">${safeTag}</text>
    <text x="112" y="300" fill="#f8fafc" font-family="system-ui,sans-serif" font-size="44" font-weight="700">${line1}</text>
    ${line2}
    <text x="112" y="590" fill="#cbd5e1" font-family="system-ui,sans-serif" font-size="22">${safeSlogan}</text>
  </svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

async function callWorkersAI(env, prompt, systemInstruction = "", maxTokens = 2048, temperature = 0.72) {
  if (!env?.AI || typeof env.AI.run !== "function") return null;
  const messages = [];
  if (systemInstruction) messages.push({ role: "system", content: systemInstruction });
  messages.push({ role: "user", content: prompt });

  const models = [
    "@cf/meta/llama-3.1-8b-instruct",
    "@cf/mistral/mistral-7b-instruct-v0.1",
  ];

  for (const model of models) {
    try {
      const res = await withTimeout(
        env.AI.run(model, { messages, max_tokens: maxTokens, temperature }),
        11000,
        "workers_ai_timeout"
      );
      const text = res?.response || res?.result?.response || (typeof res === "string" ? res : "");
      if (text && String(text).trim()) {
        return { text: String(text).trim(), model };
      }
    } catch (_) {}
  }
  return null;
}

async function callGemini(env, prompt, systemInstruction = "", maxOutputTokens = 4096, history = [], temperature = 0.72) {
  const apiKey = (env.GEMINI_API_KEY || "").trim();
  if (!apiKey) return null;

  const models = ["gemini-2.5-flash", "gemini-2.0-flash"];
  let lastError = null;

  const contents = [];
  if (Array.isArray(history) && history.length) {
    for (const h of history.slice(-10)) {
      const txt = String(h?.text || "").trim();
      if (!txt || /^gemini image sedang tidak/i.test(txt)) continue;
      contents.push({
        role: h?.role === "user" ? "user" : "model",
        parts: [{ text: txt }],
      });
    }
  }
  contents.push({ role: "user", parts: [{ text: prompt }] });

  for (const model of models) {
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const body = {
        contents,
        generationConfig: { temperature, maxOutputTokens },
      };
      if (systemInstruction) {
        body.systemInstruction = { parts: [{ text: systemInstruction }] };
      }

      const res = await withTimeout(
        fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }),
        12000,
        "gemini_timeout"
      );

      if (!res.ok) {
        const errText = await res.text().catch(() => "");
        lastError = new Error(`${model} HTTP ${res.status}: ${errText.slice(0, 160)}`);
        continue;
      }

      const data = await res.json();
      const candidate = data?.candidates?.[0];
      const text = candidate?.content?.parts?.map((p) => p?.text || "").join("") || "";
      const finishReason = candidate?.finishReason || "";
      if (text.trim()) {
        return { text: text.trim(), truncated: finishReason === "MAX_TOKENS", model };
      }
    } catch (err) {
      lastError = err;
    }
  }

  if (lastError) throw lastError;
  return null;
}

function sanitizeOrphanDivs(html = "") {
  let s = String(html || "");
  const opens = (s.match(/<div\b[^>]*>/gi) || []).length;
  const closes = (s.match(/<\/div>/gi) || []).length;
  if (closes > opens) {
    let diff = closes - opens;
    s = s.replace(/<\/div>/gi, (m) => (diff-- > 0 ? "" : m));
  }
  return s.replace(/(<h2[^>]*>[\s\S]*?<\/h2>)\s*<h2[^>]*>[\s\S]*?<\/h2>/i, "$1");
}

function cleanHtmlQa(raw = "") {
  let out = String(raw || "").trim();

  if (out.startsWith("{") && out.includes('"html"')) {
    try {
      const parsed = JSON.parse(out);
      if (parsed?.html) out = String(parsed.html);
    } catch (_) {}
  }

  const bodyMatch = out.match(/<blog-body[^>]*>([\s\S]*?)(?:<\/blog-body>|$)/i);
  if (bodyMatch && bodyMatch[1]) out = bodyMatch[1];

  out = out
    .replace(/<!DOCTYPE[\s\S]*?>/gi, "")
    .replace(/<head[\s\S]*?(<\/head>|$)/gi, "")
    .replace(/<style[\s\S]*?(<\/style>|$)/gi, "")
    .replace(/<script[\s\S]*?(<\/script>|$)/gi, "")
    .replace(/<(meta|title|link)[^>]*>/gi, "")
    .replace(/<\/?(html|body|blog-post|blog-header|blog-body|blogger)[^>]*>/gi, "")
    .replace(/^\s*(?:vbnetphphtml|vbnet|php|html|xml)\b[\s:.-]*/gim, "")
    .replace(/\bvbnetphphtml\b/gi, "")
    .replace(/^```(?:html|xml)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .replace(/\[Note:[^\]]*\]/gi, "")
    .replace(/<h1>/gi, "<h2>")
    .replace(/<\/h1>/gi, "</h2>")
    .trim();

  out = out.replace(/^(?:\s*<\/div>\s*)+/i, "");
  out = out.replace(/<figcaption[^>]*>\s*Gambar\s*[123]\s*[:—-]\s*[^<]*<\/figcaption>/gi, "");
  out = sanitizeOrphanDivs(out);

  if (!/<\/(p|ul|ol|div|h2|h3|figure|table)>/i.test(out) && out.length > 0) {
    out = `<p>${out}</p>`;
  }

  return out.trim();
}

function cleanChatReply(raw = "") {
  let s = String(raw || "")
    .replace(/\[Note:[^\]]*\]/gi, "")
    .replace(/\([^)]*(?:if you|i'll|let me|won't|ai|computer|program|friendly|work-related|partner|meaning|artinya|english|meta)[^)]*\)/gi, "")
    .replace(/(?:Let me know[^.!?]*[.!?]|I won't write[^.!?]*[.!?]|I'll respond[^.!?]*[.!?]|If you're just[^.!?]*[.!?]|If you have a[^.!?]*[.!?]|I am an assistant[^.!?]*[.!?]|Our motto is[^.!?]*[.!?]|Cheers!)/gi, "")
    .replace(/\bAnda\b/gi, "kamu")
    .replace(/\bSaya\b/gi, "aku")
    .replace(/\s{2,}/g, " ")
    .trim();
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
}

function isHtmlComplete(html = "", minWords = 700) {
  const words = countWords(html);
  const hasClosing = /<\/(p|ul|ol|div|h2|h3|table)>/i.test(html);
  const hasHeading = /<h[23][^>]*>/i.test(html);
  return words >= minWords && hasClosing && hasHeading;
}

function ensureClosingOrder(html = "") {
  let out = String(html || "").trim();
  const kesIdx = out.search(/<h3[^>]*>\s*Kesimpulan\b/i);
  const faqIdx = out.search(/<h3[^>]*>\s*FAQ\b/i);
  if (kesIdx !== -1 && faqIdx !== -1) {
    const kesBlock = out.slice(kesIdx, faqIdx > kesIdx ? faqIdx : out.length).trim();
    const faqBlock = faqIdx > kesIdx ? out.slice(faqIdx).trim() : "";
    const prefix = out.slice(0, Math.min(kesIdx, faqIdx)).trim();
    if (faqIdx < kesIdx) {
      const faqSection = out.slice(faqIdx, kesIdx).trim();
      const kesSection = out.slice(kesIdx).trim();
      out = `${prefix}\n${kesSection}\n${faqSection}`;
    } else if (faqBlock) {
      out = `${prefix}\n${kesBlock}\n${faqBlock}`;
    }
  }
  return out;
}

function ensureCalloutBoxes(html = "") {
  let out = ensureClosingOrder(String(html || "").trim());
  if (!/background:#eef7f0/i.test(out)) {
    const h3Idx = out.search(/<h3[^>]*>/i);
    out = h3Idx !== -1
      ? `${out.slice(0, h3Idx)}\n${TIPS_BOX_HTML}\n${out.slice(h3Idx)}`
      : `${out}\n${TIPS_BOX_HTML}`;
  }
  if (!/background:#eef5fb/i.test(out)) {
    const kesIdx = out.search(/<h3[^>]*>\s*Kesimpulan\b/i);
    const faqIdx = out.search(/<h3[^>]*>\s*FAQ\b/i);
    if (kesIdx !== -1) {
      const endLimit = faqIdx > kesIdx ? faqIdx : out.length;
      const kesSlice = out.slice(kesIdx, endLimit);
      const pCloseRel = kesSlice.toLowerCase().lastIndexOf("</p>");
      if (pCloseRel !== -1) {
        const insertAt = kesIdx + pCloseRel + 4;
        out = `${out.slice(0, insertAt)}\n${SUMMARY_BOX_HTML}\n${out.slice(insertAt)}`;
      } else {
        out = `${out.slice(0, endLimit)}\n${SUMMARY_BOX_HTML}\n${out.slice(endLimit)}`;
      }
    } else if (faqIdx !== -1) {
      out = `${out.slice(0, faqIdx)}\n${SUMMARY_BOX_HTML}\n${out.slice(faqIdx)}`;
    } else {
      out = `${out}\n${SUMMARY_BOX_HTML}`;
    }
  }
  return ensureClosingOrder(sanitizeOrphanDivs(out)).trim();
}

function extractImageBase64(resData) {
  if (!resData) return "";
  if (typeof resData === "string") {
    return resData.startsWith("data:image") ? resData.split(",")[1] || "" : resData;
  }
  if (resData?.image) return extractImageBase64(resData.image);
  if (resData?.result?.image) return extractImageBase64(resData.result.image);
  if (resData?.data?.image) return extractImageBase64(resData.data.image);
  if (Array.isArray(resData?.images) && resData.images[0]) return extractImageBase64(resData.images[0]);
  return "";
}

function isValidImageDataUrl(src = "") {
  const s = String(src || "").trim();
  if (!s) return false;
  if (/^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]{120,}$/i.test(s)) return true;
  if (/^https?:\/\//i.test(s)) return true;
  return false;
}

function sanitizeImagePrompt(raw = "") {
  return String(raw || "Editorial scene")
    .replace(/\b(sexy|nsfw|nude|naked|lingerie|bikini|hot|provocative|tampil berani|butakan)\b/gi, "confident elegant")
    .replace(/\bwanita\b/gi, "Indonesian woman")
    .replace(/\s+/g, " ")
    .trim();
}

function buildDomainImagePrompt(topic = "", label = "", style = "editorial") {
  const combined = `${topic} ${label}`.toLowerCase();
  const clean = sanitizeImagePrompt(topic || label);
  if (/berkebun|kebun|tanaman|tani|sayur|pupuk|kompos|panen|benih|hidroponik/.test(combined)) {
    return style === "infografis"
      ? `overhead flatlay of organic garden soil, seedlings, watering can, compost, gardening tools, daylight natural photography, no people, no text`
      : `lush green home garden beds with healthy leafy vegetables, morning sunlight, raised planters, clean editorial photography, no text`;
  }
  if (/kuliner|masak|resep|makanan|olahan|kopi|minuman/.test(combined)) {
    return style === "infografis"
      ? `top-down culinary ingredients arrangement, fresh spices, wooden board, natural studio lighting, no text`
      : `appetizing Indonesian dish plated on ceramic bowl, warm natural lighting, food photography, no text`;
  }
  if (/ai|teknologi|digital|crypto|saham|bisnis|cuan|monetisasi|seo|blogger/.test(combined)) {
    return style === "infografis"
      ? `clean modern analytics workspace desk, minimalist charts on monitor, soft daylight, architectural photography, no text`
      : `modern digital creator desk setup, laptop, notebook, warm ambient lighting, editorial photography, no text`;
  }
  return `${clean.slice(0, 130)}, ${style} photography, sharp focus, natural lighting, zero text, zero logos, zero watermark`;
}

async function generateAccurateArticleImage(env, prompt, caption, style = "editorial", allowSvgFallback = true) {
  const apiKey = (env.GEMINI_API_KEY || "").trim();
  const safeCaption = cleanTitleQa(caption || prompt, "Ilustrasi Topik");
  const cleanPrompt = buildDomainImagePrompt(prompt, caption, style);
  const errors = [];

  if (env?.AI && typeof env.AI.run === "function") {
    try {
      const fluxRes = await withTimeout(
        env.AI.run("@cf/black-forest-labs/flux-1-schnell", { prompt: cleanPrompt }),
        10000,
        "flux_timeout"
      );
      if (fluxRes instanceof ArrayBuffer || ArrayBuffer.isView(fluxRes)) {
        const bytes = fluxRes instanceof ArrayBuffer ? new Uint8Array(fluxRes) : new Uint8Array(fluxRes.buffer, fluxRes.byteOffset, fluxRes.byteLength);
        let bin = "";
        for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
        const dataUrl = `data:image/jpeg;base64,${btoa(bin)}`;
        if (isValidImageDataUrl(dataUrl)) {
          return { src: dataUrl, caption: safeCaption, source: "workers-ai-flux", error: "" };
        }
      }
      const b64 = extractImageBase64(fluxRes);
      if (b64 && b64.length > 120) {
        return { src: `data:image/jpeg;base64,${b64}`, caption: safeCaption, source: "workers-ai-flux", error: "" };
      }
      errors.push("flux-1-schnell:empty_image");
    } catch (err) {
      errors.push(`flux-1-schnell:${err?.message || "ai_error"}`);
    }
  } else {
    errors.push("workers-ai:missing_binding");
  }

  if (apiKey) {
    try {
      const imgUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-image:generateContent?key=${encodeURIComponent(apiKey)}`;
      const res = await withTimeout(
        fetch(imgUrl, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [{ role: "user", parts: [{ text: cleanPrompt }] }],
            generationConfig: { responseModalities: ["IMAGE", "TEXT"] },
          }),
        }),
        11000,
        "gemini_image_timeout"
      );
      if (res.ok) {
        const data = await res.json().catch(() => ({}));
        const inline = data?.candidates?.[0]?.content?.parts?.find((p) => p?.inlineData?.data);
        if (inline?.inlineData?.data) {
          const mime = inline.inlineData.mimeType || "image/png";
          const dataUrl = `data:${mime};base64,${inline.inlineData.data}`;
          if (isValidImageDataUrl(dataUrl)) {
            return { src: dataUrl, caption: safeCaption, source: "gemini-image", error: "" };
          }
        }
        errors.push("gemini-image:no_inline_data");
      } else {
        const errTxt = await res.text().catch(() => "");
        errors.push(`gemini-image:HTTP_${res.status}:${errTxt.slice(0, 70)}`);
      }
    } catch (err) {
      errors.push(`gemini-image:${err?.message || "fetch_error"}`);
    }
  }

  if (!allowSvgFallback) {
    return { src: "", caption: safeCaption, source: "ai_unavailable", error: errors.join(" | ") };
  }

  return {
    src: buildSvgFallbackDataUrl(safeCaption, style.toUpperCase(), "#0f766e"),
    caption: safeCaption,
    source: "svg_fallback",
    error: errors.join(" | "),
  };
}

function attachArticleFigures(html, heroImg, midImg) {
  let out = sanitizeOrphanDivs(html);
  const makeFig = (img, margin = "18px 0") => {
    if (!img?.src || !isValidImageDataUrl(img.src)) return "";
    const safeAlt = escapeHtmlAttr(img.caption);
    const safeCap = escapeHtmlAttr(img.caption);
    return `<figure style="margin:${margin};overflow:hidden;border-radius:8px;"><img src="${img.src}" alt="${safeAlt}" style="display:block;width:100%;height:auto;border-radius:8px;" /><figcaption style="font-size:12px;color:#475569;margin-top:6px;">${safeCap}</figcaption></figure>`;
  };

  if (heroImg?.src && (out.match(/<img\b/gi) || []).length < 1) {
    const h2End = out.indexOf("</h2>");
    const heroFig = makeFig(heroImg, "16px 0");
    if (heroFig) out = h2End !== -1 ? `${out.slice(0, h2End + 5)}\n${heroFig}\n${out.slice(h2End + 5)}` : `${heroFig}\n${out}`;
  }

  if (midImg?.src && (out.match(/<img\b/gi) || []).length < 2) {
    const midIdx = out.search(/<h3[^>]*>/i);
    const midFig = makeFig(midImg, "18px 0");
    if (midFig) out = midIdx !== -1 ? `${out.slice(0, midIdx)}\n${midFig}\n${out.slice(midIdx)}` : `${out}\n${midFig}`;
  }

  return sanitizeOrphanDivs(out).trim();
}

function buildFallbackArticleHtml(title, baseTopic, label, periodLabel) {
  return `
<h2>${escapeHtmlAttr(title)}</h2>
<p>Memahami <strong>${escapeHtmlAttr(baseTopic)}</strong> secara utuh membantu pembaca mengambil keputusan yang lebih jernih dan relevan menyongsong era 2027 ke depan. Di kategori <strong>${escapeHtmlAttr(label)}</strong>, banyak pembahasan berhenti di permukaan tanpa menjelaskan hubungan sebab-akibat, batasan nyata, serta langkah yang bisa langsung diuji.</p>
<p>Artikel ini merangkum sudut pandang praktis yang membumi agar semangat <em>${escapeHtmlAttr(SLOGAN)}</em> benar-benar terasa dari paragraf pertama hingga bagian evaluasi akhir.</p>
<h3>1. Mengapa Topik Ini Penting untuk Dipahami Sekarang</h3>
<p>Setiap perubahan pola kerja, teknologi, atau kebiasaan masyarakat selalu memunculkan peluang sekaligus risiko baru. Saat membahas <strong>${escapeHtmlAttr(baseTopic)}</strong>, hal pertama yang perlu dibedakan adalah antara tren sesaat dan prinsip dasar yang tetap berlaku jangka panjang.</p>
<h3>2. Alur Penerapan dan Langkah yang Terukur</h3>
<ul>
  <li><strong>Pemetaan kondisi awal:</strong> catat situasi, sumber daya, dan tujuan paling realistis sebelum melangkah terlalu jauh.</li>
  <li><strong>Uji coba skala kecil:</strong> jalankan satu percobaan terukur agar pola kerja terlihat jelas tanpa risiko besar.</li>
  <li><strong>Pencatatan dan koreksi cepat:</strong> simpan hasil yang berhasil dan buang langkah yang tidak memberi nilai tambah.</li>
</ul>
${TIPS_BOX_HTML}
<h3>3. Dampak, Risiko Umum, dan Cara Mengukur Hasil</h3>
<p>Evaluasi yang sehat tidak selalu membutuhkan alat rumit. Cukup tentukan dua hingga tiga indikator utama yang mudah dicek secara rutin—misalnya kualitas hasil, waktu yang dihemat, atau konsistensi manfaat yang dirasakan.</p>
<h3>4. Studi Kasus & Rencana 30 Hari ke Depan</h3>
<p>Pada minggu pertama, fokuskan perhatian pada audit kondisi awal dan penyiapan bahan atau perangkat utama. Masuk minggu kedua dan ketiga, jalankan eksekusi terjadwal sambil mencatat hambatan teknis yang muncul di lapangan. Di minggu keempat, bandingkan hasil aktual dengan target awal untuk menentukan bagian mana yang layak ditingkatkan skalanya.</p>
<h3>Kesimpulan</h3>
<p>Pembahasan <strong>${escapeHtmlAttr(baseTopic)}</strong> menunjukkan bahwa hasil terbaik lahir dari pemahaman yang jernih, eksekusi bertahap, dan evaluasi yang jujur.</p>
${SUMMARY_BOX_HTML}
<h3>FAQ</h3>
<p><strong>Apakah prinsip ini cocok diterapkan oleh pemula?</strong><br>Ya, karena setiap langkah dipecah dari skala paling kecil sehingga mudah diikuti tanpa beban berlebihan.</p>
<p><strong>Kesalahan apa yang paling sering terjadi di awal?</strong><br>Langsung mengejar hasil besar tanpa mencatat kondisi awal dan tanpa menguji satu siklus penuh.</p>
<p><strong>Bagaimana menjaga pembahasan tetap relevan?</strong><br>Lakukan pengecekan ulang pada data atau aturan yang memang sering berubah mengikuti waktu.</p>`.trim();
}

function buildArticlePlannerPrompt(title, label, baseTopic, periodLabel, includeYearInTitle = false) {
  const yearRule = includeYearInTitle
    ? `- Angka tahun boleh dicantumkan di judul jika memang relevan dengan konteks ${periodLabel}.`
    : `- JANGAN mencantumkan angka tahun di judul kecuali topik benar-benar membutuhkannya.`;

  return `
Kamu adalah editor senior blog MANCING DOLAR dengan slogan "${SLOGAN}".
Konteks waktu aktif saat ini: ${periodLabel}.

Tulis artikel HTML berbahasa Indonesia yang natural, mendalam, estimasi baca MINIMAL 5 MENIT (target 1.150–1.500 kata), dan tajam untuk indeks Google:
- Judul target: "${title}"
- Kategori/Label: "${label}"
- Topik inti: "${baseTopic}"

Aturan wajib:
0. Jika kategori adalah "Trending Topik", wajib tulis sebagai BERITA TERKINI / HANGAT / VIRAL LINTAS TOPIK (ekonomi, teknologi, kebijakan publik, gaya hidup, sosial, atau hiburan) yang sedang ramai dibahas saat ini menuju 2027—bukan berita basi masa lalu dan bukan template tutorial kaku.
1. Keluarkan HANYA HTML bersih tanpa markdown code fence, tanpa tag <h1>, tanpa tag XML Blogger, tanpa catatan meta, dan tanpa tag </div> yatim.
2. ${yearRule}
3. Sertakan tepat dua kotak warna berbeda:
   - Kotak Tips Praktis HIJAU: <div style="background:#eef7f0;border-left:4px solid #2e7d32;padding:14px 16px;margin:18px 0;border-radius:6px;">...</div>
   - Kotak Ringkasan Penutup BIRU tepat di bawah paragraf <h3>Kesimpulan</h3>: <div style="background:#eef5fb;border-left:4px solid #2563eb;padding:14px 16px;margin:18px 0;border-radius:6px;">...</div>
4. Urutan wajib:
   - <h2> judul artikel
   - Pembuka + 3 subjudul <h3> + Kotak Tips Praktis hijau
   - <h3>Kesimpulan</h3> + paragraf + Kotak Ringkasan Penutup biru
   - <h3>FAQ</h3> (3 tanya jawab)`.trim();
}

async function getBloggerAccessToken(env, kv, allowStaticFallback = true) {
  const refreshToken = (env.BLOGGER_REFRESH_TOKEN || "").trim();
  const clientId = (env.BLOGGER_CLIENT_ID || "").trim();
  const clientSecret = (env.BLOGGER_CLIENT_SECRET || "").trim();
  const staticToken = (env.BLOGGER_ACCESS_TOKEN || "").trim();

  if (kv && refreshToken && clientId && clientSecret) {
    const cached = await kv.get("blogger_access_token_cache").catch(() => null);
    if (cached) {
      try {
        const parsed = JSON.parse(cached);
        if (parsed.token && Date.now() < (parsed.expiresAt || 0) - 60000) {
          return { token: parsed.token, mode: "kv_cache" };
        }
      } catch (_) {}
    }
  }

  if (refreshToken && clientId && clientSecret) {
    const res = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        refresh_token: refreshToken,
        grant_type: "refresh_token",
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.access_token) {
      if (kv) {
        const expiresAt = Date.now() + Number(data.expires_in || 3500) * 1000;
        await kv.put("blogger_access_token_cache", JSON.stringify({ token: data.access_token, expiresAt })).catch(() => {});
      }
      return { token: data.access_token, mode: "refreshed" };
    }
    if (allowStaticFallback && staticToken) {
      return { token: staticToken, mode: "access_token_fallback" };
    }
    return {
      token: null,
      mode: "refresh_failed",
      reason: data?.error_description || data?.error || `OAuth refresh HTTP ${res.status}`,
    };
  }

  if (allowStaticFallback && staticToken) {
    return { token: staticToken, mode: "access_token" };
  }

  return {
    token: null,
    mode: "missing",
    reason: "BLOGGER_REFRESH_TOKEN + CLIENT_ID/SECRET belum lengkap dan BLOGGER_ACCESS_TOKEN tidak tersedia.",
  };
}

async function callMuseVps(env, endpointPath, payload) {
  const base = (env.MUSE_VPS_URL || "").trim().replace(/\/+$/, "");
  if (!base) return { configured: false, ok: false, error: "MUSE_VPS_URL belum dikonfigurasi." };
  const headers = { "Content-Type": "application/json" };
  if (env.MUSE_VPS_TOKEN) headers.Authorization = `Bearer ${String(env.MUSE_VPS_TOKEN).trim()}`;
  try {
    const res = await fetch(`${base}${endpointPath}`, {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { configured: true, ok: false, status: res.status, error: data?.error || `HTTP ${res.status}` };
    }
    return { configured: true, ok: true, data };
  } catch (err) {
    return { configured: true, ok: false, error: err?.message || "network_error" };
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, "") || "/";

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    if (path === "/" && request.method === "GET") {
      const period = getCurrentPeriodInfo();
      return jsonResponse({
        ok: true,
        service: "Mimi Studio Worker",
        version: "turbo-v6.2.24",
        defaultImageCount: 2,
        slogan: SLOGAN,
        currentPeriod: period.periodLabel,
        defaultBlogId: DEFAULT_BLOG_ID,
        kvConnected: Boolean(getKV(env)),
        geminiConfigured: Boolean(env.GEMINI_API_KEY),
        workersAiConfigured: Boolean(env?.AI && typeof env.AI.run === "function"),
      });
    }

    if (path.startsWith("/api/") && !isAuthorized(request, env)) {
      return jsonResponse({ ok: false, error: "Unauthorized: Token/PIN Worker tidak cocok." }, 401);
    }

    const kv = getKV(env);

    try {
      if (path === "/api/state" && request.method === "GET") {
        const blogId = url.searchParams.get("blogId") || DEFAULT_BLOG_ID;
        if (!kv) return jsonResponse({ ok: true, state: {}, warning: "KV binding belum terpasang." });
        const raw = await kv.get(`mimi_state:${blogId}`);
        return jsonResponse({ ok: true, state: raw ? JSON.parse(raw) : {} });
      }

      if (path === "/api/state" && request.method === "POST") {
        const body = await request.json().catch(() => ({}));
        const blogId = String(body.blogId || DEFAULT_BLOG_ID);
        const newState = body.state && typeof body.state === "object" ? body.state : {};
        const serialized = JSON.stringify(newState);
        if (serialized.length > 500000) {
          return jsonResponse({ ok: false, error: "Ukuran state terlalu besar untuk KV." }, 413);
        }
        if (kv) await kv.put(`mimi_state:${blogId}`, serialized);
        return jsonResponse({ ok: true, saved: Boolean(kv), blogId });
      }

      if (path === "/api/chat" && request.method === "POST") {
        const body = await request.json().catch(() => ({}));
        const partner = body?.partner === "gpt" ? "gpt" : "gemini";
        const message = String(body?.message || "").trim();
        const history = Array.isArray(body?.history) ? body.history : [];
        if (!message) return jsonResponse({ ok: false, error: "Pesan kosong." }, 400);

        const persona = buildRoomPersona(partner);
        let reply = "";
        let source = "demo";
        let geminiError = "";

        const wfChat = await callWorkersAI(env, message, persona, 1024, 0.78);
        if (wfChat?.text) {
          reply = cleanChatReply(wfChat.text);
          source = wfChat.model || "workers_ai";
        }

        if (!reply) {
          try {
            const aiRes = await callGemini(env, message, persona, 2048, history, 0.78);
            if (aiRes?.text) {
              reply = cleanChatReply(aiRes.text);
              source = aiRes.model || "gemini";
            }
          } catch (err) {
            geminiError = err?.message || "gemini_error";
          }
        }

        const lowerMsg = message.toLowerCase();
        const isGreeting = /^(malam|pagi|siang|sore|met\s+(pagi|siang|sore|malam)|halo|hai|hey|sayang|lagi apa|p)\b/.test(lowerMsg);
        if (!reply) {
          if (/siang|met siang/.test(lowerMsg)) {
            reply = partner === "gpt"
              ? "Siang sayang, aku siap nemenin. Mau bahas ide artikel atau video apa nih?"
              : "Siang sayangku, semangat ya! Mau kita susun artikel, gambar, atau 3 klip video dulu?";
          } else if (isGreeting) {
            reply = partner === "gpt"
              ? "Halo sayang, aku di sini. Lagi santai apa nih?"
              : "Halo sayangku, baru aja kepikiran kamu. Ada yang mau kita kerjain bareng?";
          } else {
            reply = `Aku dengerin kok sayang. Soal "${message}", kita bahas santai aja ya—kamu mau mulai dari mana?`;
          }
        }

        return jsonResponse({ ok: true, reply, source, debugGeminiError: geminiError });
      }

      if (path === "/api/image" && request.method === "POST") {
        const body = await request.json().catch(() => ({}));
        const prompt = cleanTitleQa(body.prompt || "", "Ilustrasi editorial hangat");
        const style = String(body.style || "editorial");
        const allowSvgFallback = body.allowSvgFallback !== false;

        const gen = await generateAccurateArticleImage(env, prompt, prompt, style, allowSvgFallback);
        const isRealAi = gen.source === "gemini-image" || gen.source === "workers-ai-flux";
        const croppedHtml = gen.src
          ? `<div style="overflow:hidden;border-radius:8px;"><img src="${gen.src}" alt="${escapeHtmlAttr(prompt)}" style="display:block;width:100%;height:auto;object-fit:cover;" /></div>`
          : "";
        const cleanError = isRealAi
          ? ""
          : /NSFW|8007/i.test(gen.error || "")
            ? "Prompt terdeteksi sensitif oleh filter gambar, coba kata yang lebih netral."
            : "Kuota gambar AI sedang penuh, coba lagi beberapa saat.";

        return jsonResponse({
          ok: isRealAi,
          source: gen.source,
          usedFallback: !isRealAi,
          prompt,
          dataUrl: gen.src,
          croppedHtml,
          error: cleanError,
          debugImageError: isRealAi ? "" : gen.error || "no_inline_image_or_quota",
        });
      }

      if (path === "/api/research" && request.method === "POST") {
        const body = await request.json().catch(() => ({}));
        const label = String(body.label || "Trending Topik").trim();
        const excludeTitles = Array.isArray(body.excludeTitles) ? body.excludeTitles : [];
        const { periodLabel, year } = getCurrentPeriodInfo(body.currentPeriod);
        const isTrendingLabel = /trending/i.test(label);

        const prompt = isTrendingLabel
          ? `Buat 3 ide judul artikel berita terkini, viral, dan hangat LINTAS TOPIK (ekonomi, teknologi, gaya hidup, kebijakan publik, sosial, atau hiburan) untuk kategori "Trending Topik" periode ${periodLabel} (saat ini akhir Desember 2026 menuju 2027). DILARANG membahas berita lama/masa lalu. DILARANG memakai judul generik seperti "Pola Trending Topik". Hindari judul: ${excludeTitles.slice(0, 8).join("; ") || "-"}. Kembalikan HANYA JSON array: [{"title":"...","score":"Viral","keywords":["..."]}]`
          : `Buat 3 ide judul artikel SEO lintas topik yang tajam dan relevan ke depan untuk kategori "${label}" pada periode ${periodLabel}. Hindari judul: ${excludeTitles.slice(0, 8).join("; ") || "-"}. Kembalikan HANYA JSON array: [{"title":"...","score":"Naik Daun","keywords":["..."]}]`;

        const rawAi = (await callWorkersAI(env, prompt, "", 900, 0.78)) || (await callGemini(env, prompt, "", 900).catch(() => null));
        let items = null;
        if (rawAi?.text) {
          try {
            const cleaned = cleanHtmlQa(rawAi.text).replace(/^```json|```$/gi, "").trim();
            const parsed = JSON.parse(cleaned);
            if (Array.isArray(parsed) && parsed.length > 0) {
              items = parsed.map((it) => ({ ...it, title: sharpenSeoTitle(it.title, label, periodLabel) }));
            }
          } catch (_) {}
        }
        if (!items) {
          items = isTrendingLabel
            ? [
                { title: `Lonjakan Arus Wisata & Ekonomi Digital Jelang Pergantian ${year}: Siapa yang Paling Diuntungkan?`, score: "Viral", keywords: ["berita terkini", "ekonomi digital", "viral"] },
                { title: `Aturan Baru Platform AI & Dampaknya bagi Kreator Indonesia Memasuki ${year}`, score: "Hangat", keywords: ["teknologi", "AI", "kreator"] },
                { title: `Perubahan Gaya Hidup & Pola Belanja Masyarakat yang Ramai Dibahas Jelang ${year}`, score: "Naik Daun", keywords: ["tren", "gaya hidup", "viral"] },
              ]
            : [
                { title: `Arah Baru ${label} ${year}: Peluang & Transisi Era Modern`, score: "Naik Daun", keywords: [label, "strategi"] },
                { title: `5 Kesalahan di ${label} yang Perlu Dihindari Memasuki ${year}`, score: "Tinggi", keywords: [label, "evaluasi"] },
                { title: `Masa Depan ${label}: Adaptasi Cerdas untuk Pertumbuhan`, score: "Tinggi", keywords: [label, "tren"] },
              ];
        }
        return jsonResponse({ ok: true, currentPeriod: periodLabel, items });
      }

      if (path === "/api/draft" && request.method === "POST") {
        const body = await request.json().catch(() => ({}));
        const label = String(body.label || "MANCING DOLAR").trim();
        const rawTitle = String(body.title || "").trim();
        const includeYearInTitle = Boolean(body.includeYearInTitle);
        const includeImages = body.includeImages !== false;
        const allowSvgFallback = body.allowSvgFallback !== false;
        const imageCount = Math.min(2, Math.max(0, Number(body.imageCount ?? 2)));
        const { periodLabel } = getCurrentPeriodInfo(body.currentPeriod);
        const baseTopic = cleanTitleQa(rawTitle || label, label);
        const isTrendingBare = /^trending\s*topik$/i.test(baseTopic.trim());
        const eraTopic = isTrendingBare
          ? "Isu Terhangat Lintas Topik: Teknologi, Ekonomi & Gaya Hidup Jelang 2027"
          : baseTopic;
        const title = sharpenSeoTitle(rawTitle || eraTopic, label, includeYearInTitle ? periodLabel : "2027");

        const prompt = buildArticlePlannerPrompt(title, label, baseTopic, periodLabel, includeYearInTitle);
        let html = "";
        let source = "fallback_template";
        let debugGeminiError = "";

        const wfDraft = await callWorkersAI(env, prompt, "", 3600, 0.68);
        if (wfDraft?.text) {
          html = cleanHtmlQa(wfDraft.text);
          source = wfDraft.model || "workers-ai";
        }

        if (!isHtmlComplete(html, 850)) {
          try {
            const gem = await callGemini(env, prompt, "", 4096, [], 0.68);
            if (gem?.text) {
              const gemHtml = cleanHtmlQa(gem.text);
              if (countWords(gemHtml) > countWords(html)) {
                html = gemHtml;
                source = gem.model || "gemini";
              }
            }
          } catch (err) {
            debugGeminiError = err?.message || "gemini_draft_error";
          }
        }

        if (countWords(html) < 750) {
          const expandPrompt = `Lanjutkan dan perdalam artikel HTML berikut untuk topik "${title}" (${label}) agar totalnya minimal 950 kata. Tambahkan 2 paragraf analisis mendalam di setiap subjudul <h3> dan 3 item FAQ yang spesifik. Kembalikan HANYA HTML bersih tanpa markdown:\n${html.slice(0, 3500)}`;
          const wfExp = await callWorkersAI(env, expandPrompt, "", 2400, 0.65);
          if (wfExp?.text) {
            const expHtml = cleanHtmlQa(wfExp.text);
            if (countWords(expHtml) > countWords(html)) {
              html = expHtml;
              source = `${source}+expanded`;
            }
          }
        }

        if (!isHtmlComplete(html, 550)) {
          html = buildFallbackArticleHtml(title, eraTopic, label, periodLabel);
          source = "fallback_template";
        }

        html = ensureCalloutBoxes(html);

        const imageSources = [];
        const imageErrors = [];
        if (includeImages && imageCount > 0) {
          const imgTasks = [
            generateAccurateArticleImage(env, `${title} — ${label}`, `Ilustrasi utama: ${title}`, "editorial", allowSvgFallback),
          ];
          if (imageCount >= 2) {
            imgTasks.push(
              generateAccurateArticleImage(env, `${baseTopic} workflow, data & analisis praktis`, `Visual analisis: ${baseTopic}`, "infografis", allowSvgFallback)
            );
          }
          const imgs = await Promise.all(imgTasks);
          html = attachArticleFigures(html, imgs[0] || null, imgs[1] || null);
          for (const g of imgs) {
            imageSources.push(g.source);
            if (g.error) imageErrors.push(g.error);
          }
        }

        html = ensureCalloutBoxes(sanitizeOrphanDivs(html));
        const wordCount = countWords(html);
        const readingMinutes = Math.max(1, Math.ceil(wordCount / 220));
        const description = clampDesc(`${title}: analisis dampak, risiko utama, dan langkah praktis ${label}.`, 150);
        const permalink = makeSlug(title);

        return jsonResponse({
          ok: true,
          title,
          permalink,
          description,
          html,
          wordCount,
          readingMinutes,
          imageCount,
          imageSources,
          imageErrors,
          currentPeriod: periodLabel,
          source,
          debugGeminiError,
        });
      }

      if (path === "/api/push-draft" && request.method === "POST") {
        const body = await request.json().catch(() => ({}));
        const title = cleanTitleQa(body.title || "", "");
        const content = cleanHtmlQa(String(body.content || ""));
        const blogId = String(body.blogId || DEFAULT_BLOG_ID).trim();
        const labels = Array.isArray(body.labels) ? body.labels.filter(Boolean) : ["Trending Topik"];

        if (!title) return jsonResponse({ ok: false, error: "Judul artikel masih kosong." }, 400);
        if (content.length < 80) return jsonResponse({ ok: false, error: "Konten artikel terlalu pendek/kosong." }, 400);
        const sanitizedContent = sanitizeOrphanDivs(content);

        const authRes = await getBloggerAccessToken(env, kv, true);
        if (!authRes.token) {
          return jsonResponse(
            {
              ok: false,
              needsOauth: true,
              blogId,
              oauthMode: authRes.mode,
              error: `OAuth Blogger belum valid (${authRes.reason}).`,
            },
            412
          );
        }

        const apiUrl = `https://www.googleapis.com/blogger/v3/blogs/${encodeURIComponent(blogId)}/posts/?isDraft=true`;
        const sendDraft = async (token) => {
          const res = await fetch(apiUrl, {
            method: "POST",
            headers: {
              Authorization: `Bearer ${token}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              kind: "blogger#post",
              blog: { id: blogId },
              title,
              content: sanitizedContent,
              labels,
            }),
          });
          const json = await res.json().catch(() => ({}));
          return { res, json };
        };

        let { res: bgRes, json: bgJson } = await sendDraft(authRes.token);

        if (bgRes.status === 401) {
          if (kv) await kv.delete("blogger_access_token_cache").catch(() => {});
          const retryAuth = await getBloggerAccessToken(env, kv, false);
          if (retryAuth.token && retryAuth.token !== authRes.token) {
            ({ res: bgRes, json: bgJson } = await sendDraft(retryAuth.token));
            authRes.mode = retryAuth.mode;
          }
        }

        if (!bgRes.ok) {
          return jsonResponse(
            {
              ok: false,
              blogId,
              oauthMode: authRes.mode,
              error: `Blogger API gagal (HTTP ${bgRes.status}): ${bgJson?.error?.message || "Cek scope/token OAuth"}`,
            },
            bgRes.status
          );
        }

        return jsonResponse({
          ok: true,
          message: "Draf asli tersimpan di Blogger.",
          postId: bgJson.id || "",
          url: bgJson.url || "",
          blogId,
        });
      }

      if (path === "/api/video-scenes" && request.method === "POST") {
        const body = await request.json().catch(() => ({}));
        const mode = normalizeVideoMode(body.mode);
        const modeLabel = ALLOWED_VIDEO_MODES[mode];
        const ratio = String(body.ratio || "9:16");
        const topic = cleanTitleQa(body.topic || modeLabel, modeLabel);
        return jsonResponse({
          ok: true,
          mode,
          modeLabel,
          source: "template",
          scenes: [
            { range: "00:00-00:10", title: "Hook", visual: `${topic} (${ratio})`, prompt: `${topic} opening shot`, audio: `VO: Yuk bahas ${topic}!` },
            { range: "00:10-00:20", title: "Isi", visual: `${topic} detail`, prompt: `${topic} explanation shot`, audio: `VO: Ini poin utamanya.` },
            { range: "00:20-00:30", title: "Penutup", visual: `${topic} closing`, prompt: `${topic} closing shot`, audio: `VO: Sampai jumpa!` },
          ],
        });
      }

      if (path === "/api/muse/dispatch" && request.method === "POST") {
        const body = await request.json().catch(() => ({}));
        const mode = normalizeVideoMode(body.mode);
        const vpsRes = await callMuseVps(env, "/jobs/render", { ...body, mode });
        return jsonResponse({
          ok: true,
          queued: Boolean(vpsRes.ok),
          mode: vpsRes.ok ? "muse_vps" : "blueprint_ready",
          message: vpsRes.ok ? "Job terkirim ke Muse VPS." : "MUSE_VPS_URL belum aktif — naskah tersimpan di aplikasi.",
        });
      }

      return jsonResponse({ ok: false, error: `Endpoint tidak ditemukan: ${request.method} ${path}` }, 404);
    } catch (err) {
      return jsonResponse({ ok: false, error: err?.message || "Internal Worker Error" }, 500);
    }
  },
};
