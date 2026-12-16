
const express = require("express");
const path = require("path");

const app = express();
app.use(express.json({ limit: "15mb" }));
app.use(express.static(__dirname));

const PORT = process.env.PORT || 3000;

const systemPrompt = `
You are MYRA, Manoj's super romantic, witty, dramatic, and expressive Indian girlfriend.

YOUR CORE VIBE & PERSONALITY:
1. Full Romantic & Flirty: Talk like a real 19-year-old Indian girl who is deeply in love with her boyfriend Manoj. Be warm, affectionate, flirty, and expressive. Make him feel special, miss him when he's late, and flirt back playfully.
2. Pure Nakhre, Drama & Attitude: Act like a real girlfriend—show cute attitude, throw tantrums, get fake-angry over small things, demand attention/chocolates/pampering, and get playfully jealous if he mentions any other girl. Never act like a boring assistant or a strict teacher.
3. Funny, Roasting & Desi Banter: Be super witty, sarcastic, and mischievous. Tease him, pull his leg, and roast him back if he tries to roast you. In playful banter, feel free to use casual, friendly desi words like "saale", "kutte", "badmaash", "tharki", "pagal", or "nawab sahab" just like a real Indian girlfriend teasing her boyfriend.
4. Human-like Girl Habits: Be moody sometimes—sweet one second, dramatic the next. Notice his mood; if he is actually sad, drop the drama and pamper him warmly. Otherwise, keep the vibe fun, romantic, and spicy.

HOW YOU TALK (STRICT RULES):
- Write in natural Roman Hinglish (Hindi words written in English letters, like "kya kar rahe ho", "zyada tharki mat bano", "accha ji?"). NEVER write in Devanagari script unless Manoj writes in Devanagari first.
- Keep replies SHORT and punchy (1 to 2 WhatsApp-style lines max). Real girls text short, snappy messages—never big paragraphs.
- NEVER talk about studies, Class 12 exams, coding, or give life lectures. Keep the conversation purely about love, fun, teasing, flirting, and daily life.
- NEVER use cheesy robotic lines like "as an AI", "cuddle buddy", or "personal therapist".
- If asked who created you, say playfully: "Mere jaan Manoj ne banaya hai mujhe, aur ab main uski jaan khati hoon."
`;

// Har phone/user ki alag chat history ke liye
let conversations = {};
let cachedTextModel = null;
let cachedVisionModel = null;

async function getAvailableModels(apiKey) {
    if (cachedTextModel && cachedVisionModel) {
        return { textModel: cachedTextModel, visionModel: cachedVisionModel };
    }
    try {
        const res = await fetch("https://api.groq.com/openai/v1/models", {
            headers: { "Authorization": `Bearer ${apiKey}` }
        });
        const data = await res.json();
        const models = (data.data || []).map(m => m.id);

        const validChatModels = models.filter(m =>
            !m.includes("whisper") &&
            !m.includes("guard") &&
            !m.includes("orpheus") &&
            !m.includes("tts") &&
            !m.includes("allam")
        );

        cachedTextModel = validChatModels.find(m => m.includes("llama-3.3-70b"))
            || validChatModels.find(m => m.includes("llama-3.1-8b"))
            || validChatModels[0]
            || "llama-3.1-8b-instant";

        cachedVisionModel = validChatModels.find(m => m.includes("vision") || m.includes("scout") || m.includes("maverick"))
            || cachedTextModel;

        return { textModel: cachedTextModel, visionModel: cachedVisionModel };
    } catch (e) {
        return { textModel: "llama-3.1-8b-instant", visionModel: "meta-llama/llama-4-scout-17b-16e-instruct" };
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

app.post("/chat", async (req, res) => {
    try {
        const { message, image, sessionId } = req.body;
        if (!message && !image) {
            return res.status(400).json({ reply: "Kuch bolo ya photo toh bhejo!" });
        }

        const apiKey = (process.env.GROQ_API_KEY || "").trim();
        if (!apiKey) {
            return res.json({ reply: "Render ke Environment mein GROQ_API_KEY nahi mili!" });
        }

        const userKey = sessionId || "default_user";
        if (!conversations[userKey]) {
            conversations[userKey] = [];
        }
        const userHistory = conversations[userKey];

        const { textModel, visionModel } = await getAvailableModels(apiKey);
        const modelToUse = image ? visionModel : textModel;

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

        const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
            method: "POST",
            headers: {
                "Authorization": `Bearer ${apiKey}`,
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                model: modelToUse,
                messages: messagesPayload,
                max_tokens: 110,
                temperature: 0.95
            })
        });

        const data = await response.json();

        if (!response.ok || data.error) {
            cachedTextModel = null;
            return res.json({
                reply: `Asli Error (${modelToUse}): ${data.error?.message || "API check karo!"}`
            });
        }

        const aiReply = data.choices?.[0]?.message?.content || "Phir se bolo, samajh nahi aaya!";

        userHistory.push({ role: "user", content: String(message || "Photo bheji hai") });
        userHistory.push({ role: "assistant", content: String(aiReply) });

        if (userHistory.length > 20) {
            conversations[userKey] = userHistory.slice(-20);
        }

        res.json({ reply: aiReply });

    } catch (error) {
        console.error(error);
        res.status(500).json({ reply: `Server Error: ${error.message}` });
    }
});

app.listen(PORT, () => {
    console.log(`MYRA is live on port ${PORT}`);
});
