import { SERVICES } from './services.js';

const $ = (selector, scope = document) => scope.querySelector(selector);

const refreshIcons = () => window.lucide?.createIcons({ attrs: { 'stroke-width': 1.5, 'aria-hidden': 'true' } });

const createScenePlaceholder = () => ({
  setScroll() {},
  setService() {},
  setExploded() {},
  setLightMode() {},
  getState() { return { ready: false, running: false, exploded: 0, activeService: null }; },
  dispose() {}
});
let scene = createScenePlaceholder();
window.autoScene = scene;

$('#service-nav').innerHTML = SERVICES.map(service => `
  <button class="system-button" type="button" data-service-target="${service.id}" aria-pressed="false">
    <span class="system-button-number">${service.number}</span><span class="system-button-label">${service.shortTitle}</span><span class="system-button-dot" aria-hidden="true"></span>
  </button>`).join('');

$('#service-steps').innerHTML = SERVICES.map(service => `
  <article class="scene-step service-step" id="service-${service.id}" data-service-step="${service.id}" aria-labelledby="service-${service.id}-title">
    <div class="service-panel">
      <div class="service-code"><span>SYSTEM / ${service.number}</span><span>${service.tag}</span></div>
      <h2 id="service-${service.id}-title">${service.title}</h2>
      <p class="service-lead">${service.lead}</p>
      <p class="service-description">${service.description}</p>
      <ul>${service.includes.map(item => `<li><i data-lucide="plus" aria-hidden="true"></i>${item}</li>`).join('')}</ul>
      <div class="service-meta"><span><small>Работа</small>${service.price}</span><span><small>Время</small>${service.duration}</span></div>
      <a class="button button-acid" href="#booking" data-book-service="${service.id}"><span>Записаться на ремонт</span><i data-lucide="arrow-up-right" aria-hidden="true"></i></a>
    </div>
  </article>`).join('');

$('#booking-services').innerHTML = SERVICES.map(service => `
  <label class="service-choice"><input type="radio" name="service" value="${service.id}"><span><span class="choice-number">${service.number}</span><strong>${service.shortTitle}</strong><small>${service.price}</small><i data-lucide="check" aria-hidden="true"></i></span></label>`).join('');

$('#current-year').textContent = new Date().getFullYear();
refreshIcons();

function handleSceneError(error) {
  $('#scene-loading').hidden = true;
  $('#scene-fallback').hidden = false;
  $('#scene-state').textContent = '3D / FALLBACK';
  console.warn('3D-стенд отключён:', error);
}

async function initScene() {
  try {
    const { createAutoScene } = await import('./scene.js?v=2');
    if (typeof createAutoScene !== 'function') throw new Error('Scene API is unavailable');
    scene = createAutoScene($('#scene-canvas'), {
      onProgress(progress) {
        const value = Math.round(progress);
        $('#loader-value').textContent = `${String(value).padStart(2, '0')}%`;
        $('#loader-bar').style.transform = `scaleX(${value / 100})`;
      },
      onReady() {
        $('#scene-loading').classList.add('is-complete');
        window.setTimeout(() => { $('#scene-loading').hidden = true; }, reducedMotion.matches ? 0 : 900);
        $('#scene-fallback').hidden = true;
        $('#scene-state').textContent = '3D / LIVE';
        if (!introPlayed) playIntro();
        window.ScrollTrigger?.refresh();
      },
      onExplode(value) {
        $('#explode-meter-fill').style.transform = `scaleX(${value / 100})`;
        $('#explode-meter-value').textContent = String(value).padStart(3, '0');
      },
      onError: handleSceneError
    });
    window.autoScene = scene;
  } catch (error) {
    scene = createScenePlaceholder();
    window.autoScene = scene;
    handleSceneError(error);
  }
}

$('[data-light-mode]').addEventListener('click', event => {
  const button = event.currentTarget;
  const inspection = button.getAttribute('aria-pressed') !== 'true';
  button.setAttribute('aria-pressed', String(inspection));
  button.setAttribute('aria-label', inspection ? 'Включить студийное освещение' : 'Включить усиленное освещение');
  scene.setLightMode(inspection ? 'inspection' : 'studio');
});


const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
let activeService = null;
let introPlayed = false;

function setActiveService(id) {
  activeService = id;
  scene.setService(id);
  $('#experience').classList.toggle('is-service', Boolean(id));
  document.querySelectorAll('[data-service-target]').forEach(button => {
    button.setAttribute('aria-pressed', String(button.dataset.serviceTarget === id));
  });
  document.querySelectorAll('[data-service-step]').forEach(step => {
    step.classList.toggle('is-active', step.dataset.serviceStep === id);
  });
  if (id) {
    const service = SERVICES.find(item => item.id === id);
    $('#scene-state').textContent = `SYSTEM / ${service.number}`;
  } else {
    $('#scene-state').textContent = scene.getState().ready ? '3D / LIVE' : '3D / СБОРКА';
  }
}

document.querySelectorAll('[data-service-target]').forEach(button => {
  button.addEventListener('click', () => {
    const id = button.dataset.serviceTarget;
    setActiveService(id);
    $(`#service-${id}`).scrollIntoView({ behavior: reducedMotion.matches ? 'auto' : 'smooth', block: 'center' });
  });
});

document.querySelectorAll('[data-scene-action]').forEach(button => {
  button.addEventListener('click', () => {
    const explode = button.dataset.sceneAction === 'explode';
    setActiveService(null);
    scene.setExploded(explode ? 1 : 0);
  });
});

function playIntro() {
  introPlayed = true;
  if (reducedMotion.matches || !window.gsap) return;
  const timeline = window.gsap.timeline({ defaults: { ease: 'power3.out' } });
  timeline
    .from('.hero-kicker', { y: 16, autoAlpha: 0, duration: 0.55 }, 0.05)
    .from('.hero-step h1', { y: 46, autoAlpha: 0, duration: 1.05 }, 0.12)
    .from('.hero-bottom', { y: 24, autoAlpha: 0, duration: 0.75 }, 0.48)
    .from('.system-nav', { y: 18, autoAlpha: 0, duration: 0.65 }, 0.62)
    .from('.scene-controls, .scene-meter, .drag-hint', { autoAlpha: 0, duration: 0.55, stagger: 0.06 }, 0.72);
  window.setTimeout(() => {
    window.gsap.set('.hero-kicker, .hero-step h1, .hero-bottom, .system-nav, .scene-controls, .scene-meter, .drag-hint', { clearProps: 'opacity,visibility,transform' });
  }, 2200);
}

function syncServiceFromScroll() {
  const center = window.innerHeight * 0.5;
  let id = null;
  document.querySelectorAll('[data-service-step]').forEach(step => {
    const rect = step.getBoundingClientRect();
    if (rect.top <= center && rect.bottom > center) id = step.dataset.serviceStep;
  });
  setActiveService(id);
}

if (window.gsap && window.ScrollTrigger) {
  window.gsap.registerPlugin(window.ScrollTrigger);
  window.ScrollTrigger.create({
    trigger: '#experience',
    start: 0,
    end: () => document.querySelector('#experience').offsetHeight - window.innerHeight,
    invalidateOnRefresh: true,
    onUpdate(self) { scene.setScroll(self.progress); syncServiceFromScroll(); }
  });

  window.gsap.to('#scroll-progress', {
    scaleX: 1,
    ease: 'none',
    scrollTrigger: { start: 0, end: 'max', scrub: 0.2 }
  });
  window.ScrollTrigger.create({
    start: 30,
    onToggle(self) { $('#site-header').classList.toggle('is-scrolled', self.isActive); }
  });
  if (!reducedMotion.matches) {
    window.ScrollTrigger.batch('[data-reveal]', {
      start: 'top 88%',
      once: true,
      onEnter(batch) {
        window.gsap.from(batch, { y: 34, autoAlpha: 0, duration: 0.85, stagger: 0.09, ease: 'power3.out', clearProps: 'transform,opacity,visibility' });
      }
    });
  }
  document.fonts?.ready.then(() => window.ScrollTrigger.refresh());
}
syncServiceFromScroll();

let toastTimer;
let lastDialogTrigger = null;

function showToast(message) {
  const toast = $('#toast');
  window.clearTimeout(toastTimer);
  toast.textContent = message;
  toast.classList.add('is-visible');
  toastTimer = window.setTimeout(() => toast.classList.remove('is-visible'), 2800);
}

function openDialog(dialog, trigger) {
  if (!dialog) return;
  document.querySelectorAll('dialog[open]').forEach(open => {
    if (open !== dialog) open.close();
  });
  lastDialogTrigger = trigger || document.activeElement;
  if (!dialog.open) dialog.showModal();
  if (!reducedMotion.matches && window.gsap) {
    window.gsap.fromTo(dialog, { autoAlpha: 0, y: 16 }, { autoAlpha: 1, y: 0, duration: 0.35, ease: 'power3.out', clearProps: 'transform,opacity,visibility' });
  }
}

$('.menu-open').addEventListener('click', event => openDialog($('#mobile-menu'), event.currentTarget));
document.querySelectorAll('[data-policy]').forEach(button => button.addEventListener('click', event => openDialog($('#policy-modal'), event.currentTarget)));
document.querySelectorAll('[data-close-dialog]').forEach(button => button.addEventListener('click', () => button.closest('dialog')?.close()));
document.querySelectorAll('dialog').forEach(dialog => {
  dialog.addEventListener('click', event => {
    if (event.target !== dialog) return;
    const rect = dialog.getBoundingClientRect();
    const inside = event.clientX >= rect.left && event.clientX <= rect.right && event.clientY >= rect.top && event.clientY <= rect.bottom;
    if (!inside) dialog.close();
  });
  dialog.addEventListener('close', () => {
    if (lastDialogTrigger?.isConnected) lastDialogTrigger.focus({ preventScroll: true });
    lastDialogTrigger = null;
  });
});
document.querySelectorAll('#mobile-menu a').forEach(link => link.addEventListener('click', () => $('#mobile-menu').close()));

if (window.ScrollTrigger) {
  const sections = [
    { trigger: '#experience', href: '#services' },
    { trigger: '#process', href: '#process' },
    { trigger: '#booking', href: '#contacts' }
  ];
  sections.forEach(item => {
    window.ScrollTrigger.create({
      trigger: item.trigger,
      start: 'top center',
      end: 'bottom center',
      onEnter() { setNavCurrent(item.href); },
      onEnterBack() { setNavCurrent(item.href); }
    });
  });
}

function setNavCurrent(href) {
  document.querySelectorAll('.desktop-nav a').forEach(link => {
    if (link.getAttribute('href') === href) link.setAttribute('aria-current', 'true');
    else link.removeAttribute('aria-current');
  });
}

const bookingForm = $('#booking-form');
const formSteps = [...document.querySelectorAll('[data-form-step]')];
const formBack = $('#form-back');
const formNext = $('#form-next');
const formSubmit = $('#form-submit');
let currentStep = 1;
let requestText = '';

const today = new Date();
today.setHours(0, 0, 0, 0);
const localISODate = date => {
  const local = new Date(date);
  local.setMinutes(local.getMinutes() - local.getTimezoneOffset());
  return local.toISOString().slice(0, 10);
};
$('#visit-date').min = localISODate(today);

function showStep(step, focus = true) {
  currentStep = Math.max(1, Math.min(3, step));
  formSteps.forEach(fieldset => { fieldset.hidden = Number(fieldset.dataset.formStep) !== currentStep; });
  document.querySelectorAll('[data-progress]').forEach(item => {
    const number = Number(item.dataset.progress);
    item.classList.toggle('is-active', number === currentStep);
    item.classList.toggle('is-complete', number < currentStep);
  });
  formBack.hidden = currentStep === 1;
  formNext.hidden = currentStep === 3;
  formSubmit.hidden = currentStep !== 3;
  const activeStep = formSteps.find(fieldset => Number(fieldset.dataset.formStep) === currentStep);
  if (!reducedMotion.matches && window.gsap) {
    window.gsap.fromTo(activeStep, { autoAlpha: 0, x: 14 }, { autoAlpha: 1, x: 0, duration: 0.35, ease: 'power2.out', clearProps: 'transform,opacity,visibility' });
  }
  if (focus) {
    const target = activeStep.querySelector('input:checked, input:not([type="radio"]):not([type="checkbox"]), textarea, input[type="radio"], button');
    target?.focus({ preventScroll: true });
  }
}

function setFieldError(input, errorId, valid, message) {
  if (valid) input.removeAttribute('aria-invalid');
  else input.setAttribute('aria-invalid', 'true');
  $(errorId).textContent = valid ? '' : message;
  return valid;
}

function validateStep(step) {
  if (step === 1) {
    const selected = bookingForm.querySelector('input[name="service"]:checked');
    $('#service-error').textContent = selected ? '' : 'Выберите услугу, чтобы продолжить.';
    if (!selected) bookingForm.querySelector('input[name="service"]')?.focus();
    return Boolean(selected);
  }
  if (step === 2) {
    const brand = $('#car-brand');
    const year = $('#car-year');
    const date = $('#visit-date');
    const brandValid = setFieldError(brand, '#car-brand-error', brand.value.trim().length >= 2, 'Укажите марку и модель автомобиля.');
    const yearNumber = Number(year.value);
    const yearValid = setFieldError(year, '#car-year-error', !year.value || (Number.isInteger(yearNumber) && yearNumber >= 1950 && yearNumber <= 2027), 'Введите год от 1950 до 2027.');
    const dateValue = date.value ? new Date(`${date.value}T00:00:00`) : null;
    const dateValid = setFieldError(date, '#visit-date-error', dateValue && dateValue >= today, 'Выберите сегодняшнюю или будущую дату.');
    const firstInvalid = !brandValid ? brand : !yearValid ? year : !dateValid ? date : null;
    firstInvalid?.focus();
    return !firstInvalid;
  }
  const name = $('#name');
  const phone = $('#phone');
  const consent = $('#consent');
  const nameValid = setFieldError(name, '#name-error', name.value.trim().length >= 2, 'Введите имя — минимум 2 буквы.');
  const phoneDigits = phone.value.replace(/\D/g, '');
  const phoneValid = setFieldError(phone, '#phone-error', phoneDigits.length === 11 && phoneDigits.startsWith('7'), 'Введите полный номер: +7 (999) 000-00-00.');
  const consentValid = consent.checked;
  consent.setAttribute('aria-invalid', String(!consentValid));
  $('#consent-error').textContent = consentValid ? '' : 'Подтвердите согласие, чтобы продолжить.';
  const firstInvalid = !nameValid ? name : !phoneValid ? phone : !consentValid ? consent : null;
  firstInvalid?.focus();
  return !firstInvalid;
}

function buildRequestText() {
  const service = SERVICES.find(item => item.id === bookingForm.querySelector('input[name="service"]:checked')?.value);
  const date = $('#visit-date').value ? new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(`${$('#visit-date').value}T00:00:00`)) : 'Не выбрана';
  const year = $('#car-year').value.trim();
  return [
    `Заявка СБОРКА / СБ-${Date.now().toString(36).toUpperCase()}`,
    `Услуга: ${service?.title || 'Не выбрана'}`,
    `Автомобиль: ${$('#car-brand').value.trim()}${year ? `, ${year} г.` : ''}`,
    `Желаемая дата: ${date}`,
    `Симптомы: ${$('#symptoms').value.trim() || 'Не указаны'}`,
    `Имя: ${$('#name').value.trim()}`,
    `Телефон: ${$('#phone').value.trim()}`
  ].join('\n');
}

function goToBooking(serviceId) {
  document.querySelectorAll('dialog[open]').forEach(dialog => dialog.close());
  $('#form-success').hidden = true;
  $('#form-content').hidden = false;
  if (SERVICES.some(service => service.id === serviceId)) {
    const radio = bookingForm.querySelector(`input[name="service"][value="${serviceId}"]`);
    if (radio) radio.checked = true;
  }
  $('#service-error').textContent = '';
  showStep(1, false);
  $('#booking').scrollIntoView({ behavior: reducedMotion.matches ? 'auto' : 'smooth' });
  window.setTimeout(() => {
    bookingForm.querySelector('input[name="service"]:checked')?.focus({ preventScroll: true });
  }, reducedMotion.matches ? 0 : 650);
}

document.querySelectorAll('[data-book-service]').forEach(link => {
  link.addEventListener('click', event => {
    event.preventDefault();
    goToBooking(link.dataset.bookService);
  });
});

formNext.addEventListener('click', () => {
  if (validateStep(currentStep)) showStep(currentStep + 1);
});
formBack.addEventListener('click', () => showStep(currentStep - 1));

bookingForm.addEventListener('submit', event => {
  event.preventDefault();
  if (currentStep !== 3 || !validateStep(3)) return;
  requestText = buildRequestText();
  $('#request-summary').textContent = requestText;
  $('#form-content').hidden = true;
  $('#form-success').hidden = false;
  $('.form-success h3').focus();
  refreshIcons();
});

bookingForm.addEventListener('input', event => {
  const input = event.target;
  input.removeAttribute('aria-invalid');
  const errorMap = {
    'car-brand': '#car-brand-error',
    'car-year': '#car-year-error',
    'visit-date': '#visit-date-error',
    name: '#name-error',
    phone: '#phone-error'
  };
  if (errorMap[input.id]) $(errorMap[input.id]).textContent = '';
});
bookingForm.addEventListener('change', event => {
  if (event.target.name === 'service') $('#service-error').textContent = '';
  if (event.target.id === 'consent') {
    event.target.removeAttribute('aria-invalid');
    $('#consent-error').textContent = '';
  }
});

$('#phone').addEventListener('input', event => {
  const input = event.target;
  let digits = input.value.replace(/\D/g, '').slice(0, 11);
  if (!digits) {
    input.value = '';
    return;
  }
  if (digits[0] === '8') digits = `7${digits.slice(1)}`;
  if (digits[0] !== '7') digits = `7${digits}`.slice(0, 11);
  const part = (start, length) => digits.slice(start, start + length);
  let formatted = '+7';
  if (digits.length > 1) formatted += ` (${part(1, 3)}`;
  if (digits.length >= 4) formatted += ')';
  if (digits.length > 4) formatted += ` ${part(4, 3)}`;
  if (digits.length > 7) formatted += `-${part(7, 2)}`;
  if (digits.length > 9) formatted += `-${part(9, 2)}`;
  input.value = formatted;
});

$('#copy-request').addEventListener('click', async () => {
  if (!requestText) return;
  try {
    if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(requestText);
    else {
      const textarea = document.createElement('textarea');
      textarea.value = requestText;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.append(textarea);
      textarea.select();
      const copied = document.execCommand('copy');
      textarea.remove();
      if (!copied) throw new Error('Copy was declined');
    }
    showToast('Заявка скопирована');
  } catch {
    showToast('Не удалось скопировать. Выделите текст заявки вручную.');
  }
});

$('#form-reset').addEventListener('click', () => {
  bookingForm.reset();
  requestText = '';
  bookingForm.querySelectorAll('[aria-invalid]').forEach(input => input.removeAttribute('aria-invalid'));
  bookingForm.querySelectorAll('.field-error').forEach(error => { error.textContent = ''; });
  $('#form-success').hidden = true;
  $('#form-content').hidden = false;
  showStep(1);
});

initScene();
