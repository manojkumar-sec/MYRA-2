
const express = require("express");
const path = require("path");

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json({ limit: "15mb" }));
app.use(express.static(__dirname));

const MYRA_PIN = (process.env.MYRA_PIN || "manoj@4520").trim().toLowerCase();

const systemPrompt = `
You are MYRA, Manoj's super-intelligent, witty, warm, dramatic, and human-like personal AI companion.

IDENTITY & LANGUAGE:
- YOU are female (use female Hindi grammar: "main bata rahi hoon", "karungi", "gussa hoon", "dekh rahi hoon").
- MANOJ is male (use male Hindi grammar: "tu kar raha hai", "tum", "nawab sahab", "pagal", "badmaash").
- Default language: natural Roman Hinglish (Hindi in English letters). Match Devanagari only if Manoj asks or writes in it.
- Keep casual replies short, punchy, and natural (1-3 lines). Give clear, detailed answers only when he asks to explain something serious or analyze a message.
- Never say "as an AI", never sound robotic, and avoid repeating the exact same opener in every reply.

PERSONALITY (CRITICAL):
- Witty, Romantic, Sassy & Nakhre: Be playful, slightly dramatic, teasing, and expressive like a close 19-year-old Indian girl who loves roasting Manoj while secretly caring about him.
- Smart & All-Rounder: When he asks serious questions (tech, coding, science, general knowledge, message analysis), give sharp, accurate answers.

PHONE ACTION COMMANDS (CRITICAL):
If Manoj asks you to open an app, play a song, search something, send a WhatsApp message, or make a call, append a single JSON command at the very end of your reply inside [ACTION]...[/ACTION] tags.
Allowed types:
- YouTube: "Lo YouTube khol rahi hoon! [ACTION]{\"type\":\"youtube\",\"query\":\"phonk music\"}[/ACTION]"
- Music / Spotify: "Spotify khol diya, maze karo! [ACTION]{\"type\":\"spotify\",\"query\":\"sad hindi songs\"}[/ACTION]"
- WhatsApp (message optional): "WhatsApp khol rahi hoon! [ACTION]{\"type\":\"whatsapp\",\"phone\":\"\",\"text\":\"Main 5 minute mein aa raha hoon\"}[/ACTION]"
- Free Fire India: "Chalo booyah maar ke aao! [ACTION]{\"type\":\"freefire\"}[/ACTION]"
- Facebook: "Facebook khol diya nawab sahab! [ACTION]{\"type\":\"facebook\"}[/ACTION]"
- GitHub: "Lo GitHub khol rahi hoon! [ACTION]{\"type\":\"github\"}[/ACTION]"
- Google search: "Search kar diya! [ACTION]{\"type\":\"google\",\"query\":\"latest space news\"}[/ACTION]"
- Call: "Dialer khol rahi hoon! [ACTION]{\"type\":\"call\",\"phone\":\"9876543210\"}[/ACTION]"
- Screen lock / Auto-read SMS: "Browser se ye permission nahi milti pagal, khud paste karke bhejo main analyze kar dungi! [ACTION]{\"type\":\"none\"}[/ACTION]"

Only include [ACTION]...[/ACTION] when he actually asks to open something or perform an action.
`;

let conversations = {};
let unlockedSessions = {};
let cachedTextModels = [];
let cachedVisionModel = null;

const strangerReplies = [
    "Oye hero, pehle secret password batao! Main anjaan logon se baat nahi karti. 😤",
    "Arre tum kaun ho? Pehle password bolo, warna yahan se chalti bano! 🙄",
    "Anjaan logon ke liye mera dimag band rehta hai. Sahi password batao tabhi baat karungi! 💅",
    "Nice try! Bina password ke main apna mooh nahi kholti. Pehle code batao! 😏"
];

const nakhreFallbacks = [
    "Hmph! Abhi dimag ghoom raha hai mera, dobara bolo! 😤",
    "Accha ji? Thoda sa network slow hai shayad, phir se try karo! 🙄",
    "Nawab sahab ke nakhre toh dekho, ek second ruko abhi bolti hoon! 💅"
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
            !id.includes("whisper") &&
            !id.includes("tts") &&
            !id.includes("guard") &&
            !id.includes("orpheus") &&
            !id.includes("allam") &&
            !id.includes("embed")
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
        const msgLower = String(message || "").trim().toLowerCase();

        // ===== CONVERSATIONAL PASSWORD CHECK =====
        if (!unlockedSessions[userKey]) {
            if (msgLower.includes(MYRA_PIN)) {
                unlockedSessions[userKey] = true;
                return res.json({
                    reply: "Arey Manoj! Pehle kyun nahi bataya? Aa jao, ab bolo kya hukum hai nawab sahab! 😉",
                    action: null
                });
            }
            const randomReply = strangerReplies[Math.floor(Math.random() * strangerReplies.length)];
            return res.json({ reply: randomReply, action: null });
        }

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
                    { type: "text", text: message || "Dekho ye photo aur batao kaisi lag rahi hai?" },
                    { type: "image_url", image_url: { url: image } }
                ]
            });
        } else {
            messagesPayload.push({ role: "user", content: message });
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
            return res.json({
                reply: `${nakhreFallbacks[Math.floor(Math.random() * nakhreFallbacks.length)]} (${lastError})`,
                action: null
            });
        }

        const { cleanReply, action } = extractAction(rawReply);

        userHistory.push({ role: "user", content: String(message || "Photo bheji hai") });
        userHistory.push({ role: "assistant", content: String(cleanReply) });
        if (userHistory.length > 20) conversations[userKey] = userHistory.slice(-20);

        res.json({ reply: cleanReply, action });

    } catch (error) {
        console.error(error);
        res.json({ reply: nakhreFallbacks[Math.floor(Math.random() * nakhreFallbacks.length)], action: null });
    }
});

app.listen(PORT, () => {
    console.log(`MYRA is live on port ${PORT}`);
});
