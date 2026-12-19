// HTML escape function to prevent XSS
function escapeHtml(text) {
  if (!text) return '';
  const map = {
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  };
  return text.replace(/[&<>"']/g, (m) => map[m]);
}

// Validate Host header to prevent DNS rebinding
function getAllowedHosts() {
  const env = process.env.ALLOWED_HOSTS;
  if (env && env.trim().length > 0) {
    return env.split(',').map(h => h.trim().toLowerCase()).filter(Boolean);
  }
  return ['minnebo.ai', 'www.minnebo.ai', 'minnebo-ai.vercel.app', 'localhost:3000'];
}

function validateHost(req) {
  const host = (req.headers.host || '').toLowerCase();
  const allowedHosts = getAllowedHosts();
  return Boolean(host && allowedHosts.includes(host));
}

// Link-preview crawlers (WhatsApp, iMessage, Telegram, Slack, Discord, X, LinkedIn, Facebook...): they read this
// page's tags and must not be sent on to minnebo.ai, whose static page only carries the default card.
const PREVIEW_BOT = /facebookexternalhit|facebot|whatsapp|twitterbot|telegrambot|slackbot|discordbot|linkedinbot|skypeuripreview|applebot|pinterest|redditbot|embedly|vkshare|google-inspectiontool|bingbot|iframely|bot\b|crawler|spider|preview/i;
const CARD_VERSION = '20261219';

export default async function handler(req, res) {
  // Validate Host header first
  if (!validateHost(req)) {
    return res.status(400).end('Invalid host header');
  }
  
  // Prevent parameter pollution
  let share = req.query.share;
  
  if (Array.isArray(share)) {
    share = share[0]; // Take first value if array
  }
  
  let question = '';
  let answer = '';
  
  // Validate share ID format (UUID)
  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  
  if (share && typeof share === 'string') {
    if (uuidRegex.test(share)) {
      // Fetch from secure store API
      try {
        const response = await fetch(`https://minnebo-ai.vercel.app/api/secure-store?id=${share}`);
        if (response.ok) {
          const data = await response.json();
          question = data.question || '';
          answer = data.answer || '';
        }
      } catch (error) {
        console.error('Failed to fetch conversation - error type:', error instanceof Error ? error.constructor.name : typeof error);
      }
    }
  }
  
  // Always use share ID for OG image to ensure validation and security
  const imagePng = share && uuidRegex.test(share)
    ? `https://minnebo-ai.vercel.app/api/og-image-png?id=${share}`
    : `https://minnebo.ai/og.jpg?v=${CARD_VERSION}`;
  // the page's own address is its canonical one: it is the page that carries this question's card
  const self = `https://minnebo-ai.vercel.app/api/redirect${share && uuidRegex.test(share) ? `?share=${share}` : ''}`;
  const bot = PREVIEW_BOT.test(String(req.headers['user-agent'] || ''));
  
  // Set security headers
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('X-XSS-Protection', '1; mode=block');
  res.setHeader('Content-Security-Policy', "default-src 'self' https:; script-src 'unsafe-inline' https:; style-src 'unsafe-inline' https:; img-src 'self' https: data:;");

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }
  if (req.method === 'HEAD') {
    // Render minimal headers but no body for HEAD
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    return res.status(200).end();
  }

  const html = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1" />
      <title>${escapeHtml(question ? `${question} · minnebo.ai` : 'minnebo.ai')}</title>
      <link rel="icon" type="image/svg+xml" href="https://minnebo.ai/favicon.svg?v=20261219" />
      
      <!-- Open Graph meta tags -->
      <meta property="og:title" content="${escapeHtml(question ? `"${question}"` : 'minnebo.ai')}" />
      <meta property="og:description" content="${escapeHtml(answer ?
        `${answer.substring(0, 160)}${answer.length > 160 ? '…' : ''}` :
        'Cast your question into the flow. The oracle answers.')}" />
      <meta property="og:url" content="${escapeHtml(self)}" />
      <link rel="canonical" href="${escapeHtml(self)}" />
      <meta property="og:type" content="article" />
      <meta property="og:site_name" content="minnebo.ai" />
      <meta property="og:image" content="${escapeHtml(imagePng)}" />
      <meta property="og:image:secure_url" content="${escapeHtml(imagePng)}" />
      <meta property="og:image:type" content="image/jpeg" />
      <meta property="og:image:width" content="1200" />
      <meta property="og:image:height" content="630" />
      <meta property="og:image:alt" content="${escapeHtml(question ? `minnebo.ai: ${question.substring(0, 80)}` : 'minnebo.ai: the M, alive, at the end of a box drawn into the sky')}" />

      <!-- Twitter Card meta tags -->
      <meta name="twitter:card" content="summary_large_image" />
      <meta name="twitter:title" content="${escapeHtml(question ? `"${question}"` : 'minnebo.ai')}" />
      <meta name="twitter:description" content="${escapeHtml(answer ?
        `${answer.substring(0, 140)}${answer.length > 140 ? '…' : ''}` :
        'Cast your question into the flow. The oracle answers.')}" />
      <meta name="twitter:image" content="${escapeHtml(imagePng)}" />

      ${bot ? '' : `<script>
        // Load the React app with the shared conversation
        window.addEventListener('DOMContentLoaded', function() {
          const params = new URLSearchParams(window.location.search);
          const shareId = params.get('share');
          
          if (shareId) {
            // Validate UUID format before redirecting
            const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
            if (uuidRegex.test(shareId)) {
              // Safely encode the shareId parameter
              window.location.href = 'https://minnebo.ai/?share=' + encodeURIComponent(shareId);
            } else {
              // Invalid share ID, redirect to home
              window.location.href = 'https://minnebo.ai/';
            }
          } else {
            window.location.href = 'https://minnebo.ai/';
          }
        });
      </script>`}
    </head>
    <body>
      <div style="display: grid; place-items: center; height: 100vh; margin: 0; background: #f3efe6; color: #1c1b1f;">
        <a href="https://minnebo.ai/" style="color: inherit;">minnebo.ai</a>
      </div>
    </body>
    </html>
  `;
  
  res.setHeader('Content-Type', 'text/html');
  res.send(html);
}
