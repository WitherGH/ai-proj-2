# Hello AI - Minimal Streaming Chat

A tiny chat UI that sends a prompt to an LLM API and renders the response with a typewriter effect. It uses a minimal backend proxy to keep your API key safe and to stream the response to the browser.

## Demo
- Live demo: `https://<your-project>.vercel.app/`
- README: this file


## Tech stack
- Frontend: vanilla HTML/CSS/JS.
- Backend: Vercel Edge Function (`api/chat.js`) or optional local Express server (`server.js`).

## Local setup
1. Install deps:
   ```bash
   npm install
   ```
2. Create `.env` in project root (see `env.example`):
   ```ini
   OPENAI_API_KEY=sk-...
   OPENAI_MODEL=gpt-4.1-mini
   ```
3. Start the server:
   ```bash
   npm start
   ```
4. Open `http://localhost:8787`.

Troubleshooting:
- If you see `Server misconfigured: missing OPENAI_API_KEY`, double-check your `.env` and restart.
- If you see `invalid_api_key`, verify the key at `https://platform.openai.com/account/api-keys` and ensure there are no extra spaces.
