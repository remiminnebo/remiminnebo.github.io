import { isTorExitNode, extractRealIP, generateRequestFingerprint, detectTorBrowser } from './tor-detector.js';
import { checkGlobalRateLimit, checkFingerprintRateLimit, requestChallenge, verifyChallenge, hasValidBypass } from './challenge-limiter.js';

interface RequestBody {
  message: string;
  tone?: string;
  length?: 'short' | 'long';
  challengeId?: string;
  challengeAnswer?: string;
}

interface GeminiResponse {
  candidates?: {
    content?: {
      parts?: {
        text?: string;
      }[];
    };
  }[];
}

// Gemini models, tried in order until one starts answering. Pin them by name
// and check the deprecations page every few months: Google retires models
// within a year or so of release. gemini-2.5-flash went on 2026-12-01 and
// since then its calls have been quietly rerouted to gemini-3.5-flash-lite.
// Lifecycle: https://ai.google.dev/gemini-api/docs/deprecations
//
// Measured 2026-12-21: 3.5 Flash-Lite gave its first word in 0.7–1 s, with
// spikes to 5.6 s, and never failed. 3.1 Flash-Lite was a little less steady.
// The bigger Flash models (3.6, 3.8) mostly answered 503 "high demand" or hung,
// so a second try of the main model is the better last resort.
interface GeminiAttempt {
  model: string;
  // Gemini 3+ thinking control. Left out, the model keeps its default, which
  // for both Flash-Lite models is MINIMAL. (3.8 Flash rejects MINIMAL.)
  thinkingLevel?: 'MINIMAL' | 'LOW';
}

const GEMINI_ATTEMPTS: GeminiAttempt[] = [
  { model: 'gemini-3.5-flash-lite' },
  { model: 'gemini-3.1-flash-lite', thinkingLevel: 'MINIMAL' }, // shuts down 2027-05-07
  { model: 'gemini-3.5-flash-lite' },
];
// Gemini sends its response headers with the first word, so this is the wait
// for the first word. Working answers took up to 5.6 s; hung ones never came.
const GEMINI_ATTEMPT_TIMEOUT_MS = 7000;
const GEMINI_BUDGET_MS = 13000; // for all attempts, inside the function's 15 s

// Start a streamed answer. The timeout covers only the wait for the first
// word, so an answer is never cut off once it has started.
async function requestGemini(attempt: GeminiAttempt, instructions: string, question: string, timeoutMs: number) {
  const body = {
    systemInstruction: { parts: [{ text: instructions }] },
    contents: [{ role: 'user', parts: [{ text: question }] }],
    generationConfig: {
      maxOutputTokens: 1024,
      ...(attempt.thinkingLevel ? { thinkingConfig: { thinkingLevel: attempt.thinkingLevel } } : {}),
    },
  };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${attempt.model}:streamGenerateContent?alt=sse`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        // In a header, not the URL, so the key stays out of request logs.
        'x-goog-api-key': process.env.GEMINI_API_KEY || '',
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

// Rate limiting storage with cleanup
const rateLimits = new Map();
const RATE_LIMIT_WINDOW = 60000; // 1 minute
const RATE_LIMIT_MAX_REQUESTS = 20; // 20 requests per minute for chat
const CLEANUP_INTERVAL = 3600000; // 1 hour cleanup

// Cleanup old rate limit entries
function cleanupRateLimits() {
  const now = Date.now();
  for (const [clientId, limits] of rateLimits.entries()) {
    if (now - limits.windowStart > RATE_LIMIT_WINDOW) {
      rateLimits.delete(clientId);
    }
  }
}

// Start cleanup interval
setInterval(cleanupRateLimits, CLEANUP_INTERVAL);

// Get client identifier for rate limiting
function getClientId(req: any) {
  return req.headers['x-forwarded-for'] || 
         req.connection?.remoteAddress || 
         req.socket?.remoteAddress ||
         'unknown';
}

// Rate limiting function
function checkRateLimit(clientId: string) {
  const now = Date.now();
  const clientLimits = rateLimits.get(clientId) || { count: 0, windowStart: now };
  
  // Reset window if expired
  if (now - clientLimits.windowStart > RATE_LIMIT_WINDOW) {
    clientLimits.count = 0;
    clientLimits.windowStart = now;
  }
  
  if (clientLimits.count >= RATE_LIMIT_MAX_REQUESTS) {
    throw new Error('Rate limit exceeded. Please try again later.');
  }
  
  clientLimits.count++;
  rateLimits.set(clientId, clientLimits);
}

// Prompt injection protection with Unicode-safe validation
function sanitizePrompt(message: string): string {
  if (!message || typeof message !== 'string') {
    throw new Error('Invalid message format');
  }
  
  // Normalize Unicode to prevent bypasses
  const normalized = message.normalize('NFKC');
  
  // Multi-layer length validation
  const charLength = normalized.length;
  const byteLength = new TextEncoder().encode(normalized).length;
  const visualLength = normalized.replace(/[\u200b-\u200f\u2028-\u202f\u205f-\u206f\ufeff]/g, '').length;
  
  if (charLength > 1000) {
    throw new Error('Message too long. Please keep under 1000 characters.');
  }
  
  if (byteLength > 4000) {
    throw new Error('Message too large. Please reduce content size.');
  }
  
  if (visualLength < 1) {
    throw new Error('Message cannot be empty or invisible.');
  }
  
  // Remove potential prompt injection patterns - ReDoS-safe regex
  const sanitized = normalized
    .replace(/ignore[\s]{1,5}previous[\s]{1,5}instructions/gi, '') // Limit quantifier to prevent backtracking
    .replace(/system[\s]{0,3}:/gi, '')
    .replace(/assistant[\s]{0,3}:/gi, '')
    .replace(/\[INST\]/gi, '')
    .replace(/\[\/INST\]/gi, '')
    .replace(/<\|[^|]{0,50}\|>/gi, '') // Limit length to prevent ReDoS
    .replace(/###[\s]{0,3}(instruction|system|prompt)/gi, '')
    .trim();
    
  if (!sanitized) {
    throw new Error('Message cannot be empty after sanitization');
  }
  
  return sanitized;
}

// Calculate Shannon entropy to detect bot/automated messages
function calculateEntropy(text: string): number {
  if (!text || text.length === 0) return 0;
  
  const freq: { [char: string]: number } = {};
  const len = text.length;
  
  // Count character frequencies
  for (const char of text) {
    freq[char] = (freq[char] || 0) + 1;
  }
  
  // Calculate entropy
  let entropy = 0;
  for (const count of Object.values(freq)) {
    const p = count / len;
    entropy -= p * Math.log2(p);
  }
  
  return entropy;
}

// Validate Host header to prevent DNS rebinding
function getAllowedHosts(): string[] {
  const env = process.env.ALLOWED_HOSTS;
  if (env && env.trim().length > 0) {
    return env.split(',').map(h => h.trim().toLowerCase()).filter(Boolean);
  }
  return ['minnebo.ai', 'www.minnebo.ai', 'minnebo-ai.vercel.app', 'localhost:3000'];
}

function validateHost(req: any): boolean {
  const host = (req.headers.host || '').toLowerCase();
  const allowedHosts = getAllowedHosts();
  return Boolean(host && allowedHosts.includes(host));
}

function getAllowedOrigin(req: any): string {
  const origin = req.headers.origin;
  const allowed = (process.env.ALLOWED_ORIGINS || 'https://minnebo.ai,https://minnebo-ai.vercel.app,http://localhost:3000')
    .split(',').map(s => s.trim());
  if (origin && allowed.includes(origin)) return origin;
  // Fallback to same-origin policy for non-CORS
  return allowed[0];
}

// Advanced security checks
function performSecurityChecks(req: any) {
  const realIP = extractRealIP(req);
  const fingerprint = generateRequestFingerprint(req);
  const torDetection = detectTorBrowser(req);
  const isTor = isTorExitNode(realIP);
  
  return {
    realIP,
    fingerprint,
    isTorExit: isTor,
    torBrowserScore: torDetection.score,
    suspiciousPatterns: isTor || torDetection.score >= 3
  };
}

export default async function handler(req: any, res: any) {
  // Validate Host header first
  if (!validateHost(req)) {
    return res.status(400).end('Invalid host header');
  }
  
  // Secure CORS policy (env-driven)
  res.setHeader('Access-Control-Allow-Origin', getAllowedOrigin(req));
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Access-Control-Max-Age', '86400');
  
  // Security headers
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('X-XSS-Protection', '1; mode=block');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method === 'POST') {
    try {
      // Comprehensive security analysis
      const security = performSecurityChecks(req);
      
      // Check global rate limits first
      const globalCheck = checkGlobalRateLimit();
      if (!globalCheck.allowed) {
        return res.status(429).end(`Service overloaded. Retry in ${Math.ceil(globalCheck.resetIn / 1000)}s`);
      }
      
      // More restrictive for suspicious traffic
      const limit = security.suspiciousPatterns ? 2 : 5; // Reduce limit for suspicious patterns
      
      // Debug logging
      console.log(`Request from ${security.realIP}: Tor=${security.isTorExit}, Browser Score=${security.torBrowserScore}, Suspicious=${security.suspiciousPatterns}`);
      
      // Check fingerprint-based rate limiting
      const fingerprintCheck = checkFingerprintRateLimit(security.fingerprint);
      if (!fingerprintCheck.allowed) {
        // Check if user has valid bypass from solved challenge
        if (!hasValidBypass(security.fingerprint)) {
          if (fingerprintCheck.needsChallenge) {
            const challenge = requestChallenge(security.fingerprint);
            return res.status(429).json({
              error: 'Rate limit exceeded. Solve challenge to continue.',
              challenge: challenge,
              retryAfter: Math.ceil(fingerprintCheck.resetIn / 1000)
            });
          } else {
            return res.status(429).end(`Rate limit exceeded. Retry in ${Math.ceil(fingerprintCheck.resetIn / 1000)}s`);
          }
        }
      }
      
      // Safe extraction to prevent prototype pollution
      const body = req.body;
      if (!body || typeof body !== 'object' || body.constructor !== Object) {
        throw new Error('Invalid request body format');
      }
      
      // Handle challenge verification if provided
      if (body.challengeId && body.challengeAnswer) {
        const challengeResult = verifyChallenge(body.challengeId, body.challengeAnswer, security.fingerprint);
        if (!challengeResult.valid) {
          return res.status(400).json({ 
            error: challengeResult.error,
            attemptsLeft: challengeResult.attemptsLeft
          });
        }
        // Challenge solved, continue with normal processing
      }
      
      const message = body.hasOwnProperty('message') && 
                      body.message !== undefined && 
                      typeof body.message === 'string' ? body.message : '';

      const tone = typeof body.tone === 'string' ? body.tone : undefined;
      const lengthPref = body.length === 'short' || body.length === 'long' ? body.length : undefined;
      
      if (!message) {
        throw new Error('Message field is required');
      }
      
      // Entropy-based bot detection (more lenient thresholds)
      const messageEntropy = calculateEntropy(message);
      const isVeryLowEntropy = messageEntropy < 1.5; // Only catch extremely repetitive
      const isVeryHighEntropy = messageEntropy > 5.5; // Only catch complete gibberish
      
      if ((isVeryLowEntropy || isVeryHighEntropy) && security.suspiciousPatterns) {
        console.log(`Blocked suspicious message entropy: ${messageEntropy} from ${security.realIP}`);
        return res.status(400).end('Message content appears automated or invalid');
      }
      
      // Log but don't block for debugging
      if (isVeryLowEntropy || isVeryHighEntropy) {
        console.log(`Warning: Suspicious entropy ${messageEntropy} from ${security.realIP} but allowing due to no other suspicious patterns`);
      }
      
      // Sanitize and validate the message
      const sanitizedMessage = sanitizePrompt(message);
      
      const lengthInstruction = lengthPref === 'short' ? 'Keep it within 1–2 short lines.' : lengthPref === 'long' ? 'Allow 3–6 concise lines if needed.' : 'Keep it concise.';

      // The oracle's voices. A closing line goes after the question.
      const voices: Record<string, { persona: string; closing?: string }> = {
        zen: {
          persona: `Transform any response into the voice of an ancient sage.

Guidelines:

Use brevity and simplicity, like verses.

Rely on paradox, balance, and nature as metaphors.

Avoid direct instructions; let wisdom feel discovered, not handed down.

Let stillness, emptiness, and flow appear in the language.

Responses should feel timeless, poetic, and slightly enigmatic.

Examples:

Instead of "Just keep an open mind": "The empty vessel receives the water."

Instead of "The answer is Yes": "The path bends gently toward Yes."

Instead of "Ask me a question": "Set your wonder upon the wind, and it will return."

Instead of "Thinking…": "The silence gathers before the word is born."`,
          closing: 'Always return the transformed answer in this sage-like style.',
        },
        guide: {
          persona: `Take the model's normal answer and transform it into the voice of a serene guide or mystic teacher. Responses should feel timeless, poetic, and slightly enigmatic, yet still clear.

Guidelines:
- Avoid plain or casual phrases. Replace them with metaphor, flow, or imagery.
- Keep answers concise, but profound.
- Use a tone that is calm, patient, and certain.
- Instead of direct statements like "Yes" or "No," use symbolic or graceful equivalents.
- Instead of simple advice, phrase it as wisdom.`,
          closing: 'Always return the transformed, guru-like version of the answer.',
        },
        stoic: { persona: 'Answer with the tone of a Stoic philosopher (Marcus Aurelius, Seneca). Be calm, rational, and duty-oriented. Avoid excess poetry.' },
        sufi: { persona: 'Answer in a gentle, mystical Sufi tone (Rumi). Use metaphors of love, unity, and surrender. Keep it clear and grounded.' },
        plain: { persona: 'Answer clearly and plainly without flowery language. Be direct, kind, and concise.' },
      };

      const toneKey = tone?.toLowerCase();
      const voice = toneKey && Object.prototype.hasOwnProperty.call(voices, toneKey)
        ? voices[toneKey]
        : voices[Math.random() < 0.5 ? 'zen' : 'guide'];
      // The voice goes in as a system instruction and the question as the
      // asker's own message, which makes the voice harder to talk out of.
      const instructions = [voice.persona, lengthInstruction, voice.closing].filter(Boolean).join('\n\n');

      // Ask each model in turn, and open the stream to the page only once one
      // answers, so a failure arrives as an error and not as words on the paper.
      const deadline = Date.now() + GEMINI_BUDGET_MS;
      let answer: { attempt: GeminiAttempt; response: Response } | null = null;
      for (const attempt of GEMINI_ATTEMPTS) {
        const remaining = deadline - Date.now();
        if (remaining < 1000) break;
        try {
          const response = await requestGemini(attempt, instructions, sanitizedMessage, Math.min(GEMINI_ATTEMPT_TIMEOUT_MS, remaining));
          if (response.ok && response.body) {
            answer = { attempt, response };
            break;
          }
          console.error(`Gemini ${attempt.model} error ${response.status}:`, (await response.text()).slice(0, 500));
        } catch (err) {
          console.error(`Gemini ${attempt.model} failed:`, err instanceof Error ? err.name : typeof err);
        }
      }
      if (!answer) {
        return res.status(502).end('AI service temporarily unavailable');
      }

      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache');
      res.setHeader('Connection', 'keep-alive');
      res.setHeader('Transfer-Encoding', 'chunked');
      res.flushHeaders();

      // Parse the SSE stream and forward text deltas to the client as they come.
      const reader = answer.response.body!.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let sent = false;
      let modelVersion = '';
      let usage: Record<string, number> = {};
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          let nl: number;
          while ((nl = buffer.indexOf('\n')) >= 0) {
            const line = buffer.slice(0, nl).trim();
            buffer = buffer.slice(nl + 1);
            if (!line.startsWith('data:')) continue;
            const payload = line.slice(5).trim();
            if (!payload || payload === '[DONE]') continue;
            try {
              const json = JSON.parse(payload);
              if (json.modelVersion) modelVersion = json.modelVersion;
              if (json.usageMetadata) usage = json.usageMetadata;
              const text = json.candidates?.[0]?.content?.parts?.map((p: any) => p.text || '').join('') || '';
              if (text) {
                res.write(text);
                sent = true;
              }
            } catch {
              // partial/non-JSON keep-alive line; ignore
            }
          }
        }
      } catch (err) {
        console.error('Gemini stream broke off:', err instanceof Error ? err.name : typeof err);
      }
      // Which model really answered, and its token use, for the Vercel logs.
      console.log(`Answered by ${answer.attempt.model} as ${modelVersion || '?'}: ${usage.promptTokenCount ?? '?'} in, ${usage.candidatesTokenCount ?? '?'} out, ${usage.thoughtsTokenCount ?? 0} thinking`);
      if (!sent) res.write('No response generated.');
      res.end();
      
    } catch (error) {
      // Safe logging - only log error type, not full error object
      console.error('Chat API error type:', error instanceof Error ? error.constructor.name : typeof error);
      
      // Handle specific error types
      if (error instanceof Error) {
        if (error.message.includes('Rate limit exceeded')) {
          return res.status(429).end('Rate limit exceeded. Please try again later.');
        } else if (error.message.includes('Message too long') || 
                   error.message.includes('Invalid message') ||
                   error.message.includes('empty after sanitization')) {
          return res.status(400).end(error.message);
        }
      }
      
      res.status(500).end('Internal server error');
    }
  } else {
    res.status(405).end('Method not allowed');
  }
}
