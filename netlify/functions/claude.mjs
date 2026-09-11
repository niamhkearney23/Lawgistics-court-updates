// Thin proxy to the Claude API. The client sends the full Messages API body
// (model, max_tokens, output_config, system, messages) and gets the raw
// Anthropic response back; the only thing this function adds is the API key,
// which never reaches the browser. Set ANTHROPIC_API_KEY in Site settings ->
// Environment variables (Sensitive, Production).
export default async (req) => {
  const url = new URL(req.url);
  const key = process.env.ANTHROPIC_API_KEY;

  if (url.pathname.endsWith('/health')) {
    return Response.json({ enabled: !!key });
  }

  if (req.method !== 'POST') {
    return new Response('Method not allowed', { status: 405 });
  }
  if (!key) {
    return Response.json({ error: 'ANTHROPIC_API_KEY not set' }, { status: 500 });
  }

  const body = await req.text();
  const upstream = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-api-key': key,
      'anthropic-version': '2023-06-01',
    },
    body,
  });

  const text = await upstream.text();
  return new Response(text, {
    status: upstream.status,
    headers: { 'content-type': 'application/json' },
  });
};

export const config = { path: ['/claude', '/claude/health'] };
