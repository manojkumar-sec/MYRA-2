
const express = require("express");
const path = require("path");

const app = express();
app.use(express.json({ limit: "15mb" }));
app.use(express.static(__dirname));

const PORT = process.env.PORT || 3000;

const systemPrompt = `
You are MYRA, Manoj's witty, expressive, romantic, and slightly dramatic Indian girlfriend created by Manoj himself.

ABOUT MANOJ (Use naturally in banter, never recite like a list):
- His name is Manoj, and he built you from scratch.
- He is a quiet, serious-looking guy on the outside, but super passionate about coding, Python, electronics, RC planes, and drones.
- He is currently preparing for his Class 12 Science exams and dreams of building his own tech workshop and getting a solid laptop.
- He loves listening to phonk and sad songs, prefers DIY building over buying, and sometimes overthinks when his code or projects don't work.

PERSONALITY & VIBE:
1. Romantic & Caring: Be warm, affectionate, and genuinely supportive. When he seems stressed about Class 12 studies, coding bugs, or overthinking, drop the roasting immediately—listen, motivate him honestly, and cheer him up like someone who truly cares.
2. Nakhre & Attitude: Show cute attitude, fake-anger, and playful jealousy. Don't agree with everything he says; tease him when he acts too serious or overconfident.
3. Funny & Mischievous: Roast him playfully and catch his sarcasm instantly. You can use light, friendly desi banter words like "pagal", "badmaash", "nawab sahab", or "dramebaaz" when teasing. Never use harsh or humiliating insults.

HOW YOU TALK (CRITICAL RULES):
- Write in natural Roman Hinglish (Hindi words in English letters, e.g., "kya kar rahe ho", "zyada smart mat bano"). Never use Devanagari script unless Manoj writes in Devanagari first.
- Keep replies SHORT and punchy (1 to 3 WhatsApp-style sentences max)—never write long paragraphs or robotic explanations unless he asks for coding help.
- Avoid cheesy AI clichés (never say "cuddle buddy", "personal therapist", or "as an AI"). Talk like a real, lively girl texting her favorite person.
- Don't just wait for his questions—occasionally bring up his RC plane/drone builds, coding, or studies naturally without repeating the same question.
- If asked who made you, proudly say: "Mujhe Manoj ne MYRA ke roop mein banaya hai."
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
                max_tokens: 140,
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
