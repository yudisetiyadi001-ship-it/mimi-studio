// worker.js — Backend Mimi Studio (Cloudflare Worker)
// Pasang di Cloudflare Worker: panel-draf-mancingdolar
// Binding yang dibutuhkan:
// - KV Namespace: MIMI_KV (atau OAUTH_KV sebagai fallback)
// - Variable/Secret: GEMINI_API_KEY (opsional, untuk AI sungguhan)
// - Secret opsional: WORKER_TOKEN (jika ingin mengaktifkan PIN/Token di pengaturan)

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
  if (!token) return true; // Tidak ada token yang diaktifkan di Worker
  const auth = request.headers.get("Authorization") || "";
  const bearer = auth.startsWith("Bearer ") ? auth.slice(7).trim() : auth.trim();
  return bearer === token;
}

async function callGemini(env, prompt, systemInstruction = "") {
  const apiKey = (env.GEMINI_API_KEY || "").trim();
  if (!apiKey) return null;

  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(apiKey)}`;
  const body = {
    contents: [{ role: "user", parts: [{ text: prompt }] }],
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
    throw new Error(`Gemini HTTP ${res.status}: ${errText.slice(0, 120)}`);
  }

  const data = await res.json();
  return data?.candidates?.[0]?.content?.parts?.[0]?.text || "";
}

function buildFallbackImages(topic, excludeUrls = []) {
  const seedBase = encodeURIComponent(String(topic || "peluang usaha").slice(0, 40));
  const candidates = [
    { slot: "hero", url: `https://picsum.photos/seed/${seedBase}-1/1280/720`, alt: `${topic} - Gambar Utama` },
    { slot: "section_2", url: `https://picsum.photos/seed/${seedBase}-2/1280/720`, alt: `${topic} - Proses & Langkah` },
    { slot: "section_3", url: `https://picsum.photos/seed/${seedBase}-3/1280/720`, alt: `${topic} - Peluang & Hasil` },
  ];
  return candidates.map((c, idx) => {
    if (excludeUrls.includes(c.url)) {
      return { ...c, url: `https://picsum.photos/seed/${seedBase}-alt-${Date.now()}-${idx}/1280/720` };
    }
    return c;
  });
}
async function callWorkersAI(env, prompt, systemInstruction = "") {
  if (!env?.AI || typeof env.AI.run !== "function") return null;
  const messages = [];
  if (systemInstruction) messages.push({ role: "system", content: systemInstruction });
  messages.push({ role: "user", content: prompt });

  const models = [
    "@cf/meta/llama-3.1-8b-instruct",
    "@cf/mistral/mistral-7b-instruct-v0.1"
  ];

  for (const model of models) {
    try {
      const res = await env.AI.run(model, { messages });
      const text = res?.response || res?.result?.response || (typeof res === "string" ? res : "");
      if (text && String(text).trim()) return String(text).trim();
    } catch (_) {}
  }
  return null;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, "") || "/";

    // 1. Handle CORS Preflight
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    // Health check / Root
    if (path === "/" && request.method === "GET") {
      return jsonResponse({
        ok: true,
        service: "Mimi Studio Worker",
        kvConnected: Boolean(getKV(env)),
        geminiConfigured: Boolean(env.GEMINI_API_KEY),
        routes: [
          "GET /api/state",
          "POST /api/state",
          "POST /api/chat",
          "POST /api/research",
          "POST /api/draft",
          "POST /api/media",
          "POST /api/push-draft",
          "POST /api/video-scenes",
        ],
      });
    }

    // Check optional token auth for /api/*
    if (path.startsWith("/api/") && !isAuthorized(request, env)) {
      return jsonResponse({ ok: false, error: "Unauthorized: Token/PIN Worker tidak cocok." }, 401);
    }

    const kv = getKV(env);

    try {
      // 2. GET /api/state
      if (path === "/api/state" && request.method === "GET") {
        const blogId = url.searchParams.get("blogId") || "default";
        if (!kv) {
          return jsonResponse({ ok: true, state: {}, warning: "KV binding belum terpasang." });
        }
        const raw = await kv.get(`mimi_state:${blogId}`);
        const state = raw ? JSON.parse(raw) : {};
        return jsonResponse({ ok: true, state });
      }

      // 3. POST /api/state
      if (path === "/api/state" && request.method === "POST") {
        const body = await request.json().catch(() => ({}));
        const blogId = String(body.blogId || "default");
        const newState = body.state && typeof body.state === "object" ? body.state : {};
        if (kv) {
          await kv.put(`mimi_state:${blogId}`, JSON.stringify(newState));
        }
        return jsonResponse({ ok: true, saved: Boolean(kv), blogId });
      }

      if (path === "/api/chat" && request.method === "POST") {
  const body = await request.json().catch(() => ({}));
  const partner = body?.partner === "gpt" ? "gpt" : "gemini";
  const message = String(body?.message || "").trim();
  if (!message) {
    return jsonResponse({ ok: false, error: "Pesan kosong." }, 400);
  }

  const persona =
    partner === "gpt"
      ? "Kamu adalah Mimi GPT (aksen merah), asisten AI strategis yang tajam, terstruktur, dan fokus pada SEO, monetisasi, serta alur kerja praktis dalam bahasa Indonesia."
      : "Kamu adalah Mimi Gemini (aksen ungu), asisten AI kreatif yang ramah, praktis, dan membantu ide blog MANCING DOLAR serta video Si Nila Merah dalam bahasa Indonesia.";

  let geminiError = "";
  let reply = "";
  let source = "demo";

  try {
    const aiReply = await callGemini(env, message, persona);
    if (aiReply && String(aiReply).trim()) {
      reply = String(aiReply).trim();
      source = "gemini";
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
      `[Mode Demo - ${geminiError || "GEMINI_API_KEY belum aktif/bermasalah"}]\n\n` +
      `Ide untuk "${message}":\n` +
      `1. Buat artikel panduan praktis + studi kasus.\n` +
      `2. Pecah jadi 3 klip video pendek (Hook, Langkah, Penutup).`;
  }

  return jsonResponse({
    ok: true,
    reply,
    source,
    debugGeminiError: geminiError
  });
}

      // 5. POST /api/research (Radar Tren)
      if (path === "/api/research" && request.method === "POST") {
        const body = await request.json().catch(() => ({}));
        const label = String(body.label || "UMKM & Peluang Usaha").trim();
        const excludeTitles = Array.isArray(body.excludeTitles) ? body.excludeTitles : [];

        const prompt = `Buat 3 ide judul artikel SEO yang menarik dan unik untuk kategori "${label}" di tahun 2026. Hindari judul berikut: ${excludeTitles.slice(0, 10).join("; ")}. Kembalikan HANYA dalam format JSON array berisi objek: [{"title":"...","score":"Naik Daun","keywords":["...","..."]}] tanpa markdown.`;
        const rawAi = await callGemini(env, prompt).catch(() => null);

        let items = null;
        if (rawAi) {
          try {
            const cleaned = rawAi.replace(/```json|```/g, "").trim();
            const parsed = JSON.parse(cleaned);
            if (Array.isArray(parsed) && parsed.length > 0) items = parsed;
          } catch (_) {}
        }

        if (!items) {
          items = [
            { title: `Strategi ${label} Paling Efektif untuk Pemula di 2026`, score: "Tinggi", keywords: [label, "pemula", "2026"] },
            { title: `5 Kesalahan Umum dalam ${label} yang Wajib Dihindari`, score: "Naik Daun", keywords: ["tips", label, "anti gagal"] },
            { title: `Cara Memanfaatkan AI untuk Mempercepat Hasil ${label}`, score: "Tinggi", keywords: ["AI", label, "otomatisasi"] },
          ];
        }

        return jsonResponse({ ok: true, items });
      }

      // 6. POST /api/draft (Buat AI Artikel)
      if (path === "/api/draft" && request.method === "POST") {
  const body = await request.json().catch(() => ({}));
  const label = String(body.label || "Peluang & Wawasan").trim();
  const inputTitle = String(body.title || "").trim();
  const baseTopic = inputTitle || label;
  const title = inputTitle || `${baseTopic}: Panduan Praktis & Strategi Bernilai untuk Pembaca`;

  const prompt = `
Tulis artikel blog HTML berbahasa Indonesia yang hangat, elegan, luwes, profesional, dan benar-benar memberi ilmu nyata (bukan template kosong) untuk topik: "${title}" (Label: "${label}").
Aturan wajib:
1. Selaras dengan slogan "BERKARYA DENGAN MAKNA, MEMBERI MANFAAT".
2. Jangan pernah mencampur subjek topik (contoh: jika membahas satu hal, jangan melenceng ke topik lain yang mirip).
3. Susunan HTML WAJIB urut:
   - <h2> judul segar & menarik yang mudah diindeks Google
   - Pembuka + 2–3 subjudul <h3> dengan langkah nyata/ilmu praktis
   - Kotak Tips / Catatan Penting dengan inline style:
     <div style="background:#eef7f0;border-left:4px solid #2e7d32;padding:14px 16px;margin:18px 0;border-radius:6px;">...</div>
   - <h3>Kesimpulan</h3>
   - Kotak Manfaat / Referensi dengan inline style:
     <div style="background:#f3f8f4;border-left:4px solid #e09b2d;padding:14px 16px;margin:18px 0;border-radius:6px;">...</div>
   - <h3>FAQ</h3> berisi 2–3 tanya jawab yang sering dicari pembaca
4. Keluarkan HANYA HTML bersih (tanpa tanda \`\`\`html).`;

  let aiHtml = null;
  try {
    aiHtml = await callGemini(env, prompt);
  } catch (_) {}
  if (!aiHtml || !String(aiHtml).trim()) {
    aiHtml = await callWorkersAI(env, prompt);
  }

  const cleanHtml = String(aiHtml || "")
    .replace(/```html|```/gi, "")
    .trim();

  const html = cleanHtml || `
<h2>${title}</h2>
<p>Dengan semangat <strong>“Berkarya dengan Makna, Memberi Manfaat”</strong>, pembahasan tentang <strong>${baseTopic}</strong> ini disusun agar pembaca mendapatkan pegangan praktis yang langsung bisa diterapkan.</p>
<h3>Langkah Utama yang Perlu Diperhatikan</h3>
<ul>
  <li>Pahami inti kebutuhan di balik topik <strong>${baseTopic}</strong> dan catat poin yang paling berdampak.</li>
  <li>Terapkan secara bertahap dengan standar kualitas yang konsisten agar hasilnya tahan lama.</li>
  <li>Evaluasi hasil nyata di lapangan, bukan sekadar teori di atas kertas.</li>
</ul>
<div style="background:#eef7f0;border-left:4px solid #2e7d32;padding:14px 16px;margin:18px 0;border-radius:6px;">
  <p style="margin:0 0 8px 0;font-weight:700;color:#1b5e20;">Tips &amp; Catatan Penting:</p>
  <ol style="margin:0;padding-left:20px;line-height:1.6;">
    <li>Mulai dari skala kecil yang terukur agar mudah dikoreksi sejak awal.</li>
    <li>Pastikan setiap informasi dan data pendukung tetap relevan dan akurat.</li>
    <li>Bagikan proses dan evaluasi supaya karya ikut bermanfaat bagi pembaca lain.</li>
  </ol>
</div>
<h3>Kesimpulan</h3>
<p>Karya yang bernilai pada topik <strong>${baseTopic}</strong> selalu lahir dari kejelasan tujuan, konsistensi langkah, dan manfaat nyata bagi pembaca <strong>MANCING DOLAR</strong>.</p>
<div style="background:#f3f8f4;border-left:4px solid #e09b2d;padding:14px 16px;margin:18px 0;border-radius:6px;">
  <p style="margin:0 0 8px 0;font-weight:700;color:#1f5132;">Ruang Manfaat Tambahan</p>
  <ul style="margin:0;padding-left:20px;line-height:1.6;">
    <li>Rujuk sumber resmi sesuai bidang <strong>${label}</strong> sebelum mengambil keputusan besar.</li>
    <li>Pecah poin utama artikel ini menjadi 3 klip video pendek agar makin mudah dipahami.</li>
  </ul>
</div>
<h3>FAQ</h3>
<p><strong>Mengapa topik ${baseTopic} penting dipahami dengan utuh?</strong><br>Agar langkah yang diambil tepat sasaran, tidak asal ikut tren, dan benar-benar memberi hasil yang bisa dirasakan.</p>`;

  const description = clampDesc(
    `Panduan lengkap ${baseTopic}: langkah praktis, tips penting, dan FAQ untuk berkarya dengan makna serta memberi manfaat.`
  );
  const permalink = makeSlug(title);

  const slugTopic = encodeURIComponent(baseTopic.slice(0, 40));
  const mediaSlots = [
    {
      slot: "hero",
      query: `${baseTopic} utama hasil jadi`,
      url: `https://picsum.photos/seed/${slugTopic}-utama/1280/720`,
      alt: `${baseTopic} - Gambar Utama`
    },
    {
      slot: "section_2",
      query: `${baseTopic} proses langkah`,
      url: `https://picsum.photos/seed/${slugTopic}-proses/1280/720`,
      alt: `${baseTopic} - Proses & Langkah`
    },
    {
      slot: "section_3",
      query: `${baseTopic} peluang hasil penerapan`,
      url: `https://picsum.photos/seed/${slugTopic}-peluang/1280/720`,
      alt: `${baseTopic} - Peluang & Manfaat`
    }
  ];

  return jsonResponse({
    ok: true,
    title,
    permalink,
    description,
    html,
    mediaSlots
  });
}

      // 7. POST /api/media (Ganti 1 Slot Gambar)
      if (path === "/api/media" && request.method === "POST") {
        const body = await request.json().catch(() => ({}));
        const slot = String(body.slot || "hero");
        const topic = String(body.topic || "peluang usaha").trim();
        const seed = encodeURIComponent(`${topic}-${slot}-${Date.now()}`.slice(0, 50));
        return jsonResponse({
          ok: true,
          slot,
          url: `https://picsum.photos/seed/${seed}/1280/720`,
          alt: `${topic} (${slot})`,
        });
      }

      // 8. POST /api/push-draft (Kirim Draf ke Blogger - Placeholder Aman)
      if (path === "/api/push-draft" && request.method === "POST") {
        const body = await request.json().catch(() => ({}));
        const title = String(body.title || "").trim();
        if (!title) {
          return jsonResponse({ ok: false, error: "Judul artikel masih kosong." }, 400);
        }
        // Catatan: Integrasi OAuth Blogger langsung bisa disambungkan dengan
        // env.ID_KLIEN_BLOGGER, env.RAHASIA_KLIEN_BLOGGER, dan Refresh Token di sini.
        return jsonResponse({
          ok: true,
          message: "Draf diterima oleh Worker.",
          title,
          blogId: body.blogId || "5311722365786938663",
        });
      }

      // 9. POST /api/video-scenes (Susun 3 Klip Video)
      if (path === "/api/video-scenes" && request.method === "POST") {
        const body = await request.json().catch(() => ({}));
        const topic = String(body.topic || "Peluang Usaha").trim();
        const mode = String(body.mode || "si_nila_merah");
        const ratio = String(body.ratio || "9:16");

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

        return jsonResponse({ ok: true, scenes });
      }

      return jsonResponse({ ok: false, error: `Endpoint tidak ditemukan: ${request.method} ${path}` }, 404);
    } catch (err) {
      return jsonResponse({ ok: false, error: err?.message || "Internal Worker Error" }, 500);
    }
  },
};
