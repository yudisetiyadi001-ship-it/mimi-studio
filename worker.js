const DEFAULT_GEMINI_TEXT_MODEL = "gemini-2.5-flash";
const DEFAULT_GEMINI_IMAGE_MODEL = "gemini-2.5-flash-image";
const BLOGGER_API_BASE = "https://www.googleapis.com/blogger/v3";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Worker-Token, X-Access-Token",
  "Access-Control-Max-Age": "86400",
};

function jsonResponse(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      ...CORS_HEADERS,
      ...extraHeaders,
    },
  });
}

function escapeXml(str = "") {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function stripHtml(html = "") {
  return String(html).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}

function countWords(text = "") {
  const clean = stripHtml(text);
  if (!clean) return 0;
  return clean.split(/\s+/).filter(Boolean).length;
}

function isAuthorized(request, env) {
  const required = (env.WORKER_ACCESS_TOKEN || env.API_ACCESS_TOKEN || "").trim();
  if (!required) return true;

  const authHeader = request.headers.get("Authorization") || "";
  const bearer = authHeader.toLowerCase().startsWith("bearer ") ? authHeader.slice(7).trim() : "";
  const custom = (
    request.headers.get("X-Worker-Token") ||
    request.headers.get("X-Access-Token") ||
    ""
  ).trim();

  return bearer === required || custom === required;
}

function buildAccurateSvgDataUrl(prompt = "", aspect = "16:9", label = "Mimi Studio") {
  const cleanPrompt = stripHtml(prompt).slice(0, 90) || "Ilustrasi edukatif";
  const isPortrait = aspect === "9:16";
  const w = isPortrait ? 720 : 1200;
  const h = isPortrait ? 1280 : 675;

  const lower = cleanPrompt.toLowerCase();
  let palette = ["#0f172a", "#1e3a8a", "#38bdf8"];
  if (lower.includes("nila") || lower.includes("ikan") || lower.includes("air") || lower.includes("bobo")) {
    palette = ["#06283d", "#0e6251", "#48c9b0"];
  } else if (lower.includes("sejarah") || lower.includes("sains") || lower.includes("fakta")) {
    palette = ["#1b1f3b", "#4a2c6d", "#f59e0b"];
  }

  const lines = [];
  const maxChars = isPortrait ? 28 : 44;
  let current = "";
  for (const word of cleanPrompt.split(/\s+/)) {
    if ((current + " " + word).trim().length > maxChars) {
      lines.push(current.trim());
      current = word;
      if (lines.length >= 3) break;
    } else {
      current = (current + " " + word).trim();
    }
  }
  if (current && lines.length < 3) lines.push(current);

  const textSvg = lines
    .map((line, i) => {
      const y = Math.round(h * 0.48 + i * 54);
      return `<text x="${w / 2}" y="${y}" text-anchor="middle" fill="#f8fafc" font-family="system-ui, -apple-system, sans-serif" font-size="${isPortrait ? 34 : 40}" font-weight="700">${escapeXml(line)}</text>`;
    })
    .join("");

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
    <defs>
      <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="${palette[0]}"/>
        <stop offset="55%" stop-color="${palette[1]}"/>
        <stop offset="100%" stop-color="${palette[2]}"/>
      </linearGradient>
    </defs>
    <rect width="${w}" height="${h}" fill="url(#bg)"/>
    <circle cx="${Math.round(w * 0.18)}" cy="${Math.round(h * 0.2)}" r="${Math.round(w * 0.16)}" fill="rgba(255,255,255,0.08)"/>
    <circle cx="${Math.round(w * 0.85)}" cy="${Math.round(h * 0.82)}" r="${Math.round(w * 0.22)}" fill="rgba(255,255,255,0.06)"/>
    <rect x="${Math.round(w * 0.08)}" y="${Math.round(h * 0.34)}" width="${Math.round(w * 0.84)}" height="${Math.round(h * 0.34)}" rx="28" fill="rgba(15,23,42,0.52)" stroke="rgba(255,255,255,0.18)" stroke-width="2"/>
    <text x="${w / 2}" y="${Math.round(h * 0.41)}" text-anchor="middle" fill="#93c5fd" font-family="system-ui, -apple-system, sans-serif" font-size="22" font-weight="600" letter-spacing="2">${escapeXml(label.toUpperCase())}</text>
    ${textSvg}
  </svg>`;

  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

async function fetchWithTimeout(url, options = {}, timeoutMs = 28000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function callGeminiText(env, { systemPrompt, messages, maxOutputTokens = 4096, temperature = 0.7 }) {
  const apiKey = (env.GEMINI_API_KEY || "").trim();
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY belum diatur di Cloudflare Worker.");
  }

  const model = (env.GEMINI_TEXT_MODEL || DEFAULT_GEMINI_TEXT_MODEL).trim();
  const contents = (messages || []).map((m) => ({
    role: m.role === "assistant" ? "model" : "user",
    parts: [{ text: String(m.content || "") }],
  }));

  const payload = {
    contents,
    generationConfig: {
      temperature,
      maxOutputTokens,
    },
  };
  if (systemPrompt) {
    payload.systemInstruction = { parts: [{ text: systemPrompt }] };
  }

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const res = await fetchWithTimeout(
    endpoint,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    },
    35000
  );

  const rawText = await res.text();
  let json = {};
  try {
    json = JSON.parse(rawText);
  } catch {
    json = {};
  }

  if (!res.ok) {
    const msg = json?.error?.message || rawText.slice(0, 240) || `HTTP ${res.status}`;
    throw new Error(`Gemini API gagal (${res.status}): ${msg}`);
  }

  const candidate = json?.candidates?.[0];
  const parts = candidate?.content?.parts || [];
  const text = parts.map((p) => p.text || "").join("").trim();
  const finishReason = candidate?.finishReason || "";
  return { text, finishReason };
}

async function callGeminiImage(env, prompt) {
  const apiKey = (env.GEMINI_API_KEY || "").trim();
  if (!apiKey) return null;

  const model = (env.GEMINI_IMAGE_MODEL || DEFAULT_GEMINI_IMAGE_MODEL).trim();
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const res = await fetchWithTimeout(
    endpoint,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [
          {
            role: "user",
            parts: [
              {
                text: `Buat gambar yang akurat, bersih, realistis atau ilustrasi sesuai subjek tanpa teks watermark, tanpa logo, tanpa tulisan sudut. Subjek: ${prompt}`,
              },
            ],
          },
        ],
        generationConfig: {
          responseModalities: ["IMAGE", "TEXT"],
        },
      }),
    },
    35000
  );

  if (!res.ok) return null;
  const json = await res.json().catch(() => null);
  const parts = json?.candidates?.[0]?.content?.parts || [];
  for (const p of parts) {
    const inline = p.inlineData || p.inline_data;
    if (inline?.data) {
      const mime = inline.mimeType || inline.mime_type || "image/png";
      return `data:${mime};base64,${inline.data}`;
    }
  }
  return null;
}

function sanitizeBalancedHtml(html = "") {
  let out = String(html || "")
    .replace(/```html\s*/gi, "")
    .replace(/```\s*/g, "")
    .trim();

  out = out.replace(/^(<\/(div|p|section|article|h[1-6]|ul|ol|li)>)+/i, "").trim();

  if (out && !/^<(div|article|section|p|h[1-6])/i.test(out)) {
    out = `<p>${out}</p>`;
  }

  const openDivs = (out.match(/<div\b[^>]*>/gi) || []).length;
  const closeDivs = (out.match(/<\/div>/gi) || []).length;
  if (openDivs > closeDivs) {
    out += "</div>".repeat(openDivs - closeDivs);
  }

  return out.trim();
}

function buildFallbackArticleHtml(topic, keyword, periodLabel) {
  const title = topic || keyword || "Panduan Lengkap";
  const kw = keyword || title;
  return `
<article>
  <p>Membahas <strong>${escapeXml(title)}</strong> membutuhkan pendekatan yang praktis, terukur, dan relevan dengan kebutuhan pembaca${periodLabel ? ` pada periode ${escapeXml(periodLabel)}` : ""}. Banyak orang terjebak pada teori yang terlalu umum sehingga sulit diterapkan dalam langkah harian.</p>
  <h2>Memahami Dasar ${escapeXml(kw)}</h2>
  <p>Langkah pertama adalah menyamakan ekspektasi. Fokuslah pada masalah utama yang ingin diselesaikan, lalu pecah menjadi beberapa tahapan kecil yang bisa dievaluasi secara konsisten.</p>
  <ul>
    <li><strong>Tujuan jelas:</strong> tentukan hasil akhir yang ingin dicapai sebelum mulai eksekusi.</li>
    <li><strong>Sumber terverifikasi:</strong> gunakan rujukan yang akurat dan hindari asumsi mentah.</li>
    <li><strong>Iterasi rutin:</strong> perbaiki bagian yang kurang efektif berdasarkan data nyata.</li>
  </ul>
  <h2>Strategi Implementasi Bertahap</h2>
  <p>Setelah fondasi terbentuk, susun alur kerja dari persiapan, pengujian, hingga dokumentasi. Catat hambatan teknis yang paling sering muncul agar proses berikutnya jauh lebih cepat.</p>
  <h3>Kesimpulan</h3>
  <p>Keberhasilan menerapkan <strong>${escapeXml(kw)}</strong> datang dari konsistensi dan ketelitian pada detail kecil. Mulailah dari satu skenario sederhana, ukur hasilnya, lalu kembangkan secara bertahap.</p>
</article>`.trim();
}

function buildPersonaSystemPrompt(persona = "Mimi Gemini") {
  const name = persona === "Mimi GPT" ? "Mimi GPT" : "Mimi Gemini";
  return [
    `Kamu adalah ${name}, partner diskusi kreatif yang hangat, lugas, cerdas, dan natural dalam bahasa Indonesia.`,
    "Gaya bicara: seperti teman ngobrol yang suportif—tidak kaku seperti kamus, tidak lebay, tidak pakai meta-catatan sistem, dan tidak mengarang definisi aneh.",
    "Jika diminta membuat gambar, jawab singkat dan akurat; jika diminta ide artikel/video, berikan struktur yang langsung bisa dipakai.",
  ].join(" ");
}

async function refreshBloggerAccessToken(env) {
  const staticToken = (env.BLOGGER_ACCESS_TOKEN || "").trim();
  const clientId = (env.BLOGGER_CLIENT_ID || env.GOOGLE_CLIENT_ID || "").trim();
  const clientSecret = (env.BLOGGER_CLIENT_SECRET || env.GOOGLE_CLIENT_SECRET || "").trim();
  const refreshToken = (env.BLOGGER_REFRESH_TOKEN || "").trim();

  if (clientId && clientSecret && refreshToken) {
    const body = new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
      grant_type: "refresh_token",
    });

    const res = await fetchWithTimeout(
      "https://oauth2.googleapis.com/token",
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: body.toString(),
      },
      20000
    );

    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json.access_token) {
      throw new Error(
        `Refresh token Blogger gagal (${res.status}): ${json.error_description || json.error || "token tidak valid"}. Perbarui BLOGGER_REFRESH_TOKEN di Cloudflare.`
      );
    }
    return json.access_token;
  }

  if (staticToken) return staticToken;
  throw new Error("Kredensial OAuth Blogger belum lengkap di Cloudflare Worker.");
}

async function handleBloggerDraft(request, env) {
  const payload = await request.json().catch(() => ({}));
  const blogId = (payload.blogId || env.BLOGGER_BLOG_ID || "").trim();
  const title = String(payload.title || "").trim();
  const content = sanitizeBalancedHtml(payload.content || "");
  const labels = Array.isArray(payload.labels)
    ? payload.labels.map((x) => String(x).trim()).filter(Boolean)
    : [];

  if (!blogId) {
    return jsonResponse({ ok: false, error: "Blog ID Blogger belum diisi." }, 400);
  }
  if (!title || !content) {
    return jsonResponse({ ok: false, error: "Judul dan isi artikel wajib ada sebelum kirim draf." }, 400);
  }

  const accessToken = await refreshBloggerAccessToken(env);
  const url = new URL(`${BLOGGER_API_BASE}/blogs/${encodeURIComponent(blogId)}/posts/`);
  url.searchParams.set("isDraft", "true");

  const res = await fetchWithTimeout(
    url.toString(),
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        kind: "blogger#post",
        title,
        content,
        labels: labels.length ? labels : undefined,
      }),
    },
    25000
  );

  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = json?.error?.message || `HTTP ${res.status}`;
    return jsonResponse(
      {
        ok: false,
        code: res.status,
        error: `Blogger API gagal (HTTP ${res.status}): ${msg}`,
        hint:
          res.status === 401
            ? "Token OAuth Blogger kedaluwarsa/tidak valid. Perbarui BLOGGER_REFRESH_TOKEN atau BLOGGER_ACCESS_TOKEN di secret Cloudflare Worker."
            : undefined,
      },
      res.status
    );
  }

  return jsonResponse({
    ok: true,
    id: json.id,
    url: json.url || "",
    status: "DRAFT",
    title: json.title,
  });
}

async function handleChat(request, env) {
  const payload = await request.json().catch(() => ({}));
  const persona = payload.persona === "Mimi GPT" ? "Mimi GPT" : "Mimi Gemini";
  const messages = Array.isArray(payload.messages) ? payload.messages.slice(-16) : [];
  if (!messages.length) {
    return jsonResponse({ ok: false, error: "Pesan kosong." }, 400);
  }

  const { text } = await callGeminiText(env, {
    systemPrompt: buildPersonaSystemPrompt(persona),
    messages,
    maxOutputTokens: 1600,
    temperature: 0.75,
  });

  return jsonResponse({ ok: true, persona, reply: text || "Aku di sini, coba ulangi pertanyaannya ya." });
}

async function handleImage(request, env) {
  const payload = await request.json().catch(() => ({}));
  const prompt = String(payload.prompt || "").trim();
  const aspect = payload.aspect === "9:16" ? "9:16" : "16:9";
  if (!prompt) {
    return jsonResponse({ ok: false, error: "Prompt gambar wajib diisi." }, 400);
  }

  let imageUrl = "";
  let source = "svg-accurate";

  try {
    const generated = await callGeminiImage(env, prompt);
    if (generated) {
      imageUrl = generated;
      source = "gemini-image";
    }
  } catch {
  }

  if (!imageUrl) {
    imageUrl = buildAccurateSvgDataUrl(prompt, aspect, "Mimi Studio");
  }

  return jsonResponse({
    ok: true,
    source,
    imageUrl,
    imageSrc: imageUrl,
  });
}

async function handleArticle(request, env) {
  const payload = await request.json().catch(() => ({}));
  const topic = String(payload.topic || "").trim();
  const keyword = String(payload.keyword || topic).trim();
  const allowYear = Boolean(payload.allowYear);
  const now = new Date();
  const periodLabel = allowYear
    ? now.toLocaleDateString("id-ID", { month: "long", year: "numeric" })
    : "";

  const basePrompt = [
    "Tulis artikel SEO bahasa Indonesia yang lengkap, mendalam, dan terstruktur rapi (target sekitar 1.100–1.500 kata).",
    `Topik: ${topic || keyword}. Kata kunci utama: ${keyword}.`,
    allowYear
      ? `Boleh menyebut periode terkini (${periodLabel}) secara wajar.`
      : "Jangan menyematkan angka tahun pada judul utama kecuali relevan.",
    "Gunakan tag HTML bersih saja: <h2>, <h3>, <p>, <ul>, <li>, <strong>. Jangan pakai ```html atau tag penutup yatim.",
    "Sertakan bagian: Pembuka, Pembahasan Utama, Langkah Praktis, Kesalahan Umum, FAQ singkat, dan Kesimpulan.",
  ].join(" ");

  let html = "";
  let words = 0;

  try {
    const first = await callGeminiText(env, {
      systemPrompt: "Kamu adalah penulis konten SEO Indonesia yang akurat, padat, dan tuntas.",
      messages: [{ role: "user", content: basePrompt }],
      maxOutputTokens: 6144,
      temperature: 0.65,
    });

    html = sanitizeBalancedHtml(first.text);
    words = countWords(html);

    if (words < 550 || first.finishReason === "MAX_TOKENS") {
      const cont = await callGeminiText(env, {
        systemPrompt: "Lanjutkan artikel HTML berikut tanpa mengulang pembuka dan tutup semua tag dengan rapi.",
        messages: [
          { role: "user", content: basePrompt },
          { role: "assistant", content: html },
          {
            role: "user",
            content: "Lanjutkan bagian yang belum selesai (FAQ dan Kesimpulan) hingga tuntas.",
          },
        ],
        maxOutputTokens: 3072,
        temperature: 0.6,
      });
      html = sanitizeBalancedHtml(`${html}\n${cont.text}`);
      words = countWords(html);
    }
  } catch {
    html = "";
  }

  if (countWords(html) < 120) {
    html = buildFallbackArticleHtml(topic, keyword, periodLabel);
    words = countWords(html);
  }

  const imagePrompt = `Ilustrasi editorial bersih dan akurat untuk artikel "${keyword}", pencahayaan natural, tanpa teks watermark`;
  let imageUrl = "";
  try {
    imageUrl = (await callGeminiImage(env, imagePrompt)) || "";
  } catch {
    imageUrl = "";
  }
  if (!imageUrl) {
    imageUrl = buildAccurateSvgDataUrl(keyword, "16:9", "Artikel SEO");
  }

  const metaDescription = stripHtml(html).slice(0, 150);

  return jsonResponse({
    ok: true,
    title: topic || keyword,
    keyword,
    html,
    words,
    metaDescription,
    imageUrl,
  });
}

export default {
  async fetch(request, env) {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, "") || "/";

    if (request.method === "GET" && (path === "/" || path === "/health")) {
      return jsonResponse({
        ok: true,
        service: "panel-draf-mancingdolar",
        version: "turbo-v6.1",
        bloggerConfigured: Boolean(
          env.BLOGGER_BLOG_ID &&
            (env.BLOGGER_ACCESS_TOKEN ||
              (env.BLOGGER_REFRESH_TOKEN && (env.BLOGGER_CLIENT_ID || env.GOOGLE_CLIENT_ID)))
        ),
      });
    }

    if (!isAuthorized(request, env)) {
      return jsonResponse(
        { ok: false, error: "Akses Worker ditolak: token/PIN tidak cocok." },
        401
      );
    }

    try {
      if (request.method === "POST" && path === "/api/chat") {
        return await handleChat(request, env);
      }
      if (request.method === "POST" && path === "/api/image") {
        return await handleImage(request, env);
      }
      if (request.method === "POST" && path === "/api/article") {
        return await handleArticle(request, env);
      }
      if (request.method === "POST" && (path === "/api/blogger/draft" || path === "/api/draft")) {
        return await handleBloggerDraft(request, env);
      }

      return jsonResponse({ ok: false, error: `Route tidak ditemukan: ${path}` }, 404);
    } catch (err) {
      return jsonResponse(
        { ok: false, error: err?.message || "Terjadi kesalahan internal pada Worker." },
        500
      );
    }
  },
};
