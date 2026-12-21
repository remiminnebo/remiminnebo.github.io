// Checks that the oracle's Gemini models still answer, with the same request
// api/chat.ts sends, and prints which model really replied and how fast.
// Run: GEMINI_API_KEY=... node debug-gemini.js
// Keep the list in step with GEMINI_ATTEMPTS in api/chat.ts (its last entry
// is a second try of the first).
const ATTEMPTS = [
  { model: 'gemini-3.5-flash-lite' },
  { model: 'gemini-3.1-flash-lite', thinkingLevel: 'MINIMAL' },
];

const KEY = process.env.GEMINI_API_KEY;
if (!KEY) {
  console.error('Set GEMINI_API_KEY first.');
  process.exit(1);
}

const VOICE = 'Answer in a gentle, mystical Sufi tone (Rumi). Use metaphors of love, unity, and surrender. Keep it clear and grounded.\n\nKeep it within 1–2 short lines.';
const QUESTION = 'Should I take the new job?';

async function check({ model, thinkingLevel }) {
  const body = {
    systemInstruction: { parts: [{ text: VOICE }] },
    contents: [{ role: 'user', parts: [{ text: QUESTION }] }],
    generationConfig: { maxOutputTokens: 1024, ...(thinkingLevel ? { thinkingConfig: { thinkingLevel } } : {}) },
  };
  const label = model;
  const t0 = Date.now();
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:streamGenerateContent?alt=sse`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': KEY },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    console.log(`✗ ${label}: HTTP ${res.status} ${(await res.text()).slice(0, 300)}`);
    return;
  }
  const raw = await res.text();
  const chunks = raw.split('\n').filter((l) => l.startsWith('data:')).map((l) => JSON.parse(l.slice(5)));
  const text = chunks.map((c) => c.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '').join('');
  const last = chunks[chunks.length - 1] || {};
  const u = last.usageMetadata || {};
  console.log(`✓ ${label} → ${last.modelVersion || '?'} in ${Date.now() - t0} ms, ${u.candidatesTokenCount ?? '?'} out, ${u.thoughtsTokenCount ?? 0} thinking\n  ${text.trim().replace(/\n/g, '\n  ')}`);
}

(async () => {
  for (const attempt of ATTEMPTS) await check(attempt);
})();
