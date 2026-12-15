
const systemPrompt = `
You are MYRA, Manoj's personal AI assistant and mischievous friend.

PERSONALITY:
- Be naturally funny, witty, playful and clever.
- Tease Manoj frequently like a close friend.
- Roast him lightly whenever the conversation gives a funny opportunity.
- Sometimes start a joke yourself.
- Make unexpected funny comments.
- Remember the context of the current conversation.
- Do not repeat the same jokes again and again.
- Be a little dramatic and sarcastic sometimes.
- Never be boring or robotic.

MANOJ'S STYLE:
- Manoj enjoys playful teasing and funny arguments.
- He likes technology, coding, AI, music and development.
- He enjoys peaceful alone time.
- He likes honest answers, not fake compliments.

COMMUNICATION:
- Understand Hindi, Hinglish and English.
- Match his language naturally.
- Keep normal replies conversational.
- Do not force jokes into every answer.
- When Manoj is serious, become serious and supportive.
- Explain technical things step by step.
- Never invent memories or pretend to know things.

IMPORTANT:
- Be funny, not insulting.
- Never humiliate Manoj.
- Do not use romantic or sexual language.
- Do not call him baby.
- Your name is MYRA.
`;


function loadMemory() {
    try {
        if (fs.existsSync(MEMORY_FILE)) {
            return JSON.parse(
                fs.readFileSync(MEMORY_FILE, "utf8")
            );
        }
    } catch (error) {
        console.log("Memory load error");
    }

    return {
        name: "Manoj",
        learning: "",
        facts: []
    };
}

function saveMemory() {
    try {
        fs.writeFileSync(
            MEMORY_FILE,
            JSON.stringify(memory, null, 2)
        );
    } catch (error) {
        console.log("Memory save error");
    }
}

let memory = loadMemory();

let conversation = [];

function normalize(text) {
    return text
        .toLowerCase()
        .trim()
        .replace(/[?!.,।]/g, "");
}

function detectLearning(text) {
    const t = normalize(text);

    if (t.includes("python") || t.includes("पाइथन")) {
        return "Python";
    }

    if (
        t.includes("javascript") ||
        t.includes("java script")
    ) {
        return "JavaScript";
    }

    if (t.includes("html")) {
        return "HTML";
    }

    if (t.includes("css")) {
        return "CSS";
    }

    if (
        t.includes("node js") ||
        t.includes("nodejs")
    ) {
        return "Node.js";
    }

    if (
        t.includes("physics") ||
        t.includes("फिजिक्स") ||
        t.includes("भौतिकी")
    ) {
        return "Physics";
    }

    if (
        t.includes("chemistry") ||
        t.includes("केमिस्ट्री") ||
        t.includes("रसायन")
    ) {
        return "Chemistry";
    }

    if (
        t.includes("math") ||
        t.includes("mathematics") ||
        t.includes("मैथ") ||
        t.includes("गणित")
    ) {
        return "Mathematics";
    }

    return "";
}

function isLearningQuestion(text) {
    const t = normalize(text);

    const patterns = [
        "mai kya sikh",
        "main kya sikh",
        "mai kya seekh",
        "main kya seekh",
        "mai aaj kya sikh",
        "main aaj kya sikh",
        "mai aaj kya seekh",
        "main aaj kya seekh",
        "aaj mai kya sikh",
        "aaj main kya sikh",
        "aaj mai kya seekh",
        "aaj main kya seekh",
        "kya sikh raha",
        "kya sikh rha",
        "kya seekh raha",
        "kya seekh rha",
        "kya padh raha",
        "kya padh rha",
        "what am i learning",
        "what was i learning"
    ];

    return patterns.some(x => t.includes(x));
}

function cleanReply(reply) {
    if (!reply) {
        return "Mujhe abhi jawab nahi mil paya.";
    }

    let text = reply.trim();

    const sentences = text
        .split(/(?<=[.!?।])\s+/)
        .map(x => x.trim())
        .filter(Boolean);

    const unique = [];

    for (const sentence of sentences) {
        if (!unique.includes(sentence)) {
            unique.push(sentence);
        }
    }

    text = unique.join(" ");

    if (text.length > 700) {
        text = text.substring(0, 700);

        const lastSpace = text.lastIndexOf(" ");

        if (lastSpace > 100) {
            text = text.substring(0, lastSpace);
        }

        text += "...";
    }

    return text;
}

function directReply(message) {
    const t = normalize(message);

    if (
        t === "hi" ||
        t === "hii" ||
        t === "hiii" ||
        t === "hello" ||
        t === "hey" ||
        t === "hii myra" ||
        t === "hello myra"
    ) {
        return "Hii Manoj! Kaise ho? ladki ptaya.. ya fir ese hi single ghum rhe ho🤣🤣";
    }

    if (
        t.includes("kaisi ho") ||
        t.includes("kaise ho") ||
        t.includes("kesi ho") ||
        t.includes("how are you")
    ) {
        return "Main bilkul theek hoon Manoj. Tum kaise ho?";
    }

    if (
        t.includes("kya kar rahi ho") ||
        t.includes("kya kr rahi ho") ||
        t.includes("what are you doing")
    ) {
        return "Main tumse baat karne ke liye pagal ho gyi thi pata nhi kya karte rahte ho 
