export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const corsHeaders = {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, Authorization"
    };

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders });
    }

    const json = (data, status = 200) =>
      new Response(JSON.stringify(data), {
        status,
        headers: { "Content-Type": "application/json", ...corsHeaders }
      });

    try {
      if (env.WORKER_TOKEN) {
        const auth = request.headers.get("Authorization") || "";
        if (auth !== `Bearer ${env.WORKER_TOKEN}`) {
          return json({ ok: false, error: "Unauthorized" }, 401);
        }
      }

      if (url.pathname === "/api/state" && request.method === "GET") {
        const blogId = url.searchParams.get("blogId") || "5311722365786938663";
        const saved = env.MIMI_KV ? await env.MIMI_KV.get(`state:${blogId}`, "json") : null;
        return json({ ok: true, state: saved || null });
      }

      if (url.pathname === "/api/state" && request.method === "POST") {
        const body = await request.json();
        const blogId = body.blogId || "5311722365786938663";
        if (env.MIMI_KV) {
          await env.MIMI_KV.put(`state:${blogId}`, JSON.stringify(body.state || {}));
        }
        return json({ ok: true });
      }

      if (url.pathname === "/api/research" && request.method === "POST") {
        const { label = "UMKM & Peluang Usaha", excludeTitles = [] } = await request.json();
        const excluded = new Set((excludeTitles || []).map(t => String(t).toLowerCase()));
        const candidates = [
          { title: `Peluang Usaha Berbasis AI untuk UMKM: Hitungan Modal & Waktu Balik`, score: "94% Naik Daun", keywords: ["ai umkm", "peluang usaha", "otomatisasi"] },
          { title: `Cara Mengamankan Akun & Data Bisnis dari Penipuan Digital Terbaru`, score: "89% Tinggi", keywords: ["keamanan digital", "2fa", "anti phishing"] },
          { title: `Strategi Konten Edukasi & Riset Kata Kunci agar Trafik Stabil`, score: "86% Stabil", keywords: ["seo blogger", "riset kata kunci", "konten"] },
          { title: `Panduan Racikan & Manajemen Kolam Nila Skala Rumahan yang Efisien`, score: "84% Niche", keywords: ["budidaya nila", "pakan ikan", "mancing dolar"] }
        ];
        const items = candidates.filter(c => !excluded.has(c.title.toLowerCase()));
        return json({ ok: true, label, items: items.length ? items : candidates });
      }

      if (url.pathname === "/api/media" && request.method === "POST") {
        const { slot = "hero", topic = "", label = "", excludeUrls = [] } = await request.json();
        const resolved = await resolveContextualMedia(env, { slot, topic, label, excludeUrls });
        return json({ ok: true, ...resolved });
      }

      if (url.pathname === "/api/draft" && request.method === "POST") {
        const { blogId = "5311722365786938663", title = "", label = "Teknologi, AI, Peluang Usaha", excludeTitles = [] } = await request.json();
        const finalTitle = title || pickFreshTitle(label, excludeTitles);
        const usedUrls = [];
        const m1 = await resolveContextualMedia(env, { slot: "hero", topic: finalTitle, label, excludeUrls: usedUrls });
        usedUrls.push(m1.url);
        const m2 = await resolveContextualMedia(env, { slot: "section_2", topic: `${finalTitle} langkah praktis`, label, excludeUrls: usedUrls });
        usedUrls.push(m2.url);
        const m3 = await resolveContextualMedia(env, { slot: "section_3", topic: `${finalTitle} evaluasi biaya`, label, excludeUrls: usedUrls });
        usedUrls.push(m3.url);

        const html = [
          `<h2>Ringkasan & Peluang</h2>`,
          `<p>Panduan ringkas untuk <strong>${escapeXml(finalTitle)}</strong> pada blog ID ${escapeXml(blogId)}.</p>`,
          `<figure><img src="${escapeXml(m1.url)}" alt="${escapeXml(m1.alt)}" style="width:100%;border-radius:10px;" /><figcaption>${escapeXml(m1.alt)}</figcaption></figure>`,
          `<h2>Langkah Implementasi</h2>`,
          `<p>Mulai dari skala kecil, ukur hasil mingguan, dan pisahkan proses otomatis dari kurasi manual.</p>`,
          `<figure><img src="${escapeXml(m2.url)}" alt="${escapeXml(m2.alt)}" style="width:100%;border-radius:10px;" /><figcaption>${escapeXml(m2.alt)}</figcaption></figure>`,
          `<h2>Evaluasi & Risiko</h2>`,
          `<figure><img src="${escapeXml(m3.url)}" alt="${escapeXml(m3.alt)}" style="width:100%;border-radius:10px;" /><figcaption>${escapeXml(m3.alt)}</figcaption></figure>`
        ].join("\n");

        return json({
          ok: true,
          title: finalTitle,
          description: `${finalTitle} — panduan praktis, risiko, dan langkah eksekusi.`,
          html,
          mediaSlots: [
            { slot: "hero", url: m1.url, alt: m1.alt },
            { slot: "section_2", url: m2.url, alt: m2.alt },
            { slot: "section_3", url: m3.url, alt: m3.alt }
          ]
        });
      }

      if (url.pathname === "/api/chat" && request.method === "POST") {
        const { partner = "gemini", message = "" } = await request.json();
        if (!env.GEMINI_API_KEY) {
          return json({ ok: true, reply: `[Mode Demo ${partner}] Topik "${message}" siap diolah ke Artikel/Video. Tambahkan secret GEMINI_API_KEY di Worker untuk jawaban live.` });
        }
        const resp = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${env.GEMINI_API_KEY}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              contents: [{ parts: [{ text: `Peran: ${partner === "gpt" ? "Mimi GPT (analitis & to-the-point)" : "Mimi Gemini (hangat & kreatif)"}. Jawab singkat dalam Bahasa Indonesia:\n${message}` }] }]
            })
          }
        );
        const data = await resp.json();
        const reply = data?.candidates?.[0]?.content?.parts?.[0]?.text || "Tidak ada respons.";
        return json({ ok: true, reply });
      }

      if (url.pathname === "/api/video-scenes" && request.method === "POST") {
        const { topic = "Si Nila Merah", mode = "si_nila_merah", ratio = "9:16" } = await request.json();
        return json({
          ok: true,
          scenes: [
            { range: "00:00-00:10", title: "Hook", visual: `${mode} (${ratio}): pembukaan ${topic}`, audio: "SFX + narasi 1 kalimat" },
            { range: "00:10-00:20", title: "Aksi & Manfaat", visual: `Demonstrasi inti ${topic}`, audio: "VO edukatif" },
            { range: "00:20-00:30", title: "Penutup", visual: "Kesimpulan & ajakan baca artikel", audio: "Musik penutup" }
          ]
        });
      }

      if (url.pathname === "/api/push-draft" && request.method === "POST") {
        const body = await request.json();
        if (!env.BLOGGER_ACCESS_TOKEN) {
          return json({ ok: false, error: "BLOGGER_ACCESS_TOKEN belum diset di Worker secrets." }, 400);
        }
        const blogId = body.blogId || "5311722365786938663";
        const r = await fetch(
          `https://www.googleapis.com/blogger/v3/blogs/${blogId}/posts/?isDraft=true`,
          {
            method: "POST",
            headers: {
              "Authorization": `Bearer ${env.BLOGGER_ACCESS_TOKEN}`,
              "Content-Type": "application/json"
            },
            body: JSON.stringify({
              title: body.title,
              labels: body.labels || [],
              content: body.content
            })
          }
        );
        const out = await r.json();
        if (!r.ok) return json({ ok: false, error: out.error?.message || "Blogger API error" }, r.status);
        return json({ ok: true, postId: out.id, url: out.url || "" });
      }

      return json({ ok: false, error: "Endpoint tidak ditemukan" }, 404);
    } catch (err) {
      return json({ ok: false, error: err.message || "Internal error" }, 500);
    }
  }
};

function pickFreshTitle(label, excludeTitles = []) {
  const excluded = new Set((excludeTitles || []).map(t => String(t).toLowerCase()));
  const bank = [
    `Panduan ${label}: Strategi Eksekusi & Efisiensi Biaya`,
    `Cara Memulai ${label} dari Nol Tanpa Salah Langkah`,
    `Analisis Peluang & Risiko ${label} untuk Kreator Mandiri`
  ];
  return bank.find(t => !excluded.has(t.toLowerCase())) || `${label}: Catatan Praktis Hari Ini`;
}

function buildMediaQuery(slot, topic, label) {
  const combined = `${label || ""} ${topic || ""}`.toLowerCase();
  const isFishChannel = /nila|mancing|ikan|kolam|pakan|umpan|dolar/.test(combined);
  const isSecurity = /keamanan|phishing|2fa|sandi|cyber|hacker/.test(combined);
  const isFinance = /modal|biaya|laba|roi|umkm|usaha|bisnis|keuangan/.test(combined);

  let baseSubject = "modern laptop workspace analytics";
  let altPrefix = "Ilustrasi teknologi & AI";

  if (isFishChannel) {
    baseSubject = "freshwater fish pond aquaculture water";
    altPrefix = "Kolam & ekosistem ikan";
  } else if (isSecurity) {
    baseSubject = "cybersecurity lock network server";
    altPrefix = "Keamanan digital & perlindungan akun";
  } else if (isFinance) {
    baseSubject = "small business accounting desk coffee";
    altPrefix = "Perencanaan usaha & modal";
  }

  const slotHint =
    slot === "hero"
      ? `${baseSubject} wide editorial`
      : slot === "section_2"
      ? `${baseSubject} step by step workflow`
      : `${baseSubject} strategy meeting notes`;

  const slotLabel =
    slot === "hero" ? "Utama" : slot === "section_2" ? "Proses & Langkah" : "Peluang & Evaluasi";

  const cleanTopic = String(topic || label || "Artikel").trim();
  return {
    query: slotHint,
    alt: `${altPrefix} — ${cleanTopic} (${slotLabel})`,
    isFishChannel
  };
}

async function resolveContextualMedia(env, { slot, topic, label, excludeUrls = [] }) {
  const excluded = new Set(excludeUrls);
  const { query, alt, isFishChannel } = buildMediaQuery(slot, topic, label);

  if (env.PEXELS_API_KEY) {
    const q = encodeURIComponent(query);
    const r = await fetch(`https://api.pexels.com/v1/search?query=${q}&per_page=10&orientation=landscape`, {
      headers: { Authorization: env.PEXELS_API_KEY }
    });
    if (r.ok) {
      const data = await r.json();
      const hit = (data.photos || []).find(p => {
        const candidate = p.src?.large2x || p.src?.large;
        return candidate && !excluded.has(candidate);
      });
      if (hit) return { url: hit.src.large2x || hit.src.large, alt, query };
    }
  }

  const fallbackPool = isFishChannel
    ? [
        "https://images.pexels.com/photos/128756/pexels-photo-128756.jpeg?auto=compress&cs=tinysrgb&w=1200",
        "https://images.pexels.com/photos/2131967/pexels-photo-2131967.jpeg?auto=compress&cs=tinysrgb&w=1200",
        "https://images.pexels.com/photos/1630039/pexels-photo-1630039.jpeg?auto=compress&cs=tinysrgb&w=1200"
      ]
    : [
        "https://images.pexels.com/photos/3183150/pexels-photo-3183150.jpeg?auto=compress&cs=tinysrgb&w=1200",
        "https://images.pexels.com/photos/546819/pexels-photo-546819.jpeg?auto=compress&cs=tinysrgb&w=1200",
        "https://images.pexels.com/photos/1181675/pexels-photo-1181675.jpeg?auto=compress&cs=tinysrgb&w=1200"
      ];

  const url = fallbackPool.find(u => !excluded.has(u)) || fallbackPool[0];
  return { url, alt, query };
}

function escapeXml(s) {
  return String(s || "").replace(/[&<>"']/g, m => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" }[m]));
}
