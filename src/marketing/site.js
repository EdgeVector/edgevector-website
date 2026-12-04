let menuBinding = { close() {}, destroy() {} };

export function initSiteMenu() {
  menuBinding.destroy();
  const toggle = document.querySelector('.menu-toggle');
  const menu = document.querySelector('.mobile-menu');
  const main = document.querySelector('main');
  const footer = document.querySelector('.site-footer');
  const stage = document.querySelector('[data-metal-stage], [data-liquid-backdrop]');
  const cleanups = [];
  const inertTargets = [main, footer, stage].filter(Boolean);
  let returnFocus = null;
  let priorInert = null;
  let isOpen = false;
  const listen = (target, name, callback, options) => {
    if (!target) return;
    target.addEventListener(name, callback, options);
    cleanups.push(() => target.removeEventListener(name, callback, options));
  };
  const focusVisible = element => {
    if (!element?.isConnected || !element.getClientRects().length) return false;
    element.focus();
    return document.activeElement === element;
  };
  function setMenu(open, { restoreFocus = true } = {}) {
    if (!toggle || !menu) return;
    if (open === isOpen) return;
    isOpen = open;
    toggle.setAttribute('aria-expanded', String(open));
    const symbol = toggle.querySelector('span');
    if (symbol) symbol.textContent = open ? '−' : '+';
    menu.hidden = !open;
    document.body.classList.toggle('menu-open', open);
    if (open) {
      returnFocus = document.activeElement;
      priorInert = inertTargets.map(element => [element, element.inert]);
      inertTargets.forEach(element => { element.inert = true; });
      menu.querySelector('a,button:not([disabled])')?.focus();
    } else {
      priorInert?.forEach(([element, value]) => { element.inert = value; });
      priorInert = null;
      if (restoreFocus && !focusVisible(returnFocus) && !focusVisible(toggle)) {
        focusVisible(document.querySelector('.desktop-nav a[aria-current="page"], .site-brand'));
      }
      returnFocus = null;
    }
  }

  // New page fragments always enter with the menu closed. Only menu-owned
  // inert state is restored, so navigation can manage its own interaction lock.
  if (toggle && menu) {
    toggle.setAttribute('aria-expanded', 'false');
    const symbol = toggle.querySelector('span');
    if (symbol) symbol.textContent = '+';
    menu.hidden = true;
    document.body.classList.remove('menu-open');
  }
  listen(toggle, 'click', () => setMenu(!isOpen));
  listen(menu, 'click', event => { if (event.target.closest('a')) setMenu(false); });
  listen(window, 'keydown', e => {
    if (!isOpen || !menu || menu.hidden) return;
    if (e.key === 'Escape') { e.preventDefault(); setMenu(false); }
    if (e.key === 'Tab') {
      const items = [toggle, ...menu.querySelectorAll('a[href],button:not([disabled])')]
        .filter(element => element && element.getClientRects().length);
      if (!items.length) return;
      const first = items[0], last = items.at(-1);
      if (!items.includes(document.activeElement)) { e.preventDefault(); (e.shiftKey ? last : first).focus(); }
      else if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  });
  listen(matchMedia('(min-width:761px)'), 'change', event => { if (event.matches) setMenu(false); });
  menuBinding = {
    close: options => setMenu(false, options),
    destroy() {
      setMenu(false, { restoreFocus: false });
      cleanups.forEach(cleanup => cleanup());
    },
  };
  return menuBinding;
}

export function closeSiteMenu(options) {
  menuBinding.close(options);
}

initSiteMenu();
addEventListener('evf-close-menu', () => closeSiteMenu({ restoreFocus: false }));
addEventListener('evf-page-change', initSiteMenu);
