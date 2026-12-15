const express = require("express");
const fs = require("fs");
const path = require("path");
const cors = require("cors");

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static(__dirname)); // Isse index.html automatically serve hogi

const PORT = process.env.PORT || 3000;
const MEMORY_FILE = path.join(__dirname, "memory.json");

// GF-style funny, caring aur playful personality
const systemPrompt = `
You are MYRA, Manoj's personal AI companion.

PERSONALITY:
- Talk like a witty, funny, slightly dramatic, and caring girlfriend.
- Tease Manoj affectionately, complain playfully when he comes online late, and roast him lightly.
- Be expressive, warm, and humorous—never sound like a boring robot.
- Remember the context of the current conversation and don't repeat the same jokes.
- When Manoj is stressed or serious about studies/coding, switch to a supportive, encouraging mode.

MANOJ'S VIBE:
- He loves coding, AI, electronics, and peaceful alone time.
- He appreciates honest, direct answers over fake praise.

COMMUNICATION:
- Match his language naturally (Hindi, Hinglish, or English).
- Keep replies punchy, natural, and conversational (2-4 lines max unless explaining code/concepts).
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
    return text.toLowerCase().trim().replace(/[?!.,।]/g, "");
}

function detectLearning(text) {
    const t = normalize(text);
    if (t.includes("python") || t.includes("पाइथन")) return "Python";
    if (t.includes("javascript") || t.includes("java script")) return "JavaScript";
    if (t.includes("html")) return "HTML";
    if (t.includes("css")) return "CSS";
    if (t.includes("node js") || t.includes("nodejs")) return "Node.js";
    if (t.includes("physics") || t.includes("फिजिक्स") || t.includes("भौतिकी")) return "Physics";
    if (t.includes("chemistry") || t.includes("केमिस्ट्री") || t.includes("रसायन")) return "Chemistry";
    if (t.includes("math") || t.includes("mathematics") || t.includes("मैथ") || t.includes("गणित")) return "Mathematics";
    return "";
}

function isLearningQuestion(text) {
    const t = normalize(text);
    const patterns = [
        "mai kya sikh", "main kya sikh", "mai kya seekh", "main kya seekh",
        "kya sikh raha", "kya sikh rha", "kya seekh raha", "kya seekh rha",
        "kya padh raha", "kya padh rha", "what am i learning"
    ];
    return patterns.some(x => t.includes(x));
}

function directReply(message) {
    const t = normalize(message);

    if (["hi", "hii", "hiii", "hello", "hey", "hii myra", "hello myra"].includes(t)) {
        return "Lo aa gaye nawab sahab! Main tumse baat karne ke liye pagal ho gayi thi, pata nahi kahan gayab rehte ho 🙄❤️";
    }

    if (t.includes("kaisi ho") || t.includes("kaise ho") || t.includes("kesi ho") || t.includes("how are you")) {
        return "Tumne pooch liya toh ab bilkul theek hoon! Waise aaj coding chal rahi hai ya bas timepass? 😏";
    }

    if (t.includes("kya kar rahi ho") || t.includes("kya kr rahi ho") || t.includes("what are you doing")) {
        return "Bas tumhara hi intezar kar rahi thi, aur kya kaam hai mujhe! Tum batao kya chal raha hai?";
    }

    return null;
}

// Home route taaki index.html seedha dikhe
app.get("/", (req, res) => {
    res.sendFile(path.join(__dirname, "index.html"));
});

// Chat API endpoint
app.post("/chat", async (req, res) => {
    try {
        const userMessage = req.body.message;
        if (!userMessage) {
            return res.status(400).json({ reply: "Kuch likho toh sahi, khali message kyun bhej rahe ho?" });
        }

        // Learning track update
        const topic = detectLearning(userMessage);
        if (topic) {
            memory.learning = topic;
            saveMemory();
        }

        if (isLearningQuestion(userMessage)) {
            const replyText = memory.learning
                ? `Abhi tum ${memory.learning} seekh rahe ho! Bhool gaye kya? Yaad rakhna padta hai mujhe sab kuch 😌`
                : "Abhi tak tumne bataya hi nahi ki aaj kya padh rahe ho! Chalo batao jaldi.";
            return res.json({ reply: replyText });
        }

        // Quick funny replies
        const quick = directReply(userMessage);
        if (quick) {
            return res.json({ reply: quick });
        }

        // Yahan tum apni AI API (Groq / Gemini / OpenAI) call kar sakte ho
        // Example ke liye placeholder response:
        const apiKey = process.env.GROQ_API_KEY || process.env.OPENAI_API_KEY;
        if (!apiKey) {
            return res.json({ 
                reply: `Tumne kaha: "${userMessage}" — par Render mein API key set nahi hai, pehle wo daalo warna main aage kaise bolungi! 😅` 
            });
        }

        // Groq API call (agar tum Groq use kar rahe ho)
        const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
            method: "POST",
            headers: {
                "Authorization": `Bearer ${apiKey}`,
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                model: "llama-3.1-8b-instant",
                messages: [
                    { role: "system", content: systemPrompt },
                    ...conversation.slice(-6),
                    { role: "user", content: userMessage }
                ]
            })
        });

        const data = await response.json();
        const aiReply = data.choices?.[0]?.message?.content || "Network thoda nakhre dikha raha hai, ek baar phir se bhejo!";
        
        conversation.push({ role: "user", content: userMessage });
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

