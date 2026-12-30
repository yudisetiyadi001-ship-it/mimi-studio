// worker.js — Backend Mimi Studio (Cloudflare Worker — Turbo v6.2.28)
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
    const yr = yrMatch && Number(yrMatch[1]) >= 2027 ? yrMatch[1] : "2027";
    return { periodLabel: clean.replace(/\b202[0-6]\b/g, "2027"), year: yr, eraLabel: "era 2027 ke depan" };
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

function buildDomainTheme(topic = "", label = "") {
  const c = `${topic} ${label}`.toLowerCase();
  if (/hasil bumi|komoditas|panen|rempah|kopi|kakao|porang|jahe|tani|pertanian/.test(c)) {
    return { badge: "HASIL BUMI 2027", c1: "#14532d", c2: "#15803d", accent: "#bbf7d0", note: "Mutu Pascapanen • Offtaker • Logistik" };
  }
  if (/makanan|kuliner|resep|olahan|umkm|warung|toko/.test(c)) {
    return { badge: "KULINER & UMKM 2027", c1: "#7c2d12", c2: "#c2410c", accent: "#fed7aa", note: "HPP Unit • Kemasan • Repeat Order" };
  }
  if (/lingkungan|ekologi|hutan|sungai|sampah|daur|kompos/.test(c)) {
    return { badge: "LINGKUNGAN 2027", c1: "#064e3b", c2: "#0f766e", accent: "#99f6e4", note: "Sirkularitas • Biaya Efektif • Aksi Warga" };
  }
  if (/otomotif|mobil|motor|kendaraan|transport/.test(c)) {
    return { badge: "OTOMOTIF 2027", c1: "#0f172a", c2: "#334155", accent: "#cbd5e1", note: "Efisiensi • Perawatan • Suku Cadang" };
  }
  if (/teknologi|ai|digital|data|aplikasi/.test(c)) {
    return { badge: "DIGITAL & AI 2027", c1: "#1e1b4b", c2: "#4338ca", accent: "#c7d2fe", note: "Otomatisasi • Produktivitas • Keamanan" };
  }
  return { badge: "MANCING DOLAR 2027", c1: "#1e3a8a", c2: "#0284c7", accent: "#bae6fd", note: "Analisis • Eksekusi • Arus Kas" };
}

function buildCleanSvgDataUri(title = "", label = "", subLabel = "Ilustrasi Utama") {
  const th = buildDomainTheme(title, label);
  const shortTitle = escapeHtmlAttr(String(title || label || "Analisis 2027").slice(0, 68));
  const shortSub = escapeHtmlAttr(`${th.badge} • ${subLabel}`);
  const shortNote = escapeHtmlAttr(th.note);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="675" viewBox="0 0 1200 675"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${th.c1}"/><stop offset="100%" stop-color="${th.c2}"/></linearGradient></defs><rect width="1200" height="675" fill="url(#g)"/><circle cx="1040" cy="120" r="220" fill="#ffffff" fill-opacity="0.06"/><circle cx="160" cy="590" r="260" fill="#ffffff" fill-opacity="0.05"/><rect x="72" y="72" width="1056" height="531" rx="24" fill="#000000" fill-opacity="0.22" stroke="${th.accent}" stroke-opacity="0.35" stroke-width="2"/><text x="120" y="155" fill="${th.accent}" font-family="Arial,sans-serif" font-size="26" font-weight="700" letter-spacing="2">${shortSub}</text><text x="120" y="290" fill="#ffffff" font-family="Arial,sans-serif" font-size="52" font-weight="700">${shortTitle}</text><line x1="120" y1="455" x2="1080" y2="455" stroke="${th.accent}" stroke-opacity="0.4" stroke-width="2"/><text x="120" y="515" fill="#f8fafc" font-family="Arial,sans-serif" font-size="28">${shortNote}</text><text x="1080" y="565" text-anchor="end" fill="${th.accent}" font-family="Arial,sans-serif" font-size="22">MANCING DOLAR</text></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function buildDomainImageUrls(topic = "", label = "", seed = 101) {
  const sub = seed % 2 === 0 ? "Ringkasan Visual" : "Peta Analisis";
  const src = buildCleanSvgDataUri(topic, label, sub);
  return { src, fallbackSrc: src };
}

function attachArticleFigures(html, title, label) {
  let out = sanitizeOrphanDivs(html);
  if ((out.match(/<img\b/gi) || []).length > 0) return out;
  const img1 = buildDomainImageUrls(title, label, 202);
  const img2 = buildDomainImageUrls(`${title} analisis`, label, 303);
  const safeAlt = escapeHtmlAttr(title);
  const fig1 = `<figure style="margin:18px 0;text-align:center;"><img src="${img1.src}" alt="${safeAlt}" style="max-width:100%;height:auto;border-radius:8px;display:block;margin:0 auto;" /><figcaption style="font-size:13px;color:#475569;margin-top:6px;">Ilustrasi: ${safeAlt}</figcaption></figure>`;
  const fig2 = `<figure style="margin:20px 0;text-align:center;"><img src="${img2.src}" alt="${safeAlt}" style="max-width:100%;height:auto;border-radius:8px;display:block;margin:0 auto;" /><figcaption style="font-size:13px;color:#475569;margin-top:6px;">Visual analisis: ${safeAlt}</figcaption></figure>`;
  const h2End = out.indexOf("</h2>");
  out = h2End !== -1 ? `${out.slice(0, h2End + 5)}\n${fig1}\n${out.slice(h2End + 5)}` : `${fig1}\n${out}`;
  const kesIdx = out.search(/<h3[^>]*>\s*Kesimpulan\b/i);
  out = kesIdx !== -1 ? `${out.slice(0, kesIdx)}\n${fig2}\n${out.slice(kesIdx)}` : `${out}\n${fig2}`;
  return out;
}

async function callWorkersAI(env, prompt, maxTokens = 3600, temperature = 0.65) {
  if (!env?.AI || typeof env.AI.run !== "function") return null;
  for (const model of ["@cf/meta/llama-3.1-8b-instruct", "@cf/mistral/mistral-7b-instruct-v0.1"]) {
    try {
      const res = await withTimeout(
        env.AI.run(model, { messages: [{ role: "user", content: prompt }], max_tokens: maxTokens, temperature }),
        12000,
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
      14000,
      "gemini_timeout"
    );
    const data = await res.json().catch(() => ({}));
    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text || "";
    if (res.ok && text.trim()) return { text: text.trim(), model: "gemini-2.5-flash" };
  } catch (_) {}
  return null;
}

async function generateArticleBody(env, title, label, periodLabel) {
  const prompt = `Tulis artikel HTML berbahasa Indonesia yang tajam, aplikatif, dan mendalam (minimal 850 kata) untuk blog MANCING DOLAR pada konteks ${periodLabel} (jangan bahas tren yang sudah lewat). Judul: "${title}", Kategori: "${label}". Gunakan <h2> judul, 4 subjudul <h3> bernomor dengan paragraf padat, daftar <ul> berbasis angka/indikator nyata, lalu <h3>Kesimpulan</h3>. Tanpa markdown, tanpa tag <h1>.`;
  const ai = await callWorkersAI(env, prompt, 3600, 0.65);
  if (ai?.text && countWords(cleanHtmlQa(ai.text)) >= 450) {
    return { html: cleanHtmlQa(ai.text), source: ai.model, debug: { workersAiOk: true, geminiOk: false } };
  }
  const gem = await callGemini(env, prompt, 3600, 0.65);
  if (gem?.text && countWords(cleanHtmlQa(gem.text)) >= 350) {
    return { html: cleanHtmlQa(gem.text), source: gem.model, debug: { workersAiOk: false, geminiOk: true } };
  }
  const combined = `${title} ${label}`.toLowerCase();
  const safeT = escapeHtmlAttr(title);
  const safeL = escapeHtmlAttr(label);
  const domainFocus = /hasil bumi|komoditas|panen|rempah|tani/.test(combined)
    ? "kadar air pascapanen, sertifikasi mutu, kontrak offtaker, dan biaya logistik antarpulau"
    : /makanan|kuliner|resep|olahan|umkm/.test(combined)
    ? "HPP bahan baku, umur simpan kemasan, kanal pre-order lokal, dan margin bersih per porsi"
    : /lingkungan|sampah|daur|kompos/.test(combined)
    ? "pemilahan dari sumber, nilai jual fraksi anorganik, biaya angkut, dan kepatuhan regulasi daerah"
    : "validasi permintaan pasar, struktur biaya tetap, retensi pelanggan, dan arus kas bulanan";

  const html = `<h2>${safeT}</h2>
<p>Menyusun strategi <strong>${safeT}</strong> pada kategori <strong>${safeL}</strong> di tahun 2027 menuntut pendekatan berbasis angka, bukan asumsi musiman. Fokus utama pembahasan ini mencakup ${domainFocus} agar setiap keputusan memiliki batas risiko yang jelas.</p>
<h3>1. Diagnosis Kondisi & Kebocoran Biaya</h3>
<p>Dalam praktik lapangan, penurunan margin jarang disebabkan oleh satu faktor tunggal. Kombinasi selisih timbangan/susut, waktu tunggu yang tidak terukur, serta pencatatan kas yang tercampur sering memakan 10–25% potensi laba bersih.</p>
<ul><li><strong>Titik hulu:</strong> cek konsistensi bahan baku, kadar susut, dan waktu serah terima pemasok.</li><li><strong>Titik proses:</strong> pisahkan waktu kerja efektif dengan jeda antrean agar kapasitas tidak semu.</li><li><strong>Titik hilir:</strong> pantau biaya pengemasan, ongkos kirim, dan retur per 100 unit terjual.</li></ul>
<h3>2. Matriks Perbandingan Skema Eksekusi 2027</h3>
<table style="width:100%;border-collapse:collapse;margin:14px 0;font-size:14px;">
  <thead>
    <tr style="background:#f1f5f9;text-align:left;">
      <th style="border:1px solid #cbd5e1;padding:8px;">Skema</th>
      <th style="border:1px solid #cbd5e1;padding:8px;">Target Utama</th>
      <th style="border:1px solid #cbd5e1;padding:8px;">Keunggulan</th>
      <th style="border:1px solid #cbd5e1;padding:8px;">Risiko Kritis</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td style="border:1px solid #cbd5e1;padding:8px;">Ritel Harian</td>
      <td style="border:1px solid #cbd5e1;padding:8px;">Arus kas cepat</td>
      <td style="border:1px solid #cbd5e1;padding:8px;">Uji pasar &amp; umpan balik cepat</td>
      <td style="border:1px solid #cbd5e1;padding:8px;">Biaya akuisisi &amp; promo fluktuatif</td>
    </tr>
    <tr>
      <td style="border:1px solid #cbd5e1;padding:8px;">Kontrak / PO</td>
      <td style="border:1px solid #cbd5e1;padding:8px;">Stabilitas volume</td>
      <td style="border:1px solid #cbd5e1;padding:8px;">Perencanaan stok lebih pasti</td>
      <td style="border:1px solid #cbd5e1;padding:8px;">Keterlambatan bayar &amp; penalti mutu</td>
    </tr>
    <tr>
      <td style="border:1px solid #cbd5e1;padding:8px;">Bundling / Nilai Tambah</td>
      <td style="border:1px solid #cbd5e1;padding:8px;">Margin per transaksi</td>
      <td style="border:1px solid #cbd5e1;padding:8px;">Menaikkan nilai keranjang belanja</td>
      <td style="border:1px solid #cbd5e1;padding:8px;">Kompleksitas stok &amp; kemasan</td>
    </tr>
  </tbody>
</table>
<h3>3. Rencana Kerja 30–60–90 Hari</h3>
<p><strong>Hari 1–30 (Fondasi &amp; Audit):</strong> tetapkan standar mutu tertulis, hitung HPP riil per unit termasuk penyusutan alat, dan uji 1 kanal distribusi utama.</p>
<p><strong>Hari 31–60 (Optimasi):</strong> pangkas varian dengan perputaran lambat, negosiasikan diskon volume dengan pemasok, dan otomatisasi pencatatan pesanan.</p>
<p><strong>Hari 61–90 (Skalabilitas):</strong> buka jalur kemitraan atau pesanan berulang hanya setelah tingkat pengaduan di bawah 2% dan arus kas bersih positif dua bulan berturut-turut.</p>
<h3>4. Manajemen Risiko &amp; Rencana Cadangan</h3>
<p>Siapkan minimal dua pemasok aktif untuk komponen paling rawan, batasi piutang tanpa jaminan, dan simpan cadangan kas operasional minimal 3 minggu beban tetap.</p>
<h3>Kesimpulan</h3>
<p>Keberlanjutan <strong>${safeT}</strong> pada 2027 bergantung pada ketepatan hitung unit, disiplin standar mutu, serta keberanian memangkas jalur yang tidak menguntungkan.</p>`;
  return { html, source: ai?.model || gem?.model || "structured_fallback_2027", debug: { workersAiOk: Boolean(ai?.text), geminiOk: Boolean(gem?.text) } };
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
      return jsonResponse({ ok: true, service: "Mimi Studio Worker", version: "turbo-v6.2.29", slogan: SLOGAN, defaultBlogId: DEFAULT_BLOG_ID });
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
        const topic = String(body.topic || body.label || "Peluang 2027").trim();
        const prompt = `Berikan 5 sudut pandang artikel SEO 2027 yang segar dan belum basi untuk topik "${topic}" di blog MANCING DOLAR.`;
        const ai = (await callWorkersAI(env, prompt, 1200, 0.7)) || (await callGemini(env, prompt, 1200, 0.7));
        return jsonResponse({ ok: true, topic, ideasText: ai?.text || "", source: ai?.model || "fallback" });
      }

      if (path === "/api/chat" && request.method === "POST") {
        const body = await request.json().catch(() => ({}));
        const persona = body.persona === "gpt" ? "Mimi GPT Merah" : "Mimi Gemini Ungu";
        const message = String(body.message || "").trim();
        const prompt = `Kamu adalah ${persona} di Mimi Studio (fokus 2027, praktis, tanpa basa-basi). Jawab pesan berikut dalam bahasa Indonesia: ${message}`;
        const ai = (await callWorkersAI(env, prompt, 1400, 0.7)) || (await callGemini(env, prompt, 1400, 0.7));
        return jsonResponse({ ok: true, persona, reply: ai?.text || "Koneksi AI sedang sibuk, coba ulangi sebentar lagi.", source: ai?.model || "fallback" });
      }

      if (path === "/api/image" && request.method === "POST") {
        const body = await request.json().catch(() => ({}));
        const prompt = String(body.prompt || body.topic || "editorial").trim();
        const label = String(body.label || "MANCING DOLAR").trim();
        const urls = buildDomainImageUrls(prompt, label, Number(body.seed || 404));
        return jsonResponse({ ok: true, imageUrl: urls.src, fallbackUrl: urls.fallbackSrc, source: "topic_photo_router" });
      }

      if (path === "/api/video-scenes" && request.method === "POST") {
        const body = await request.json().catch(() => ({}));
        const mode = ALLOWED_VIDEO_MODES[body.mode] ? body.mode : "si_nila_merah";
        const topic = String(body.topic || "Petualangan 2027").trim();
        return jsonResponse({
          ok: true,
          mode,
          modeLabel: ALLOWED_VIDEO_MODES[mode],
          scenes: [
            { scene: 1, visual: `${topic} — pembuka visual 2027`, narration: `Mari mulai bahas ${topic} dengan cara paling sederhana.` },
            { scene: 2, visual: `${topic} — contoh praktik di lapangan`, narration: `Lihat bagaimana langkah kecil memberi dampak nyata.` },
            { scene: 3, visual: `${topic} — ringkasan & ajakan aksi`, narration: `${SLOGAN}.` },
          ],
        });
      }

      if (path === "/api/muse/dispatch" && request.method === "POST") {
        const body = await request.json().catch(() => ({}));
        return jsonResponse({ ok: true, dispatched: true, target: body.target || "article", slogan: SLOGAN });
      }

      if (path === "/api/draft" && request.method === "POST") {
        const body = await request.json().catch(() => ({}));
        const label = String(body.label || "Trending Topik").trim();
        const { periodLabel } = getCurrentPeriodInfo(body.currentPeriod);
        const title = sharpenSeoTitle(body.title || label, label, periodLabel);
        const gen = await generateArticleBody(env, title, label, periodLabel);
        let html = attachArticleFigures(gen.html, title, label);
        html = ensureClosingAndFaq(html);

        return jsonResponse({
          ok: true,
          title,
          html,
          wordCount: countWords(html),
          source: gen.source,
          debug: gen.debug || null,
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
