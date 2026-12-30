// worker.js — Backend Mimi Studio (Cloudflare Worker — Turbo v6.2.19)
// Target: panel-draf-mancingdolar | Blog ID: 5311722365786938603
// Catatan: getBloggerAccessToken & /api/push-draft dipertahankan utuh.

const DEFAULT_BLOG_ID = "5311722365786938603";
const SLOGAN = "BERKARYA DENGAN MAKNA, MEMBERI MANFAAT";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Requested-With",
  "Access-Control-Max-Age": "86400",
};

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...CORS_HEADERS },
  });
}

function getKV(env) {
  return env.MIMI_KV || env.OAUTH_KV || null;
}

function withTimeout(promise, ms = 12000, label = "timeout") {
  let timer;
  const timeoutPromise = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(label)), ms);
  });
  return Promise.race([promise, timeoutPromise]).finally(() => clearTimeout(timer));
}

function escapeHtmlAttr(str = "") {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function countWords(html = "") {
  const plain = String(html || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  return plain ? plain.split(" ").filter(Boolean).length : 0;
}

function ensureClosingOrder(html = "") {
  const out = String(html || "").trim();
  const kesMatch = out.match(/<h3[^>]*>\s*Kesimpulan\b[\s\S]*?(?=<h3[^>]*>\s*FAQ\b|$)/i);
  const faqMatch = out.match(/<h3[^>]*>\s*FAQ\b[\s\S]*$/i);
  if (kesMatch && faqMatch) {
    const kesIdx = out.search(/<h3[^>]*>\s*Kesimpulan\b/i);
    const faqIdx = out.search(/<h3[^>]*>\s*FAQ\b/i);
    if (faqIdx < kesIdx) {
      const prefix = out.slice(0, faqIdx).trim();
      return `${prefix}\n${kesMatch[0].trim()}\n${faqMatch[0].trim()}`;
    }
  }
  return out;
}

async function callWorkersAIText(env, prompt, maxTokens = 2200) {
  if (!env?.AI || typeof env.AI.run !== "function") return null;
  const res = await withTimeout(
    env.AI.run("@cf/meta/llama-3.1-8b-instruct", {
      messages: [{ role: "user", content: prompt }],
      max_tokens: maxTokens,
      temperature: 0.65,
    }),
    11000,
    "workers_ai_timeout"
  );
  const text = res?.response || res?.result?.response || "";
  return text ? String(text).trim() : null;
}

async function callGeminiTextOnce(env, prompt, maxOutputTokens = 3072) {
  const apiKey = (env.GEMINI_API_KEY || "").trim();
  if (!apiKey) return null;
  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`;
  const res = await withTimeout(
    fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: { temperature: 0.65, maxOutputTokens },
      }),
    }),
    12000,
    "gemini_timeout"
  );
  if (!res.ok) throw new Error(`gemini_HTTP_${res.status}`);
  const data = await res.json();
  const text = data?.candidates?.[0]?.content?.parts?.map((p) => p?.text || "").join("") || "";
  return text.trim() || null;
}

async function generateFluxImageFast(env, prompt) {
  if (!env?.AI || typeof env.AI.run !== "function") return "";
  const safePrompt = String(prompt || "Editorial illustration")
    .replace(/\b(sexy|nsfw|nude|naked|tampil berani)\b/gi, "confident elegant")
    .slice(0, 140);
  const res = await withTimeout(
    env.AI.run("@cf/black-forest-labs/flux-1-schnell", { prompt: `${safePrompt}, clean photography, no text` }),
    10000,
    "flux_timeout"
  );
  if (res instanceof ArrayBuffer || ArrayBuffer.isView(res)) {
    const bytes = res instanceof ArrayBuffer ? new Uint8Array(res) : new Uint8Array(res.buffer, res.byteOffset, res.byteLength);
    let bin = "";
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return `data:image/jpeg;base64,${btoa(bin)}`;
  }
  const b64 = res?.image || res?.result?.image || "";
  return b64 ? `data:image/jpeg;base64,${b64}` : "";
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
    if (allowStaticFallback && staticToken) return { token: staticToken, mode: "access_token_fallback" };
    return { token: null, mode: "refresh_failed", reason: data?.error_description || data?.error || "refresh_failed" };
  }

  if (allowStaticFallback && staticToken) return { token: staticToken, mode: "access_token" };
  return { token: null, mode: "missing", reason: "OAuth Blogger belum lengkap." };
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, "") || "/";
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS_HEADERS });

    if (path === "/" && request.method === "GET") {
      return jsonResponse({
        ok: true,
        service: "Mimi Studio Worker",
        version: "turbo-v6.2.19",
        defaultImageCount: 2,
        slogan: SLOGAN,
      });
    }

    const kv = getKV(env);

    if (path === "/api/draft" && request.method === "POST") {
      const body = await request.json().catch(() => ({}));
      const label = String(body.label || "MANCING DOLAR").trim();
      const topic = String(body.title || label).trim();
      const includeImages = body.includeImages !== false;
      const imageCount = Math.min(3, Math.max(0, Number(body.imageCount ?? 2)));

      const prompt = `Tulis artikel HTML Bahasa Indonesia yang tajam untuk kategori "${label}" dengan topik "${topic}". Wajib ada <h2>, 3 subjudul <h3>, kotak hijau Tips Praktis, <h3>Kesimpulan</h3> + kotak biru Ringkasan Penutup, lalu <h3>FAQ</h3> (3 tanya jawab). Tanpa markdown.`;

      let html = "";
      let source = "fallback_fast";
      try {
        html = (await callWorkersAIText(env, prompt, 2200)) || "";
        if (html) source = "workers-ai";
      } catch (_) {}

      if (!html) {
        try {
          html = (await callGeminiTextOnce(env, prompt, 2800)) || "";
          if (html) source = "gemini";
        } catch (_) {}
      }

      if (!html) {
        html = `<h2>${escapeHtmlAttr(topic)}</h2><p>Panduan ringkas ${escapeHtmlAttr(label)}.</p><h3>Kesimpulan</h3><p>Mulai bertahap.</p><h3>FAQ</h3><p><strong>Apakah aman?</strong><br>Ya, mulai dari skala kecil.</p>`;
      }

      html = ensureClosingOrder(html.replace(/^```html|```$/gi, "").trim());

      const imageSources = [];
      if (includeImages && imageCount > 0) {
        const prompts = [
          `${topic} editorial hero scene ${label}`,
          `${topic} visual analysis workflow ${label}`,
          `${topic} real world case study ${label}`,
        ].slice(0, imageCount);

        const imgs = await Promise.all(
          prompts.map((p) => generateFluxImageFast(env, p).catch(() => ""))
        );
        const figures = imgs
          .filter(Boolean)
          .map((src, i) => `<figure style="margin:16px 0;"><img src="${src}" alt="${escapeHtmlAttr(topic)}" style="width:100%;height:auto;border-radius:8px;" /><figcaption style="font-size:12px;color:#475569;">Ilustrasi ${i + 1}: ${escapeHtmlAttr(topic)}</figcaption></figure>`)
          .join("\n");
        if (figures) html = `${figures}\n${html}`;
        imageSources.push(...imgs.map((s) => (s ? "workers-ai-flux" : "skipped")));
      }

      const wordCount = countWords(html);
      return jsonResponse({
        ok: true,
        title: topic.slice(0, 74),
        description: `${topic} — panduan praktis ${label}.`.slice(0, 150),
        html,
        wordCount,
        imageCount,
        imageSources,
        source,
      });
    }

    if (path === "/api/push-draft" && request.method === "POST") {
      const body = await request.json().catch(() => ({}));
      const title = String(body.title || "").trim();
      const content = String(body.content || "").trim();
      const blogId = String(body.blogId || DEFAULT_BLOG_ID).trim();
      const labels = Array.isArray(body.labels) ? body.labels.filter(Boolean) : ["MANCING DOLAR"];
      if (!title || content.length < 20) return jsonResponse({ ok: false, error: "Judul/konten belum valid." }, 400);

      const authRes = await getBloggerAccessToken(env, kv, true);
      if (!authRes.token) return jsonResponse({ ok: false, needsOauth: true, error: authRes.reason }, 412);

      const res = await fetch(`https://www.googleapis.com/blogger/v3/blogs/${encodeURIComponent(blogId)}/posts/?isDraft=true`, {
        method: "POST",
        headers: { Authorization: `Bearer ${authRes.token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ kind: "blogger#post", blog: { id: blogId }, title, content, labels }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) return jsonResponse({ ok: false, error: json?.error?.message || `HTTP ${res.status}` }, res.status);
      return jsonResponse({ ok: true, postId: json.id || "", url: json.url || "", blogId });
    }

    return jsonResponse({ ok: false, error: "Endpoint tidak ditemukan." }, 404);
  },
};
