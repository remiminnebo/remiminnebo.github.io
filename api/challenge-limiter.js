// Advanced Challenge-Response Rate Limiting
import { randomBytes, createHmac } from 'crypto';

// Global rate limiting storage
const globalRequests = new Map(); // timestamp -> count
const challengeStore = new Map(); // challengeId -> {created, attempts, answer, hmac}
const clientLimits = new Map(); // visitor -> {count, windowStart, challenges}

// Rate limiting constants
const GLOBAL_RATE_LIMIT = 1000; // requests per minute globally
const GLOBAL_WINDOW = 60000; // 1 minute
const CLIENT_LIMIT = 10; // requests per visitor per minute
const CHALLENGE_TTL = 300000; // 5 minutes
const CHALLENGE_MAX_ATTEMPTS = 3;
const CLEANUP_INTERVAL = 300000; // 5 minutes

// Challenge secret key
const CHALLENGE_SECRET = process.env.CHALLENGE_SECRET || 'default-challenge-key-change-me';

// Simple mathematical challenge generation
function generateChallenge() {
  const operations = ['+', '-', '*'];
  const op = operations[Math.floor(Math.random() * operations.length)];
  
  let a, b, answer;
  
  switch (op) {
    case '+':
      a = Math.floor(Math.random() * 50) + 1;
      b = Math.floor(Math.random() * 50) + 1;
      answer = a + b;
      break;
    case '-':
      a = Math.floor(Math.random() * 50) + 25;
      b = Math.floor(Math.random() * 25) + 1;
      answer = a - b;
      break;
    case '*':
      a = Math.floor(Math.random() * 12) + 1;
      b = Math.floor(Math.random() * 12) + 1;
      answer = a * b;
      break;
  }
  
  const challengeId = randomBytes(16).toString('hex');
  const question = `${a} ${op} ${b}`;
  
  // Store challenge with HMAC protection
  const challengeData = {
    created: Date.now(),
    attempts: 0,
    answer: answer,
    hmac: createHmac('sha256', CHALLENGE_SECRET).update(`${challengeId}:${answer}`).digest('hex')
  };
  
  challengeStore.set(challengeId, challengeData);
  
  return {
    challengeId,
    question,
    expiresIn: CHALLENGE_TTL
  };
}

// Verify challenge solution. A solved challenge is used up, and gives its visitor a fresh minute's worth of requests.
// `unknown` marks one this server instance never issued (or has let go), which is not the visitor's mistake.
function verifyChallenge(challengeId, providedAnswer, clientId) {
  const challenge = challengeStore.get(challengeId);
  
  if (!challenge) {
    return { valid: false, unknown: true, error: 'Challenge not found or expired' };
  }
  
  if (Date.now() - challenge.created > CHALLENGE_TTL) {
    challengeStore.delete(challengeId);
    return { valid: false, unknown: true, error: 'Challenge expired' };
  }
  
  challenge.attempts++;
  
  if (challenge.attempts > CHALLENGE_MAX_ATTEMPTS) {
    challengeStore.delete(challengeId);
    return { valid: false, error: 'Too many attempts' };
  }
  
  // Verify HMAC to prevent tampering
  const expectedHmac = createHmac('sha256', CHALLENGE_SECRET).update(`${challengeId}:${challenge.answer}`).digest('hex');
  if (challenge.hmac !== expectedHmac) {
    challengeStore.delete(challengeId);
    return { valid: false, error: 'Challenge corrupted' };
  }
  
  const answer = parseInt(providedAnswer, 10);
  
  if (isNaN(answer) || answer !== challenge.answer) {
    return { valid: false, error: 'Incorrect answer', attemptsLeft: CHALLENGE_MAX_ATTEMPTS - challenge.attempts };
  }
  
  challengeStore.delete(challengeId);
  clientLimits.delete(clientId);
  
  return { valid: true };
}

// Global rate limiting check
function checkGlobalRateLimit() {
  const now = Date.now();
  const windowStart = now - GLOBAL_WINDOW;
  
  // Count requests in current window
  let requestCount = 0;
  for (const [timestamp, count] of globalRequests.entries()) {
    if (timestamp >= windowStart) {
      requestCount += count;
    }
  }
  
  if (requestCount >= GLOBAL_RATE_LIMIT) {
    return { allowed: false, resetIn: GLOBAL_WINDOW - (now % GLOBAL_WINDOW) };
  }
  
  // Record this request
  const timeSlot = Math.floor(now / 1000) * 1000; // Round to nearest second
  globalRequests.set(timeSlot, (globalRequests.get(timeSlot) || 0) + 1);
  
  return { allowed: true };
}

// Rate limiting per visitor
function checkClientRateLimit(clientId) {
  const now = Date.now();
  const clientData = clientLimits.get(clientId) || { 
    count: 0, 
    windowStart: now,
    challenges: 0
  };
  
  // Reset window if expired
  if (now - clientData.windowStart > GLOBAL_WINDOW) {
    clientData.count = 0;
    clientData.windowStart = now;
    clientData.challenges = 0;
  }
  
  if (clientData.count >= CLIENT_LIMIT) {
    return { 
      allowed: false, 
      needsChallenge: clientData.challenges < 3, // Allow up to 3 challenges per window
      resetIn: GLOBAL_WINDOW - (now - clientData.windowStart)
    };
  }
  
  clientData.count++;
  clientLimits.set(clientId, clientData);
  
  return { allowed: true };
}

// Request challenge for rate-limited visitor
function requestChallenge(clientId) {
  const clientData = clientLimits.get(clientId);
  if (clientData) {
    clientData.challenges++;
  }
  
  return generateChallenge();
}

// Cleanup expired data
function cleanup() {
  const now = Date.now();
  const windowStart = now - GLOBAL_WINDOW;
  const challengeExpiry = now - CHALLENGE_TTL;
  
  // Clean global requests
  for (const [timestamp] of globalRequests.entries()) {
    if (timestamp < windowStart) {
      globalRequests.delete(timestamp);
    }
  }
  
  // Clean expired challenges
  for (const [challengeId, challenge] of challengeStore.entries()) {
    if (challenge.created < challengeExpiry) {
      challengeStore.delete(challengeId);
    }
  }
  
  // Clean old visitor data
  for (const [clientId, data] of clientLimits.entries()) {
    if (now - data.windowStart > GLOBAL_WINDOW * 2) {
      clientLimits.delete(clientId);
    }
  }
}

// Start cleanup interval
setInterval(cleanup, CLEANUP_INTERVAL);

export {
  checkGlobalRateLimit,
  checkClientRateLimit,
  requestChallenge,
  verifyChallenge,
  cleanup
};