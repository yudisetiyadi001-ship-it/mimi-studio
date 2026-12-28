// worker.js — Backend Mimi Studio (Cloudflare Worker)
// Target: panel-draf-mancingdolar | Blog ID: 5311722365786938603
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

// SARAF AI 1: Gemini dengan model fallback & timeout aman
async function callGemini(env, prompt, systemInstruction = "", maxOutputTokens = 3600) {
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
          temperature: 0.65,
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
        lastError = new Error(`${model} HTTP ${res.status}: ${errText.slice(0, 140)}`);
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

// AGENT AI: Sanitasi ketat (buang vbnetphphtml, <blog-post>, <blog-header>, <blog-body>, code fences)
function cleanHtmlQa(raw = "") {
  let out = String(raw || "").trim();

  if (out.startsWith("{") && out.includes('"html"')) {
    try {
      const parsed = JSON.parse(out);
      if (parsed?.html) out = String(parsed.html);
    } catch (_) {}
  }

  // Jika dibungkus <blog-body>...</blog-body>, ekstrak isinya agar tidak membawa tag XML palsu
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

  // Tutup tag terbuka yang umum jika terpotong
  if (!/<\/(p|ul|ol|div|h3)>/i.test(out) && out.length > 0) {
    out = `<p>${out}</p>`;
  }

  return out.trim();
}

function isHtmlComplete(html = "") {
  const plainLen = html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().length;
  const hasClosing = /<\/(p|ul|ol|div|h3)>/i.test(html);
  const hasStructure = /<h[23][^>]*>/i.test(html) && /kesimpulan|faq|tips/i.test(html);
  return plainLen >= 480 && hasClosing && hasStructure;
}

function buildAccurateMediaSlots(baseTopic) {
  const slugTopic = encodeURIComponent(
    String(baseTopic || "peluang-usaha")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .slice(0, 36)
  );
  return [
    {
      slot: "hero",
      label: "Foto 1",
      query: `${baseTopic} editorial hero`,
      url: `https://picsum.photos/seed/${slugTopic}-hero/1280/720`,
      alt: `${baseTopic} - Ilustrasi Utama`,
    },
    {
      slot: "section_2",
      label: "Foto 2",
      query: `${baseTopic} step by step workflow`,
      url: `https://picsum.photos/seed/${slugTopic}-proses/1280/720`,
      alt: `${baseTopic} - Alur & Langkah Praktis`,
    },
    {
      slot: "section_3",
      label: "Foto 3",
      query: `${baseTopic} growth analytics`,
      url: `https://picsum.photos/seed/${slugTopic}-peluang/1280/720`,
      alt: `${baseTopic} - Peluang & Manfaat`,
    },
  ];
}

function buildFallbackArticleHtml(title, baseTopic, label, mediaSlots = []) {
  const hero = mediaSlots[0]?.url || "";
  const proc = mediaSlots[1]?.url || "";
  return `
<h2>${title}</h2>
${hero ? `<figure style="margin:14px 0;"><img src="${hero}" alt="${baseTopic}" style="width:100%;border-radius:10px;" /></figure>` : ""}
<p>Dengan semangat <strong>“Berkarya dengan Makna, Memberi Manfaat”</strong>, panduan tentang <strong>${baseTopic}</strong> ini disusun agar pembaca di <strong>MANCING DOLAR</strong> dan <strong>Jejak Manfaat</strong> mendapat langkah yang utuh, terukur, dan siap dieksekusi.</p>
<h3>1. Fondasi &amp; Riset Audiens</h3>
<p>Sebelum menulis atau memproduksi konten tentang <strong>${baseTopic}</strong>, petakan masalah utama pembaca, kata kunci turunan, serta sudut pandang yang membedakannya dari artikel lama.</p>
<h3>2. Eksekusi Bertahap &amp; Struktur SEO</h3>
${proc ? `<figure style="margin:14px 0;"><img src="${proc}" alt="Proses ${baseTopic}" style="width:100%;border-radius:10px;" /></figure>` : ""}
<ul>
  <li>Gunakan judul dan subjudul yang jelas agar pembaca langsung menangkap manfaat inti.</li>
  <li>Sisipkan contoh nyata, checklist, dan alur kerja yang bisa diulang di HP.</li>
  <li>Jaga konsistensi istilah agar klaster topik <strong>${label}</strong> makin kuat di indeks pencarian.</li>
</ul>
<h3>3. Evaluasi, Retensi &amp; Distribusi</h3>
<p>Pantau waktu baca, CTR, dan kualitas draf sebelum dipublikasikan. Pecah satu artikel panjang menjadi 3 klip pendek (Hook, Aksi, Penutup) untuk memperluas jangkauan.</p>
<div style="background:#eef7f0;border-left:4px solid #2e7d32;padding:14px 16px;margin:18px 0;border-radius:6px;">
  <p style="margin:0 0 8px 0;font-weight:700;color:#1b5e20;">Tips &amp; Catatan Penting:</p>
  <ol style="margin:0;padding-left:20px;line-height:1.6;">
    <li>Pastikan draf HTML bersih tanpa sisa tag template atau potongan kode.</li>
    <li>Selaraskan meta deskripsi (maksimal 150 karakter) dengan isi paragraf pembuka.</li>
    <li>Simpan riwayat judul agar tidak terjadi duplikasi topik di blog.</li>
  </ol>
</div>
<h3>Kesimpulan</h3>
<p>Karya yang bertahan lama pada topik <strong>${baseTopic}</strong> lahir dari kejelasan arah, validasi QA sebelum kirim, dan manfaat nyata bagi pembaca.</p>
<div style="background:#f3f8f4;border-left:4px solid #e09b2d;padding:14px 16px;margin:18px 0;border-radius:6px;">
  <p style="margin:0 0 8px 0;font-weight:700;color:#1f5132;">Ruang Manfaat &amp; Referensi</p>
  <ul style="margin:0;padding-left:20px;line-height:1.6;">
    <li>Kategori / Label: <strong>${label}</strong></li>
    <li>Target Draf: Blog ID <strong>${DEFAULT_BLOG_ID}</strong> (MANCING DOLAR &amp; Jejak Manfaat)</li>
  </ul>
</div>
<h3>FAQ</h3>
<p><strong>Bagaimana cara memulai ${baseTopic} tanpa cepat kehabisan ide?</strong><br>Gunakan riset tren mingguan, simpan riwayat judul agar tidak duplikat, dan pecah satu artikel panjang menjadi beberapa klip singkat.</p>
<p><strong>Kapan artikel siap dikirim ke draf Blogger?</strong><br>Setelah lolos cek QA (memiliki kesimpulan, kotak manfaat, FAQ, dan panjang konten memadai).</p>`.trim();
}

function buildArticlePlannerPrompt(title, label, baseTopic) {
  return `
Kamu adalah Otak AI redaksi MANCING DOLAR & Jejak Manfaat.
Tulis artikel blog HTML berbahasa Indonesia yang lengkap, runtut, tidak terpotong, dan bernilai tinggi untuk judul: "${title}" (Label: "${label}", Topik inti: "${baseTopic}").
Aturan wajib:
1. Selaras dengan slogan "BERKARYA DENGAN MAKNA, MEMBERI MANFAAT".
2. DILARANG menulis tag XML/Blogger seperti <blog-post>, <blog-header>, <blog-body>, atau awalan vbnet/php/html.
3. Susunan HTML WAJIB lengkap sampai akhir:
   - <h2> judul segar & SEO
   - Paragraf pembuka + 3 subjudul <h3> (langkah praktis, strategi, evaluasi)
   - Kotak Tips: <div style="background:#eef7f0;border-left:4px solid #2e7d32;padding:14px 16px;margin:18px 0;border-radius:6px;">...</div>
   - <h3>Kesimpulan</h3>
   - Kotak Manfaat: <div style="background:#f3f8f4;border-left:4px solid #e09b2d;padding:14px 16px;margin:18px 0;border-radius:6px;">...</div>
   - <h3>FAQ</h3> (minimal 2 tanya jawab lengkap)
4. Keluarkan HANYA HTML bersih tanpa \`\`\`html.`;
}

// Blogger OAuth Helper + Refresh Token Diagnosis
async function getBloggerAccessToken(env, kv) {
  if (env.BLOGGER_ACCESS_TOKEN && String(env.BLOGGER_ACCESS_TOKEN).trim()) {
    return { token: String(env.BLOGGER_ACCESS_TOKEN).trim(), mode: "access_token" };
  }
  const refreshToken = (env.BLOGGER_REFRESH_TOKEN || "").trim();
  const clientId = (env.BLOGGER_CLIENT_ID || "").trim();
  const clientSecret = (env.BLOGGER_CLIENT_SECRET || "").trim();
  if (!refreshToken || !clientId || !clientSecret) {
    return { token: null, mode: "missing", reason: "BLOGGER_ACCESS_TOKEN atau REFRESH_TOKEN/CLIENT_ID/SECRET belum lengkap." };
  }

  if (kv) {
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
  if (!res.ok || !data.access_token) {
    return {
      token: null,
      mode: "refresh_failed",
      reason: data?.error_description || data?.error || `OAuth refresh HTTP ${res.status}`,
    };
  }

  if (kv) {
    const expiresAt = Date.now() + (Number(data.expires_in || 3500) * 1000);
    await kv.put("blogger_access_token_cache", JSON.stringify({ token: data.access_token, expiresAt })).catch(() => {});
  }
  return { token: data.access_token, mode: "refreshed" };
}

// MUSE VPS BRIDGE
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
        version: "turbo-v4",
        defaultBlogId: DEFAULT_BLOG_ID,
        kvConnected: Boolean(getKV(env)),
        geminiConfigured: Boolean(env.GEMINI_API_KEY),
        museVpsConfigured: Boolean(env.MUSE_VPS_URL),
        bloggerOauthConfigured: Boolean(
          env.BLOGGER_ACCESS_TOKEN || (env.BLOGGER_REFRESH_TOKEN && env.BLOGGER_CLIENT_ID && env.BLOGGER_CLIENT_SECRET)
        ),
        routes: [
          "GET /api/state",
          "POST /api/state",
          "POST /api/chat",
          "POST /api/research",
          "POST /api/draft",
          "POST /api/media",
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
            ? "Kamu adalah Mimi GPT (aksen merah), asisten AI strategis yang tajam, terstruktur, dan fokus pada SEO, monetisasi, serta alur kerja praktis dalam bahasa Indonesia."
            : "Kamu adalah Mimi Gemini (aksen ungu), asisten AI kreatif yang ramah, praktis, dan membantu ide blog MANCING DOLAR, Jejak Manfaat, serta video Si Nila Merah dalam bahasa Indonesia.";

        let geminiError = "";
        let reply = "";
        let source = "demo";

        try {
          const aiRes = await callGemini(env, message, persona, 1600);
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
          reply =
            `[Mode Demo - ${geminiError || "GEMINI_API_KEY belum aktif"}]\n\n` +
            `Rencana untuk "${message}":\n` +
            `1. Riset sudut pandang di Radar Tren.\n` +
            `2. Susun artikel HTML lengkap + QA di Produksi Artikel.\n` +
            `3. Pecah jadi 3 klip 9:16 di Produksi Video.`;
        }

        return jsonResponse({ ok: true, reply, source, debugGeminiError: geminiError });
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
        const title = cleanTitleQa(rawTitle, `${baseTopic}: Panduan Praktis & Strategi Bernilai untuk Pembaca`);

        const mediaSlots = buildAccurateMediaSlots(baseTopic);
        const prompt = buildArticlePlannerPrompt(title, label, baseTopic);

        let html = "";
        let source = "fallback_template";
        let truncated = false;

        try {
          const gem = await callGemini(env, prompt, "", 4096);
          if (gem?.text) {
            html = cleanHtmlQa(gem.text);
            source = gem.model || "gemini";
            truncated = Boolean(gem.truncated);
          }
        } catch (_) {}

        if (html && (truncated || !isHtmlComplete(html))) {
          try {
            const contPrompt = `Lanjutkan dan tutup artikel HTML berikut agar benar-benar utuh (sertakan Kesimpulan, kotak manfaat, dan FAQ jika belum ada), tanpa mengulang dari awal dan tanpa tag XML/Blogger:\n\n${html.slice(-1400)}`;
            const cont = await callGemini(env, contPrompt, "", 2048);
            if (cont?.text) {
              html = cleanHtmlQa(`${html}\n${cleanHtmlQa(cont.text)}`);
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
          html = buildFallbackArticleHtml(title, baseTopic, label, mediaSlots);
          source = "fallback_template";
          truncated = false;
        }

        const description = clampDesc(
          `Panduan lengkap ${baseTopic}: langkah praktis, tips penting, dan FAQ untuk berkarya dengan makna serta memberi manfaat.`,
          150
        );
        const permalink = makeSlug(title);

        return jsonResponse({
          ok: true,
          title,
          permalink,
          description,
          html,
          mediaSlots,
          source,
          truncated,
        });
      }

      if (path === "/api/media" && request.method === "POST") {
        const body = await request.json().catch(() => ({}));
        const slot = String(body.slot || "hero");
        const topic = cleanTitleQa(body.topic || "peluang usaha", "peluang usaha");
        const seed = encodeURIComponent(`${topic}-${slot}-${Date.now()}`.slice(0, 50));
        return jsonResponse({
          ok: true,
          slot,
          url: `https://picsum.photos/seed/${seed}/1280/720`,
          alt: `${topic} (${slot})`,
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

        const authRes = await getBloggerAccessToken(env, kv);
        if (!authRes.token) {
          return jsonResponse({
            ok: false,
            needsOauth: true,
            blogId,
            oauthMode: authRes.mode,
            error: `OAuth Blogger belum valid (${authRes.reason}). Set BLOGGER_ACCESS_TOKEN atau BLOGGER_REFRESH_TOKEN + CLIENT_ID/SECRET.`,
          }, 412);
        }

        const apiUrl = `https://www.googleapis.com/blogger/v3/blogs/${encodeURIComponent(blogId)}/posts/?isDraft=true`;
        const bgRes = await fetch(apiUrl, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${authRes.token}`,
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

        const bgJson = await bgRes.json().catch(() => ({}));
        if (!bgRes.ok) {
          if (bgRes.status === 401 && kv) {
            await kv.delete("blogger_access_token_cache").catch(() => {});
          }
          return jsonResponse({
            ok: false,
            blogId,
            oauthMode: authRes.mode,
            error: `Blogger API gagal (HTTP ${bgRes.status}): ${bgJson?.error?.message || "Cek scope/token OAuth"}`,
          }, bgRes.status);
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
          { step: "Tahap 2", name: "Muse Multi Agent", status: env.MUSE_VPS_URL ? "VPS Linked" : "Active", detail: "Muse One (Riset) • Muse 2 (Naskah) • Muse 3 (Komposisi)" },
          { step: "Tahap 3", name: "OpenMontage Engine", status: "Queued", detail: `Perakitan 3 klip ${ratio} gaya ${mode}` },
          { step: "Tahap 4", name: "Publikasi & Monetisasi", status: "Target", detail: `MANCING DOLAR (${DEFAULT_BLOG_ID}) & Jejak Manfaat` },
        ];

        const scenes = [
          {
            range: "00:00-00:10",
            title: "Hook & Masalah",
            visual: `Opening visual ${topic} (gaya: ${mode}, rasio: ${ratio}). Karakter menatap kamera dengan ekspresi penasaran.`,
            audio: `VO: "Pernah bingung soal ${topic}? Ini rahasia cepatnya!"`,
          },
          {
            range: "00:10-00:20",
            title: "Aksi & Solusi",
            visual: `Menampilkan langkah inti dari ${topic} dengan transisi cepat dan teks poin di layar.`,
            audio: `VO: "Cukup ikuti 3 langkah praktis ini supaya hasilnya langsung terlihat."`,
          },
          {
            range: "00:20-00:30",
            title: "Penutup & CTA",
            visual: `Ringkasan hasil akhir ${topic} dan ajakan membaca panduan lengkap di blog.`,
            audio: `VO: "Simpan video ini dan cek artikel lengkapnya di MANCING DOLAR!"`,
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
            message: "MUSE_VPS_URL belum dikonfigurasi. Payload job siap dikirim saat VPS aktif.",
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
