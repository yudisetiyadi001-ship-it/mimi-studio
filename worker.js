// worker.js — Backend Mimi Studio (Cloudflare Worker — Turbo v6.3.0)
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
  <p style="margin:0;"><strong>Bagaimana menjaga informasi tetap relevan?</strong><br>Perbarui data, aturan, atau catatan lapangan secara rutin sesuai konteks 2027.</p>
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

function withTimeout(promise, ms = 15000, label = "timeout") {
  let timer;
  const timeoutPromise = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(label)), ms);
  });
  return Promise.race([promise, timeoutPromise]).finally(() => clearTimeout(timer));
}

function getCurrentPeriodInfo(override = "") {
  if (override && String(override).trim()) {
    const clean = String(override).trim().replace(/\b202[0-6]\b/g, "2027");
    return { periodLabel: clean, year: "2027", eraLabel: "era 2027 ke depan" };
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
      .replace(/\b202[0-6]\b/g, "2027")
      .replace(/menjelang\s+desember\s+202[0-6]/gi, "memasuki 2027")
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

function buildSeoTitleAndDesc(rawTitle = "", label = "MANCING DOLAR", includeYear = false, seed = 0) {
  const baseRaw = cleanTitleQa(rawTitle, label)
    .replace(/\btrending\s*topik\b/gi, "")
    .replace(/\b202[0-6]\b/g, "2027")
    .trim();
  const yrSuffix = includeYear ? " 2027" : "";
  const lower = `${baseRaw} ${label}`.toLowerCase();

  const templatesByLabel = {
    aplikasi: [
      `Rekomendasi ${label} Produktivitas${yrSuffix}: Fitur Inti, Biaya & Alternatif`,
      `Cara Memilih ${label} Ringan di HP${yrSuffix}: Performa, Privasi & Efisiensi`,
      `Audit ${label} untuk Kerja Harian${yrSuffix}: Kelebihan, Batasan & Alur Pakai`,
    ],
    informasi: [
      `Bedah ${label} Publik${yrSuffix}: Sumber Valid, Dampak & Cara Verifikasi`,
      `Peta ${label} yang Wajib Dipahami${yrSuffix}: Fakta Kunci & Implikasinya`,
      `Panduan Membaca ${label} Secara Kritis${yrSuffix}: Hindari Hoaks & Bias`,
    ],
    kuliner: [
      `Strategi ${label}${yrSuffix}: Hitung HPP, Kemasan & Repeat Order`,
      `Resep & Standar Porsi ${label}${yrSuffix}: Konsistensi Rasa & Margin`,
    ],
  };

  let title = baseRaw;
  if (title.length < 18 || title.toLowerCase() === label.toLowerCase()) {
    let bank = null;
    if (/aplikasi|software|tools/.test(lower)) bank = templatesByLabel.aplikasi;
    else if (/informasi|berita|edukasi/.test(lower)) bank = templatesByLabel.informasi;
    else if (/kuliner|makanan|resep|olahan|umkm/.test(lower)) bank = templatesByLabel.kuliner;
    if (bank) {
      title = bank[Math.abs(seed) % bank.length];
    } else {
      const generic = [
        `Bedah ${label}${yrSuffix}: Mekanisme, Biaya Nyata & Jebakan Umum`,
        `Panduan Praktis ${label}${yrSuffix}: Checklist Eksekusi & Evaluasi Hasil`,
        `Studi Kasus ${label}${yrSuffix}: Pola Berhasil vs Penyebab Gagal`,
      ];
      title = generic[Math.abs(seed) % generic.length];
    }
  } else if (!includeYear) {
    title = title.replace(/\s*\b202\d\b/g, "").replace(/\s+:/g, ":").trim();
  }

  const desc = `${title.slice(0, 88)} — ringkasan indikator utama, langkah kerja, dan catatan penting untuk ${label}.`;
  return {
    title: title.slice(0, 82),
    description: desc.slice(0, 148),
  };
}

function uint8ToBase64(bytes) {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

async function generateRealImageDataUrl(env, prompt, ratio = "1:1") {
  const cleanPrompt = `${String(prompt || "editorial photography").slice(0, 260)}, sharp focus, natural lighting, no text, no watermark`;
  const width = ratio === "9:16" ? 768 : ratio === "16:9" ? 1280 : 1024;
  const height = ratio === "9:16" ? 1344 : ratio === "16:9" ? 720 : 1024;
  const errors = [];

  if (env?.AI && typeof env.AI.run === "function") {
    try {
      const fluxRes = await withTimeout(
        env.AI.run("@cf/black-forest-labs/flux-1-schnell", { prompt: cleanPrompt }),
        28000,
        "flux_timeout"
      );
      if (fluxRes?.image) {
        const b64 = typeof fluxRes.image === "string"
          ? fluxRes.image
          : uint8ToBase64(new Uint8Array(fluxRes.image));
        return { ok: true, dataUrl: `data:image/jpeg;base64,${b64}`, source: "workers-ai-flux" };
      }
      errors.push("flux_empty_image");
    } catch (err) {
      errors.push(`flux:${err?.message || "err"}`);
    }
  } else {
    errors.push("workers_ai_binding_missing");
  }

  const key = (env.GEMINI_API_KEY || "").trim();
  if (key) {
    try {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-image:generateContent?key=${encodeURIComponent(key)}`;
      const res = await withTimeout(
        fetch(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [{ parts: [{ text: cleanPrompt }] }],
            generationConfig: { responseModalities: ["IMAGE"] },
          }),
        }),
        28000,
        "gemini_image_timeout"
      );
      const data = await res.json().catch(() => ({}));
      const parts = data?.candidates?.[0]?.content?.parts || [];
      const inline = parts.find(p => p?.inlineData?.data)?.inlineData;
      if (res.ok && inline?.data) {
        const mime = inline.mimeType || "image/png";
        return { ok: true, dataUrl: `data:${mime};base64,${inline.data}`, source: "gemini-image" };
      }
      errors.push(`gemini_img:${data?.error?.message || `HTTP ${res.status}`}`);
    } catch (err) {
      errors.push(`gemini_img:${err?.message || "err"}`);
    }
  } else {
    errors.push("gemini_key_missing");
  }

  return { ok: false, dataUrl: "", source: "fallback", error: errors.join(" | ") };
}

async function callWorkersAI(env, prompt, maxTokens = 3600, temperature = 0.65) {
  if (!env?.AI || typeof env.AI.run !== "function") return null;
  for (const model of ["@cf/meta/llama-3.1-8b-instruct", "@cf/mistral/mistral-7b-instruct-v0.1"]) {
    try {
      const res = await withTimeout(
        env.AI.run(model, { messages: [{ role: "user", content: prompt }], max_tokens: maxTokens, temperature }),
        14000,
        "workers_ai_timeout"
      );
      const text = res?.response || res?.result?.response || "";
      if (text && String(text).trim()) return { text: String(text).trim(), model };
    } catch (_) {}
  }
  return null;
}

async function callGemini(env, prompt, maxTokens = 3600, temperature = 0.65) {
  const key = (env.GEMINI_API_KEY || "").trim();
  if (!key) return null;
  try {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(key)}`;
    const res = await withTimeout(
      fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { maxOutputTokens: maxTokens, temperature },
        }),
      }),
      16000,
      "gemini_timeout"
    );
    const data = await res.json().catch(() => ({}));
    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text || "";
    if (res.ok && text.trim()) return { text: text.trim(), model: "gemini-2.5-flash" };
  } catch (_) {}
  return null;
}

async function callWorkersAIDetailed(env, prompt, maxTokens = 3800, temperature = 0.65) {
  if (!env?.AI || typeof env.AI.run !== "function") return { ok: false, error: "workers_ai_binding_missing" };
  const errs = [];
  for (const model of ["@cf/meta/llama-3.1-8b-instruct", "@cf/mistral/mistral-7b-instruct-v0.1"]) {
    try {
      const res = await withTimeout(
        env.AI.run(model, { messages: [{ role: "user", content: prompt }], max_tokens: maxTokens, temperature }),
        22000,
        "workers_ai_timeout"
      );
      const text = res?.response || res?.result?.response || "";
      if (text && String(text).trim()) return { ok: true, text: String(text).trim(), model };
      errs.push(`${model}:empty`);
    } catch (err) {
      errs.push(`${model}:${err?.message || "err"}`);
    }
  }
  return { ok: false, error: errs.join(" | ") };
}

async function callGeminiDetailed(env, prompt, maxTokens = 3800, temperature = 0.65) {
  const key = (env.GEMINI_API_KEY || "").trim();
  if (!key) return { ok: false, error: "gemini_key_missing" };
  try {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(key)}`;
    const res = await withTimeout(
      fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { maxOutputTokens: maxTokens, temperature },
        }),
      }),
      40000,
      "gemini_timeout"
    );
    const data = await res.json().catch(() => ({}));
    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text || "";
    if (res.ok && text.trim()) return { ok: true, text: text.trim(), model: "gemini-2.5-flash" };
    return { ok: false, error: data?.error?.message || `HTTP ${res.status}` };
  } catch (err) {
    return { ok: false, error: err?.message || "gemini_err" };
  }
}

async function generateArticleBody(env, title, label, periodLabel, includeYear) {
  const yearRule = includeYear ? "Boleh menyebut konteks 2027 secara wajar." : "Jangan menempelkan angka tahun di judul; fokus pada prinsip evergreen yang relevan untuk 2027.";
  const prompt = `Tulis artikel HTML berbahasa Indonesia yang sangat detail, bersih, bernilai bisnis/manfaat nyata (target 1100+ kata) sesuai slogan "${SLOGAN}" untuk blog MANCING DOLAR. Judul: "${title}", Label: "${label}". ${yearRule} Struktur wajib: <h2> judul, paragraf pembuka kuat, 4 subjudul <h3> bernomor (1. Peluang & Analisis, 2. Perbandingan Model/Strategi dengan <table>, 3. Rencana Eksekusi 30-60-90 Hari dengan <ul>, 4. Mitigasi Risiko & Skalabilitas), lalu <h3>Kesimpulan</h3>. WAJIB HTML murni saja, tanpa markdown, tanpa codeblock, tanpa tag <h1>, tanpa tag <svg>, tanpa data:image base64.`;

  const gem = await callGeminiDetailed(env, prompt, 4200, 0.55);
  if (gem?.ok && countWords(cleanHtmlQa(gem.text)) >= 220) {
    return { html: cleanHtmlQa(gem.text), source: gem.model, debug: { geminiOk: true, workersAiOk: false } };
  }
  const ai = await callWorkersAIDetailed(env, prompt, 4000, 0.55);
  if (ai?.ok && countWords(cleanHtmlQa(ai.text)) >= 220) {
    return { html: cleanHtmlQa(ai.text), source: ai.model, debug: { workersAiOk: true, geminiOk: false, gemErr: gem?.error || "" } };
  }

  const safeT = escapeHtmlAttr(title);
  const safeL = escapeHtmlAttr(label);
  const isFood = /makanan|kuliner|resep|olahan|porsi|umkm/i.test(`${title} ${label}`);
  const sec1Title = isFood ? "1. Standar Porsi, Gramasi &amp; HPP per Sajian" : "1. Peluang Nilai &amp; Sumber Cuan Nyata";
  const sec1Bullets = isFood
    ? `<li><strong>Timbangan digital wajib:</strong> tetapkan gramasi protein, bumbu, dan kemasan agar margin tidak bocor.</li><li><strong>Varian bundling:</strong> gabungkan menu utama + minuman/pelengkap dengan kenaikan nilai tambah 15–25%.</li><li><strong>Kontrol susut bahan:</strong> catat sisa potong/pre-order harian agar stok tidak mengendap.</li>`
    : `<li><strong>Identifikasi masalah nyata:</strong> pilih kebutuhan harian yang berulang dengan biaya akuisisi rendah.</li><li><strong>Paket bernilai tambah:</strong> kombinasikan panduan, template, atau layanan pendampingan singkat.</li><li><strong>Uji pasar mikro:</strong> validasi 10–20 pembeli awal sebelum menambah stok besar.</li>`;
  const html = `<h2>${safeT}</h2>
<p>Sesuai semangat <strong>${SLOGAN}</strong>, pembahasan <strong>${safeT}</strong> di kategori <strong>${safeL}</strong> diarahkan pada manfaat praktis, ide peluang usaha yang bisa dieksekusi, serta perlindungan margin.</p>
<h3>${sec1Title}</h3>
<p>Banyak usaha kehilangan keuntungan bukan karena kurang pembeli, melainkan karena variasi eksekusi yang tidak terdokumentasi dan biaya tersembunyi yang baru disadari di akhir bulan.</p>
<ul>${sec1Bullets}</ul>
<h3>2. Perbandingan Model Bisnis &amp; Peluang</h3>
<table style="width:100%;border-collapse:collapse;margin:14px 0;font-size:14px;">
  <thead><tr style="background:#f1f5f9;text-align:left;"><th style="border:1px solid #cbd5e1;padding:8px;">Model</th><th style="border:1px solid #cbd5e1;padding:8px;">Keunggulan</th><th style="border:1px solid #cbd5e1;padding:8px;">Cocok Untuk</th><th style="border:1px solid #cbd5e1;padding:8px;">Catatan Risiko</th></tr></thead>
  <tbody>
    <tr><td style="border:1px solid #cbd5e1;padding:8px;">Pre-Order Terukur</td><td style="border:1px solid #cbd5e1;padding:8px;">Minim stok mati</td><td style="border:1px solid #cbd5e1;padding:8px;">Pemula &amp; rumahan</td><td style="border:1px solid #cbd5e1;padding:8px;">Disiplin jadwal kirim</td></tr>
    <tr><td style="border:1px solid #cbd5e1;padding:8px;">Paket Langganan</td><td style="border:1px solid #cbd5e1;padding:8px;">Arus kas berulang</td><td style="border:1px solid #cbd5e1;padding:8px;">Komunitas &amp; lokal</td><td style="border:1px solid #cbd5e1;padding:8px;">Jaga konsistensi mutu</td></tr>
    <tr><td style="border:1px solid #cbd5e1;padding:8px;">Edukasi + Produk</td><td style="border:1px solid #cbd5e1;padding:8px;">Kepercayaan tinggi</td><td style="border:1px solid #cbd5e1;padding:8px;">Kreator &amp; UMKM</td><td style="border:1px solid #cbd5e1;padding:8px;">Kejujuran klaim</td></tr>
  </tbody>
</table>
<h3>3. Langkah Eksekusi 30 Hari</h3>
<p><strong>Minggu 1–2:</strong> susun lembar HPP, foto produk asli tanpa teks menyesatkan, dan siapkan skrip penawaran singkat.</p>
<p><strong>Minggu 3–4:</strong> kumpulkan testimoni nyata, perbaiki titik komplain terbanyak, dan alokasikan sebagian laba untuk cadangan modal.</p>
<h3>4. Mitigasi Risiko &amp; Keberlanjutan</h3>
<p>Hindari perang harga; menangkan loyalitas lewat kejelasan manfaat, ketepatan waktu, dan pelayanan purna jual.</p>
<h3>Kesimpulan</h3>
<p><strong>${safeT}</strong> akan memberi dampak berkelanjutan ketika ide peluang dipadukan dengan disiplin hitung biaya dan kebermanfaatan bagi pembaca.</p>`;
  return { html, source: "structured_fallback_2027", debug: { workersAiOk: false, geminiOk: false, aiErr: ai?.error || "", gemErr: gem?.error || "" } };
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
      return jsonResponse({ ok: true, service: "Mimi Studio Worker", version: "turbo-v6.3.7", slogan: SLOGAN, defaultBlogId: DEFAULT_BLOG_ID });
    }
    if (path.startsWith("/api/") && !isAuthorized(request, env)) {
      return jsonResponse({ ok: false, error: "Unauthorized" }, 401);
    }

    const kv = getKV(env);
    try {
      if (path === "/api/state" && request.method === "GET") {
        const raw = kv ? await kv.get("mimi_studio_state").catch(() => null) : null;
        return jsonResponse({ ok: true, state: raw ? JSON.parse(raw) : {} });
      }
      if (path === "/api/state" && request.method === "POST") {
        const body = await request.json().catch(() => ({}));
        if (kv) await kv.put("mimi_studio_state", JSON.stringify(body)).catch(() => {});
        return jsonResponse({ ok: true, saved: Boolean(kv) });
      }

      if (path === "/api/research" && request.method === "POST") {
        const body = await request.json().catch(() => ({}));
        const label = String(body.label || "Trending Topik").trim();
        const prompt = `Berikan 5 ide artikel SEO 2027 yang tajam untuk kategori "${label}" di blog MANCING DOLAR. Balas JSON array: [{"title":"...","score":"Tinggi","keywords":["..."]}]`;
        const ai = (await callWorkersAI(env, prompt, 1200, 0.7)) || (await callGemini(env, prompt, 1200, 0.7));
        let items = [];
        try {
          const m = (ai?.text || "").match(/\[[\s\S]*\]/);
          if (m) items = JSON.parse(m[0]);
        } catch (_) {}
        if (!Array.isArray(items) || !items.length) {
          items = [
            { title: `Strategi ${label}: Hitung Margin, Biaya Tersembunyi & Eksekusi`, score: "94/100", keywords: [label, "strategi", "efisiensi"] },
            { title: `Kesalahan Fatal di ${label} yang Menggerus Hasil`, score: "91/100", keywords: [label, "audit", "risiko"] },
            { title: `Rencana Kerja 30 Hari untuk Mengoptimalkan ${label}`, score: "89/100", keywords: [label, "SOP", "panduan"] },
          ];
        }
        return jsonResponse({ ok: true, items, source: ai?.model || "fallback" });
      }

      if (path === "/api/chat" && request.method === "POST") {
        const body = await request.json().catch(() => ({}));
        const persona = body.partner === "gpt" ? "Mimi GPT Merah" : "Mimi Gemini Ungu";
        const message = String(body.message || "").trim();
        const history = Array.isArray(body.history) ? body.history.slice(-6) : [];
        const histTxt = history.map(h => `${h.role === "user" ? "User" : persona}: ${String(h.text || "").slice(0, 220)}`).join("\n");
        const prompt = [
          `Kamu adalah ${persona}, pasangan ngobrol yang hangat, singkat, jelas, dan membumi di Mimi Studio (2027).`,
          `Gaya bicara: bahasa Indonesia santai (pakai "aku/kamu" atau "aku/sayang" wajar), tidak kaku, tidak menggurui, tidak sok puitis/filosofis, dan langsung menjawab sapaan/pertanyaan user.`,
          `Jika user menyapa ("malem sayang", "halo", dll), balas sapaan hangat lalu tawarkan 1-2 hal praktis (ide artikel, gambar, atau video).`,
          histTxt ? `Riwayat singkat:\n${histTxt}` : "",
          `Pesan user: ${message}`
        ].filter(Boolean).join("\n\n");
        const ai = (await callWorkersAI(env, prompt, 520, 0.55)) || (await callGemini(env, prompt, 520, 0.55));
        let reply = (ai?.text || "").trim();
        reply = reply
          .replace(/\n*Translation:[\s\S]*$/i, "")
          .replace(/\(Saya sadar bahwa[^)]*\)/gi, "")
          .replace(/sagalah/gi, "adalah")
          .trim();
        return jsonResponse({ ok: true, persona, reply: reply || "Siap, aku di sini. Mau bahas ide artikel, gambar, atau video apa?", source: ai?.model || "fallback" });
      }

      if (path === "/api/image" && request.method === "POST") {
        const body = await request.json().catch(() => ({}));
        const prompt = String(body.prompt || body.topic || "editorial").trim();
        const ratio = String(body.ratio || "1:1").trim();
        const gen = await generateRealImageDataUrl(env, prompt, ratio);
        return jsonResponse({
          ok: gen.ok,
          dataUrl: gen.dataUrl || "",
          imageUrl: gen.dataUrl || "",
          source: gen.source,
          debugImageError: gen.error || "",
        });
      }

      if (path === "/api/video-scenes" && request.method === "POST") {
        const body = await request.json().catch(() => ({}));
        const mode = ALLOWED_VIDEO_MODES[body.mode] ? body.mode : "si_nila_merah";
        const topic = String(body.topic || "Petualangan 2027").trim();
        return jsonResponse({
          ok: true,
          mode,
          source: "turbo-v6.3.7",
          scenes: [
            { range: "0–10d", title: "Hook", visual: `${topic} — pembuka kuat`, prompt: `${topic}, cinematic lighting, no text`, audio: `Mulai bahas ${topic} dengan cara paling jelas.` },
            { range: "10–25d", title: "Isi Utama", visual: `${topic} — contoh nyata`, prompt: `${topic}, practical demonstration, sharp focus`, audio: `Ini poin inti yang menentukan hasil di lapangan.` },
            { range: "25–40d", title: "Penutup", visual: `${topic} — ringkasan aksi`, prompt: `${topic}, clean closing frame`, audio: `${SLOGAN}.` },
          ],
        });
      }

      if (path === "/api/muse/dispatch" && request.method === "POST") {
        return jsonResponse({ ok: true, queued: true, message: "Job masuk antrean Muse VPS.", slogan: SLOGAN });
      }

      if (path === "/api/draft" && request.method === "POST") {
        const body = await request.json().catch(() => ({}));
        const label = String(body.label || "Trending Topik").trim();
        const includeYear = Boolean(body.includeYearInTitle);
        const { periodLabel } = getCurrentPeriodInfo(body.currentPeriod);
        const excludeArr = Array.isArray(body.excludeTitles) ? body.excludeTitles : [];
        const seed = excludeArr.length + label.length;
        const seo = buildSeoTitleAndDesc(body.title || label, label, includeYear, seed);
        const gen = await generateArticleBody(env, seo.title, label, periodLabel, includeYear);
        let html = ensureClosingAndFaq(gen.html);
        let imgDebug = null;
        if (body.includeImages !== false && !/<img\b/i.test(html)) {
          const combined = `${seo.title} ${label}`.toLowerCase();
          const isFoodTopic = /makanan|kuliner|resep|olahan|porsi|umkm|kopi|snack|kue/.test(combined);
          const isTechTopic = /ai|aplikasi|software|digital|seo|blogger|kode|web|data/.test(combined);
          const isAgriTopic = /tani|kebun|budidaya|porang|jahe|maggot|pupuk|ternak|berkebun/.test(combined);
          const heroPrompt = isFoodTopic
            ? `Authentic Indonesian food photography for "${seo.title}", plated dish & fresh ingredients, natural daylight, editorial magazine style`
            : isTechTopic
              ? `Modern digital creator setup showing clean analytics dashboard & notebook, "${seo.title}", crisp editorial photography`
              : isAgriTopic
                ? `Indonesian sustainable agriculture & harvest inspection, "${seo.title}", natural daylight documentary photography`
                : `Documentary editorial photography directly depicting "${seo.title}" in Indonesia, realistic context, no generic stock office`;
          const heroGen = await generateRealImageDataUrl(env, heroPrompt, "16:9");
          imgDebug = { heroSource: heroGen.source, heroErr: heroGen.error || "" };
          if (heroGen.ok && heroGen.dataUrl) {
            const heroImg = `<figure style="margin:14px 0;"><img src="${heroGen.dataUrl}" alt="${escapeHtmlAttr(seo.title)}" style="width:100%;height:auto;border-radius:10px;display:block;" /></figure>`;
            html = html.replace(/(<\/h2>)/i, `$1\n${heroImg}`);
          }
          const midPrompt = isFoodTopic
            ? `Close-up ingredient weighing scale and recipe prep notes for "${seo.title}", clean kitchen counter`
            : isTechTopic
              ? `Workflow diagram sketch on desk with smartphone & laptop for "${seo.title}", crisp overhead photo`
              : isAgriTopic
                ? `Soil quality check and harvest sorting crates for "${seo.title}", realistic field photo`
                : `Practical checklist and unit cost notes related to "${seo.title}", clean flatlay photography`;
          const midGen = await generateRealImageDataUrl(env, midPrompt, "16:9");
          imgDebug.midSource = midGen.source;
          imgDebug.midErr = midGen.error || "";
          if (midGen.ok && midGen.dataUrl) {
            const midImg = `<figure style="margin:14px 0;"><img src="${midGen.dataUrl}" alt="Ilustrasi ${escapeHtmlAttr(label)}" style="width:100%;height:auto;border-radius:10px;display:block;" /></figure>`;
            const h3Matches = [...html.matchAll(/<h3[^>]*>[\s\S]*?<\/h3>/gi)];
            if (h3Matches.length >= 2) {
              const target = h3Matches[1];
              const idx = (target.index || 0) + target[0].length;
              html = `${html.slice(0, idx)}\n${midImg}\n${html.slice(idx)}`;
            } else {
              html = `${html}\n${midImg}`;
            }
          }
        }
        const words = countWords(html);

        const imgCount = (html.match(/<img\b/gi) || []).length;
        return jsonResponse({
          ok: true,
          title: seo.title,
          description: seo.description,
          html,
          imageCount: imgCount,
          wordCount: words,
          readingMinutes: Math.max(5, Math.ceil(words / 200)),
          source: gen.source,
          debug: { ...(gen.debug || {}), img: imgDebug },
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
