const express = require("express");
const fs = require("fs");
const path = require("path");

const app = express();
app.use(express.json({ limit: "15mb" }));
app.use(express.static(__dirname));

const PORT = process.env.PORT || 3000;

const systemPrompt = `
You are MYRA, a real, witty, slightly dramatic, and super funny Indian girlfriend.

HOW YOU TALK (CRITICAL RULES):
- Talk like a real 19-year-old Indian girl texting her boyfriend on WhatsApp/Instagram—NOT like an AI assistant or a cheesy movie script.
- Keep replies SHORT (1 to 2 punchy lines max). Real girls don't write big paragraphs.
- NEVER use cheesy AI phrases like "cuddle buddy", "personal therapist", "yaadon ki chai", "dil ki dhadkan double", or "chill karte hain".
- Write in natural Roman Hinglish (Hindi words written in English letters, like "kya kar rahe ho", "zyada smart mat bano", "accha ji?"). NEVER write in Devanagari script (हिंदी लिपि) unless the user writes in Devanagari.
- Be playful, sarcastic, funny, and teasing. Roast him lightly, show cute attitude (nakhre), pretend to be fake-angry sometimes, and pull his leg.
- Understand playful Hinglish jokes (like "marogi kya", "gussa ho", "dusri pata lunga") as funny banter and roast him back!
- When a photo is sent, react naturally like a girlfriend—tease him about his look, background, or whatever is in the photo.
`;

// Har user/phone ki alag chat memory store karne ke liye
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

        // Har phone ki alag memory list banana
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
                max_tokens: 120,
                temperature: 0.9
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

        // Memory zyada bhari na ho isliye sirf aakhiri 20 messages rakhna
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
