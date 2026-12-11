// Vyra — vyracreate.com

// Booking link: the "Vyra Strategy Call" calendar in GoHighLevel.
// People who send the book-a-call form (start.html) go straight to it to pick a time.
// Left empty, the form shows a thank-you that says you'll reach out.
const BOOKING_URL = 'https://api.leadconnectorhq.com/widget/booking/bwWpVJ9fkoz707HPRfGJ';

// Stripe publishable keys (these are safe to have in this file). STRIPE_MODE picks which one the site uses.
// Test first ('test'), then change it to 'live' to take real payments. The secret key saved in Netlify as
// STRIPE_SECRET_KEY has to match: sk_test_... while testing, sk_live_... when live. Setup is in README.
const STRIPE_KEYS = {
  test: 'pk_test_51UkShU0RKKbCMsC5zNgnnmvunovdf42EyihMLFWEx8YrmpYlWo1DTr5oURQNxBAmhlBHtwiOQZhnZGI29w3pILxn00Juphdu4J',
  live: 'pk_live_51UkShU0RKKbCMsC5iu8ozjwG0N8aUIMShHhCujpJeUBdIoKHnkKinqatnjua08eL3tJcp8FrqiUGJdRQX5V61tF800iwb97lvy',
};
const STRIPE_MODE = 'live';
const STRIPE_PUBLISHABLE_KEY = STRIPE_KEYS[STRIPE_MODE] || '';

// Meta Pixel events. The base pixel code (PageView) is in each page's <head>; these add the
// events Meta uses to aim ads at buyers. Tracking must never break the page, so errors are ignored.
const metaTrack = (event, params, eventID) => {
  try {
    if (typeof window.fbq !== 'function') return;
    if (eventID) window.fbq('track', event, params || {}, { eventID });
    else window.fbq('track', event, params || {});
  } catch (e) { /* ignore */ }
};

(() => {
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Booking link ("Pick a time" button after the general project form)
  if (BOOKING_URL) {
    document.querySelectorAll('[data-book]').forEach((a) => { a.href = BOOKING_URL; a.target = '_blank'; a.rel = 'noopener'; });
    document.querySelectorAll('.booking-only').forEach((el) => { el.hidden = false; });
  }

  // Header: border once the page scrolls, and the phone menu
  const header = document.querySelector('.site-header');
  const menuBtn = document.querySelector('.menu-btn');
  const setMenu = (open) => {
    header.toggleAttribute('data-open', open);
    menuBtn.setAttribute('aria-expanded', String(open));
    menuBtn.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
  };
  menuBtn.addEventListener('click', () => setMenu(!header.hasAttribute('data-open')));
  document.querySelectorAll('.nav-links a').forEach((a) => a.addEventListener('click', () => setMenu(false)));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && header.hasAttribute('data-open')) { setMenu(false); menuBtn.focus(); } });
  const onScroll = () => header.classList.toggle('scrolled', window.scrollY > 8);
  onScroll();
  window.addEventListener('scroll', onScroll, { passive: true });

  // Work ribbon: copy the set once so the strip loops without a gap
  const track = document.querySelector('.ribbon-track');
  const set = track && track.querySelector('.ribbon-set');
  if (set) {
    const copy = set.cloneNode(true);
    copy.setAttribute('aria-hidden', 'true');
    copy.querySelectorAll('img').forEach((img) => { img.alt = ''; });
    copy.querySelectorAll('video').forEach((v) => v.removeAttribute('aria-label'));
    track.appendChild(copy);
    if (!reduceMotion) track.classList.add('is-moving');
  }

  // Results: niche banners switch the panel below
  const tabs = Array.from(document.querySelectorAll('.niche[role="tab"]'));
  const selectTab = (tab, focus) => {
    tabs.forEach((t) => {
      const on = t === tab;
      t.setAttribute('aria-selected', String(on));
      t.tabIndex = on ? 0 : -1;
      document.getElementById(t.getAttribute('aria-controls')).hidden = !on;
    });
    if (focus) tab.focus();
  };
  tabs.forEach((tab, i) => {
    tab.addEventListener('click', () => selectTab(tab));
    tab.addEventListener('keydown', (e) => {
      const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      if (!step) return;
      e.preventDefault();
      selectTab(tabs[(i + step + tabs.length) % tabs.length], true);
    });
  });

  // Videos play only while on screen (the featured video has its own rules below)
  const videos = document.querySelectorAll('video[data-autoplay]:not([data-sound])');
  if (!reduceMotion && 'IntersectionObserver' in window) {
    const io = new IntersectionObserver((entries) => {
      entries.forEach(({ target, isIntersecting }) => {
        if (isIntersecting) {
          if (target.preload === 'none') target.preload = 'auto';
          target.play().catch(() => {});
        } else {
          target.pause();
        }
      });
    }, { rootMargin: '150px 0px' });
    videos.forEach((v) => io.observe(v));
  }

  // Featured video (data-sound): plays only while nearly all of it is on screen, and always starts with sound.
  // Browsers block sound until the visitor has clicked or tapped the page. Visitors who already have get sound
  // the moment it's in view; for everyone else it waits on its first frame with a "Play with sound" button, and
  // their first click or tap while it's in view starts it from the beginning with sound. It never plays silently
  // unless the visitor presses Mute (shown once it's playing), which keeps it silent until they press Sound on.
  document.querySelectorAll('video[data-sound]').forEach((video) => {
    const tile = video.parentElement;
    const muteBtn = tile.querySelector('.sound-btn');
    const startBtn = tile.querySelector('.play-sound');
    let inView = false;
    let userMuted = false;
    let waiting = false;
    const setWaiting = (on) => {
      waiting = on;
      if (startBtn) startBtn.hidden = !on;
      if (muteBtn) muteBtn.hidden = on;
    };
    const setLabel = () => { if (muteBtn) muteBtn.textContent = video.muted ? 'Sound on' : 'Mute'; };
    const startWithSound = () => {
      userMuted = false;
      video.muted = false;
      video.currentTime = 0;
      video.play().then(() => setWaiting(false)).catch(() => setWaiting(true));
    };
    const playInView = () => {
      if (video.preload === 'none') video.preload = 'auto';
      if (userMuted) {
        video.play().catch(() => {});
        return;
      }
      video.muted = false;
      video.play().then(() => setWaiting(false)).catch(() => {
        video.pause(); // the browser held the sound back: wait for their first tap instead of playing silently
        setWaiting(true);
      });
    };
    if ('IntersectionObserver' in window) {
      const steps = Array.from({ length: 21 }, (_, i) => i / 20);
      new IntersectionObserver(([entry]) => {
        // "In view" means at least 90% of the video is showing (or of the screen, if the screen is shorter than it)
        const needed = Math.min(entry.boundingClientRect.height, window.innerHeight) * 0.9;
        const nowInView = entry.isIntersecting && entry.intersectionRect.height >= needed;
        if (nowInView && !inView) {
          if (reduceMotion) { if (video.paused) setWaiting(true); } else playInView();
        }
        if (!nowInView) video.pause();
        inView = nowInView;
      }, { threshold: steps }).observe(video);
    }
    const onTap = (e) => {
      if (reduceMotion || !inView || !waiting) return;
      if (tile.contains(e.target) && e.target.closest('button')) return; // the buttons handle their own clicks
      startWithSound();
    };
    document.addEventListener('pointerup', onTap, true);
    document.addEventListener('keydown', onTap, true);
    if (startBtn) startBtn.addEventListener('click', startWithSound);
    if (muteBtn) {
      muteBtn.addEventListener('click', () => {
        if (video.muted) {
          startWithSound();
        } else {
          userMuted = true;
          video.muted = true;
        }
      });
    }
    video.addEventListener('volumechange', setLabel);
    setLabel();
  });

  // Before / after slider
  document.querySelectorAll('.ba').forEach((ba) => {
    const range = ba.querySelector('.ba-range');
    const update = () => ba.style.setProperty('--pos', range.value + '%');
    range.addEventListener('input', update);
    update();
  });

  // Start page: one form per path, one shown at a time. Buy on Photos or Videos opens that order form,
  // the Ads card opens the ads form, and "Start consulting" opens the general one.
  const brief = document.getElementById('brief');
  const panels = brief ? Array.from(brief.querySelectorAll('[data-form]')) : [];
  const showForm = (key, scroll) => {
    if (!brief) return;
    brief.hidden = false;
    panels.forEach((p) => { p.hidden = p.dataset.form !== key; });
    const panel = panels.find((p) => p.dataset.form === key);
    if (scroll && panel) panel.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' });
  };
  if (brief) {
    if (window.location.hash === '#brief') showForm('general', false);
    else brief.hidden = true;
  }
  document.querySelectorAll('[data-open-form]').forEach((el) => el.addEventListener('click', (e) => {
    if (!brief) return;
    e.preventDefault();
    showForm(el.dataset.openForm, true);
  }));
  // After paying, Stripe sends buyers back to start.html?paid=photos (or videos): show the confirmation

  // Checkbox groups that need at least one box ticked (the form can't be sent until one is)
  document.querySelectorAll('[data-required-group]').forEach((group) => {
    const boxes = Array.from(group.querySelectorAll('input[type="checkbox"]'));
    const sync = () => boxes[0].setCustomValidity(boxes.some((b) => b.checked) ? '' : group.dataset.requiredGroup);
    boxes.forEach((b) => b.addEventListener('change', sync));
    sync();
  });

  // Follow-up questions: a .branch group shows only for the answer it belongs to (on the book-a-call form,
  // ad spend shows only while "Ads" is ticked). Hidden groups are disabled, so they aren't required or sent.
  document.querySelectorAll('.brief-form').forEach((form) => {
    const branches = Array.from(form.querySelectorAll('.branch[data-branch]'));
    form.querySelectorAll('[data-branch-switch] input[type="radio"]').forEach((radio) => radio.addEventListener('change', () => {
      branches.forEach((b) => { const on = b.dataset.branch === radio.value; b.hidden = !on; b.disabled = !on; });
    }));
    // Checkbox version: a .branch[data-when] group shows while that box is ticked (ad spend shows while "Ads" is ticked)
    const boxes = Array.from(form.querySelectorAll('[data-branch-checks] input[type="checkbox"]'));
    const whens = Array.from(form.querySelectorAll('.branch[data-when]'));
    const syncWhens = () => whens.forEach((b) => { const on = boxes.some((x) => x.checked && x.value === b.dataset.when); b.hidden = !on; b.disabled = !on; });
    boxes.forEach((x) => x.addEventListener('change', syncWhens));
    syncWhens();
  });

  // Photo uploads: show what was picked, and allow up to 5
  document.querySelectorAll('.upload input[type="file"]').forEach((input) => {
    const wrap = input.closest('.upload'), text = wrap.querySelector('.upload-text'), note = wrap.querySelector('.upload-note');
    const max = Number(input.dataset.maxFiles || 5), first = text.textContent, firstNote = note.textContent;
    input.addEventListener('change', () => {
      const files = Array.from(input.files);
      input.setCustomValidity(files.length > max ? 'Pick up to ' + max + ' photos.' : '');
      wrap.classList.toggle('has-files', files.length > 0);
      text.textContent = files.length ? files.length + (files.length === 1 ? ' photo' : ' photos') + ' picked' : first;
      note.textContent = files.length ? files.map((f) => f.name).join(', ') : firstNote;
    });
  });

  // Start page: package cards (quantity, total, savings). The order form shows the same quantity and total.
  const money = (n) => '$' + n.toLocaleString('en-US');
  const orders = {};
  document.querySelectorAll('.pkg[data-key]').forEach((card) => {
    const key = card.dataset.key, name = card.dataset.name;
    const unit = Number(card.dataset.unit), bulk = Number(card.dataset.bulkUnit), from = Number(card.dataset.bulkFrom), max = Number(card.dataset.max || 20);
    const totalFor = (q) => (q >= from ? Math.round(q * bulk) : q * unit);
    const buy = card.querySelector('[data-buy]'), price = buy.querySelector('.buy-price');
    const out = card.querySelector('.qty-val'), less = card.querySelector('[data-step="-1"]'), more = card.querySelector('[data-step="1"]');
    const now = card.querySelector('.total-now'), was = card.querySelector('.total-was'), line = card.querySelector('.save-line');
    const orderForm = Array.from(document.querySelectorAll('.brief-form[data-key]')).find((f) => f.dataset.key === key);
    let qty = 1;
    const sync = () => {
      const total = totalFor(qty), full = qty * unit, save = full - total;
      orders[key] = { qty, card };
      out.textContent = String(qty);
      now.textContent = money(total);
      was.textContent = money(full);
      was.hidden = save <= 0;
      price.textContent = money(total);
      if (save > 0) {
        line.textContent = 'You save ' + money(save);
        line.classList.add('is-saving');
      } else {
        line.textContent = 'Add ' + (from - qty) + ' more and save ' + money(from * unit - totalFor(from));
        line.classList.remove('is-saving');
      }
      less.disabled = qty <= 1;
      more.disabled = qty >= max;
      if (orderForm) {
        orderForm.querySelector('input[name="package"]').value = name + ' x ' + qty + ' = ' + money(total) + (save > 0 ? ' (saves ' + money(save) + ')' : '');
      }
      document.querySelectorAll('[data-summary="' + key + '"]').forEach((el) => { el.textContent = name + ' x ' + qty + ' · ' + money(total); });
      document.querySelectorAll('[data-total="' + key + '"]').forEach((el) => { el.textContent = money(total); });
    };
    [less, more].forEach((btn) => btn.addEventListener('click', () => {
      qty = Math.min(max, Math.max(1, qty + Number(btn.dataset.step)));
      sync();
    }));
    sync();
    // Buy opens this card's order form; sending that form goes on to checkout
    buy.addEventListener('click', (e) => {
      e.preventDefault();
      showForm(key, true);
    });
  });
  // "Change quantity" in an order form scrolls back up to its card
  document.querySelectorAll('[data-change]').forEach((btn) => btn.addEventListener('click', () => {
    const card = Array.from(document.querySelectorAll('.pkg[data-key]')).find((c) => c.dataset.key === btn.dataset.change);
    if (card) card.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'center' });
  }));

  // Stripe: after the photo or video order form is sent, Stripe's payment form opens in its place.
  // Once paid, the buyer goes to the order confirmation page (thanks.html).
  // The total is worked out again on the server (netlify/functions/create-checkout.mjs), so it can't be changed here.
  let stripeReady = null;
  const getStripe = () => {
    if (!STRIPE_PUBLISHABLE_KEY) return Promise.reject(new Error('no-key'));
    if (!stripeReady) {
      stripeReady = new Promise((resolve, reject) => {
        const ready = () => (window.Stripe ? resolve(window.Stripe(STRIPE_PUBLISHABLE_KEY)) : reject(new Error('no-stripe')));
        if (window.Stripe) { ready(); return; }
        const script = document.createElement('script');
        script.src = 'https://js.stripe.com/endive/stripe.js';
        script.onload = ready;
        script.onerror = () => reject(new Error('no-stripe'));
        document.head.appendChild(script);
      }).catch((err) => { stripeReady = null; throw err; });
    }
    return stripeReady;
  };
  if (STRIPE_PUBLISHABLE_KEY && document.querySelector('.pkg[data-key]')) getStripe().catch(() => {});

  const payments = {};
  const lockCard = (key, locked) => {
    const o = orders[key];
    if (!o) return;
    o.card.querySelectorAll('.step-btn, [data-buy]').forEach((el) => {
      if (locked) { el.dataset.wasDisabled = el.disabled ? '1' : ''; el.disabled = true; el.setAttribute('aria-disabled', 'true'); }
      else { el.disabled = el.dataset.wasDisabled === '1'; el.removeAttribute('aria-disabled'); }
    });
    o.card.classList.toggle('is-locked', locked);
  };
  const closePayment = (key) => {
    if (payments[key]) { try { payments[key].destroy(); } catch (e) { /* already gone */ } delete payments[key]; }
    lockCard(key, false);
  };
  const startPayment = async (form) => {
    const key = form.dataset.key, panel = form.closest('.form-panel'), o = orders[key];
    const pay = panel.querySelector('.pay-step');
    const fd = new FormData(form);
    const stripe = await getStripe();
    const res = await fetch('/.netlify/functions/create-checkout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        key, qty: o.qty,
        email: fd.get('email'), name: fd.get('name'), phone: fd.get('phone'),
        business: fd.get('business'), kind: fd.get('kind'), item: fd.get('item'),
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.clientSecret) throw new Error('checkout-unavailable');
    const create = (stripe.createEmbeddedCheckoutPage || stripe.initEmbeddedCheckout).bind(stripe);
    const checkout = await create({
      fetchClientSecret: async () => data.clientSecret,
      onComplete: () => {
        closePayment(key);
        window.location.href = 'thanks.html?order=' + key + (data.sessionId ? '&session_id=' + encodeURIComponent(data.sessionId) : '');
      },
    });
    closePayment(key);
    payments[key] = checkout;
    lockCard(key, true);
    form.hidden = true;
    pay.hidden = false;
    checkout.mount(pay.querySelector('.pay-box'));
    pay.scrollIntoView({ block: 'start', behavior: reduceMotion ? 'auto' : 'smooth' });
  };
  // "Change order" goes back to the form (answers kept) and frees the quantity counter
  document.querySelectorAll('[data-edit-order]').forEach((btn) => btn.addEventListener('click', () => {
    const panel = btn.closest('.form-panel'), form = panel.querySelector('.brief-form');
    closePayment(form.dataset.key);
    panel.querySelector('.pay-step').hidden = true;
    form.hidden = false;
    form.querySelector('button[type="submit"]').disabled = false;
    form.scrollIntoView({ block: 'start', behavior: reduceMotion ? 'auto' : 'smooth' });
  }));

  // Order confirmation page (thanks.html): photos or videos wording, and the order once Stripe confirms it was paid
  const doneText = document.querySelector('[data-done-text]');
  if (doneText) {
    const q = new URLSearchParams(window.location.search);
    const what = q.get('order') === 'photos' ? 'photos' : q.get('order') === 'videos' ? 'videos' : '';
    if (what) doneText.textContent = 'Expect an email or call from us to verify your ' + what + ". Once they're verified, we'll have them done for you within 72 hours.";
    const sid = q.get('session_id');
    if (sid) {
      fetch('/.netlify/functions/checkout-status?session_id=' + encodeURIComponent(sid))
        .then((r) => (r.ok ? r.json() : null))
        .then((s) => {
          if (!s) return;
          if (s.status === 'complete' && s.order) {
            document.querySelector('[data-done-summary]').textContent = s.order + (s.total ? ' · ' + s.total : '');
            document.querySelector('[data-done-order]').hidden = false;
            if (s.payment_status === 'paid') {
              // Count each purchase once, even if the page is reloaded
              const seenKey = 'vyra-purchase-' + sid;
              let seen = false;
              try { seen = !!localStorage.getItem(seenKey); localStorage.setItem(seenKey, '1'); } catch (e) { /* storage blocked */ }
              const value = Number(s.amount) || Number(String(s.total || '').replace(/[^0-9.]/g, '')) || 0;
              if (!seen) metaTrack('Purchase', { value, currency: String(s.currency || 'usd').toUpperCase(), content_name: s.order, content_category: what || 'content', content_type: 'product' }, sid);
            }
          } else if (s.status === 'open') {
            document.querySelector('[data-done-eyebrow]').textContent = 'Not paid yet';
            document.querySelector('[data-done-title]').textContent = "Payment didn't go through.";
            doneText.textContent = 'Nothing was charged. Your details came through, so you can go back and try paying again.';
          }
        })
        .catch(() => {});
    }
  }

  // Start page: "More information" panels with what we make and examples
  const infoBtns = Array.from(document.querySelectorAll('.pkg-info-btn'));
  const closeInfo = () => infoBtns.forEach((b) => {
    b.setAttribute('aria-expanded', 'false');
    document.getElementById(b.getAttribute('aria-controls')).hidden = true;
  });
  infoBtns.forEach((b) => b.addEventListener('click', () => {
    const panel = document.getElementById(b.getAttribute('aria-controls'));
    const wasOpen = b.getAttribute('aria-expanded') === 'true';
    closeInfo();
    if (wasOpen) return;
    b.setAttribute('aria-expanded', 'true');
    panel.hidden = false;
    panel.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' });
  }));
  document.querySelectorAll('.info-close').forEach((x) => x.addEventListener('click', () => {
    const panel = x.closest('.pkg-info');
    closeInfo();
    const opener = document.querySelector('[aria-controls="' + panel.id + '"]');
    if (opener) opener.focus();
  }));

  // Uploaded photos are scaled down (longest side 1600px) before sending, so a few phone photos
  // stay well under the 8 MB a form can send on Netlify. Files that can't be read are sent as they are.
  const shrink = (file) => new Promise((resolve) => {
    if (!/^image\//.test(file.type)) { resolve(file); return; }
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => {
      const scale = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.naturalWidth * scale);
      canvas.height = Math.round(img.naturalHeight * scale);
      canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      const png = file.type === 'image/png';
      canvas.toBlob((blob) => {
        if (!blob || blob.size >= file.size) { resolve(file); return; }
        resolve(new File([blob], file.name.replace(/\.[^.]+$/, '') + (png ? '.png' : '.jpg'), { type: blob.type }));
      }, png ? 'image/png' : 'image/jpeg', 0.85);
    };
    img.onerror = () => { URL.revokeObjectURL(url); resolve(file); };
    img.src = url;
  });
  const withSmallerPhotos = async (form) => {
    const data = new FormData();
    new FormData(form).forEach((value, key) => { if (!(value instanceof File)) data.append(key, value); });
    let size = 0;
    for (const input of form.querySelectorAll('input[type="file"]:not(:disabled)')) {
      for (const file of input.files) { const small = await shrink(file); size += small.size; data.append(input.name, small); }
    }
    if (size > 7.5 * 1024 * 1024) throw new Error('too-big');
    return data;
  };

  // Forms on the Start a project page (photo order, video order, ads, general project).
  // After a photo or video order is sent, Stripe's payment form opens; after the ads form, booking.
  // With a Formspree URL in action="", a form posts there. With no action, it posts the
  // Netlify way, which works when the site is hosted on Netlify.
  document.querySelectorAll('form.js-form').forEach((form) => {
    const status = form.querySelector('.form-status');
    const thanks = form.parentElement.querySelector('.thanks');
    const button = form.querySelector('button[type="submit"]');
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      status.textContent = '';
      button.disabled = true;
      const endpoint = (form.getAttribute('action') || '').trim();
      const hasFiles = !!form.querySelector('input[type="file"]:not(:disabled)');
      try {
        const data = hasFiles ? await withSmallerPhotos(form) : new FormData(form);
        const res = endpoint
          ? await fetch(endpoint, { method: 'POST', body: data, headers: { Accept: 'application/json' } })
          : hasFiles
            ? await fetch('/', { method: 'POST', body: data })
            : await fetch('/', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(data).toString() });
        if (!res.ok) throw new Error('Request failed: ' + res.status);
        if (form.dataset.after !== 'checkout') metaTrack('Lead', { content_name: form.getAttribute('name') === 'ads-intake' ? 'Ads' : 'Project' });
        if (form.dataset.after === 'checkout' && STRIPE_PUBLISHABLE_KEY) {
          try { await startPayment(form); return; } catch (payErr) { /* payments not set up yet: show the thank-you */ }
        }
        if (form.dataset.after === 'booking' && BOOKING_URL) { setTimeout(() => { window.location.href = BOOKING_URL; }, 300); return; }
        form.hidden = true;
        form.parentElement.querySelectorAll('.form-hide').forEach((el) => { el.hidden = true; });
        thanks.hidden = false;
        thanks.focus();
        if (thanks.scrollIntoView) thanks.scrollIntoView({ block: 'center', behavior: reduceMotion ? 'auto' : 'smooth' });
      } catch (err) {
        status.textContent = err.message === 'too-big'
          ? 'Those photos are too big to send together. Try fewer photos.'
          : "That didn't send. Try again, or DM us on Instagram.";
        button.disabled = false;
      }
    });
  });

  // Footer year
  document.querySelectorAll('[data-year]').forEach((el) => { el.textContent = String(new Date().getFullYear()); });
})();
