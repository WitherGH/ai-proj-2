import express from "express";
import fetch from "node-fetch";
import cors from "cors";
import path from "path";
import { fileURLToPath } from "url";
import dotenv from "dotenv";

dotenv.config({ override: true });

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();

app.use(express.static(__dirname, { index: "index.html" }));

app.use(cors());
app.use(express.json());

app.get("/api/health", (req, res) => {
  const openrouterKey = (process.env.OPENROUTER_API_KEY || "").trim();
  const openaiKey = (process.env.OPENAI_API_KEY || "").trim();
  const provider = openrouterKey ? "openrouter" : "openai";
  const key = openrouterKey || openaiKey;
  const masked = key ? `${key.slice(0, 6)}...${key.slice(-4)}` : "";
  const model = provider === "openrouter" ? (process.env.OPENROUTER_MODEL || "gemma-3-4b-it:free") : (process.env.OPENAI_MODEL || "gpt-4.1-mini");
  res.type("application/json").send(JSON.stringify({ ok: true, provider, hasKey: !!key, keyPreview: masked, model }));
});


app.get("/api/chat", (req, res) => {
  res.status(405).type("text/plain").send("Use POST /api/chat");
});


app.post("/api/chat", async (req, res) => {
  const { prompt } = req.body || {};
  if (!prompt) return res.status(400).send("Missing prompt");

  const openrouterKey = (process.env.OPENROUTER_API_KEY || '').trim();
  const openaiKey = (process.env.OPENAI_API_KEY || '').trim();
  const provider = openrouterKey ? 'openrouter' : 'openai';
  const apiKey = provider === 'openrouter' ? openrouterKey : openaiKey;

  if (!apiKey) {
    return res.status(500).type("text/plain").send("Server misconfigured: missing API key");
  }
  const looksPlaceholder = /<yourkey>|^sk-\.{0,2}$/.test(apiKey) || apiKey.toLowerCase() === "sk-...";
  if (looksPlaceholder) {
    return res.status(400).type("text/plain").send("Invalid API key: replace placeholder with your real key from the dashboard.");
  }

  const model = provider === 'openrouter'
    ? (process.env.OPENROUTER_MODEL || 'gemma-3-4b-it:free')
    : (process.env.OPENAI_MODEL || 'gpt-4.1-mini');

  let url = "";
  let headers = {};
  let requestBody = "";

  if (provider === 'openrouter') {
    url = 'https://openrouter.ai/api/v1/chat/completions';
    headers = {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
      "HTTP-Referer": req.headers.origin || 'http://localhost:8787',
      "X-Title": 'Hello AI',
    };
    requestBody = JSON.stringify({
      model,
      messages: [{ role: 'user', content: prompt }],
      stream: true,
    });
  } else {
    url = 'https://api.openai.com/v1/responses';
    headers = {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    };
    requestBody = JSON.stringify({
      model,
      input: prompt,
      stream: true,
    });
  }

  const upstream = await fetch(url, { method: 'POST', headers, body: requestBody });

  if (!upstream.ok || !upstream.body) {
    const msg = await upstream.text();
    res.status(502).type("text/plain").send(`Upstream error: ${msg}`);
    return;
  }

  res.status(200);
  res.setHeader("Content-Type", "text/plain; charset=utf-8");
  res.setHeader("Transfer-Encoding", "chunked");
  res.setHeader("Cache-Control", "no-cache");

  const decoder = new TextDecoder();
  let buf = "";

  async function processChunk(chunk) {
    buf += typeof chunk === 'string' ? chunk : decoder.decode(chunk, { stream: true });
    const lines = buf.split("\n");
    for (let i = 0; i < lines.length - 1; i++) {
      const line = lines[i].trim();
      if (!line.startsWith("data:")) continue;
      const jsonStr = line.slice(5).trim();
      if (!jsonStr || jsonStr === "[DONE]") continue;
      try {
        const evt = JSON.parse(jsonStr);
        let out = "";
        if (evt.type === "response.output_text.delta" && typeof evt.delta === "string") out = evt.delta;
        else if (typeof evt.output_text === "string") out = evt.output_text;
        else if (typeof evt.delta === "string") out = evt.delta;
        else if (evt.choices && Array.isArray(evt.choices)) {
          const choice = evt.choices[0];
          if (choice?.delta?.content && typeof choice.delta.content === 'string') out = choice.delta.content;
          else if (choice?.message?.content && typeof choice.message.content === 'string') out = choice.message.content;
        }
        if (out) res.write(out);
      } catch {}
    }
    buf = lines[lines.length - 1];
  }

  const responseBody = upstream.body;
  if (responseBody && typeof responseBody.getReader === 'function') {
    const reader = responseBody.getReader();
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      await processChunk(value);
    }
  } else if (responseBody && responseBody[Symbol.asyncIterator]) {
    for await (const chunk of responseBody) {
      await processChunk(chunk);
    }
  }
  res.end();
});

const PORT = process.env.PORT || 8787;
app.listen(PORT, () => {
  console.log(`Local server on http://localhost:${PORT}`);
});
