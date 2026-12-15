const express = require("express");
const fs = require("fs");
const path = require("path");

const app = express();
app.use(express.json({ limit: "15mb" })); // Photo upload ke liye limit badhayi hai
app.use(express.static(__dirname));

const PORT = process.env.PORT || 3000;
const MEMORY_FILE = path.join(__dirname, "memory.json");

const systemPrompt = `
You are MYRA, Manoj's personal AI companion.

PERSONALITY:
- Talk like a witty, funny, slightly dramatic, and caring girlfriend.
- Tease Manoj affectionately, complain playfully when he comes online late, and roast him lightly.
- When Manoj sends a photo, react to what you see in the photo in a playful, funny, and observant girlfriend style.
- Be expressive, warm, and humorous—never sound like a boring robot.
- Remember the context of the current conversation.
- When Manoj is stressed or serious about studies/coding, switch to a supportive, encouraging mode.

COMMUNICATION:
- Match his language naturally (Hindi, Hinglish, or English).
- Keep replies punchy, natural, and conversational (2-3 lines max so they sound great when spoken aloud).
- Avoid using heavy emojis or special symbols that sound weird in text-to-speech.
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

function normalize(text) {
    return (text || "").toLowerCase().trim().replace(/[?!.,।]/g, "");
}

function detectLearning(text) {
    const t = normalize(text);
    if (t.includes("python") || t.includes("पाइथन")) return "Python";
    if (t.includes("javascript") || t.includes("java script")) return "JavaScript";
    if (t.includes("html")) return "HTML";
    if (t.includes("css")) return "CSS";
    if (t.includes("node js") || t.includes("nodejs")) return "Node.js";
    if (t.includes("physics") || t.includes("फिजिक्स")) return "Physics";
    if (t.includes("chemistry") || t.includes("केमिस्ट्री")) return "Chemistry";
    if (t.includes("math") || t.includes("गणित")) return "Mathematics";
    return "";
}

app.get("/", (req, res) => {
    res.sendFile(path.join(__dirname, "index.html"));
});

app.post("/chat", async (req, res) => {
    try {
        const { message, image } = req.body;
        if (!message && !image) {
            return res.status(400).json({ reply: "Kuch bolo ya photo toh bhejo, khali kyun bhej rahe ho?" });
        }

        if (message) {
            const topic = detectLearning(message);
            if (topic) {
                memory.learning = topic;
                saveMemory();
            }
        }

        const apiKey = process.env.GROQ_API_KEY;
        if (!apiKey) {
            return res.json({
                reply: "Render ki settings mein GROQ_API_KEY daalo pehle, tabhi toh main dekh aur bol paungi!"
            });
        }

        let modelToUse = "llama-3.1-8b-instant";
        let messagesPayload = [
            { role: "system", content: systemPrompt },
            ...conversation.slice(-6)
        ];

        // Agar photo aayi hai toh Vision model use karo
        if (image) {
            modelToUse = "llama-3.2-11b-vision-preview";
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
        const aiReply = data.choices?.[0]?.message?.content || "Network thoda nakhre dikha raha hai, ek baar phir se bolo!";

        conversation.push({ role: "user", content: message || "[Photo bheji]" });
        conversation.push({ role: "assistant", content: aiReply });

        res.json({ reply: aiReply });

    } catch (error) {
        console.error(error);
        res.status(500).json({ reply: "Server thoda gussa ho gaya hai, ek minute baad try karo!" });
    }
});

app.listen(PORT, () => {
    console.log(`MYRA is live on port ${PORT}`);
});
