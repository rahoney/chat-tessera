/** OpenAI-compatible services offered when adding an API. */
export const PROVIDER_PRESETS: { name: string; base_url: string }[] = [
  { name: "Anthropic (Claude)", base_url: "https://api.anthropic.com/v1" },
  {
    name: "Google Gemini",
    base_url: "https://generativelanguage.googleapis.com/v1beta/openai",
  },
  { name: "xAI (Grok)", base_url: "https://api.x.ai/v1" },
  { name: "DeepSeek", base_url: "https://api.deepseek.com/v1" },
  { name: "Mistral", base_url: "https://api.mistral.ai/v1" },
  { name: "Groq", base_url: "https://api.groq.com/openai/v1" },
  { name: "OpenRouter", base_url: "https://openrouter.ai/api/v1" },
];
