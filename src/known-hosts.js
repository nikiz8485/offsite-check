// Hints are factual descriptions, not legal advice. Matched by longest host suffix.
export const KNOWN_HOSTS = {
  'fonts.googleapis.com': 'Google Fonts stylesheet; the browser contacts Google and transfers the visitor IP. Consider self-hosting the fonts.',
  'fonts.gstatic.com': 'Google Fonts files; the browser contacts Google and transfers the visitor IP. Consider self-hosting the fonts.',
  'www.googletagmanager.com': 'Google Tag Manager; loads further scripts that this scan cannot see.',
  'www.google-analytics.com': 'Google Analytics; transfers visitor data to Google.',
  'www.youtube.com': 'YouTube embed; transfers visitor IP to YouTube. youtube-nocookie.com sets fewer cookies; consent handling is still up to the site.',
  'youtube.com': 'YouTube; transfers visitor IP to YouTube. youtube-nocookie.com sets fewer cookies; consent handling is still up to the site.',
  'youtube-nocookie.com': 'YouTube privacy-enhanced mode; still contacts Google servers and still needs consent handling.',
  'player.vimeo.com': 'Vimeo player embed; transfers visitor IP to Vimeo.',
  'maps.googleapis.com': 'Google Maps API; transfers visitor IP to Google.',
  'www.google.com': 'Google; this host serves Maps embeds (/maps/embed) and reCAPTCHA among others, and receives the visitor IP.',
  'cdn.jsdelivr.net': 'jsDelivr CDN; transfers visitor IP to the CDN. Consider self-hosting the files.',
  'unpkg.com': 'unpkg CDN; transfers visitor IP to the CDN. Consider self-hosting the files.',
  'cdnjs.cloudflare.com': 'cdnjs (Cloudflare) CDN; transfers visitor IP to the CDN. Consider self-hosting the files.',
  'code.jquery.com': 'jQuery CDN; transfers visitor IP to the CDN. Consider self-hosting the file.',
  'use.fontawesome.com': 'Font Awesome CDN; transfers visitor IP to Font Awesome. Consider self-hosting.',
  'kit.fontawesome.com': 'Font Awesome kit; transfers visitor IP to Font Awesome. Consider self-hosting.',
  'connect.facebook.net': 'Facebook SDK; transfers visitor data to Meta.',
  'platform.twitter.com': 'Twitter/X widgets; transfers visitor data to X.',
  'static.cloudflareinsights.com': 'Cloudflare Web Analytics beacon; sends page-view data to Cloudflare.',
  'js.stripe.com': 'Stripe.js; transfers visitor data to Stripe.',
  'www.recaptcha.net': 'reCAPTCHA; transfers visitor data to Google.',
  'www.gstatic.com': 'Google static content (for example reCAPTCHA assets); transfers visitor IP to Google.',
};

export function hintFor(host) {
  let best = null;
  for (const k of Object.keys(KNOWN_HOSTS)) {
    if ((host === k || host.endsWith('.' + k)) && (!best || k.length > best.length)) best = k;
  }
  return best ? KNOWN_HOSTS[best] : null;
}
