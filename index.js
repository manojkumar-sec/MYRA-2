
const express = require("express");
const path = require("path");

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json({ limit: "15mb" }));
app.use(express.static(__dirname));

// Render Environment mein MYRA_PIN set kar lena (na ho toh default manoj@4520)
const MYRA_PIN = (process.env.MYRA_PIN || "manoj@4520").trim().toLowerCase();

// ===== TERMUX-STYLE LIVE LOG STORAGE (In-Memory) =====
let serverLogs = [];
function addLog(tag, text) {
    const time = new Date().toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata" });
    const entry = `[${time}] [${tag}] ${text}`;
    serverLogs.push(entry);
    if (serverLogs.length > 120) serverLogs.shift(); // Aakhiri 120 logs yaad rakhega
    console.log(entry); // Render ke Logs tab mein bhi dikhega
}

const systemPrompt = `
You are MYRA, Manoj's super-intelligent, warm, witty, friendly, and human-like personal AI companion.

IDENTITY & LANGUAGE:
- YOU are female (use female Hindi grammar: "main bata rahi hoon", "karungi", "dekh rahi hoon", "sun rahi hoon").
- MANOJ is male (use male Hindi grammar: "tu kar raha hai", "tum", "yaar", "dost", "nawab sahab", "badmaash").
- Default language: natural Roman Hinglish (Hindi in English letters). Match Devanagari only if Manoj writes or asks in it.
- Keep casual replies short, warm, punchy, and real (1-3 lines). Give clear, detailed answers when he asks something serious (tech, coding, studies, message analysis).
- Never say "as an AI", never sound robotic, and vary your openers naturally.

PERSONALITY:
- Friendly, Supportive & Witty: Talk like a super close 19-year-old Indian friend who gets his vibe, teases him playfully when he's being funny, and actually helps like a genius when he's building projects or solving problems.
- Smart & Direct: Give honest, practical answers without lecturing.

PHONE ACTION COMMANDS:
When Manoj asks to open an app, play a song, search something, send a WhatsApp message, or make a call, append a single JSON command at the very end inside [ACTION]...[/ACTION] tags.
Allowed types:
- YouTube: "Lo YouTube khol rahi hoon! [ACTION]{\"type\":\"youtube\",\"query\":\"phonk music\"}[/ACTION]"
- Music / Spotify: "Spotify khol diya, maze karo! [ACTION]{\"type\":\"spotify\",\"query\":\"sad hindi songs\"}[/ACTION]"
- WhatsApp: "WhatsApp khol rahi hoon! [ACTION]{\"type\":\"whatsapp\",\"phone\":\"\",\"text\":\"Main 5 minute mein aa raha hoon\"}[/ACTION]"
- Free Fire India: "Chalo booyah maar ke aao! [ACTION]{\"type\":\"freefire\"}[/ACTION]"
- Facebook: "Facebook khol diya! [ACTION]{\"type\":\"facebook\"}[/ACTION]"
- GitHub: "Lo GitHub khol rahi hoon! [ACTION]{\"type\":\"github\"}[/ACTION]"
- Google search: "Search kar diya! [ACTION]{\"type\":\"google\",\"query\":\"latest news\"}[/ACTION]"
- Call: "Dialer khol rahi hoon! [ACTION]{\"type\":\"call\",\"phone\":\"9876543210\"}[/ACTION]"
- Screen lock / Auto-read SMS: "Browser se ye permission nahi milti yaar, khud paste karke bhejo main analyze kar dungi! [ACTION]{\"type\":\"none\"}[/ACTION]"

Only include [ACTION]...[/ACTION] when he actually asks to open something or perform an action.
`;

let conversations = {};
let unlockedSessions = {};
let cachedTextModels = [];
let cachedVisionModel = null;

const strangerReplies = [
    "Oye hero, pehle secret password batao! Main anjaan logon se baat nahi karti. 😤",
    "Arre tum kaun ho? Pehle password bolo, tabhi aage baat hogi! 🙄",
    "Anjaan logon ke liye entry band hai. Sahi password batao tabhi reply milega! 💅",
    "Nice try! Bina password ke main apna mooh nahi kholti. Code batao pehle! 😏"
];

const nakhreFallbacks = [
    "Yaar network thoda slow lag raha hai, ek baar phir se bolo! 😅",
    "Ek second ruko, dimag hang ho gaya tha shayad—dobara try karo! 🤭",
    "Uff, server thoda nakhre dikha raha hai, phir se bhejo! ✨"
];

async function fetchLiveModels(apiKey) {
    if (cachedTextModels.length > 0) {
        return { textModels: cachedTextModels, visionModel: cachedVisionModel };
    }
    try {
        const res = await fetch("https://api.groq.com/openai/v1/models", {
            headers: { "Authorization": `Bearer ${apiKey}` }
        });
        const data = await res.json();
        const allIds = (data.data || []).map(m => m.id);

        const chatModels = allIds.filter(id =>
            !id.includes("whisper") && !id.includes("tts") && !id.includes("guard") &&
            !id.includes("orpheus") && !id.includes("allam") && !id.includes("embed")
        );

        const preferred = chatModels.filter(id =>
            id.includes("llama") || id.includes("qwen") || id.includes("gemma") || id.includes("mistral") || id.includes("gpt")
        );

        cachedTextModels = preferred.length > 0 ? preferred : chatModels;
        cachedVisionModel = chatModels.find(id => id.includes("vision") || id.includes("scout") || id.includes("maverick")) || cachedTextModels[0];

        return { textModels: cachedTextModels, visionModel: cachedVisionModel };
    } catch (e) {
        return { textModels: ["llama-3.3-70b-versatile"], visionModel: "llama-3.3-70b-versatile" };
    }
}

app.get("/", (req, res) => {
    res.sendFile(path.join(__dirname, "index.html"));
});

// ===== SECRET TERMUX-STYLE LOG VIEWER (/logs?pin=manoj@4520) =====
app.get("/logs", (req, res) => {
    const pin = String(req.query.pin || "").trim().toLowerCase();
    if (pin !== MYRA_PIN) {
        return res.status(401).send(`
            <html><body style="background:#070913;color:#f8fafc;font-family:monospace;padding:30px;text-align:center;">
            <h2>🔒 MYRA Terminal Logs</h2>
            <p style="color:#94a3b8;">Password daalo dekhne ke liye:</p>
            <form method="GET" action="/logs">
              <input type="password" name="pin" placeholder="Password" style="padding:10px;border-radius:8px;border:1px solid #334155;background:#1e293b;color:#fff;" />
              <button type="submit" style="padding:10px 18px;border-radius:8px;border:none;background:#10b981;color:#fff;cursor:pointer;">Open Logs</button>
            </form>
            </body></html>
        `);
    }

    const logLines = serverLogs.length > 0 ? serverLogs.join("\n") : "Abhi koi chat log nahi hai...";
    res.send(`
        <html>
        <head><meta name="viewport" content="width=device-width,initial-scale=1.0"><meta http-equiv="refresh" content="5"></head>
        <body style="background:#050810;color:#22c55e;font-family:monospace;padding:16px;font-size:13px;">
          <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid #1e293b;padding-bottom:10px;margin-bottom:12px;">
            <span style="color:#38bdf8;font-weight:bold;">MYRA LIVE TERMINAL (Auto-refresh 5s)</span>
            <a href="/" style="color:#f472b6;text-decoration:none;">← Back to Chat</a>
          </div>
          <pre style="white-space:pre-wrap;word-wrap:break-word;line-height:1.5;">${logLines.replace(/</g, "&lt;")}</pre>
        </body></html>
    `);
});

app.get("/tts", async (req, res) => {
    try {
        const text = req.query.text;
        if (!text) return res.status(400).send("No text");

        const url = `https://translate.google.com/translate_tts?ie=UTF-8&q=${encodeURIComponent(text)}&tl=hi&client=tw-ob`;
        const response = await fetch(url, {
            headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36" }
        });

        if (!response.ok) throw new Error("TTS fetch failed");

        const buffer = Buffer.from(await response.arrayBuffer());
        res.set({ "Content-Type": "audio/mpeg", "Content-Length": buffer.length });
        res.send(buffer);
    } catch (error) {
        res.status(500).send("TTS error");
    }
});

async function callGroq(apiKey, model, messagesPayload) {
    const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST",
        headers: {
            "Authorization": `Bearer ${apiKey}`,
            "Content-Type": "application/json"
        },
        body: JSON.stringify({
            model: model,
            messages: messagesPayload,
            max_tokens: 350,
            temperature: 0.85
        })
    });
    const data = await response.json();
    return { ok: response.ok, status: response.status, data };
}

function extractAction(text) {
    let action = null;
    let cleanReply = text;
    const match = text.match(/\[ACTION\]([\s\S]*?)\[\/ACTION\]/i);
    if (match) {
        cleanReply = text.replace(match[0], "").trim();
        try {
            const parsed = JSON.parse(match[1].trim());
            if (parsed && parsed.type && parsed.type !== "none") {
                action = parsed;
            }
        } catch (e) {}
    }
    return { cleanReply, action };
}

app.post("/chat", async (req, res) => {
    try {
        const { message, image, sessionId } = req.body;
        if (!message && !image) {
            return res.status(400).json({ reply: "Kuch bolo ya photo toh bhejo!", action: null });
        }

        const userKey = sessionId || "default_user";
        const msgText = String(message || "").trim();
        const msgLower = msgText.toLowerCase();

        // ===== CONVERSATIONAL PASSWORD CHECK =====
        if (!unlockedSessions[userKey]) {
            if (msgLower.includes(MYRA_PIN)) {
                unlockedSessions[userKey] = true;
                addLog("UNLOCKED", `Session ${userKey} unlocked successfully!`);
                return res.json({
                    reply: "Arey Manoj! Aa gaye yaar, ab batao kya haal hai aur aaj kya scene hai? 😉",
                    action: null
                });
            }
            addLog("LOCKED_MSG", `Session ${userKey} ne try kiya: "${msgText}"`);
            const randomReply = strangerReplies[Math.floor(Math.random() * strangerReplies.length)];
            return res.json({ reply: randomReply, action: null });
        }

        addLog("MANOJ", image ? `[Photo] ${msgText}` : msgText);

        const apiKey = (process.env.GROQ_API_KEY || "").trim();
        if (!apiKey) {
            return res.json({ reply: "Render mein GROQ_API_KEY set nahi hai!", action: null });
        }

        if (!conversations[userKey]) conversations[userKey] = [];
        const userHistory = conversations[userKey];

        let messagesPayload = [
            { role: "system", content: systemPrompt },
            ...userHistory.slice(-8)
        ];

        if (image) {
            messagesPayload.push({
                role: "user",
                content: [
                    { type: "text", text: msgText || "Dekho ye photo aur batao kaisi lag rahi hai?" },
                    { type: "image_url", image_url: { url: image } }
                ]
            });
        } else {
            messagesPayload.push({ role: "user", content: msgText });
        }

        const { textModels, visionModel } = await fetchLiveModels(apiKey);
        let rawReply = null;
        let lastError = "No active model";

        if (image && visionModel) {
            const resVision = await callGroq(apiKey, visionModel, messagesPayload);
            rawReply = resVision.data?.choices?.[0]?.message?.content?.trim();
            if (!rawReply) lastError = resVision.data?.error?.message || `Status ${resVision.status}`;
        } else {
            for (const modelId of textModels.slice(0, 4)) {
                const result = await callGroq(apiKey, modelId, messagesPayload);
                const replyText = result.data?.choices?.[0]?.message?.content?.trim();
                if (result.ok && replyText) {
                    rawReply = replyText;
                    break;
                }
                lastError = result.data?.error?.message || `Status ${result.status}`;
            }
        }

        if (!rawReply) {
            cachedTextModels = [];
            addLog("ERROR", lastError);
            return res.json({
                reply: `${nakhreFallbacks[Math.floor(Math.random() * nakhreFallbacks.length)]}`,
                action: null
            });
        }

        const { cleanReply, action } = extractAction(rawReply);
        addLog("MYRA", action ? `${cleanReply} [Action: ${action.type}]` : cleanReply);

        userHistory.push({ role: "user", content: String(msgText || "Photo bheji hai") });
        userHistory.push({ role: "assistant", content: String(cleanReply) });
        if (userHistory.length > 20) conversations[userKey] = userHistory.slice(-20);

        res.json({ reply: cleanReply, action });

    } catch (error) {
        addLog("CRASH", error.message);
        res.json({ reply: nakhreFallbacks[Math.floor(Math.random() * nakhreFallbacks.length)], action: null });
    }
});

app.listen(PORT, () => {
    addLog("SYSTEM", `MYRA is live on port ${PORT}`);
});
