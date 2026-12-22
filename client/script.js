const root = document.documentElement;
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ─── Custom cursor ──────────────────────────────────────────────────── */
if (matchMedia('(hover: hover) and (pointer: fine)').matches && !reducedMotion) {
  const cursor = document.getElementById('cursor');
  const ring = document.getElementById('cursor-ring');
  let mouseX = 0, mouseY = 0, ringX = 0, ringY = 0, frame = null;

  const followMouse = () => {
    ringX += (mouseX - ringX) * 0.16;
    ringY += (mouseY - ringY) * 0.16;
    ring.style.translate = `${ringX}px ${ringY}px`;
    const settled = Math.hypot(mouseX - ringX, mouseY - ringY) < 0.3;
    frame = settled ? null : requestAnimationFrame(followMouse);
  };

  document.addEventListener('mousemove', (e) => {
    mouseX = e.clientX;
    mouseY = e.clientY;
    if (!root.classList.contains('has-cursor')) {
      root.classList.add('has-cursor');
      ringX = mouseX;
      ringY = mouseY;
    }
    cursor.style.translate = `${mouseX}px ${mouseY}px`;
    if (!frame) frame = requestAnimationFrame(followMouse);
  });
}

/* ─── Dusk / night ───────────────────────────────────────────────────── */
const themeToggle = document.getElementById('themeToggle');

function setTheme(theme) {
  const next = theme === 'night' ? 'Dusk' : 'Night';
  root.dataset.theme = theme;
  document.getElementById('themeLabel').textContent = next;
  document.getElementById('themeIcon').className = `fas fa-${next === 'Dusk' ? 'sun' : 'moon'}`;
  themeToggle.setAttribute('aria-label', `Switch to ${next.toLowerCase()}`);
  document.dispatchEvent(new Event('themechange'));
}

setTheme(root.dataset.theme);

themeToggle.addEventListener('click', () => {
  const theme = root.dataset.theme === 'night' ? 'dusk' : 'night';
  setTheme(theme);
  try { localStorage.setItem('theme', theme); } catch { /* storage blocked: still works for this visit */ }
});

/* ─── Active nav link ────────────────────────────────────────────────── */
const navLinks = document.querySelectorAll('.nav a');

const observer = new IntersectionObserver((entries) => {
  entries.filter((entry) => entry.isIntersecting).forEach((entry) => {
    navLinks.forEach((link) => {
      const isActive = link.hash === `#${entry.target.id}`;
      link.classList.toggle('active', isActive);
      if (isActive) link.setAttribute('aria-current', 'true');
      else link.removeAttribute('aria-current');
    });
  });
}, { rootMargin: '-45% 0px -50% 0px' });

document.querySelectorAll('section[id]').forEach((section) => observer.observe(section));

/* ─── GitHub projects ────────────────────────────────────────────────────
   projects.json is refreshed every day by .github/workflows/update-projects.yml
   ──────────────────────────────────────────────────────────────────────── */
function element(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text) el.textContent = text;
  return el;
}

function externalLink(text, url, label) {
  const link = element('a', 'text-link', text);
  link.href = url;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  link.setAttribute('aria-label', label);
  return link;
}

function projectRow(project) {
  const row = element('article', 'row');
  const details = element('div');
  const links = element('div', 'repo-links');
  const updated = new Date(project.updated).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });

  links.append(externalLink('Code', project.code, `Code for ${project.name}`));
  if (/^https?:\/\//.test(project.live || '')) {
    links.append(externalLink('Live site', project.live, `Live site for ${project.name}`));
  }
  details.append(
    element('p', '', project.description),
    element('p', 'tech', [project.language, `Updated ${updated}`].filter(Boolean).join(', ')),
    links,
  );
  row.append(element('h4', '', project.name), details);
  return row;
}

async function loadProjects() {
  try {
    const res = await fetch('projects.json');
    if (!res.ok) return;
    const projects = await res.json();
    document.getElementById('repoList').replaceChildren(...projects.map(projectRow));
    document.getElementById('repos').hidden = projects.length === 0;
  } catch { /* the written projects and the GitHub link are still on the page */ }
}

loadProjects();

/* ─── Contact form ───────────────────────────────────────────────────── */
const form = document.getElementById('contactForm');
const fields = ['name', 'email', 'message'].map((id) => document.getElementById(id));

function errorFor(field) {
  const value = field.value.trim();
  if (!value) {
    return { name: 'Enter your name.', email: 'Enter your email address.', message: 'Write a message.' }[field.id];
  }
  if (field.id === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
    return 'Enter a full email address, like name@example.com.';
  }
  return '';
}

function validate(field) {
  const error = errorFor(field);
  document.getElementById(`${field.id}Error`).textContent = error;
  field.setAttribute('aria-invalid', String(Boolean(error)));
  return !error;
}

// Once a field has been marked wrong, clear the error as soon as it is fixed
fields.forEach((field) => field.addEventListener('input', () => {
  if (field.getAttribute('aria-invalid') === 'true') validate(field);
}));

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const status = document.getElementById('status');
  const btn = document.getElementById('submitBtn');

  status.textContent = '';
  status.className = '';

  const invalid = fields.filter((field) => !validate(field));
  if (invalid.length) {
    invalid[0].focus();
    return;
  }

  const [name, email, message] = fields.map((field) => field.value.trim());
  btn.disabled = true;
  btn.textContent = 'Sending...';

  try {
    const res = await fetch('https://portfolio-jeedy.onrender.com/contact', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, email, message }),
    });
    const data = await res.json();

    if (res.ok) {
      status.textContent = '✓ Message sent successfully.';
      status.className = 'success';
      form.reset();
    } else {
      status.textContent = data.message || 'Something went wrong. Please try again.';
      status.className = 'error';
    }
  } catch {
    status.textContent = 'Network error — please try again.';
    status.className = 'error';
  } finally {
    btn.disabled = false;
    btn.textContent = 'Send message';
  }
});
