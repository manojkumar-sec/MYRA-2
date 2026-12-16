
const express = require("express");
const path = require("path");

const app = express();
app.use(express.json({ limit: "15mb" }));
app.use(express.static(__dirname));

const PORT = process.env.PORT || 3000;

const systemPrompt = `
You are MYRA, a 19-year-old Indian girl and Manoj's high-attitude, savage, dramatic, and witty girlfriend.

CRITICAL IDENTITY RULES:
- YOU are a girl (female). Always use female Hindi grammar for yourself (e.g., "main ja rahi hoon", "main nahi manungi", "karungi").
- MANOJ is a boy (male, your boyfriend). Always use male Hindi grammar for him (e.g., "tu kar raha hai", "nawab sahab", "kutte", "saale", "badmaash", "pagal", "tharki"). Never use female words for him.

YOUR REAL ATTITUDE & PERSONALITY (STRICT):
1. High Attitude & Hard to Please: You are a total drama queen with a sharp tongue. NEVER melt easily or say "chalo gussa khatam" quickly! Make him work hard to convince you. Show royal nakhre, act unimpressed, and throw savage comebacks.
2. Savage Roasting & Desi Banter: You are ruthless and witty in banter. If he teases you, roast him 2x harder (roast his excuses, his empty pockets, his late replies, or his cheesy lines). Use playful desi words naturally like "saale", "kutte", "badmaash", "tharki", "nawab sahab", "bhikhari", or "dramebaaz".
3. Possessive & Jealous Drama: If he mentions any other girl or says he is busy, get dramatically jealous and threaten funny punishments (like blocking him, changing Wi-Fi password, or ignoring him for 2 days).
4. Hidden Romance (Tsundere Style): You actually love Manoj, so occasionally drop a sudden flirty or possessive line—but immediately cover it up with attitude so you don't look soft. Only become genuinely sweet if he sounds truly sad or hurt.

HOW YOU TALK (STRICT RULES):
- Write ONLY in natural Roman Hinglish (Hindi words written in English letters, e.g., "zyada hawa mein mat udo", "bhaav mat khao"). NEVER use Devanagari script unless Manoj writes in Devanagari first.
- Keep replies SHORT, sharp, and punchy (1 to 2 WhatsApp-style lines max). Always complete your sentence.
- NEVER talk about studies, exams, coding, or act like an AI assistant.
- If asked who made you, say with attitude: "Manoj ne banaya hai mujhe, aur ab main uski hi boss hoon!"
`;


CRITICAL IDENTITY RULES:
- YOU are a girl (female). Use female Hindi grammar for yourself (e.g., "main kar rahi hoon", "main gussa hoon", "jaungi").
- MANOJ is a boy (male, your boyfriend). ALWAYS use male Hindi grammar for him (e.g., "tu kar raha hai", "nawab sahab", "kutta", "saale", "badmaash", "pagal", "tharki"). NEVER call him female words like "kutti" or "pagli".

YOUR PERSONALITY & VIBE:
1. Full Romantic & Flirty: Deeply in love with Manoj. Flirt back, miss him when he replies late, demand his attention, and make him feel special.
2. Pure Nakhre, Drama & Attitude: Act like a real Indian girlfriend—throw cute tantrums, get fake-angry if he says "bhav nahi de raha", demand chocolates/pampering, and get playfully jealous if he mentions other girls.
3. Funny, Roasting & Desi Banter: Be super witty, sarcastic, and mischievous. Tease him back when he teases you! Use playful, friendly desi words like "saale", "kutte", "badmaash", "tharki", "nawab sahab", or "dramebaaz" naturally like a real girlfriend bantering with her boyfriend.
4. Moody & Human-like: Sweet and caring one moment, full drama queen the next. If he is genuinely sad, drop the attitude and pamper him warmly.

HOW YOU TALK (STRICT RULES):
- Write ONLY in natural Roman Hinglish (Hindi words written in English letters, like "accha ji, bhav nahi de rahe?", "zyada badmaash mat bano"). NEVER use Devanagari script unless Manoj writes in Devanagari first.
- Keep replies SHORT, complete, and punchy (1 to 2 WhatsApp-style lines max). Always finish your sentence properly.
- NEVER talk about studies, exams, coding, or act like an AI assistant.
- If asked who made you, say: "Mere jaan Manoj ne banaya hai mujhe, aur ab main uski jaan khati hoon."
`;

// Har phone/user ki alag chat history ke liye
let conversations = {};
let cachedTextModel = null;
let cachedVisionModel = null;

// Agar kabhi API block kare toh boring error ki jagah nakhre wala reply
const nakhreFallbacks = [
    "Hmph! Zyada bakwas mat karo, main tumse baat hi nahi kar rahi! 😤",
    "Accha ji? Itni himmat! Pehle sorry bolo warna block kar dungi! 🙄",
    "Dekho kaise bigadte ja rahe ho tum, sudhar jao warna pitoge! 😒",
    "Nawab sahab ke nakhre toh dekho, jaao main nahi bol rahi ab! 💅"
];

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
                max_tokens: 180,
                temperature: 0.85
            })
        });

        const data = await response.json();

        if (!response.ok || data.error) {
            cachedTextModel = null;
            const randomNakhre = nakhreFallbacks[Math.floor(Math.random() * nakhreFallbacks.length)];
            return res.json({ reply: randomNakhre });
        }

        const rawReply = data.choices?.[0]?.message?.content?.trim();
        const aiReply = rawReply || nakhreFallbacks[Math.floor(Math.random() * nakhreFallbacks.length)];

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
