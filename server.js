'use strict';
const http = require('http');
const https = require('https');
const tls = require('tls');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = process.env.PORT || 3500;
const ROOT = __dirname;
const CONFIG_FILE = path.join(ROOT, 'site-config.json');
const USERS_FILE = path.join(ROOT, 'users.json');
const UPLOADS_DIR = path.join(ROOT, 'uploads');

if (!fs.existsSync(UPLOADS_DIR)) fs.mkdirSync(UPLOADS_DIR, { recursive: true });

const DEFAULT_FAQ = [
  { q: "Combien de temps à l'avance dois-je commander ?", a: "Pour un gâteau sur mesure, nous recommandons de commander au minimum 2 semaines à l'avance. Pour les événements traiteur importants (mariage, grand repas), 4 à 6 semaines sont préférables pour garantir la disponibilité." },
  { q: "Livrez-vous à domicile ?", a: "Oui, nous assurons la livraison et la mise en place pour tous les événements en Guadeloupe. Les frais de déplacement sont calculés selon la distance et communiqués dans le devis." },
  { q: "Comment se passe la personnalisation d'un gâteau ?", a: "Après votre prise de contact, nous échangeons sur vos envies (thème, couleurs, saveurs). Un devis personnalisé vous est envoyé sous 48h. Un acompte de 30% confirme la commande." },
  { q: "Proposez-vous des options sans gluten ou véganes ?", a: "Oui, nous adaptons nos recettes selon vos besoins. Merci de le préciser à la commande. Notre laboratoire manipule les 14 allergènes majeurs — consultez notre page Allergènes pour plus d'informations." },
  { q: "Quel est le délai d'annulation ?", a: "L'annulation est possible jusqu'à 72h avant l'événement avec remboursement partiel. En deçà de ce délai, l'acompte est conservé. Consultez nos CGV pour les détails complets." },
  { q: "Comment régler ma commande ?", a: "Nous acceptons les virements bancaires et les paiements en espèces. Un acompte de 30% est requis à la commande, le solde étant réglé à la livraison ou à la mise en place." }
];

const DEFAULT_CONFIG = {
  passwordHash: crypto.createHash('sha256').update('PassionAdmin2026!').digest('hex'),
  tokens: [],
  gallery: {
    'wedding-cake': null, 'cake-fleuri': null, 'layer-cake': null,
    'buffet-traiteur': null, 'verrines': null, 'anniversaire': null
  },
  about: { chefImage: null },
  contactEmail: 'seat971@gmail.com',
  smtpUser: '',
  smtpPass: '',
  instagramToken: '',
  contacts: [],
  content: {
    experience: {
      title: "5 ans au service de vos événements",
      description: "De la Guadeloupe au monde, Passion Gourmand' transforme chaque occasion en souvenir inoubliable avec des créations artisanales uniques et 100% sur mesure.",
      stats: [
        { emoji: '🎂', val: '500+', label: 'Gâteaux créés' },
        { emoji: '🥘', val: '200+', label: 'Événements traiteur' },
        { emoji: '⭐', val: '5/5', label: 'Note moyenne' },
        { emoji: '🏆', val: '5 ans', label: "D'expérience" }
      ]
    },
    faq: DEFAULT_FAQ
  }
};

function loadConfig() {
  try {
    if (fs.existsSync(CONFIG_FILE)) {
      const cfg = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'));
      if (!cfg.content) cfg.content = JSON.parse(JSON.stringify(DEFAULT_CONFIG.content));
      if (!cfg.content.experience) cfg.content.experience = JSON.parse(JSON.stringify(DEFAULT_CONFIG.content.experience));
      if (!cfg.content.faq) cfg.content.faq = [...DEFAULT_FAQ];
      if (!cfg.contacts) cfg.contacts = [];
      return cfg;
    }
  } catch (_) {}
  return JSON.parse(JSON.stringify(DEFAULT_CONFIG));
}

function saveConfig(cfg) {
  fs.writeFileSync(CONFIG_FILE, JSON.stringify(cfg, null, 2));
}

function genToken() { return crypto.randomBytes(32).toString('hex'); }

function isValidToken(cfg, token) {
  if (!token) return false;
  const now = Date.now();
  cfg.tokens = (cfg.tokens || []).filter(t => t.expires > now);
  return cfg.tokens.some(t => t.value === token);
}

// ── User accounts (clients) ──────────────────────────────────────────────────
function loadUsers() {
  try {
    if (fs.existsSync(USERS_FILE)) return JSON.parse(fs.readFileSync(USERS_FILE, 'utf8'));
  } catch (_) {}
  return { users: [] };
}

function saveUsers(data) { fs.writeFileSync(USERS_FILE, JSON.stringify(data, null, 2)); }

function getUserByToken(token) {
  if (!token) return null;
  const data = loadUsers();
  const now = Date.now();
  let changed = false;
  for (const u of data.users) {
    const before = (u.tokens || []).length;
    u.tokens = (u.tokens || []).filter(t => t.expires > now);
    if (u.tokens.length !== before) changed = true;
    if (u.tokens.find(t => t.value === token)) {
      if (changed) saveUsers(data);
      return u;
    }
  }
  if (changed) saveUsers(data);
  return null;
}

function sanitizeUser(u) { return { id: u.id, name: u.name, email: u.email, createdAt: u.createdAt }; }

// Gmail SMTP over TLS port 465
function sendEmail(smtpUser, smtpPass, toEmail, subject, bodyHtml) {
  return new Promise((resolve, reject) => {
    if (!smtpUser || !smtpPass) return reject(new Error('SMTP non configuré'));
    const b64 = s => Buffer.from(s).toString('base64');
    const sock = tls.connect({ host: 'smtp.gmail.com', port: 465 }, () => {});
    sock.setEncoding('utf8');
    sock.setTimeout(20000, () => { sock.destroy(); reject(new Error('Timeout SMTP')); });
    sock.on('error', reject);

    let buf = '', step = 0;
    const write = cmd => sock.write(cmd + '\r\n');

    sock.on('data', d => {
      buf += d;
      let nl;
      while ((nl = buf.indexOf('\r\n')) !== -1) {
        const line = buf.slice(0, nl);
        buf = buf.slice(nl + 2);
        if (!line || line[3] === '-') continue;
        const code = line.slice(0, 3);
        if ((code[0] === '4' || code[0] === '5') && step > 0) {
          sock.destroy(); reject(new Error('SMTP ' + code + ': ' + line.slice(4))); return;
        }
        switch (step) {
          case 0: if (code === '220') { write('EHLO pg.local'); step = 1; } break;
          case 1: if (code === '250') { write('AUTH LOGIN'); step = 2; } break;
          case 2: if (code === '334') { write(b64(smtpUser)); step = 3; } break;
          case 3: if (code === '334') { write(b64(smtpPass)); step = 4; } break;
          case 4: if (code === '235') { write('MAIL FROM:<' + smtpUser + '>'); step = 5; } break;
          case 5: if (code === '250') { write('RCPT TO:<' + toEmail + '>'); step = 6; } break;
          case 6: if (code === '250') { write('DATA'); step = 7; } break;
          case 7: if (code === '354') {
            const msg = 'From: "Passion Gourmand\'" <' + smtpUser + '>\r\n'
              + 'To: <' + toEmail + '>\r\n'
              + 'Subject: ' + subject + '\r\n'
              + 'Content-Type: text/html; charset=utf-8\r\n'
              + 'MIME-Version: 1.0\r\n\r\n'
              + bodyHtml + '\r\n.';
            write(msg); step = 8;
          } break;
          case 8: if (code === '250') { write('QUIT'); step = 9; } break;
          case 9: sock.destroy(); resolve(); break;
        }
      }
    });
  });
}

function fetchInstagramPosts(token) {
  return new Promise((resolve, reject) => {
    const url = 'https://graph.instagram.com/me/media?fields=id,caption,media_type,media_url,thumbnail_url,permalink&limit=6&access_token=' + token;
    https.get(url, res => {
      let data = '';
      res.on('data', c => data += c);
      res.on('end', () => { try { resolve(JSON.parse(data)); } catch (e) { reject(e); } });
    }).on('error', reject);
  });
}

const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css',
  '.js': 'application/javascript', '.json': 'application/json',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.webp': 'image/webp', '.svg': 'image/svg+xml', '.ico': 'image/x-icon',
};

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', c => chunks.push(c));
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function json(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' });
  res.end(JSON.stringify(data));
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost:' + PORT);
  const pathname = url.pathname;

  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET,POST,DELETE,PATCH',
      'Access-Control-Allow-Headers': 'Content-Type,Authorization'
    });
    return res.end();
  }

  const getToken = () => (req.headers['authorization'] || '').replace('Bearer ', '');

  // POST /api/login
  if (req.method === 'POST' && pathname === '/api/login') {
    try {
      const body = JSON.parse(await readBody(req));
      const cfg = loadConfig();
      const hash = crypto.createHash('sha256').update(body.password || '').digest('hex');
      if (hash !== cfg.passwordHash) return json(res, 401, { error: 'Mot de passe incorrect' });
      const token = genToken();
      cfg.tokens = cfg.tokens || [];
      cfg.tokens.push({ value: token, expires: Date.now() + 8 * 3600 * 1000 });
      saveConfig(cfg);
      return json(res, 200, { token });
    } catch (_) { return json(res, 400, { error: 'Requête invalide' }); }
  }

  // GET /api/config — public
  if (req.method === 'GET' && pathname === '/api/config') {
    const cfg = loadConfig();
    return json(res, 200, {
      gallery: cfg.gallery, about: cfg.about,
      content: cfg.content, instagramConfigured: !!cfg.instagramToken
    });
  }

  // POST /api/contact — public
  if (req.method === 'POST' && pathname === '/api/contact') {
    try {
      const body = JSON.parse(await readBody(req));
      const { nom, email, tel, occasion, eventDate, message, userId } = body;
      if (!nom || !message) return json(res, 400, { error: 'Nom et message requis' });
      const cfg = loadConfig();
      const contact = {
        id: Date.now().toString(),
        nom, email: email || '', tel: tel || '', occasion: occasion || '',
        eventDate: eventDate || '', message, userId: userId || '',
        date: new Date().toISOString(), read: false
      };
      cfg.contacts = cfg.contacts || [];
      cfg.contacts.unshift(contact);
      cfg.contacts = cfg.contacts.slice(0, 100);
      saveConfig(cfg);

      if (cfg.smtpUser && cfg.smtpPass && cfg.contactEmail) {
        const subject = "[Passion Gourmand'] Nouvelle demande de " + nom;
        const htmlBody = `<div style="font-family:sans-serif;max-width:600px">
<h2 style="color:#F72585">Nouvelle demande de contact</h2>
<table style="border-collapse:collapse;width:100%">
<tr><td style="padding:8px 12px;background:#f9f9f9;font-weight:bold;width:140px">Nom</td><td style="padding:8px 12px">${nom}</td></tr>
<tr><td style="padding:8px 12px;font-weight:bold">Email</td><td style="padding:8px 12px">${email || '—'}</td></tr>
<tr><td style="padding:8px 12px;background:#f9f9f9;font-weight:bold">Téléphone</td><td style="padding:8px 12px;background:#f9f9f9">${tel || '—'}</td></tr>
<tr><td style="padding:8px 12px;background:#f9f9f9;font-weight:bold">Occasion</td><td style="padding:8px 12px;background:#f9f9f9">${occasion || '—'}</td></tr>
<tr><td style="padding:8px 12px;font-weight:bold">Date événement</td><td style="padding:8px 12px">${eventDate || '—'}</td></tr>
<tr><td style="padding:8px 12px;background:#f9f9f9;font-weight:bold;vertical-align:top">Message</td><td style="padding:8px 12px;background:#f9f9f9">${message.replace(/\n/g, '<br>')}</td></tr>
</table>
<p style="color:#999;font-size:12px;margin-top:20px">Reçu le ${new Date().toLocaleString('fr-FR')} — Passion Gourmand'</p></div>`;
        sendEmail(cfg.smtpUser, cfg.smtpPass, cfg.contactEmail, subject, htmlBody).catch(() => {});
      }
      return json(res, 200, { ok: true });
    } catch (e) { return json(res, 500, { error: e.message }); }
  }

  // GET /api/contacts — admin only
  if (req.method === 'GET' && pathname === '/api/contacts') {
    const cfg = loadConfig();
    if (!isValidToken(cfg, getToken())) return json(res, 401, { error: 'Non autorisé' });
    return json(res, 200, {
      contacts: cfg.contacts || [],
      unread: (cfg.contacts || []).filter(c => !c.read).length
    });
  }

  // PATCH /api/contact/:id — mark read
  if (req.method === 'PATCH' && pathname.startsWith('/api/contact/')) {
    const id = pathname.split('/').pop();
    const cfg = loadConfig();
    if (!isValidToken(cfg, getToken())) return json(res, 401, { error: 'Non autorisé' });
    const c = (cfg.contacts || []).find(x => x.id === id);
    if (c) { c.read = true; saveConfig(cfg); }
    return json(res, 200, { ok: true });
  }

  // DELETE /api/contact/:id
  if (req.method === 'DELETE' && pathname.startsWith('/api/contact/')) {
    const id = pathname.split('/').pop();
    const cfg = loadConfig();
    if (!isValidToken(cfg, getToken())) return json(res, 401, { error: 'Non autorisé' });
    cfg.contacts = (cfg.contacts || []).filter(c => c.id !== id);
    saveConfig(cfg);
    return json(res, 200, { ok: true });
  }

  // GET /api/instagram — proxy
  if (req.method === 'GET' && pathname === '/api/instagram') {
    const cfg = loadConfig();
    if (!cfg.instagramToken) return json(res, 200, { configured: false, data: [] });
    try {
      const data = await fetchInstagramPosts(cfg.instagramToken);
      return json(res, 200, { configured: true, data: data.data || [] });
    } catch (e) {
      return json(res, 200, { configured: true, data: [], error: e.message });
    }
  }

  // POST /api/content — update editable content
  if (req.method === 'POST' && pathname === '/api/content') {
    try {
      const cfg = loadConfig();
      if (!isValidToken(cfg, getToken())) return json(res, 401, { error: 'Non autorisé' });
      const body = JSON.parse(await readBody(req));
      cfg.content = cfg.content || {};
      if (body.experience !== undefined) cfg.content.experience = body.experience;
      if (body.faq !== undefined) cfg.content.faq = body.faq;
      saveConfig(cfg);
      return json(res, 200, { ok: true });
    } catch (e) { return json(res, 500, { error: e.message }); }
  }

  // POST /api/settings
  if (req.method === 'POST' && pathname === '/api/settings') {
    try {
      const cfg = loadConfig();
      if (!isValidToken(cfg, getToken())) return json(res, 401, { error: 'Non autorisé' });
      const body = JSON.parse(await readBody(req));
      if (body.contactEmail !== undefined) cfg.contactEmail = body.contactEmail;
      if (body.smtpUser !== undefined) cfg.smtpUser = body.smtpUser;
      if (body.smtpPass !== undefined) cfg.smtpPass = body.smtpPass;
      if (body.instagramToken !== undefined) cfg.instagramToken = body.instagramToken;
      saveConfig(cfg);
      return json(res, 200, { ok: true });
    } catch (e) { return json(res, 500, { error: e.message }); }
  }

  // POST /api/settings/test-email
  if (req.method === 'POST' && pathname === '/api/settings/test-email') {
    try {
      const cfg = loadConfig();
      if (!isValidToken(cfg, getToken())) return json(res, 401, { error: 'Non autorisé' });
      if (!cfg.smtpUser || !cfg.smtpPass) return json(res, 400, { error: 'SMTP non configuré' });
      await sendEmail(cfg.smtpUser, cfg.smtpPass, cfg.contactEmail || cfg.smtpUser,
        "[Passion Gourmand'] Test email", '<p>Ceci est un email de test. La configuration SMTP fonctionne correctement !</p>');
      return json(res, 200, { ok: true });
    } catch (e) { return json(res, 500, { error: e.message }); }
  }

  // POST /api/upload
  if (req.method === 'POST' && pathname === '/api/upload') {
    try {
      const cfg = loadConfig();
      if (!isValidToken(cfg, getToken())) return json(res, 401, { error: 'Non autorisé' });
      const body = JSON.parse(await readBody(req));
      const { slot, dataUrl } = body;
      const validSlots = [...Object.keys(DEFAULT_CONFIG.gallery), 'chef-image'];
      if (!validSlots.includes(slot)) return json(res, 400, { error: 'Slot invalide' });
      const match = dataUrl.match(/^data:image\/(png|jpeg|jpg|webp);base64,(.+)$/);
      if (!match) return json(res, 400, { error: 'Format image invalide (PNG/JPG/WebP uniquement)' });
      const ext = match[1] === 'jpeg' || match[1] === 'jpg' ? 'jpg' : match[1];
      const buffer = Buffer.from(match[2], 'base64');
      if (buffer.length > 5 * 1024 * 1024) return json(res, 400, { error: 'Image trop lourde (max 5 Mo)' });
      const existingPath = slot === 'chef-image' ? cfg.about?.chefImage : cfg.gallery[slot];
      if (existingPath) {
        const oldFile = path.join(ROOT, existingPath.replace(/^\//, ''));
        if (fs.existsSync(oldFile)) fs.unlinkSync(oldFile);
      }
      const filename = slot + '-' + Date.now() + '.' + ext;
      fs.writeFileSync(path.join(UPLOADS_DIR, filename), buffer);
      const publicPath = '/uploads/' + filename;
      if (slot === 'chef-image') { cfg.about = cfg.about || {}; cfg.about.chefImage = publicPath; }
      else cfg.gallery[slot] = publicPath;
      saveConfig(cfg);
      return json(res, 200, { path: publicPath });
    } catch (e) { return json(res, 500, { error: 'Erreur serveur: ' + e.message }); }
  }

  // DELETE /api/image
  if (req.method === 'DELETE' && pathname === '/api/image') {
    try {
      const cfg = loadConfig();
      if (!isValidToken(cfg, getToken())) return json(res, 401, { error: 'Non autorisé' });
      const body = JSON.parse(await readBody(req));
      const { slot } = body;
      const existingPath = slot === 'chef-image' ? cfg.about?.chefImage : cfg.gallery[slot];
      if (existingPath) {
        const file = path.join(ROOT, existingPath.replace(/^\//, ''));
        if (fs.existsSync(file)) fs.unlinkSync(file);
      }
      if (slot === 'chef-image') { cfg.about = cfg.about || {}; cfg.about.chefImage = null; }
      else cfg.gallery[slot] = null;
      saveConfig(cfg);
      return json(res, 200, { ok: true });
    } catch (e) { return json(res, 500, { error: e.message }); }
  }

  // POST /api/user/register
  if (req.method === 'POST' && pathname === '/api/user/register') {
    try {
      const body = JSON.parse(await readBody(req));
      const { name, email, password } = body;
      if (!name || !email || !password) return json(res, 400, { error: 'Nom, email et mot de passe requis' });
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json(res, 400, { error: 'Email invalide' });
      if (password.length < 8) return json(res, 400, { error: 'Mot de passe trop court (8 caractères min)' });
      const data = loadUsers();
      if (data.users.find(u => u.email.toLowerCase() === email.toLowerCase()))
        return json(res, 409, { error: 'Un compte existe déjà avec cet email' });
      const token = genToken();
      const user = {
        id: crypto.randomBytes(16).toString('hex'),
        name: name.trim(), email: email.toLowerCase().trim(),
        passwordHash: crypto.createHash('sha256').update(password).digest('hex'),
        createdAt: new Date().toISOString(),
        tokens: [{ value: token, expires: Date.now() + 30 * 24 * 3600 * 1000 }]
      };
      data.users.push(user);
      saveUsers(data);
      return json(res, 201, { token, user: sanitizeUser(user) });
    } catch (e) { return json(res, 500, { error: e.message }); }
  }

  // POST /api/user/login
  if (req.method === 'POST' && pathname === '/api/user/login') {
    try {
      const body = JSON.parse(await readBody(req));
      const { email, password } = body;
      if (!email || !password) return json(res, 400, { error: 'Email et mot de passe requis' });
      const data = loadUsers();
      const user = data.users.find(u => u.email.toLowerCase() === email.toLowerCase());
      if (!user) return json(res, 401, { error: 'Email ou mot de passe incorrect' });
      const hash = crypto.createHash('sha256').update(password).digest('hex');
      if (hash !== user.passwordHash) return json(res, 401, { error: 'Email ou mot de passe incorrect' });
      const token = genToken();
      user.tokens = (user.tokens || []).filter(t => t.expires > Date.now());
      user.tokens.push({ value: token, expires: Date.now() + 30 * 24 * 3600 * 1000 });
      saveUsers(data);
      return json(res, 200, { token, user: sanitizeUser(user) });
    } catch (e) { return json(res, 500, { error: e.message }); }
  }

  // POST /api/user/logout
  if (req.method === 'POST' && pathname === '/api/user/logout') {
    const token = getToken();
    const data = loadUsers();
    for (const u of data.users) {
      const before = (u.tokens || []).length;
      u.tokens = (u.tokens || []).filter(t => t.value !== token);
      if (u.tokens.length !== before) { saveUsers(data); break; }
    }
    return json(res, 200, { ok: true });
  }

  // GET /api/user/me
  if (req.method === 'GET' && pathname === '/api/user/me') {
    const user = getUserByToken(getToken());
    if (!user) return json(res, 401, { error: 'Non authentifié' });
    return json(res, 200, { user: sanitizeUser(user) });
  }

  // PATCH /api/user/me — update name or password
  if (req.method === 'PATCH' && pathname === '/api/user/me') {
    try {
      const user = getUserByToken(getToken());
      if (!user) return json(res, 401, { error: 'Non authentifié' });
      const body = JSON.parse(await readBody(req));
      const data = loadUsers();
      const u = data.users.find(x => x.id === user.id);
      if (!u) return json(res, 404, { error: 'Utilisateur introuvable' });
      if (body.name) u.name = body.name.trim();
      if (body.newPassword) {
        if (body.newPassword.length < 8) return json(res, 400, { error: 'Mot de passe trop court (8 caractères min)' });
        if (!body.currentPassword) return json(res, 400, { error: 'Mot de passe actuel requis' });
        const curHash = crypto.createHash('sha256').update(body.currentPassword).digest('hex');
        if (curHash !== u.passwordHash) return json(res, 401, { error: 'Mot de passe actuel incorrect' });
        u.passwordHash = crypto.createHash('sha256').update(body.newPassword).digest('hex');
      }
      saveUsers(data);
      return json(res, 200, { user: sanitizeUser(u) });
    } catch (e) { return json(res, 500, { error: e.message }); }
  }

  // GET /api/user/orders — user's contact submissions
  if (req.method === 'GET' && pathname === '/api/user/orders') {
    const user = getUserByToken(getToken());
    if (!user) return json(res, 401, { error: 'Non authentifié' });
    const cfg = loadConfig();
    const orders = (cfg.contacts || []).filter(c =>
      c.userId === user.id || (c.email && c.email.toLowerCase() === user.email.toLowerCase())
    );
    return json(res, 200, { orders });
  }

  // POST /api/change-password
  if (req.method === 'POST' && pathname === '/api/change-password') {
    try {
      const cfg = loadConfig();
      if (!isValidToken(cfg, getToken())) return json(res, 401, { error: 'Non autorisé' });
      const body = JSON.parse(await readBody(req));
      if (!body.newPassword || body.newPassword.length < 8)
        return json(res, 400, { error: 'Mot de passe trop court (8 caractères min)' });
      cfg.passwordHash = crypto.createHash('sha256').update(body.newPassword).digest('hex');
      cfg.tokens = [];
      saveConfig(cfg);
      return json(res, 200, { ok: true });
    } catch (e) { return json(res, 500, { error: e.message }); }
  }

  // Static files
  let filePath = path.join(ROOT, pathname === '/' ? 'index.html' : pathname);
  if (!filePath.startsWith(ROOT)) { res.writeHead(403); return res.end('Forbidden'); }
  const ext = path.extname(filePath);
  fs.readFile(filePath, (err, data) => {
    if (err) { res.writeHead(404, { 'Content-Type': 'text/plain' }); return res.end('Not found'); }
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
    res.end(data);
  });
});

server.listen(PORT, () => console.log("Passion Gourmand' — http://localhost:" + PORT));

