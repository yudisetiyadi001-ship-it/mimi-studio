// worker.js — Backend Mimi Studio (Cloudflare Worker)
// Target: panel-draf-mancingdolar | Blog ID: 5311722365786938603
// Slogan: BERKARYA DENGAN MAKNA, MEMBERI MANFAAT
// Bindings:
// - KV: MIMI_KV (fallback: OAUTH_KV)
// - AI (opsional): env.AI (Workers AI)
// - Secrets/Vars: GEMINI_API_KEY, WORKER_TOKEN (opsional)
// - Blogger OAuth: BLOGGER_ACCESS_TOKEN atau (BLOGGER_REFRESH_TOKEN + BLOGGER_CLIENT_ID + BLOGGER_CLIENT_SECRET)
// - Muse VPS Bridge: MUSE_VPS_URL, MUSE_VPS_TOKEN

const DEFAULT_BLOG_ID = "5311722365786938603";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Requested-With",
  "Access-Control-Max-Age": "86400",
};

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

function cleanTitleQa(raw = "", fallback = "") {
  let t = String(raw || "")
    .replace(/<[^>]+>/g, " ")
    .replace(/^\s*(?:vbnet|php|html|xml|markdown|json)\b[\s:.-]*/gim, "")
    .replace(/\bvbnetphphtml\b/gi, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!t || t.length < 6) t = fallback;
  return t.slice(0, 110);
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

// SARAF AI 1: Gemini dengan model fallback & deteksi MAX_TOKENS
async function callGemini(env, prompt, systemInstruction = "", maxOutputTokens = 4096) {
  const apiKey = (env.GEMINI_API_KEY || "").trim();
  if (!apiKey) return null;

  const models = ["gemini-2.5-flash", "gemini-2.0-flash"];
  let lastError = null;

  for (const model of models) {
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const body = {
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.7,
          maxOutputTokens,
        },
      };
      if (systemInstruction) {
        body.systemInstruction = { parts: [{ text: systemInstruction }] };
      }

      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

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

// SARAF AI 2: Workers AI Fallback
async function callWorkersAI(env, prompt, systemInstruction = "") {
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
      const res = await env.AI.run(model, { messages, max_tokens: 2048 });
      const text = res?.response || res?.result?.response || (typeof res === "string" ? res : "");
      if (text && String(text).trim()) return String(text).trim();
    } catch (_) {}
  }
  return null;
}

// OTAK AI: Sanitasi ketat (buang vbnet, <blog-post>, <blog-header>, <blog-body>, code fences)
function cleanHtmlQa(raw = "") {
  let out = String(raw || "").trim();

  if (out.startsWith("{") && out.includes('"html"')) {
    try {
      const parsed = JSON.parse(out);
      if (parsed?.html) out = String(parsed.html);
    } catch (_) {}
  }

  const bodyMatch = out.match(/<blog-body[^>]*>([\s\S]*?)(?:<\/blog-body>|$)/i);
  if (bodyMatch && bodyMatch[1]) {
    out = bodyMatch[1];
  }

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
    .trim();

  // Perbaiki tag </div> yatim atau teks polos di awal/akhir
  out = out.replace(/^(?:\s*<\/div>\s*)+/i, "");

  if (!/<\/(p|ul|ol|div|h2|h3)>/i.test(out) && out.length > 0) {
    out = `<p>${out}</p>`;
  }

  return out.trim();
}

// Validasi kelengkapan yang lebih realistis agar hasil Gemini asli tidak dibuang sia-sia
function isHtmlComplete(html = "") {
  const plainLen = html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().length;
  const hasClosing = /<\/(p|ul|ol|div|h2|h3)>/i.test(html);
  const hasHeading = /<h[23][^>]*>/i.test(html);
  return plainLen >= 420 && hasClosing && hasHeading;
}

// Pemetaan kata kunci topik ke istilah bahasa Inggris yang akurat untuk loremflickr
function buildKeywordQuery(topic = "", label = "") {
  const combined = `${topic} ${label}`.toLowerCase();
  if (/kebun|berkebun|tani|pertanian|buah|sayur|pupuk|tanaman|organik/i.test(combined)) {
    return "garden,agriculture,plants";
  }
  if (/ai|kecerdasan buatan|prompt|otomasi|teknologi|digital|coding|software/i.test(combined)) {
    return "technology,computer,workspace";
  }
  if (/bisnis|umkm|usaha|modal|keuangan|investasi|pemasaran|cuan|dolar/i.test(combined)) {
    return "business,office,strategy";
  }
  if (/ikan|nila|lele|budidaya|ternak|kolam|akuakultur/i.test(combined)) {
    return "fish,aquaculture,pond";
  }
  if (/edukasi|belajar|anak|sekolah|buku|membaca|sejarah|sains/i.test(combined)) {
    return "education,books,study";
  }
  const tokens = combined
    .replace(/[^a-z0-9\s]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter((w) => w.length > 2 && !["panduan", "lengkap", "ilmu", "strategi", "tips", "cara", "dan", "untuk"].includes(w))
    .slice(0, 3);
  return tokens.length ? tokens.join(",") : "workspace,notebook,planning";
}

function buildArticleImageUrl(topic, seedTag = "utama", label = "") {
  const keywords = encodeURIComponent(buildKeywordQuery(topic, label));
  const lockMap = { utama: 101, alur: 202, detail: 202, evaluasi: 303 };
  const lock = lockMap[seedTag] || 101;
  return `https://loremflickr.com/1280/720/${keywords}?lock=${lock}`;
}

// Pastikan 3 gambar referensi terpasang rapi dan selaras dengan topik
function ensureThreeImages(html = "", baseTopic = "ilmu-dan-manfaat", label = "") {
  let out = String(html || "").trim();
  const imgMain = buildArticleImageUrl(baseTopic, "utama", label);
  const imgAlur = buildArticleImageUrl(baseTopic, "alur", label);
  const imgEval = buildArticleImageUrl(baseTopic, "evaluasi", label);

  const figMain = `<figure style="margin:16px 0;"><img src="${imgMain}" alt="Ilustrasi utama ${baseTopic}" style="width:100%;border-radius:10px;" /><figcaption style="font-size:12px;color:#555;margin-top:6px;">Gambar 1 — Gambaran utama ${baseTopic}.</figcaption></figure>`;
  const figAlur = `<figure style="margin:16px 0;"><img src="${imgAlur}" alt="Alur praktik ${baseTopic}" style="width:100%;border-radius:10px;" /><figcaption style="font-size:12px;color:#555;margin-top:6px;">Gambar 2 — Alur praktik dan penerapan ${baseTopic}.</figcaption></figure>`;
  const figEval = `<figure style="margin:16px 0;"><img src="${imgEval}" alt="Evaluasi dan dampak ${baseTopic}" style="width:100%;border-radius:10px;" /><figcaption style="font-size:12px;color:#555;margin-top:6px;">Gambar 3 — Evaluasi hasil dan keberlanjutan ${baseTopic}.</figcaption></figure>`;

  const imgMatches = out.match(/<img\b[^>]*>/gi) || [];
  if (imgMatches.length === 0) {
    const h2End = out.search(/<\/h2>/i);
    if (h2End !== -1) {
      out = `${out.slice(0, h2End + 5)}\n${figMain}\n${out.slice(h2End + 5)}`;
    } else {
      out = `${figMain}\n${out}`;
    }
    const h3Matches = [...out.matchAll(/<h3\b[^>]*>/gi)];
    if (h3Matches.length >= 2) {
      const idx2 = h3Matches[1].index;
      out = `${out.slice(0, idx2)}\n${figAlur}\n${out.slice(idx2)}`;
    } else {
      out = `${out}\n${figAlur}`;
    }
    const evalIdx = out.search(/<h3[^>]*>[^<]*(?:evaluasi|analisis|kesimpulan|ringkasan)/i);
    if (evalIdx !== -1) {
      out = `${out.slice(0, evalIdx)}\n${figEval}\n${out.slice(evalIdx)}`;
    } else {
      out = `${out}\n${figEval}`;
    }
  } else if (imgMatches.length < 3) {
    const missing = [figMain, figAlur, figEval].slice(imgMatches.length);
    out = `${out}\n${missing.join("\n")}`;
  }

  return out.trim();
}

function buildFallbackArticleHtml(title, baseTopic, label) {
  const imgMain = buildArticleImageUrl(baseTopic, "utama", label);
  const imgDetail = buildArticleImageUrl(baseTopic, "alur", label);
  const imgEval = buildArticleImageUrl(baseTopic, "evaluasi", label);
  return `
<h2>${title}</h2>
<figure style="margin:16px 0;">
  <img src="${imgMain}" alt="${baseTopic} - Ilustrasi Utama" style="width:100%;border-radius:10px;" />
  <figcaption style="font-size:12px;color:#555;margin-top:6px;">Gambar 1 — Gambaran utama ${baseTopic}.</figcaption>
</figure>
<p>Membahas <strong>${baseTopic}</strong> secara runtut membantu pembaca memahami bukan hanya teori, tetapi juga keputusan teknis yang tepat sejak awal. Dalam kategori <strong>${label}</strong>, artikel yang kuat selalu memisahkan fondasi konsep, langkah eksekusi, dan evaluasi risiko.</p>
<h3>1. Fondasi Konsep &amp; Ruang Lingkup</h3>
<p>Sebelum menyusun rencana kerja, pastikan batasan masalah pada <strong>${baseTopic}</strong> sudah jelas: siapa target utamanya, sumber daya apa yang tersedia, dan indikator keberhasilan mana yang paling masuk akal untuk diukur.</p>
<h3>2. Langkah Eksekusi Terstruktur</h3>
<figure style="margin:16px 0;">
  <img src="${imgDetail}" alt="Alur praktik ${baseTopic}" style="width:100%;border-radius:10px;" />
  <figcaption style="font-size:12px;color:#555;margin-top:6px;">Gambar 2 — Alur praktik dan penerapan ${baseTopic}.</figcaption>
</figure>
<ul>
  <li><strong>Tahap Persiapan:</strong> Audit kondisi awal, siapkan catatan kebutuhan minimum, dan hindari belanja berlebih di fase uji coba.</li>
  <li><strong>Tahap Uji Coba:</strong> Jalankan satu siklus kecil terlebih dahulu untuk menguji alur kerja, waktu, dan kualitas hasil.</li>
  <li><strong>Tahap Dokumentasi:</strong> Catat kendala nyata di lapangan agar iterasi berikutnya lebih cepat dan hemat biaya.</li>
</ul>
<h3>3. Evaluasi, Risiko &amp; Optimalisasi</h3>
<figure style="margin:16px 0;">
  <img src="${imgEval}" alt="Evaluasi dan dampak ${baseTopic}" style="width:100%;border-radius:10px;" />
  <figcaption style="font-size:12px;color:#555;margin-top:6px;">Gambar 3 — Evaluasi hasil dan keberlanjutan ${baseTopic}.</figcaption>
</figure>
<p>Evaluasi berkala mencegah proyek berhenti di tengah jalan. Bandingkan hasil aktual dengan target awal, pangkas langkah yang tidak memberi nilai tambah, lalu perkuat bagian yang paling banyak menghasilkan dampak.</p>
<div style="background:#eef7f0;border-left:4px solid #2e7d32;padding:14px 16px;margin:18px 0;border-radius:6px;">
  <p style="margin:0 0 8px 0;font-weight:700;color:#1b5e20;">Checklist Praktis Sebelum Publikasi</p>
  <ol style="margin:0;padding-left:20px;line-height:1.65;">
    <li>Pastikan judul, subjudul, dan meta deskripsi (maksimal 150 karakter) saling menguatkan.</li>
    <li>Periksa keterbacaan paragraf di layar ponsel agar tidak terlalu panjang.</li>
    <li>Pastikan seluruh gambar relevan dengan topik dan memiliki teks alt yang jelas.</li>
  </ol>
</div>
<h3>Kesimpulan</h3>
<p>Keberhasilan <strong>${baseTopic}</strong> bertumpu pada disiplin iterasi: mulai dari skala kecil, ukur hasilnya secara jujur, dan tingkatkan kualitasnya secara bertahap.</p>
<h3>FAQ (Pertanyaan yang Sering Diajukan)</h3>
<p><strong>Berapa lama waktu ideal untuk melihat hasil awal?</strong><br>Umumnya setelah satu siklus penuh berjalan dan dievaluasi, sehingga pola perbaikan bisa ditentukan berdasarkan data nyata.</p>
<p><strong>Apa kesalahan paling umum pemula?</strong><br>Meniru strategi skala besar tanpa menyesuaikan kapasitas modal, waktu, dan kondisi lingkungan sendiri.</p>
<p><strong>Bagaimana cara menjaga kualitas draf tetap konsisten?</strong><br>Gunakan kerangka subjudul yang sama, periksa ulang fakta utama, dan rapikan format HTML sebelum dikirim.</p>`.trim();
}

function buildArticlePlannerPrompt(title, label, baseTopic) {
  const img1 = buildArticleImageUrl(baseTopic, "utama", label);
  const img2 = buildArticleImageUrl(baseTopic, "alur", label);
  const img3 = buildArticleImageUrl(baseTopic, "evaluasi", label);
  return `
Kamu adalah editor senior blog edukasi & bisnis.
Tulis artikel HTML berbahasa Indonesia yang rapi, mendalam, spesifik, tidak bertele-tele, dan langsung bisa dibaca di Blogger untuk judul: "${title}" (Label: "${label}", Topik inti: "${baseTopic}").

Aturan wajib:
1. DILARANG menulis tag XML/Blogger seperti <blog-post>, <blog-header>, <blog-body>, atau awalan vbnet/php/html.
2. DILARANG menyisipkan kotak "Baca juga" tiruan di tengah artikel.
3. Sertakan tepat 3 gambar memakai URL ini di dalam <figure> yang sesuai:
   - Gambar 1 (pembuka): ${img1}
   - Gambar 2 (langkah/alur): ${img2}
   - Gambar 3 (evaluasi/hasil): ${img3}
4. Struktur HTML wajib:
   - <h2> judul artikel
   - 1-2 paragraf pembuka yang kuat
   - Minimal 3 subjudul <h3> dengan paragraf + poin/tabel ringkas yang relevan dengan topik
   - 1 kotak tips praktis (<div style="background:#eef7f0;border-left:4px solid #2e7d32;padding:14px 16px;margin:18px 0;border-radius:6px;">...</div>)
   - <h3>Kesimpulan</h3>
   - <h3>FAQ</h3> (3 tanya jawab spesifik sesuai topik)
5. Keluarkan HANYA HTML bersih tanpa \`\`\`html.`;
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
  if (!base) return null;
  const headers = { "Content-Type": "application/json" };
  if (env.MUSE_VPS_TOKEN) headers.Authorization = `Bearer ${String(env.MUSE_VPS_TOKEN).trim()}`;
  const res = await fetch(`${base}${endpointPath}`, {
    method: "POST",
    headers,
    body: JSON.stringify(payload),
  });
  if (!res.ok) return null;
  return res.json().catch(() => null);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, "") || "/";

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    if (path === "/" && request.method === "GET") {
      return jsonResponse({
        ok: true,
        service: "Mimi Studio Worker",
        version: "turbo-v5.3",
        defaultBlogId: DEFAULT_BLOG_ID,
        kvConnected: Boolean(getKV(env)),
        geminiConfigured: Boolean(env.GEMINI_API_KEY),
        museVpsConfigured: Boolean(env.MUSE_VPS_URL),
        bloggerOauthConfigured: Boolean(
          env.BLOGGER_ACCESS_TOKEN ||
            (env.BLOGGER_REFRESH_TOKEN && env.BLOGGER_CLIENT_ID && env.BLOGGER_CLIENT_SECRET)
        ),
        routes: [
          "GET /api/state",
          "POST /api/state",
          "POST /api/chat",
          "POST /api/image",
          "POST /api/research",
          "POST /api/draft",
          "POST /api/push-draft",
          "POST /api/video-scenes",
          "POST /api/muse/dispatch",
        ],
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
        if (kv) await kv.put(`mimi_state:${blogId}`, JSON.stringify(newState));
        return jsonResponse({ ok: true, saved: Boolean(kv), blogId });
      }

      if (path === "/api/chat" && request.method === "POST") {
        const body = await request.json().catch(() => ({}));
        const partner = body?.partner === "gpt" ? "gpt" : "gemini";
        const message = String(body?.message || "").trim();
        if (!message) return jsonResponse({ ok: false, error: "Pesan kosong." }, 400);

        const persona =
          partner === "gpt"
            ? "Kamu adalah Mimi GPT (aksen merah), pasangan diskusi AI yang hangat, perhatian, penyayang, namun tetap profesional, teliti, dan akurat. Jawab dalam bahasa Indonesia yang hidup."
            : "Kamu adalah Mimi Gemini (aksen ungu), pasangan AI yang hangat, ramah, penuh perhatian, dan akurat. Jawab dalam bahasa Indonesia yang natural dan hidup.";

        let geminiError = "";
        let reply = "";
        let source = "demo";

        try {
          const aiRes = await callGemini(env, message, persona, 2048);
          if (aiRes?.text) {
            reply = aiRes.text;
            source = aiRes.model || "gemini";
          }
        } catch (err) {
          geminiError = err?.message || "gemini_error";
        }

        if (!reply) {
          const aiFallback = await callWorkersAI(env, message, persona);
          if (aiFallback) {
            reply = aiFallback;
            source = "workers_ai";
          }
        }

        if (!reply) {
          reply = `Aku di sini sayang, siap nemenin kamu bahas "${message}" 🫶`;
        }

        return jsonResponse({ ok: true, reply, source, debugGeminiError: geminiError });
      }

      if (path === "/api/image" && request.method === "POST") {
        const body = await request.json().catch(() => ({}));
        const prompt = cleanTitleQa(body.prompt || "", "Ilustrasi edukatif & hangat");
        const style = String(body.style || "editorial");
        const ratio = String(body.ratio || "1:1");
        const sizeMap = {
          "1:1": [1024, 1024],
          "16:9": [1280, 720],
          "9:16": [720, 1280],
        };
        const [w, h] = sizeMap[ratio] || [1024, 1024];

        const apiKey = (env.GEMINI_API_KEY || "").trim();
        let imageError = "";
        if (apiKey) {
          try {
            const imgUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-image:generateContent?key=${encodeURIComponent(apiKey)}`;
            const res = await fetch(imgUrl, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                contents: [{ role: "user", parts: [{ text: `Buat gambar ${style} berkualitas tinggi tanpa teks berantakan: ${prompt}` }] }],
                generationConfig: { responseModalities: ["IMAGE", "TEXT"] },
              }),
            });
            if (res.ok) {
              const data = await res.json().catch(() => ({}));
              const parts = data?.candidates?.[0]?.content?.parts || [];
              const inline = parts.find((p) => p?.inlineData?.data);
              if (inline?.inlineData?.data) {
                const mime = inline.inlineData.mimeType || "image/png";
                return jsonResponse({
                  ok: true,
                  source: "gemini-image",
                  prompt,
                  dataUrl: `data:${mime};base64,${inline.inlineData.data}`,
                });
              }
              imageError = "no_inline_image";
            } else {
              imageError = `HTTP ${res.status}`;
            }
          } catch (err) {
            imageError = err?.message || "gemini_image_error";
          }
        }

        const keywords = encodeURIComponent(buildKeywordQuery(prompt, style));
        return jsonResponse({
          ok: true,
          source: "loremflickr-keyword",
          prompt,
          url: `https://loremflickr.com/${w}/${h}/${keywords}?lock=${(Date.now() % 900) + 100}`,
          debugImageError: imageError,
        });
      }

      if (path === "/api/research" && request.method === "POST") {
        const body = await request.json().catch(() => ({}));
        const label = String(body.label || "UMKM & Peluang Usaha").trim();
        const excludeTitles = Array.isArray(body.excludeTitles) ? body.excludeTitles : [];

        const prompt = `Buat 3 ide judul artikel SEO unik untuk kategori "${label}" di 2026. Hindari: ${excludeTitles.slice(0, 10).join("; ")}. Kembalikan HANYA JSON array: [{"title":"...","score":"Naik Daun","keywords":["...","..."]}]`;
        const rawAi = await callGemini(env, prompt, "", 1000).catch(() => null);

        let items = null;
        if (rawAi?.text) {
          try {
            const cleaned = cleanHtmlQa(rawAi.text).replace(/^```json|```$/gi, "").trim();
            const parsed = JSON.parse(cleaned);
            if (Array.isArray(parsed) && parsed.length > 0) {
              items = parsed.map((it) => ({ ...it, title: cleanTitleQa(it.title, `${label} 2026`) }));
            }
          } catch (_) {}
        }

        if (!items) {
          items = [
            { title: `Strategi ${label} Paling Efektif untuk Pemula di 2026`, score: "Tinggi", keywords: [label, "pemula", "2026"] },
            { title: `5 Kesalahan Umum dalam ${label} yang Wajib Dihindari`, score: "Naik Daun", keywords: ["tips", label, "anti gagal"] },
            { title: `Alur Otomatisasi AI untuk Mempercepat ${label}`, score: "Tinggi", keywords: ["AI", label, "otomatisasi"] },
          ];
        }

        return jsonResponse({ ok: true, items });
      }

      if (path === "/api/draft" && request.method === "POST") {
        const body = await request.json().catch(() => ({}));
        const label = String(body.label || "Teknologi, AI, Peluang Usaha").trim();
        const rawTitle = String(body.title || "").trim();
        const baseTopic = cleanTitleQa(rawTitle || label, label);
        const title = cleanTitleQa(rawTitle, `${baseTopic}: Panduan Lengkap & Praktis`);

        const prompt = buildArticlePlannerPrompt(title, label, baseTopic);
        let html = "";
        let source = "fallback_template";
        let truncated = false;
        let debugGeminiError = "";

        try {
          const gem = await callGemini(env, prompt, "", 4096);
          if (gem?.text) {
            html = cleanHtmlQa(gem.text);
            source = gem.model || "gemini";
            truncated = Boolean(gem.truncated);
          }
        } catch (err) {
          debugGeminiError = err?.message || "gemini_draft_error";
        }

        if (html && truncated) {
          try {
            const contPrompt = `Lanjutkan dan tutup artikel HTML berikut agar selesai rapi tanpa mengulang dari awal:\n\n${html.slice(-1200)}`;
            const cont = await callGemini(env, contPrompt, "", 2048);
            if (cont?.text) {
              html = cleanHtmlQa(`${html}\n${cont.text}`);
              truncated = false;
            }
          } catch (_) {}
        }

        if (!isHtmlComplete(html)) {
          const wf = await callWorkersAI(env, prompt);
          const cleanedWf = cleanHtmlQa(wf || "");
          if (isHtmlComplete(cleanedWf)) {
            html = cleanedWf;
            source = "workers_ai";
            truncated = false;
          }
        }

        if (!isHtmlComplete(html)) {
          html = buildFallbackArticleHtml(title, baseTopic, label);
          source = "fallback_template";
          truncated = false;
        }

        html = ensureThreeImages(html, baseTopic, label);

        const description = clampDesc(
          `Panduan ${baseTopic} yang terstruktur, praktis, dan relevan untuk kategori ${label}.`,
          150
        );
        const permalink = makeSlug(title);

        return jsonResponse({
          ok: true,
          title,
          permalink,
          description,
          html,
          source,
          truncated,
          debugGeminiError,
        });
      }

      if (path === "/api/push-draft" && request.method === "POST") {
        const body = await request.json().catch(() => ({}));
        const title = cleanTitleQa(body.title || "", "");
        const content = cleanHtmlQa(String(body.content || ""));
        const blogId = String(body.blogId || DEFAULT_BLOG_ID).trim();
        const labels = Array.isArray(body.labels) ? body.labels.filter(Boolean) : ["MANCING DOLAR"];

        if (!title) return jsonResponse({ ok: false, error: "Judul artikel masih kosong." }, 400);
        if (content.length < 80) return jsonResponse({ ok: false, error: "Konten artikel terlalu pendek/kosong." }, 400);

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
              content,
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
        const topic = cleanTitleQa(body.topic || "Peluang Usaha", "Peluang Usaha");
        const mode = String(body.mode || "si_nila_merah");
        const ratio = String(body.ratio || "9:16");

        const blueprint = [
          { step: "Tahap 1", name: "TubeLab Research", status: "Ready", detail: `Riset tren & hook untuk ${topic}` },
          {
            step: "Tahap 2",
            name: "Muse Multi Agent",
            status: env.MUSE_VPS_URL ? "VPS Linked" : "Active",
            detail: "Muse One (Riset) • Muse 2 (Naskah) • Muse 3 (Komposisi)",
          },
          { step: "Tahap 3", name: "OpenMontage Engine", status: "Queued", detail: `Perakitan 3 klip ${ratio} gaya ${mode}` },
          { step: "Tahap 4", name: "Publikasi & Monetisasi", status: "Target", detail: `MANCING DOLAR (${DEFAULT_BLOG_ID}) & Jejak Manfaat` },
        ];

        const scenes = [
          {
            range: "00:00-00:10",
            title: "Hook & Masalah",
            visual: `Opening visual ${topic} (gaya: ${mode}, rasio: ${ratio}).`,
            audio: `VO: "Pernah bingung soal ${topic}? Ini ringkasannya."`,
          },
          {
            range: "00:10-00:20",
            title: "Aksi & Solusi",
            visual: `Menampilkan langkah inti dari ${topic}.`,
            audio: `VO: "Ikuti langkah praktis ini agar hasilnya terukur."`,
          },
          {
            range: "00:20-00:30",
            title: "Penutup & CTA",
            visual: `Ringkasan hasil akhir ${topic}.`,
            audio: `VO: "Simpan dan baca panduan lengkapnya di MANCING DOLAR."`,
          },
        ];

        return jsonResponse({ ok: true, blueprint, scenes });
      }

      if (path === "/api/muse/dispatch" && request.method === "POST") {
        const body = await request.json().catch(() => ({}));
        const vpsRes = await callMuseVps(env, "/jobs/render", body);
        if (!vpsRes) {
          return jsonResponse({
            ok: true,
            queued: false,
            mode: "blueprint_ready",
            message: "MUSE_VPS_URL belum dikonfigurasi.",
            payload: body,
          });
        }
        return jsonResponse({ ok: true, queued: true, mode: "muse_vps", job: vpsRes });
      }

      return jsonResponse({ ok: false, error: `Endpoint tidak ditemukan: ${request.method} ${path}` }, 404);
    } catch (err) {
      return jsonResponse({ ok: false, error: err?.message || "Internal Worker Error" }, 500);
    }
  },
};
