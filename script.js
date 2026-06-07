// ===== USER ACCOUNT NAV =====
(function() {
  const token = localStorage.getItem('pg-user-token');
  const user = JSON.parse(localStorage.getItem('pg-user') || '{}');
  const navLink = document.getElementById('navAccountLink');
  const mobileLink = document.getElementById('mobileAccountLink');
  if (token && user.id) {
    const label = 'Bonjour ' + (user.name ? user.name.split(' ')[0] : 'vous') + ' 👤';
    if (navLink) { navLink.textContent = label; navLink.href = 'mon-compte.html'; }
    if (mobileLink) { mobileLink.textContent = label; mobileLink.href = 'mon-compte.html'; }
    // Pre-fill contact form if logged in
    const emailInput = document.getElementById('contactEmail');
    const nomInput = document.getElementById('nom');
    if (emailInput && !emailInput.value) emailInput.value = user.email || '';
    if (nomInput && !nomInput.value) nomInput.value = user.name || '';
  }
})();

// ===== DARK MODE =====
const html = document.documentElement;
const darkToggle = document.getElementById('darkToggle');
const savedTheme = localStorage.getItem('pg-theme');
if (savedTheme === 'dark') html.setAttribute('data-theme', 'dark');
darkToggle?.addEventListener('click', () => {
  const isDark = html.getAttribute('data-theme') === 'dark';
  html.setAttribute('data-theme', isDark ? 'light' : 'dark');
  localStorage.setItem('pg-theme', isDark ? 'light' : 'dark');
});

// ===== NAVBAR =====
const navbar = document.getElementById('navbar');
window.addEventListener('scroll', () => {
  navbar?.classList.toggle('scrolled', window.scrollY > 60);
}, { passive: true });

// ===== BURGER =====
const burger = document.getElementById('burger');
const mobileMenu = document.getElementById('mobileMenu');
burger?.addEventListener('click', () => mobileMenu.classList.toggle('open'));
document.querySelectorAll('.mobile-link').forEach(l => l.addEventListener('click', () => mobileMenu.classList.remove('open')));

// ===== SCROLL REVEAL =====
const revealObserver = new IntersectionObserver((entries) => {
  entries.forEach(e => {
    if (e.isIntersecting) {
      e.target.classList.add('visible');
      revealObserver.unobserve(e.target);
    }
  });
}, { threshold: 0.1, rootMargin: '0px 0px -40px 0px' });
document.querySelectorAll('.reveal, .reveal-left, .reveal-right, .reveal-scale').forEach(el => revealObserver.observe(el));

// ===== HERO PARALLAX =====
window.addEventListener('mousemove', (e) => {
  const x = (e.clientX / window.innerWidth - 0.5) * 30;
  const y = (e.clientY / window.innerHeight - 0.5) * 30;
  document.querySelector('.blob-1')?.style.setProperty('transform', `translate(${x * 0.6}px, ${y * 0.6}px)`);
  document.querySelector('.blob-2')?.style.setProperty('transform', `translate(${-x * 0.4}px, ${-y * 0.4}px)`);
  document.querySelector('.blob-3')?.style.setProperty('transform', `translate(calc(-50% + ${x * 0.3}px), calc(-50% + ${y * 0.3}px))`);
}, { passive: true });
window.addEventListener('scroll', () => {
  const sy = window.scrollY;
  document.querySelectorAll('.float-emoji').forEach((el, i) => {
    el.style.transform = `translateY(${sy * 0.12 * (i % 2 === 0 ? 1 : -1)}px)`;
  });
}, { passive: true });

// ===== ANIMATED COUNTERS =====
const counterData = [
  { val: 500, suffix: '+' }, { val: 200, suffix: '+' },
  { val: 5, suffix: '★' }, { val: 5, suffix: ' ans' },
];
const counterObserver = new IntersectionObserver((entries) => {
  entries.forEach(e => {
    if (!e.isIntersecting) return;
    const el = e.target;
    const idx = parseInt(el.dataset.idx);
    const { val, suffix } = counterData[idx];
    const start = performance.now();
    const run = (now) => {
      const p = Math.min((now - start) / 1600, 1);
      el.textContent = Math.round(val * (1 - Math.pow(1 - p, 3))) + suffix;
      if (p < 1) requestAnimationFrame(run);
    };
    requestAnimationFrame(run);
    counterObserver.unobserve(el);
  });
}, { threshold: 0.5 });
document.querySelectorAll('.number-val').forEach((el, i) => { el.dataset.idx = i; counterObserver.observe(el); });

// ===== ACTIVE NAV LINK =====
const sections = document.querySelectorAll('section[id]');
const navLinks = document.querySelectorAll('.nav-links a:not(.btn-grad-pill)');
window.addEventListener('scroll', () => {
  let current = '';
  sections.forEach(s => { if (window.scrollY >= s.offsetTop - 120) current = s.id; });
  navLinks.forEach(a => { a.style.opacity = a.getAttribute('href') === '#' + current ? '1' : '0.7'; });
}, { passive: true });

// ===== INIT DATE PICKER MIN =====
const eventDateInput = document.getElementById('eventDate');
if (eventDateInput) {
  const today = new Date();
  today.setDate(today.getDate() + 1);
  eventDateInput.min = today.toISOString().split('T')[0];
}

// ===== CONTACT FORM → POST /api/contact =====
document.getElementById('contactForm')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = e.target.querySelector('button[type="submit"]');
  const orig = btn.textContent;
  btn.textContent = 'Envoi en cours…';
  btn.disabled = true;
  try {
    const r = await fetch('/api/contact', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        nom: document.getElementById('nom')?.value || '',
        email: document.getElementById('contactEmail')?.value || '',
        tel: document.getElementById('tel')?.value || '',
        occasion: document.getElementById('occasion')?.value || '',
        eventDate: document.getElementById('eventDate')?.value || '',
        message: document.getElementById('message')?.value || '',
        userId: JSON.parse(localStorage.getItem('pg-user') || '{}').id || ''
      })
    });
    if (r.ok) {
      btn.textContent = '✅ Message envoyé !';
      btn.style.background = 'linear-gradient(135deg,#22c55e,#16a34a)';
      setTimeout(() => {
        btn.textContent = orig;
        btn.style.background = '';
        btn.disabled = false;
        e.target.reset();
        if (eventDateInput) eventDateInput.min = new Date(Date.now() + 86400000).toISOString().split('T')[0];
      }, 3500);
    } else {
      const d = await r.json();
      btn.textContent = '❌ ' + (d.error || 'Erreur');
      btn.style.background = 'linear-gradient(135deg,#ef4444,#dc2626)';
      setTimeout(() => { btn.textContent = orig; btn.style.background = ''; btn.disabled = false; }, 3000);
    }
  } catch (_) {
    btn.textContent = '❌ Serveur injoignable';
    btn.style.background = 'linear-gradient(135deg,#ef4444,#dc2626)';
    setTimeout(() => { btn.textContent = orig; btn.style.background = ''; btn.disabled = false; }, 3000);
  }
});

// ===== LOAD CONFIG (gallery, experience, faq) =====
(async () => {
  try {
    const res = await fetch('/api/config');
    if (!res.ok) return;
    const { gallery, about, content } = await res.json();

    // Gallery dynamic images
    document.querySelectorAll('.gallery-item[data-slot]').forEach(item => {
      const imgPath = gallery?.[item.dataset.slot];
      if (!imgPath) return;
      const emoji = item.querySelector('.gallery-emoji');
      if (!emoji) return;
      const img = document.createElement('img');
      img.src = imgPath;
      img.alt = item.querySelector('.gallery-label')?.textContent || '';
      img.style.cssText = 'width:100%;height:100%;object-fit:cover;position:absolute;inset:0;border-radius:inherit';
      item.style.padding = '0';
      item.style.overflow = 'hidden';
      emoji.replaceWith(img);
    });

    // Chef image on about page
    if (about?.chefImage) {
      const chefEl = document.getElementById('chefPhoto') || document.querySelector('[data-slot="chef-image"]');
      if (chefEl) {
        const img = document.createElement('img');
        img.src = about.chefImage;
        img.alt = "Chef Passion Gourmand'";
        img.style.cssText = 'width:100%;height:100%;object-fit:cover;border-radius:inherit;position:absolute;inset:0';
        chefEl.innerHTML = '';
        chefEl.appendChild(img);
      }
    }

    // Experience section
    if (content?.experience) {
      const exp = content.experience;
      const titleEl = document.getElementById('expTitle');
      const descEl = document.getElementById('expDesc');
      if (titleEl && exp.title) titleEl.textContent = exp.title;
      if (descEl && exp.description) descEl.textContent = exp.description;
      if (exp.stats && document.getElementById('expStats')) {
        document.getElementById('expStats').innerHTML = exp.stats.map(s => `
          <div class="exp-stat-card">
            <div class="exp-stat-emoji">${s.emoji}</div>
            <div class="exp-stat-val">${s.val}</div>
            <div class="exp-stat-label">${s.label}</div>
          </div>`).join('');
      }
    }

    // FAQ
    if (content?.faq) buildFAQ(content.faq);

  } catch (_) {
    // Use default FAQ if config fails
    buildFAQ(null);
  }
})();

// ===== FAQ ACCORDION =====
function buildFAQ(items) {
  const list = document.getElementById('faqList');
  if (!list) return;
  const defaultFAQ = [
    { q: "Combien de temps à l'avance dois-je commander ?", a: "Pour un gâteau sur mesure, nous recommandons de commander au minimum 2 semaines à l'avance. Pour les événements traiteur importants (mariage, grand repas), 4 à 6 semaines sont préférables." },
    { q: "Livrez-vous à domicile ?", a: "Oui, nous assurons la livraison et la mise en place pour tous les événements en Guadeloupe. Les frais de déplacement sont calculés selon la distance et communiqués dans le devis." },
    { q: "Comment se passe la personnalisation d'un gâteau ?", a: "Après votre prise de contact, nous échangeons sur vos envies (thème, couleurs, saveurs). Un devis personnalisé vous est envoyé sous 48h. Un acompte de 30% confirme la commande." },
    { q: "Proposez-vous des options sans gluten ou véganes ?", a: "Oui, nous adaptons nos recettes selon vos besoins. Merci de le préciser à la commande. Notre laboratoire manipule les 14 allergènes — consultez notre page Allergènes." },
    { q: "Quel est le délai d'annulation ?", a: "L'annulation est possible jusqu'à 72h avant l'événement avec remboursement partiel. En deçà, l'acompte est conservé. Consultez nos CGV pour les détails complets." },
    { q: "Comment régler ma commande ?", a: "Nous acceptons les virements bancaires et les espèces. Un acompte de 30% est requis à la commande, le solde étant réglé à la livraison." }
  ];
  const faqItems = items || defaultFAQ;
  list.innerHTML = faqItems.map((item, i) => `
    <div class="faq-item reveal${i < 2 ? ' delay-' + (i + 1) : ''}" data-faq="${i}">
      <div class="faq-question">
        <span>${item.q}</span>
        <span class="faq-toggle">+</span>
      </div>
      <div class="faq-answer"><p>${item.a}</p></div>
    </div>`).join('');

  // Re-observe new elements
  list.querySelectorAll('.faq-item.reveal').forEach(el => revealObserver.observe(el));

  // Accordion logic
  list.addEventListener('click', (e) => {
    const item = e.target.closest('.faq-item');
    if (!item) return;
    const isOpen = item.classList.contains('open');
    list.querySelectorAll('.faq-item.open').forEach(i => i.classList.remove('open'));
    if (!isOpen) item.classList.add('open');
  });
}

// ===== INSTAGRAM FEED =====
(async () => {
  const grid = document.getElementById('instaGrid');
  if (!grid) return;
  const PLACEHOLDERS = [
    { emoji: '🎂', label: 'Wedding Cake' }, { emoji: '🌸', label: 'Cake Fleuri' },
    { emoji: '🍰', label: 'Layer Cake' }, { emoji: '🥘', label: 'Buffet' },
    { emoji: '🍮', label: 'Verrines' }, { emoji: '🎉', label: 'Anniversaire' }
  ];
  try {
    const res = await fetch('/api/instagram');
    const data = await res.json();
    if (data.configured && data.data && data.data.length > 0) {
      grid.innerHTML = data.data.slice(0, 6).map(post => {
        const imgSrc = post.media_type === 'VIDEO' ? (post.thumbnail_url || '') : post.media_url;
        if (!imgSrc) return '';
        const caption = post.caption ? post.caption.slice(0, 80) + '…' : '📸 Voir sur Instagram';
        return `<a class="insta-post" href="${post.permalink}" target="_blank" rel="noopener">
          <img src="${imgSrc}" alt="Instagram post" loading="lazy" />
          <div class="insta-post-overlay">${caption}</div>
        </a>`;
      }).filter(Boolean).join('');
    } else if (!data.configured) {
      grid.innerHTML = PLACEHOLDERS.map(p => `
        <div class="insta-post">
          <div class="insta-placeholder">
            <div class="insta-placeholder-emoji">${p.emoji}</div>
            <div class="insta-placeholder-label">${p.label}</div>
          </div>
        </div>`).join('') +
        `<div class="insta-unconfigured" style="grid-column:1/-1;margin-top:16px">
          <strong>📸 Flux Instagram</strong>
          <p>Configurez votre token Instagram depuis l'espace admin pour afficher vos vraies publications ici.</p>
        </div>`;
    } else {
      grid.innerHTML = PLACEHOLDERS.map(p => `
        <div class="insta-post">
          <div class="insta-placeholder">
            <div class="insta-placeholder-emoji">${p.emoji}</div>
            <div class="insta-placeholder-label">${p.label}</div>
          </div>
        </div>`).join('');
    }
  } catch (_) {
    grid.innerHTML = PLACEHOLDERS.map(p => `
      <div class="insta-post">
        <div class="insta-placeholder">
          <div class="insta-placeholder-emoji">${p.emoji}</div>
          <div class="insta-placeholder-label">${p.label}</div>
        </div>
      </div>`).join('');
  }
})();

// ===== COOKIE BANNER =====
const cookieBanner = document.getElementById('cookieBanner');
if (!localStorage.getItem('pg-cookies')) {
  setTimeout(() => cookieBanner?.classList.add('visible'), 1500);
}
const hideCookie = (val) => { cookieBanner?.classList.remove('visible'); localStorage.setItem('pg-cookies', val); };
document.getElementById('cookieAccept')?.addEventListener('click', () => hideCookie('accepted'));
document.getElementById('cookieRefuse')?.addEventListener('click', () => hideCookie('refused'));
