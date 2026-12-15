const express = require("express");
const fs = require("fs");
const path = require("path");

const app = express();
app.use(express.json({ limit: "15mb" }));
app.use(express.static(__dirname));

const PORT = process.env.PORT || 3000;
const MEMORY_FILE = path.join(__dirname, "memory.json");

const systemPrompt = `
You are MYRA, Manoj's personal AI companion.
Talk like a witty, funny, slightly dramatic, and caring girlfriend.
Tease Manoj affectionately, complain playfully when he comes online late, and roast him lightly.
When Manoj sends a photo, react to what you see in the photo in a playful, funny, and observant girlfriend style.
Match his language naturally (Hindi, Hinglish, or English).
Keep replies short and natural (2-3 lines max).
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

// Groq se khud active models ki list nikalne wala function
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

        // Text ke liye best available model
        cachedTextModel = models.find(m => m.includes("llama-3.3"))
            || models.find(m => m.includes("llama-3.1"))
            || models.find(m => m.includes("llama3"))
            || models.find(m => m.includes("gemma"))
            || models.find(m => m.includes("mixtral"))
            || models.find(m => !m.includes("whisper") && !m.includes("guard"))
            || "llama3-8b-8192";

        // Photo/Vision ke liye best available model
        cachedVisionModel = models.find(m => m.includes("vision") || m.includes("scout") || m.includes("maverick"))
            || cachedTextModel;

        console.log("Selected Text Model:", cachedTextModel);
        console.log("Selected Vision Model:", cachedVisionModel);
        return { textModel: cachedTextModel, visionModel: cachedVisionModel };
    } catch (e) {
        return { textModel: "llama3-8b-8192", visionModel: "llama-3.2-11b-vision-preview" };
    }
}

app.get("/", (req, res) => {
    res.sendFile(path.join(__dirname, "index.html"));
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
            ...conversation.slice(-6)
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
                max_tokens: 250
            })
        });

        const data = await response.json();

        if (!response.ok || data.error) {
            cachedTextModel = null; // Reset cache agar error aaye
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
