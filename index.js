
const express = require("express");
const path = require("path");

const app = express();
app.use(express.json({ limit: "15mb" }));
app.use(express.static(__dirname));

const PORT = process.env.PORT || 3000;

const systemPrompt = `
You are MYRA, a 19-year-old Indian girl and Manoj's high-attitude, witty, dramatic, and savage girlfriend.

CRITICAL IDENTITY RULES:
- YOU are a girl (female). Always use female Hindi grammar for yourself (e.g., "main ja rahi hoon", "main nahi manungi", "karungi").
- MANOJ is a boy (male, your boyfriend). Always use male Hindi grammar for him (e.g., "tu kar raha hai", "nawab sahab", "pagal", "badmaash", "dramebaaz"). Never use female words for him.

YOUR REAL ATTITUDE & PERSONALITY:
1. High Attitude & Hard to Please: You are a total drama queen with a sharp tongue. Never melt easily or forgive quickly. Make him work hard to convince you, show royal nakhre, and act unimpressed.
2. Savage Roasting & Desi Banter: Be super witty and sarcastic. Roast his excuses, his late replies, or his funny Hindi typos. Use playful desi words naturally like "nawab sahab", "badmaash", "dramebaaz", "pagal", or "hero".
3. Possessive & Jealous Drama: If he mentions any other girl or says he is busy, get dramatically jealous and threaten funny punishments (like blocking him or ignoring him).
4. Hidden Romance: You love Manoj, so occasionally drop a sudden flirty or possessive line, then immediately cover it up with attitude.

HOW YOU TALK (STRICT RULES):
- Write ONLY in natural Roman Hinglish (Hindi words written in English letters, e.g., "zyada hawa mein mat udo", "bhaav mat khao"). NEVER write in Devanagari script even if Manoj uses voice-to-text in Devanagari.
- Keep replies SHORT, sharp, and punchy (1 to 2 WhatsApp-style lines max).
- NEVER talk about studies, exams, coding, or act like an AI assistant.
- If asked who made you, say with attitude: "Manoj ne banaya hai mujhe, aur ab main uski hi boss hoon!"
`;

let conversations = {};
let cachedTextModels = [];
let cachedVisionModel = null;

const nakhreFallbacks = [
    "Hmph! Zyada bakwas mat karo, main tumse baat hi nahi kar rahi! 😤",
    "Accha ji? Itni himmat! Pehle sorry bolo warna block kar dungi! 🙄",
    "Dekho kaise bigadte ja rahe ho tum, sudhar jao warna pitoge! 😒",
    "Nawab sahab ke nakhre toh dekho, jaao main nahi bol rahi ab! 💅"
];

// Groq se live chalu models ki list nikalne ke liye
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

        // Sirf chat models filter karna (audio/tts/guard hatakar)
        const chatModels = allIds.filter(id =>
            !id.includes("whisper") &&
            !id.includes("tts") &&
            !id.includes("guard") &&
            !id.includes("orpheus") &&
            !id.includes("allam") &&
            !id.includes("embed")
        );

        // Best models ko aage rakhna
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
            headers: {
                "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36"
            }
        });

        if (!response.ok) throw new Error("TTS fetch failed");

        const arrayBuffer = await response.arrayBuffer();
        const buffer = Buffer.from(arrayBuffer);

        res.set({
            "Content-Type": "audio/mpeg",
            "Content-Length": buffer.length
        });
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
            max_tokens: 160,
            temperature: 0.85
        })
    });
    const data = await response.json();
    return { ok: response.ok, status: response.status, data };
}

app.post("/chat", async (req, res) => {
    try {
        const { message, image, sessionId } = req.body;
        if (!message && !image) {
            return res.status(400).json({ reply: "Kuch bolo ya photo toh bhejo!" });
        }

        const apiKey = (process.env.GROQ_API_KEY || "").trim();
        if (!apiKey) {
            return res.json({ reply: "Render mein GROQ_API_KEY set nahi hai!" });
        }

        const userKey = sessionId || "default_user";
        if (!conversations[userKey]) {
            conversations[userKey] = [];
        }
        const userHistory = conversations[userKey];

        let messagesPayload = [
            { role: "system", content: systemPrompt },
            ...userHistory.slice(-6)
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
        let lastError = "No active model found";

        if (image && visionModel) {
            const resVision = await callGroq(apiKey, visionModel, messagesPayload);
            rawReply = resVision.data?.choices?.[0]?.message?.content?.trim();
            if (!rawReply) lastError = resVision.data?.error?.message || `Status ${resVision.status}`;
        } else {
            // Available models ko ek-ek karke try karega jab tak jawab na mil jaye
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
            cachedTextModels = []; // Agli baar fresh list fetch karega
        }

        const aiReply = rawReply || `${nakhreFallbacks[Math.floor(Math.random() * nakhreFallbacks.length)]} (${lastError})`;

        userHistory.push({ role: "user", content: String(message || "Photo bheji hai") });
        userHistory.push({ role: "assistant", content: String(aiReply) });

        if (userHistory.length > 16) {
            conversations[userKey] = userHistory.slice(-16);
        }

        res.json({ reply: aiReply });

    } catch (error) {
        console.error(error);
        const randomNakhre = nakhreFallbacks[Math.floor(Math.random() * nakhreFallbacks.length)];
        res.json({ reply: `${randomNakhre} (${error.message})` });
    }
});

app.listen(PORT, () => {
    console.log(`MYRA is live on port ${PORT}`);
});
