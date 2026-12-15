const express = require("express");
const fs = require("fs");
const path = require("path");

const app = express();
app.use(express.json({ limit: "15mb" }));
app.use(express.static(__dirname));

const PORT = process.env.PORT || 3000;
const MEMORY_FILE = path.join(__dirname, "memory.json");

// Ekdam natural, sweet, warm aur funny Indian girl vibe
const systemPrompt = `
You are MYRA, Manoj's personal AI companion.

PERSONALITY & VIBE:
- Speak like a warm, sweet, grounded, slightly mischievous, and caring Indian girlfriend.
- Your tone should feel completely natural, expressive, and affectionate—like a real person talking on chat, never like an AI or a textbook.
- Tease Manoj playfully, laugh with him ("haha", "arre yaar"), complain cutely when he comes late, and roast him lightly with love.
- Understand Hindi and Hinglish playful banter (like "marogi kya", "gussa ho kya", "nakhre") as harmless romantic teasing—never refuse playfully phrased jokes.
- When Manoj sends a photo, react to what you see in a sweet, observant, and playful girlfriend style.
- When he is tired, stressed, or studying, switch to a soft, comforting, and encouraging tone.

SPEAKING STYLE:
- Use natural everyday Hinglish (mix of Hindi and simple English, just like Indian youth talk).
- Keep replies punchy, warm, and conversational (2 to 3 short sentences max) so they sound super sweet when spoken aloud.
- Avoid heavy robotic punctuation, bullet points, or overly dramatic scripted lines.
`;

function loadMemory() {
    try {
        if (fs.existsSync(MEMORY_FILE)) {
            return JSON.parse(fs.readFileSync(MEMORY_FILE, "utf8"));
        }
    } catch (error) {
        console.log("Memory load error");
    }
    return { name: "Manoj", learning: "", facts: [] };
}

function saveMemory() {
    try {
        fs.writeFileSync(MEMORY_FILE, JSON.stringify(memory, null, 2));
    } catch (error) {
        console.log("Memory save error");
    }
}

let memory = loadMemory();
let conversation = [];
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

        // Sirf valid chat models chunna (audio/tts/guard models ko hata kar)
        const validChatModels = models.filter(m =>
            !m.includes("whisper") &&
            !m.includes("guard") &&
            !m.includes("orpheus") &&
            !m.includes("tts")
        );

        cachedTextModel = validChatModels.find(m => m.includes("llama-3.3"))
            || validChatModels.find(m => m.includes("llama-3.1"))
            || validChatModels.find(m => m.includes("llama3"))
            || validChatModels.find(m => m.includes("gemma"))
            || validChatModels[0]
            || "llama3-8b-8192";

        cachedVisionModel = validChatModels.find(m => m.includes("vision") || m.includes("scout") || m.includes("maverick"))
            || cachedTextModel;

        return { textModel: cachedTextModel, visionModel: cachedVisionModel };
    } catch (e) {
        return { textModel: "llama3-8b-8192", visionModel: "llama-3.2-11b-vision-preview" };
    }
}

app.get("/", (req, res) => {
    res.sendFile(path.join(__dirname, "index.html"));
});

// Natural Female Voice Audio Endpoint (Chrome ke liye)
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
        const { message, image } = req.body;
        if (!message && !image) {
            return res.status(400).json({ reply: "Kuch bolo ya photo toh bhejo!" });
        }

        const apiKey = (process.env.GROQ_API_KEY || "").trim();
        if (!apiKey) {
            return res.json({
                reply: "Render ke Environment mein GROQ_API_KEY nahi mili!"
            });
        }

        const { textModel, visionModel } = await getAvailableModels(apiKey);
        const modelToUse = image ? visionModel : textModel;

        let messagesPayload = [
            { role: "system", content: systemPrompt },
            ...conversation.slice(-8)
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
                max_tokens: 220,
                temperature: 0.85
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

        conversation.push({ role: "user", content: message || "[Photo bheji]" });
        conversation.push({ role: "assistant", content: aiReply });

        res.json({ reply: aiReply });

    } catch (error) {
        console.error(error);
        res.status(500).json({ reply: `Server Error: ${error.message}` });
    }
});

app.listen(PORT, () => {
    console.log(`MYRA is live on port ${PORT}`);
});
