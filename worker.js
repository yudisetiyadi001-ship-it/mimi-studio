// worker.js — Backend Mimi Studio (Cloudflare Worker — Turbo v6.2.25)
// Target: panel-draf-mancingdolar | Blog ID: 5311722365786938603
// Slogan: BERKARYA DENGAN MAKNA, MEMBERI MANFAAT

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

const FAQ_BOX_HTML = `
<div style="background:#f8fafc;border:1px solid #cbd5e1;border-left:4px solid #0f766e;padding:14px 16px;margin:18px 0;border-radius:6px;">
  <h3 style="margin:0 0 10px 0;color:#0f172a;">FAQ</h3>
  <p style="margin:0 0 8px 0;"><strong>Apakah topik ini cocok untuk pemula?</strong><br>Ya, karena langkahnya bertahap dan bisa diuji dari skala kecil.</p>
  <p style="margin:0 0 8px 0;"><strong>Apa kesalahan paling umum saat memulai?</strong><br>Langsung mengejar hasil besar tanpa mencatat kondisi awal dan evaluasi berkala.</p>
  <p style="margin:0;"><strong>Bagaimana menjaga informasi tetap relevan?</strong><br>Perbarui data, aturan, atau catatan lapangan secara rutin sesuai konteks terbaru.</p>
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
    return { periodLabel: clean, year: yrMatch ? yrMatch[1] : "2027", eraLabel: "era 2027 ke depan" };
  }
  return { periodLabel: "2027", year: "2027", eraLabel: "era 2027 ke depan" };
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
  const t = String(raw || "")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return (t || fallback).slice(0, 110);
}

function countWords(html = "") {
  const plain = String(html || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  return plain ? plain.split(" ").filter(Boolean).length : 0;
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
  return sanitizeOrphanDivs(
    String(raw || "")
      .replace(/^```(?:html|xml)?\s*/i, "")
      .replace(/\s*```$/i, "")
      .replace(/<h1>/gi, "<h2>")
      .replace(/<\/h1>/gi, "</h2>")
      .trim()
  );
}

function ensureClosingAndFaq(html = "") {
  let out = sanitizeOrphanDivs(String(html || "").trim());
  if (!/background:#eef7f0/i.test(out)) {
    const h3Idx = out.search(/<h3[^>]*>/i);
    out = h3Idx !== -1 ? `${out.slice(0, h3Idx)}\n${TIPS_BOX_HTML}\n${out.slice(h3Idx)}` : `${out}\n${TIPS_BOX_HTML}`;
  }
  if (!/background:#eef5fb/i.test(out)) {
    out = `${out}\n${SUMMARY_BOX_HTML}`;
  }
  if (!/>\s*FAQ\s*<\/h3>/i.test(out)) {
    out = `${out}\n${FAQ_BOX_HTML}`;
  }
  return out.trim();
}

function buildDomainImagePrompt(topic = "", label = "", style = "editorial") {
  const combined = `${topic} ${label}`.toLowerCase();
  if (/lingkungan|ekologi|hutan|sungai|sampah|daur ulang|kompos|iklim|alam/.test(combined)) {
    return style === "infografis"
      ? "clean aerial view of lush green forest canopy and winding river, natural daylight, no people, no portrait, no text, no watermark"
      : "eco-friendly recycling sorting bins, compost soil, green leaves in morning sunlight, documentary photography, no people, no portrait, no text, no watermark";
  }
  if (/berkebun|kebun|tanaman|tani|sayur|pupuk|kompos|panen/.test(combined)) {
    return "lush organic home garden beds with green vegetables, morning sunlight, no people, no portrait, no text, no watermark";
  }
  if (/kuliner|masak|resep|makanan|olahan|kopi/.test(combined)) {
    return "Indonesian dish plated on ceramic bowl with fresh herbs, food photography, no people, no text, no watermark";
  }
  if (/bandara|pesawat|travel|wisata|nataru|ekonomi/.test(combined)) {
    return "busy international airport terminal at sunset with modern airplanes, editorial photography, no text, no watermark";
  }
  return `${String(topic || label).slice(0, 90)}, documentary editorial photography, no people, no portrait, no text, no watermark`;
}

function sharpenSeoTitle(raw = "", label = "MANCING DOLAR", periodLabel = "2027") {
  const targetYr = "2027";
  let t = cleanTitleQa(raw, label)
    .replace(/\btrending\s*topik\b/gi, "")
    .replace(/^(kupas tuntas|panduan lengkap|mengenal|bahas tuntas)\s+/i, "")
    .replace(/\b202[0-6]\b/g, targetYr)
    .replace(/menjelang\s+desember\s+202[0-6]/gi, `menyambut ${targetYr}`)
    .trim();
  const norm = t.toLowerCase().replace(/[^a-z0-9\s]/g, "").trim();
  const lblNorm = String(label || "").toLowerCase().replace(/[^a-z0-9\s]/g, "").trim();
  if (!norm || norm === lblNorm || norm.length < 12) {
    const base = t || label || "Topik Utama";
    const lower = base.toLowerCase();
    if (/hasil bumi|komoditas|panen|rempah|pertanian|tani/.test(lower)) {
      return `Rantai Pasok ${base} ${targetYr}: Standar Mutu, Harga & Peluang Ekspor`;
    }
    if (/makanan|kuliner|resep|olahan|umkm/.test(lower)) {
      return `Arah Baru ${base} ${targetYr}: Margin Usaha, Kemasan & Daya Saing`;
    }
    if (/lingkungan|ekologi|alam|sampah|daur/.test(lower)) {
      return `Transisi ${base} ${targetYr}: Sirkularitas, Biaya Efektif & Aksi Warga`;
    }
    return `Strategi ${base} ${targetYr}: Peluang Pasar, Risiko & Rencana Eksekusi`;
  }
  return t.slice(0, 82);
}

function buildTopicPhotoQuery(topic = "", label = "") {
  const c = `${topic} ${label}`.toLowerCase();
  if (/hasil bumi|komoditas|panen|rempah|kopi|kakao|porang|jahe/.test(c)) return "harvest,spices,agriculture";
  if (/makanan|kuliner|resep|olahan|umkm|warung|toko/.test(c)) return "food,market,business";
  if (/lingkungan|ekologi|hutan|sungai|sampah|daur|kompos/.test(c)) return "forest,nature,recycling";
  if (/bandara|pesawat|travel|wisata|nataru|ekonomi/.test(c)) return "airport,travel,economy";
  if (/teknologi|ai|digital|data|aplikasi/.test(c)) return "technology,workspace,analytics";
  return "business,strategy,editorial";
}

function buildDomainImageUrls(topic = "", label = "", seed = 101) {
  const tags = buildTopicPhotoQuery(topic, label);
  const safeSeed = `${encodeURIComponent((label || "md").toLowerCase().replace(/[^a-z0-9]+/g, "-"))}-${seed}`;
  // Use loremflickr/picsum topic-keyed URLs without pollinations watermark/portrait drift
  const src = `https://loremflickr.com/1200/675/${tags}?lock=${seed}`;
  const fallbackSrc = `https://picsum.photos/seed/${safeSeed}/1200/675`;
  return { src, fallbackSrc };
}

function attachArticleFigures(html, title, label) {
  let out = sanitizeOrphanDivs(html);
  if ((out.match(/<img\b/gi) || []).length > 0) return out;
  const img1 = buildDomainImageUrls(title, label, 202);
  const img2 = buildDomainImageUrls(`${title} analisis`, label, 303);
  const safeAlt = escapeHtmlAttr(title);
  const fig1 = `<figure style="margin:18px 0;text-align:center;"><img src="${img1.src}" onerror="if(this.dataset.fb){this.style.display='none';}else{this.dataset.fb='1';this.src='${img1.fallbackSrc}';}" alt="${safeAlt}" style="max-width:100%;height:auto;border-radius:8px;" /><figcaption style="font-size:13px;color:#475569;margin-top:6px;">Ilustrasi: ${safeAlt}</figcaption></figure>`;
  const fig2 = `<figure style="margin:20px 0;text-align:center;"><img src="${img2.src}" onerror="if(this.dataset.fb){this.style.display='none';}else{this.dataset.fb='1';this.src='${img2.fallbackSrc}';}" alt="${safeAlt}" style="max-width:100%;height:auto;border-radius:8px;" /><figcaption style="font-size:13px;color:#475569;margin-top:6px;">Visual analisis: ${safeAlt}</figcaption></figure>`;
  const h2End = out.indexOf("</h2>");
  out = h2End !== -1 ? `${out.slice(0, h2End + 5)}\n${fig1}\n${out.slice(h2End + 5)}` : `${fig1}\n${out}`;
  const kesIdx = out.search(/<h3[^>]*>\s*Kesimpulan\b/i);
  out = kesIdx !== -1 ? `${out.slice(0, kesIdx)}\n${fig2}\n${out.slice(kesIdx)}` : `${out}\n${fig2}`;
  return out;
}

async function callWorkersAI(env, prompt, maxTokens = 3200, temperature = 0.65) {
  if (!env?.AI || typeof env.AI.run !== "function") return null;
  for (const model of ["@cf/meta/llama-3.1-8b-instruct", "@cf/mistral/mistral-7b-instruct-v0.1"]) {
    try {
      const res = await withTimeout(
        env.AI.run(model, { messages: [{ role: "user", content: prompt }], max_tokens: maxTokens, temperature }),
        11000,
        "workers_ai_timeout"
      );
      const text = res?.response || res?.result?.response || "";
      if (text && String(text).trim()) return { text: String(text).trim(), model };
    } catch (_) {}
  }
  return null;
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
        if (parsed.token && Date.now() < (parsed.expiresAt || 0) - 60000) return { token: parsed.token, mode: "kv_cache" };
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
      if (kv) await kv.put("blogger_access_token_cache", JSON.stringify({ token: data.access_token, expiresAt: Date.now() + Number(data.expires_in || 3500) * 1000 })).catch(() => {});
      return { token: data.access_token, mode: "refreshed" };
    }
    if (allowStaticFallback && staticToken) return { token: staticToken, mode: "access_token_fallback" };
    return { token: null, mode: "refresh_failed", reason: data?.error_description || data?.error || "OAuth refresh gagal" };
  }
  if (allowStaticFallback && staticToken) return { token: staticToken, mode: "access_token" };
  return { token: null, mode: "missing", reason: "Token OAuth Blogger belum lengkap." };
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, "") || "/";
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS_HEADERS });
    if (path === "/" && request.method === "GET") {
      return jsonResponse({ ok: true, service: "Mimi Studio Worker", version: "turbo-v6.2.27", slogan: SLOGAN, defaultBlogId: DEFAULT_BLOG_ID });
    }
    if (path.startsWith("/api/") && !isAuthorized(request, env)) {
      return jsonResponse({ ok: false, error: "Unauthorized" }, 401);
    }

    const kv = getKV(env);
    try {
      if (path === "/api/draft" && request.method === "POST") {
        const body = await request.json().catch(() => ({}));
        const label = String(body.label || "Trending Topik").trim();
        const { periodLabel } = getCurrentPeriodInfo(body.currentPeriod);
        const title = sharpenSeoTitle(body.title || label, label, periodLabel);
        const prompt = `Tulis artikel HTML berbahasa Indonesia yang tajam, mendalam, minimal 900 kata untuk blog MANCING DOLAR (${periodLabel}). Judul: "${title}", Label: "${label}". Gunakan <h2> judul, 4 subjudul <h3> (masing-masing minimal 2 paragraf dan daftar <ul>), lalu <h3>Kesimpulan</h3>. Tanpa markdown, tanpa tag <h1>, tanpa watermark.`;

        const ai = await callWorkersAI(env, prompt, 3600, 0.65);
        let html = ai?.text ? cleanHtmlQa(ai.text) : "";
        if (countWords(html) < 350) {
          const safeT = escapeHtmlAttr(title);
          const safeL = escapeHtmlAttr(label);
          html = `<h2>${safeT}</h2>
<p>Isu <strong>${safeT}</strong> pada kategori <strong>${safeL}</strong> menuntut perhatian yang lebih terukur memasuki tahun 2027. Pembahasan tidak cukup berhenti pada slogan, melainkan perlu mengurai pemicu di lapangan, beban biaya, serta dampak jangka panjang bagi masyarakat.</p>
<h3>1. Kondisi Aktual & Akar Masalah</h3>
<p>Di berbagai daerah, perubahan pola konsumsi dan tekanan iklim membuat pengelolaan <strong>${safeL}</strong> menghadapi tantangan ganda. Ketidakselarasan antara regulasi, infrastruktur dasar, dan kebiasaan harian sering memperlebar jarak antara rencana dan hasil nyata.</p>
<ul><li>Pemetaan titik rawan belum diperbarui secara berkala.</li><li>Koordinasi lintas pihak masih berjalan parsial.</li><li>Evaluasi dampak sering baru dilakukan setelah masalah membesar.</li></ul>
<h3>2. Dampak Ekonomi & Sosial</h3>
<p>Ketika masalah dibiarkan berlarut, biaya pemulihan selalu lebih mahal dibanding pencegahan. Pelaku usaha kecil, komunitas lokal, dan rumah tangga menjadi pihak pertama yang merasakan imbasnya.</p>
<h3>3. Strategi Eksekusi yang Realistis</h3>
<p>Pendekatan paling masuk akal adalah memulai dari proyek percontohan dengan indikator jelas, anggaran terkontrol, dan pelaporan terbuka agar publik bisa memantau kemajuannya.</p>
<h3>Kesimpulan</h3>
<p>Menjawab tantangan <strong>${safeT}</strong> membutuhkan disiplin data, konsistensi lintas sektor, serta keberanian menghentikan program yang tidak berdampak.</p>`;
        }
        html = attachArticleFigures(html, title, label);
        html = ensureClosingAndFaq(html);

        return jsonResponse({
          ok: true,
          title,
          html,
          wordCount: countWords(html),
          source: ai?.model || "structured_fallback",
        });
      }

      if (path === "/api/push-draft" && request.method === "POST") {
        const body = await request.json().catch(() => ({}));
        const title = cleanTitleQa(body.title || "", "");
        const content = ensureClosingAndFaq(cleanHtmlQa(body.content || ""));
        const blogId = String(body.blogId || DEFAULT_BLOG_ID).trim();
        const labels = Array.isArray(body.labels) ? body.labels.filter(Boolean) : ["Trending Topik"];
        if (!title || content.length < 80) return jsonResponse({ ok: false, error: "Judul atau konten belum valid." }, 400);

        const authRes = await getBloggerAccessToken(env, kv, true);
        if (!authRes.token) return jsonResponse({ ok: false, needsOauth: true, error: authRes.reason }, 412);

        const apiUrl = `https://www.googleapis.com/blogger/v3/blogs/${encodeURIComponent(blogId)}/posts/?isDraft=true`;
        const bgRes = await fetch(apiUrl, {
          method: "POST",
          headers: { Authorization: `Bearer ${authRes.token}`, "Content-Type": "application/json" },
          body: JSON.stringify({ kind: "blogger#post", blog: { id: blogId }, title, content, labels }),
        });
        const bgJson = await bgRes.json().catch(() => ({}));
        if (!bgRes.ok) return jsonResponse({ ok: false, error: bgJson?.error?.message || `HTTP ${bgRes.status}` }, bgRes.status);

        return jsonResponse({ ok: true, message: "Draf asli tersimpan di Blogger.", postId: bgJson.id || "", url: bgJson.url || "", blogId });
      }

      return jsonResponse({ ok: false, error: `Endpoint tidak ditemukan: ${request.method} ${path}` }, 404);
    } catch (err) {
      return jsonResponse({ ok: false, error: err?.message || "Internal Worker Error" }, 500);
    }
  },
};
