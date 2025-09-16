export const config = { runtime: 'edge' };

export default async function handler(req) {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders() });
  }
  try {
    const { prompt } = await req.json();
    if (!prompt) return new Response('Missing prompt', { status: 400, headers: corsHeaders() });

    const apiKey = (process.env.OPENAI_API_KEY || '').trim();
    if (!apiKey) {
      return new Response('Server misconfigured: missing OPENAI_API_KEY', { status: 500, headers: corsHeaders('text/plain') });
    }
    const looksPlaceholder = /<yourkey>|^sk-\.{0,2}$/.test(apiKey) || apiKey.trim().toLowerCase() === 'sk-...';
    if (looksPlaceholder) {
      return new Response('Invalid OPENAI_API_KEY: replace placeholder with your real key from the OpenAI dashboard.', { status: 400, headers: corsHeaders('text/plain') });
    }

    const model = process.env.OPENAI_MODEL || 'gpt-4.1-mini';

    const upstream = await fetch('https://api.openai.com/v1/responses', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model,
        input: prompt,
        stream: true,
      }),
    });

    if (!upstream.ok || !upstream.body) {
      const msg = await upstream.text();
      return new Response(`Upstream error: ${msg}`, { status: 502, headers: corsHeaders('text/plain') });
    }

    const decoder = new TextDecoder();
    const encoder = new TextEncoder();

    const stream = new ReadableStream({
      async start(controller) {
        const reader = upstream.body.getReader();
        let buf = '';
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buf += decoder.decode(value, { stream: true });
          const lines = buf.split('\n');
          for (let i = 0; i < lines.length - 1; i++) {
            const line = lines[i].trim();
            if (!line.startsWith('data:')) continue;
            const jsonStr = line.slice(5).trim();
            if (!jsonStr || jsonStr === '[DONE]') continue;
            try {
              const evt = JSON.parse(jsonStr);
              let out = '';
              if (evt.type === 'response.output_text.delta' && typeof evt.delta === 'string') out = evt.delta;
              else if (typeof evt.output_text === 'string') out = evt.output_text; 
              else if (typeof evt.delta === 'string') out = evt.delta;
              if (out) controller.enqueue(encoder.encode(out));
            } catch { }
          }
          buf = lines[lines.length - 1];
        }
        controller.close();
      },
    });

    return new Response(stream, {
      status: 200,
      headers: corsHeaders('text/plain; charset=utf-8'),
    });
  } catch (e) {
    return new Response(`Bad Request: ${e.message}`, { status: 400, headers: corsHeaders('text/plain') });
  }
}

function corsHeaders(type = 'application/json') {
  return {
    'Content-Type': type,
    'Cache-Control': 'no-cache',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  };
}
