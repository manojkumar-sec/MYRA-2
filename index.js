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

app.get("/", (req, res) => {
    res.sendFile(path.join(__dirname, "index.html"));
});

app.post("/chat", async (req, res) => {
    try {
        const { message, image } = req.body;
        if (!message && !image) {
            return res.status(400).json({ reply: "Kuch bolo ya photo toh bhejo!" });
        }

        // Koi bhi API key ho (GROQ ya OPENAI), ye khud dhoondh lega
        const apiKey = (process.env.GROQ_API_KEY || process.env.OPENAI_API_KEY || "").trim();
        if (!apiKey) {
            return res.json({
                reply: "Render ke Environment mein API Key nahi mili! Pehle key save karo."
            });
        }

        // Key check karke URL aur Model set karna
        const isGroq = apiKey.startsWith("gsk_");
        const apiUrl = isGroq 
            ? "https://api.groq.com/openai/v1/chat/completions" 
            : "https://api.openai.com/v1/chat/completions";

        let modelToUse = isGroq ? "llama-3.3-70b-versatile" : "gpt-4o-mini";

        let messagesPayload = [
            { role: "system", content: systemPrompt },
            ...conversation.slice(-6)
        ];

        if (image) {
            if (isGroq) {
                modelToUse = "meta-llama/llama-4-scout-17b-16e-instruct";
            }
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

        const response = await fetch(apiUrl, {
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
            return res.json({
                reply: `Asli Error: ${data.error?.message || "API Key check karo!"}`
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
