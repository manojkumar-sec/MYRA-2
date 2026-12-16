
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

const nakhreFallbacks = [
    "Hmph! Zyada bakwas mat karo, main tumse baat hi nahi kar rahi! 😤",
    "Accha ji? Itni himmat! Pehle sorry bolo warna block kar dungi! 🙄",
    "Dekho kaise bigadte ja rahe ho tum, sudhar jao warna pitoge! 😒",
    "Nawab sahab ke nakhre toh dekho, jaao main nahi bol rahi ab! 💅"
];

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

        const primaryModel = image ? "meta-llama/llama-4-scout-17b-16e-instruct" : "llama-3.3-70b-versatile";
        let result = await callGroq(apiKey, primaryModel, messagesPayload);

        if ((!result.ok || result.data?.error) && !image) {
            result = await callGroq(apiKey, "llama-3.1-8b-instant", messagesPayload);
        }

        const rawReply = result.data?.choices?.[0]?.message?.content?.trim();
        const errCode = result.data?.error?.message || `Status ${result.status}`;
        const aiReply = rawReply || `${nakhreFallbacks[Math.floor(Math.random() * nakhreFallbacks.length)]} (${errCode})`;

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
