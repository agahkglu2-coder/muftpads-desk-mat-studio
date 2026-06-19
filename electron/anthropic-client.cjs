const ANTHROPIC_URL = 'https://api.anthropic.com/v1/messages';

class AnthropicClient {
  constructor({ secretStore }) {
    this.secretStore = secretStore;
  }

  async structured({ images = [], prompt, schema, maxTokens = 4200, model = 'claude-sonnet-4-6' }) {
    const apiKey = this.secretStore.get('anthropicApiKey');
    if (!apiKey) throw new Error('Anthropic API key is not configured.');
    const content = images.map((image) => ({
      type: 'image',
      source: { type: 'base64', media_type: image.mediaType, data: image.data },
    }));
    content.push({ type: 'text', text: prompt });
    const response = await fetch(ANTHROPIC_URL, {
      method: 'POST',
      headers: {
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        model,
        max_tokens: maxTokens,
        messages: [{ role: 'user', content }],
        output_config: { format: { type: 'json_schema', schema } },
      }),
    });
    if (!response.ok) {
      const body = await response.text();
      let detail = body;
      try { detail = JSON.parse(body)?.error?.message || body; } catch (_) {}
      throw new Error(`Anthropic ${response.status}: ${detail}`);
    }
    const body = await response.json();
    const text = body.content?.find((block) => block.type === 'text')?.text || '';
    if (body.stop_reason === 'max_tokens') throw new Error('Anthropic response exceeded the token limit.');
    try { return JSON.parse(text); } catch (_) { throw new Error('Anthropic returned invalid structured JSON.'); }
  }
}

module.exports = { AnthropicClient };
