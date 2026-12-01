// jerry-widget.js v3 — structured intake protocol (state/action out of reply text)
(async function () {
  var widgetScriptUrl = document.currentScript && document.currentScript.src;
  if (window.__jerryWidgetLoaded) return;
  window.__jerryWidgetLoaded = true;
  window.openJerryChat = function () {};

  var isShopify = typeof window.Shopify !== 'undefined';

  if (isShopify) {
    function forceShopifyHeaderMatch() {
      var section =
        document.getElementById(
          'shopify-section-sections--20057122865371__header',
        ) || document.querySelector('[id^="shopify-section-"]');
      if (!section) return false;
      var page = section.querySelector('.np-page');
      if (!page) return false;
      section.style.setProperty('background', '#ddd9d2', 'important');
      section.style.setProperty('padding', '20px 0', 'important');
      page.style.setProperty('display', 'block', 'important');
      page.style.setProperty(
        'width',
        'min(1200px, calc(100% - 40px))',
        'important',
      );
      page.style.setProperty('max-width', '1200px', 'important');
      page.style.setProperty('margin', '20px auto', 'important');
      page.style.setProperty('background', '#f7f4ef', 'important');
      page.style.setProperty('border', '1px solid #1a1a1a', 'important');
      page.style.setProperty(
        'box-shadow',
        '0 2px 12px rgba(0,0,0,0.15)',
        'important',
      );
      page.style.setProperty(
        'font-family',
        "Georgia, 'Times New Roman', serif",
        'important',
      );
      page.style.setProperty('padding', '0', 'important');
      return true;
    }
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', forceShopifyHeaderMatch, {
        once: true,
      });
    } else {
      forceShopifyHeaderMatch();
    }
    var tries = 0;
    var timer = setInterval(function () {
      tries += 1;
      if (forceShopifyHeaderMatch() || tries > 20) clearInterval(timer);
    }, 300);
  }

  var STORAGE_KEY = 'jerry-chat-history';
  var SESSION_ID =
    'jerry-session-' +
    Date.now() +
    '-' +
    Math.random().toString(36).slice(2, 8);
  var LISTING_UI_ENABLED = /^\/aircraft-for-sale(?:\/|$)/.test(
    window.location.pathname || '',
  );
  // Cloudflare Worker routes are bound on the apex host, not www.
  // Keep the website on www, but send chat traffic to the apex /api/chat route.
  var apiUrl = 'https://rogerwilcoaviation.com/api/chat';

  var defaultHistory = [
    {
      role: 'assistant',
      content:
        'Captain Jerry here. Avionics question, service inquiry, or just looking around — what can I do for you? — Capt. Jerry, RWAS',
    },
  ];

  function loadHistory() {
    try {
      var raw = sessionStorage.getItem(STORAGE_KEY);
      if (!raw) return defaultHistory.slice();
      var parsed = JSON.parse(raw);
      if (!Array.isArray(parsed) || !parsed.length)
        return defaultHistory.slice();
      return parsed.filter(function (m) {
        return (
          m &&
          (m.role === 'user' || m.role === 'assistant') &&
          typeof m.content === 'string'
        );
      });
    } catch (e) {
      return defaultHistory.slice();
    }
  }

  function saveHistory() {
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(history));
    } catch (e) {}
  }

  var history = defaultHistory.slice();
  var open = false;
  var loading = false;
  // Listing-intake state mirror (v3 structured protocol).
  // null = no intake in progress; object = current step snapshot;
  // sent verbatim as body.state on every /api/chat POST so the
  // worker never has to scan message history for marker tokens.
  var intakeState = null;

  var css =
    '' +
    '.jerry-widget-bubble{position:fixed;right:16px;bottom:16px;z-index:999999;width:56px;height:56px;border-radius:50%;border:2px solid #d1b074;background:#1a1a1a;box-shadow:0 4px 16px rgba(0,0,0,.35);padding:0;cursor:pointer;overflow:hidden;display:flex;align-items:center;justify-content:center}' +
    '.jerry-widget-bubble span{color:#d1b074;font-family:Arial,sans-serif;font-size:22px;font-weight:700;line-height:1}' +
    '.jerry-widget-backdrop{position:fixed;inset:0;z-index:999997;background:rgba(0,0,0,.32);display:none}' +
    '.jerry-widget-panel{position:fixed;right:0;bottom:0;z-index:999998;width:100%;max-width:400px;height:70vh;max-height:520px;background:#f7f4ef;border:2px solid #1a1a1a;box-shadow:0 14px 38px rgba(0,0,0,.28);display:none;flex-direction:column;overflow:hidden}' +
    '.jerry-widget-header{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 12px;background:#1a1a1a;color:#f7f4ef;border-bottom:1px solid #3a3a3a}' +
    '.jerry-widget-title-wrap{display:flex;flex-direction:column;min-width:0}' +
    '.jerry-widget-title{font-family:Arial,Helvetica,sans-serif;font-size:11px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:#d1b074}' +
    '.jerry-widget-sub{font-family:Arial,Helvetica,sans-serif;font-size:11px;font-weight:700;color:#f7f4ef}' +
    '.jerry-widget-close{border:1px solid rgba(247,244,239,.35);background:transparent;color:#f7f4ef;width:32px;height:32px;font-size:18px;font-weight:700;cursor:pointer;line-height:1}' +
    '.jerry-widget-status{display:flex;align-items:center;justify-content:center;gap:6px;padding:6px 10px;border-bottom:1px dotted #bbb;background:#ede9e2}' +
    '.jerry-widget-dot{width:7px;height:7px;border-radius:50%;background:#2a7e2a}' +
    '.jerry-widget-status span{font-family:Arial,Helvetica,sans-serif;font-size:10px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:#555}' +
    '.jerry-widget-chat{flex:1;overflow-y:auto;padding:12px;background:#f1eee8}' +
    '.jerry-widget-row{margin-bottom:10px}' +
    '.jerry-widget-row.user{text-align:right}' +
    '.jerry-widget-row.assistant{text-align:left}' +
    '.jerry-widget-msg{display:inline-block;max-width:92%;padding:10px 12px;font-family:Arial,Helvetica,sans-serif;font-size:13px;font-weight:700;line-height:1.35;text-align:left;box-shadow:0 1px 3px rgba(0,0,0,.08);white-space:pre-wrap}' +
    '.jerry-widget-row.user .jerry-widget-msg{background:#1a1a1a;border:1px solid #1a1a1a;color:#f7f4ef}' +
    '.jerry-widget-row.assistant .jerry-widget-msg{background:#fffdf9;border:1px solid #1a1a1a;color:#1a1a1a}' +
    '.jerry-message-link{display:inline-block;box-sizing:border-box;min-height:44px;max-width:100%;padding:8px 2px;overflow-wrap:anywhere;word-break:break-word;vertical-align:middle;line-height:1.4;color:inherit;text-decoration:underline;text-underline-offset:2px}.jerry-message-link:focus-visible{outline:2px solid currentColor;outline-offset:2px}' +
    '.jerry-widget-error{margin:0 12px 10px;padding:10px 12px;border:1px solid #a33;background:#f7eaea;font-family:Arial,Helvetica,sans-serif;font-size:13px;font-weight:700;color:#7a1f1f;display:none}' +
    '.jerry-widget-input{display:flex;gap:8px;padding:10px 12px 12px;border-top:1px solid #c8c1b8;background:#ede9e2}' +
    '.jerry-widget-input input{flex:1;min-width:0;border:1px solid #1a1a1a;background:#fffdf9;padding:10px 12px;font-family:Arial,Helvetica,sans-serif;font-size:13px;font-weight:700;color:#1a1a1a;outline:none}' +
    '.jerry-widget-input button{background:#1a1a1a;color:#f7f4ef;border:none;padding:10px 14px;font-family:Arial,Helvetica,sans-serif;font-size:13px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;cursor:pointer;flex-shrink:0}' +
    '.jerry-widget-input button:disabled,.jerry-widget-input input:disabled{opacity:.5;cursor:default}' +
    '.jerry-thinking-msg{opacity:.6;font-style:italic;font-size:11px}' +
    '.jerry-thinking-dots span{animation:jerryDots 1.4s infinite;font-size:16px;font-weight:700;letter-spacing:2px}' +
    '.jerry-thinking-dots span:nth-child(2){animation-delay:.2s}' +
    '.jerry-thinking-dots span:nth-child(3){animation-delay:.4s}' +
    '@keyframes jerryDots{0%,80%,100%{opacity:.2}40%{opacity:1}}' +
    '.jerry-widget-attach{background:none;border:none;font-size:18px;cursor:pointer;padding:4px 6px;opacity:.5;flex-shrink:0;line-height:1}' +
    '.jerry-widget-attach:hover{opacity:1}' +
    '@media (max-width:480px){.jerry-widget-panel{right:0;left:0;bottom:0;width:100%;max-width:100%;height:75vh}.jerry-widget-bubble{right:12px;bottom:12px;width:52px;height:52px}}';

  var style = document.createElement('style');
  style.setAttribute('data-jerry-widget', 'true');
  style.textContent = css;
  document.head.appendChild(style);

  var bubble = document.createElement('button');
  bubble.className = 'jerry-widget-bubble';
  bubble.setAttribute('type', 'button');
  bubble.setAttribute('aria-label', 'Chat with Captain Jerry');
  bubble.innerHTML = '<span>J</span>';

  var backdrop = document.createElement('div');
  backdrop.className = 'jerry-widget-backdrop';

  var panel = document.createElement('div');
  panel.className = 'jerry-widget-panel';
  panel.innerHTML =
    '' +
    '<div class="jerry-widget-header">' +
    '<div class="jerry-widget-title-wrap">' +
    '<div class="jerry-widget-title">CAPTAIN JERRY</div>' +
    '<div class="jerry-widget-sub">Avionics &amp; Service</div>' +
    '</div>' +
    '<button type="button" class="jerry-widget-close" aria-label="Close">&times;</button>' +
    '</div>' +
    '<div class="jerry-widget-status"><span class="jerry-widget-dot"></span><span>ONLINE — AVIONICS &amp; SERVICE</span></div>' +
    '<button type="button" class="jerry-service-open" style="min-height:44px;flex-shrink:0">Request service — review and submit</button>' +
    '<div class="jerry-widget-chat"></div>' +
    '<div class="jerry-widget-error" role="alert"></div>' +
    '<p class="jerry-widget-privacy" style="margin:0;padding:6px 12px;font:11px/1.4 Arial,sans-serif;color:#333;background:#f7f4ef">' +
    (LISTING_UI_ENABLED
      ? 'Aviation Exchange conversations are retained for up to 90 days (or the latest 100,000 activity events) and available to authorized administrators for troubleshooting. Avoid passwords and verification codes.'
      : 'Messages are processed by our AI chat service and stored in this tab. Avoid sensitive details.') +
    ' <a href="/privacy" target="_blank" rel="noopener noreferrer" style="color:#17466b;text-decoration:underline">Privacy and retention</a>. Chat alone does not submit a service request.</p>' +
    '<div class="jerry-widget-input">' +
    '<button type="button" class="jerry-widget-attach" title="Attach photos or documents">📎</button>' +
    '<input type="file" class="jerry-file-input" multiple accept=".jpg,.jpeg,.png,.gif,.webp,.pdf,.doc,.docx,.xls,.xlsx" style="display:none" />' +
    '<input type="text" class="jerry-widget-text-input" placeholder="Ask Jerry anything…" />' +
    '<button type="button" class="jerry-widget-send">Send</button>' +
    '</div>';

  document.body.appendChild(backdrop);
  document.body.appendChild(panel);
  document.body.appendChild(bubble);

  function unavailableChat() {
    panel.querySelector('.jerry-widget-status').textContent =
      'CHAT TEMPORARILY UNAVAILABLE';
    panel.querySelector('.jerry-widget-chat').textContent =
      'Jerry chat is temporarily unavailable. Please try again later.';
    panel.querySelector('.jerry-widget-input').hidden = true;
    panel.querySelector('.jerry-widget-input').style.display = 'none';
    panel.querySelector('.jerry-service-open').hidden = true;
    panel.querySelector('.jerry-widget-privacy').textContent =
      'No chat messages are sent while this service is unavailable.';
    if (LISTING_UI_ENABLED) {
      var manual = document.createElement('button');
      manual.type = 'button';
      manual.textContent = 'Continue listing manually';
      manual.addEventListener('click', function () {
        unavailableOpen(false);
        document.dispatchEvent(new CustomEvent('rwas:open-manual-form'));
      });
      panel.querySelector('.jerry-widget-chat').appendChild(manual);
    }
    function unavailableOpen(open) {
      panel.style.display = open ? 'flex' : 'none';
      backdrop.style.display = open ? 'block' : 'none';
      bubble.setAttribute('aria-expanded', String(open));
    }
    bubble.onclick = function () {
      unavailableOpen(true);
    };
    backdrop.onclick = function () {
      unavailableOpen(false);
    };
    panel.querySelector('.jerry-widget-close').onclick = function () {
      unavailableOpen(false);
    };
    window.openJerryChat = window.jerryChat = function () {
      unavailableOpen(true);
    };
    document.addEventListener('click', function (event) {
      var link = event.target.closest && event.target.closest('a');
      if (
        link &&
        (link.getAttribute('href') === '#ask-jerry' ||
          link.textContent.trim() === 'Ask Jerry')
      ) {
        event.preventDefault();
        unavailableOpen(true);
      }
    });
  }

  // Account conversations stay isolated. If that unfinished feature is off,
  // restore the established PUBLIC FAQ endpoint, never the operational relay.
  // No old transcript, seller identity or actions enter that public channel.
  // The separate Shopify widget retains its existing integration.
  if (!isShopify) {
    try {
      var gateResponse = await fetch('/api/jerry/context', {
        credentials: 'same-origin',
        cache: 'no-store',
      });
      if (gateResponse.status !== 404) {
        var gate = await gateResponse.json();
        if (gate.enabled !== false) {
          var accountChat = await import(
            '/jerry-account-chat.mjs?v=20261130-expert-v1'
          );
          if (
            await accountChat.mountJerryAccountChat({
              panel: panel,
              bubble: bubble,
              backdrop: backdrop,
              renderMessage: renderMessage,
              initialContext: gateResponse.ok
                ? gate
                : {
                    error:
                      gate.error || 'Jerry account service is unavailable.',
                  },
            })
          )
            return;
        }
      }
    } catch (accountError) {}
    try {
      var publicChat = await import(
        '/jerry-public-chat.mjs?v=20261101-account-public'
      );
      if (
        publicChat.mountJerryPublicChat({
          panel: panel,
          bubble: bubble,
          backdrop: backdrop,
          renderMessage: renderMessage,
        })
      )
        return;
    } catch (publicError) {}
    unavailableChat();
    return;
  }

  history = loadHistory();

  var chat = panel.querySelector('.jerry-widget-chat');
  var errorBox = panel.querySelector('.jerry-widget-error');
  var input = panel.querySelector('.jerry-widget-text-input');
  var send = panel.querySelector('.jerry-widget-send');
  var closeBtn = panel.querySelector('.jerry-widget-close');

  // Explicit, isolated service form; chat text/actions never invoke submission.
  var serviceButton = panel.querySelector('.jerry-service-open');
  var serviceUi = null;
  var serviceLoad = null;
  serviceButton.addEventListener('click', function () {
    if (serviceUi) {
      serviceUi.open();
      return;
    }
    if (serviceLoad) return;
    serviceButton.disabled = true;
    serviceLoad = document.createElement('script');
    serviceLoad.src = new URL(
      'intake-service.js',
      widgetScriptUrl || window.location.origin + '/jerry-widget.js',
    ).href;
    serviceLoad.onload = function () {
      serviceButton.disabled = false;
      if (typeof window.createRwasServiceIntake === 'function') {
        serviceUi = window.createRwasServiceIntake(panel, serviceButton);
        serviceUi.open();
      } else {
        serviceLoad = null;
        serviceButton.textContent = 'Service form unavailable — try again';
      }
    };
    serviceLoad.onerror = function () {
      serviceLoad.remove();
      serviceLoad = null;
      serviceButton.disabled = false;
      serviceButton.textContent = 'Service form unavailable — try again';
    };
    document.head.appendChild(serviceLoad);
  });

  // Shared safe renderer: keep identical in widget and static newspaper chat.
  function renderMessage(target, text) {
    text = String(text || '')
      .replace(/INTAKE_COMPLETE:\{[\s\S]*?\}\s*$/m, '')
      .replace(/LISTING_DRAFT:\{[\s\S]*?\}\s*$/m, '')
      .replace(/LISTING_SAVE:\{[\s\S]*?\}\s*$/m, '')
      .replace(/LISTING_INTAKE_STATE:\{[\s\S]*?\}\s*$/m, '')
      .trim();
    var fragment = document.createDocumentFragment();
    // Parse only our small formatting vocabulary. Legacy plain <em> wrappers are supported; attributed/nested HTML stays literal.
    var tokens =
      /\[([^\]\n]+)\]\((https?:\/\/[^\s<>"'`]+)\)|https?:\/\/[^\s<>"'`]+|\*\*([^*\n]+)\*\*|__([^_\n]+)__|_([^_\n]+)_|\*([^*\n]+)\*|<em>([^<>]+)<\/em>/gi;
    var cursor = 0;
    var match;
    while ((match = tokens.exec(text))) {
      fragment.appendChild(
        document.createTextNode(text.slice(cursor, match.index)),
      );
      var raw = match[0];
      var markdownLink = match[1] !== undefined;
      if (markdownLink || /^https?:\/\//i.test(raw)) {
        var candidate = markdownLink ? match[2] : raw;
        var urlText = markdownLink
          ? candidate
          : candidate.replace(/[.,!?:;]+$/, '');
        // Remove only unmatched closing punctuation, preserving balanced URL paths.
        var pairs = { ')': '(', ']': '[', '}': '{' };
        while (pairs[urlText.slice(-1)]) {
          var close = urlText.slice(-1);
          var open = pairs[close];
          if (urlText.split(close).length <= urlText.split(open).length) break;
          urlText = urlText.slice(0, -1).replace(/[.,!?:;]+$/, '');
        }
        var safe = false;
        try {
          var url = new URL(urlText);
          safe =
            (url.protocol === 'https:' || url.protocol === 'http:') &&
            !!url.hostname &&
            !url.username &&
            !url.password &&
            !/[\\\u0000-\u001f\u007f]/.test(urlText) &&
            !/[\w:@/\\=]/.test(text.charAt(match.index - 1));
        } catch (e) {
          /* Invalid URLs remain plain text. */
        }
        if (safe) {
          // Keep the destination visible; an untrusted label must not hide its URL.
          if (markdownLink)
            fragment.appendChild(document.createTextNode(match[1] + ' ('));
          var anchor = document.createElement('a');
          anchor.className = 'jerry-message-link';
          anchor.setAttribute('href', urlText);
          anchor.setAttribute('target', '_blank');
          anchor.setAttribute('rel', 'noopener noreferrer');
          anchor.textContent = urlText;
          fragment.appendChild(anchor);
          fragment.appendChild(
            document.createTextNode(
              (markdownLink ? ')' : '') + candidate.slice(urlText.length),
            ),
          );
        } else {
          fragment.appendChild(document.createTextNode(raw));
        }
      } else {
        var italic =
          match[5] !== undefined ||
          match[6] !== undefined ||
          match[7] !== undefined;
        if (
          (match[5] !== undefined || match[6] !== undefined) &&
          (/[\w*]/.test(text.charAt(match.index - 1)) ||
            /[\w*]/.test(text.charAt(tokens.lastIndex)))
        ) {
          fragment.appendChild(document.createTextNode(raw));
        } else {
          var emphasis = document.createElement(italic ? 'em' : 'strong');
          renderMessage(
            emphasis,
            match[3] || match[4] || match[5] || match[6] || match[7],
          );
          fragment.appendChild(emphasis);
        }
      }
      cursor = tokens.lastIndex;
    }
    fragment.appendChild(document.createTextNode(text.slice(cursor)));
    target.replaceChildren(fragment);
  }

  function render() {
    chat.innerHTML = '';
    history.forEach(function (message) {
      var row = document.createElement('div');
      row.className = 'jerry-widget-row ' + message.role;
      var msg = document.createElement('div');
      msg.className = 'jerry-widget-msg';
      if (message.role === 'assistant') {
        renderMessage(msg, message.content);
      } else {
        msg.textContent = message.content;
      }
      // Seller/listing escape hatch is only valid on aircraft-for-sale pages.
      if (
        LISTING_UI_ENABLED &&
        message.role === 'assistant' &&
        !message.content.includes('submitted for review')
      ) {
        var isListing = history.some(function (m) {
          return m.role === 'user' && hasListingIntent(m.content);
        });
        if (isListing) {
          var esc = document.createElement('div');
          esc.style.cssText =
            'margin-top:6px;font-family:Arial,sans-serif;font-size:9px;';
          var manualLink = document.createElement('a');
          manualLink.href = '#create-listing';
          manualLink.textContent = 'Prefer to fill out the form manually?';
          manualLink.style.cssText =
            'color:inherit;text-decoration:underline;cursor:pointer;font-size:14px;display:inline-block;padding:8px 0;';
          manualLink.addEventListener('click', function (event) {
            event.preventDefault();
            event.stopPropagation();
            setOpen(false);
            openManualFormModal();
          });
          esc.appendChild(manualLink);
          msg.appendChild(esc);
        }
      }
      row.appendChild(msg);
      chat.appendChild(row);
    });
    chat.scrollTop = chat.scrollHeight;
  }

  function setOpen(next) {
    open = !!next;
    panel.style.display = open ? 'flex' : 'none';
    bubble.style.display = open ? 'none' : 'flex';
    backdrop.style.display = open ? 'block' : 'none';
    if (open) {
      setTimeout(function () {
        input.focus();
        chat.scrollTop = chat.scrollHeight;
      }, 10);
    }
  }

  function removeThinkingIndicator() {
    var existing = chat.querySelector('#jerry-thinking');
    if (existing) existing.remove();
  }

  function showThinkingIndicator() {
    removeThinkingIndicator();
    var thinkRow = document.createElement('div');
    thinkRow.className = 'jerry-widget-row assistant';
    thinkRow.id = 'jerry-thinking';
    var thinkMsg = document.createElement('div');
    thinkMsg.className = 'jerry-widget-msg jerry-thinking-msg';
    thinkMsg.innerHTML =
      '<span class="jerry-thinking-dots"><span>.</span><span>.</span><span>.</span></span> Jerry is thinking';
    thinkRow.appendChild(thinkMsg);
    chat.appendChild(thinkRow);
    chat.scrollTop = chat.scrollHeight;
  }

  function setLoading(next) {
    loading = !!next;
    input.disabled = loading;
    send.disabled = loading;
    if (loading) {
      showThinkingIndicator();
    } else {
      removeThinkingIndicator();
    }
  }

  // __rwas_auth_helpers__
  function openSellerLoginModal() {
    try {
      document.dispatchEvent(new CustomEvent('rwas:open-seller-login'));
    } catch (e) {
      console.warn(
        '[Jerry widget] could not dispatch rwas:open-seller-login',
        e,
      );
    }
  }
  function openManualFormModal() {
    try {
      document.dispatchEvent(new CustomEvent('rwas:open-manual-form'));
    } catch (e) {
      console.warn(
        '[Jerry widget] could not dispatch rwas:open-manual-form',
        e,
      );
    }
  }

  function normalizeSaleSession(raw) {
    if (!raw || typeof raw !== 'object') return null;
    var token = raw.token || raw.session || raw.authToken || null;
    var email = raw.email || raw.userEmail || null;
    var name = raw.name || raw.userName || '';
    if (!token && !email) return null;
    return {
      token: token,
      email: email,
      name: name,
      provider: raw.provider,
      csrf: raw.csrf,
      identityUserId: raw.identityUserId,
      identitySessionId: raw.identitySessionId,
    };
  }

  var saleSessionGeneration = 0;
  var receivedSaleSessionEvent = false;
  var eventSaleSession = null;
  document.addEventListener('rwas:session-changed', function (event) {
    var previous = getSaleSession();
    receivedSaleSessionEvent = true;
    eventSaleSession = normalizeSaleSession(event.detail);
    saleSessionGeneration++;
    if (
      !eventSaleSession ||
      !previous ||
      eventSaleSession.token !== previous.token
    ) {
      intakeState = null;
    }
  });

  function getSaleSession() {
    // A sign-out event is authoritative even if an old storage value remains.
    if (receivedSaleSessionEvent) return eventSaleSession;
    if (Object.prototype.hasOwnProperty.call(window, 'rwasSaleSession'))
      return normalizeSaleSession(window.rwasSaleSession);
    try {
      var stored = normalizeSaleSession(
        JSON.parse(sessionStorage.getItem('rwas_sale_v2') || 'null'),
      );
      if (stored) return stored;
    } catch (e) {}
    return normalizeSaleSession(window.rwasSaleSession || null);
  }

  function sellerRequestError(status, stale) {
    return Object.assign(new Error('Seller request failed'), {
      status: status,
      sellerRequest: true,
      staleSellerRequest: !!stale,
    });
  }

  function currentSellerRequest(request) {
    var current = getSaleSession();
    return !!(
      request &&
      request.session &&
      current &&
      request.generation === saleSessionGeneration &&
      current.token === request.session.token &&
      current.provider === request.session.provider &&
      current.csrf === request.session.csrf &&
      current.identityUserId === request.session.identityUserId &&
      current.identitySessionId === request.session.identitySessionId
    );
  }

  function checkSellerRequest(request) {
    if (!currentSellerRequest(request)) throw sellerRequestError(401, true);
  }

  function rejectSellerSession(request) {
    if (!currentSellerRequest(request)) return;
    if (typeof window.rwasSellerSessionRejected === 'function')
      window.rwasSellerSessionRejected(request.session.token);
    if (!currentSellerRequest(request)) return;
    // The panel normally clears its state and emits this event. Legacy pages
    // without that callback still discard the rejected compatibility envelope.
    try {
      sessionStorage.removeItem('rwas_sale_v2');
    } catch (_) {}
    window.rwasSaleSession = null;
    document.dispatchEvent(
      new CustomEvent('rwas:session-changed', { detail: null }),
    );
  }

  async function sellerRequest(path, options, request) {
    if (
      path !== '/api/aircraft-sale/draft' &&
      path !== '/api/aircraft-sale/intake'
    ) {
      throw sellerRequestError(403);
    }
    if (!request.session || !request.session.token)
      throw sellerRequestError(401);
    checkSellerRequest(request);
    var headers = { Authorization: 'Bearer ' + request.session.token };
    if (
      request.session.provider === 'clerk-production' ||
      request.session.provider === 'better-auth'
    ) {
      if (window.location.origin !== 'https://www.rogerwilcoaviation.com')
        throw sellerRequestError(403);
      if (!request.session.csrf) throw sellerRequestError(403);
      if (
        request.session.provider === 'better-auth' &&
        (typeof request.session.identityUserId !== 'string' ||
          !request.session.identityUserId ||
          typeof request.session.identitySessionId !== 'string' ||
          !request.session.identitySessionId)
      )
        throw sellerRequestError(401);
      if (typeof window.rwasSellerRequestHeaders !== 'function')
        throw sellerRequestError(401);
      try {
        // The mounted seller panel binds headers to the current account.
        // Clerk JWTs stay request-local; Better Auth uses its same-origin cookie.
        headers = await window.rwasSellerRequestHeaders(path);
      } catch (error) {
        checkSellerRequest(request);
        throw sellerRequestError(
          error && [401, 403, 429, 503].includes(error.status)
            ? error.status
            : 401,
        );
      }
      checkSellerRequest(request);
      if (
        !headers ||
        headers.Authorization !== 'Bearer ' + request.session.token ||
        headers['X-RWAS-CSRF'] !== request.session.csrf ||
        (request.session.provider === 'clerk-production' &&
          (typeof headers['X-Clerk-Session-Token'] !== 'string' ||
            !headers['X-Clerk-Session-Token']))
      ) {
        throw sellerRequestError(401);
      }
      // Keep only the seller authentication contract, never arbitrary headers.
      headers = {
        Authorization: headers.Authorization,
        'X-RWAS-CSRF': headers['X-RWAS-CSRF'],
        ...(request.session.provider === 'clerk-production'
          ? { 'X-Clerk-Session-Token': headers['X-Clerk-Session-Token'] }
          : {}),
      };
    }
    checkSellerRequest(request);
    var response = await fetch(
      path,
      Object.assign({}, options, {
        credentials: 'same-origin',
        headers: Object.assign({}, options.headers || {}, headers),
      }),
    );
    checkSellerRequest(request);
    if (!response.ok) throw sellerRequestError(response.status);
    return response;
  }

  // Listing progress is private server state, never an unscoped browser draft.
  function getPendingListing() {
    return null;
  }
  function setPendingListing() {}
  function clearPendingListing() {}

  function validateWidgetUpload(file) {
    var ext = fileExt(file && file.name);
    if (['heic', 'heif', 'tif', 'tiff'].includes(ext)) {
      return 'HEIC and TIFF files cannot be displayed in browsers. Please convert to JPG or PNG before uploading.';
    }
    if (
      [
        'jpg',
        'jpeg',
        'png',
        'gif',
        'webp',
        'pdf',
        'doc',
        'docx',
        'xls',
        'xlsx',
      ].includes(ext)
    ) {
      return '';
    }
    return 'Only JPG, JPEG, PNG, GIF, WebP, PDF, DOC, DOCX, XLS, and XLSX files are allowed.';
  }

  function addAssistantMessage(text) {
    history.push({ role: 'assistant', content: text });
    saveHistory();
    render();
  }

  function hasListingIntent(text) {
    if (wantsSavedDraft(text)) return true;
    // Tight first-person seller-intent only. Mirrors LISTING_SELLER_INTENT_RE in
    // intake-bridge/worker.js so buyer queries ("how many do you have for sale?")
    // don't trigger the User Login modal. Fixed 2026-04-17.
    return /\b(i (want|need|would like|wanna) to (list|sell|post|create a listing)|i'?d like to (list|sell|post)|list my (aircraft|plane|airplane)|sell my (aircraft|plane|airplane)|post my (aircraft|plane|airplane)|put my (aircraft|plane|airplane) (up )?for sale|asking price for my|how (do|can) i list (my|an aircraft))\b/i.test(
      String(text || ''),
    );
  }

  function wantsSavedDraft(text) {
    return /^I want to resume my saved listing\.?$/i.test(
      String(text || '').trim(),
    );
  }

  function wantsPendingSubmit(text) {
    return /^\s*(submit( my listing)?|file it|send it)\s*$/i.test(
      String(text || ''),
    );
  }

  function extractTaggedJson(text, tag) {
    text = String(text || '');
    var begin = text.indexOf(tag + ':');
    if (begin < 0) return null;
    begin += tag.length + 1;
    if (text[begin] !== '{') return null;
    var depth = 0,
      inString = false,
      escaped = false;
    for (var i = begin; i < text.length; i++) {
      var c = text[i];
      if (inString) {
        if (escaped) escaped = false;
        else if (c === String.fromCharCode(92)) escaped = true;
        else if (c === '"') inString = false;
        continue;
      }
      if (c === '"') {
        inString = true;
        continue;
      }
      if (c === '{') depth++;
      if (c === '}' && --depth === 0) {
        try {
          return JSON.parse(text.slice(begin, i + 1));
        } catch {
          return null;
        }
      }
    }
    return null;
  }

  async function handleListingActions(replyText, structuredDraft) {
    if (!LISTING_UI_ENABLED) return [];
    var draft =
      structuredDraft ||
      extractTaggedJson(replyText, 'LISTING_DRAFT') ||
      extractTaggedJson(replyText, 'LISTING_SAVE');
    if (!draft || draft.__parseError) return [];
    if (!getSaleSession()) {
      openSellerLoginModal();
      return ['Sign in, then review your draft in My Listings.'];
    }
    setOpen(false);
    document.dispatchEvent(
      new CustomEvent('rwas:seller-draft', { detail: draft }),
    );
    return [
      'Your details are ready to review. Save the draft in My Listings, add photos, video and records, then choose Submit for Review. Nothing has been published.',
    ];
  }

  async function submitMessage() {
    var text = input.value.trim();
    if (!text || loading) return;
    errorBox.style.display = 'none';
    errorBox.textContent = '';
    history.push({ role: 'user', content: text });
    saveHistory();
    render();
    input.value = '';

    var session = getSaleSession();
    var sellerRequestContext = {
      session: session,
      generation: saleSessionGeneration,
    };
    var pendingListing = getPendingListing();
    var listingActive = false;

    if (LISTING_UI_ENABLED && wantsPendingSubmit(text) && pendingListing) {
      document.dispatchEvent(
        new CustomEvent('rwas:seller-draft', { detail: pendingListing }),
      );
      addAssistantMessage(
        'Review and save your draft in My Listings, then choose Submit for Review.',
      );
      return;
    }

    if (
      LISTING_UI_ENABLED &&
      hasListingIntent(text) &&
      (!session || !session.token)
    ) {
      addAssistantMessage(
        (function () {
          openSellerLoginModal();
          return 'Sign in through User Login, then come back to continue your private listing draft.';
        })(),
      );
      input.focus();
      return;
    }

    setLoading(true);
    await new Promise(function (resolve) {
      requestAnimationFrame(function () {
        requestAnimationFrame(resolve);
      });
    });

    try {
      var apiMessages = history.map(function (m) {
        return { role: m.role, content: m.content };
      });
      if (
        LISTING_UI_ENABLED &&
        hasListingIntent(text) &&
        session &&
        session.email
      ) {
        var lastIdx = apiMessages.length - 1;
        apiMessages[lastIdx] = {
          role: apiMessages[lastIdx].role,
          content:
            apiMessages[lastIdx].content +
            '\n\n' +
            '[System context: Seller is authenticated as ' +
            session.email +
            '. Login is confirmed — skip any login instructions and proceed directly to collecting the tail number.]',
        };
      }

      // A chat message never publishes a listing. The seller panel owns review.
      if (LISTING_UI_ENABLED && wantsPendingSubmit(text)) {
        listingActive = true;
        if (!session || !session.token) {
          openSellerLoginModal();
          throw sellerRequestError(401);
        }
        var savedResponse = await sellerRequest(
          '/api/aircraft-sale/draft',
          { cache: 'no-store' },
          sellerRequestContext,
        );
        var savedDraft = (await savedResponse.json()).draft;
        checkSellerRequest(sellerRequestContext);
        setOpen(false);
        document.dispatchEvent(
          new CustomEvent('rwas:seller-draft', {
            detail: (savedDraft && (savedDraft.fields || savedDraft)) || {},
          }),
        );
        addAssistantMessage(
          'Review your details in the seller panel, then save and submit your draft.',
        );
        setLoading(false);
        return;
      }

      // FAA N-number lookup via our proxy
      var nnMatch = text.match(/\bN\s?-?\s?(\d{1,5}[A-Za-z]{0,2})\b/i);
      if (nnMatch && !LISTING_UI_ENABLED) {
        try {
          var nClean = nnMatch[0].replace(/^[Nn]-?\s*/, '').toUpperCase();
          var faaRes = await fetch(
            'https://sale-api.rogerwilcoaviation.com/faa-lookup?n=' + nClean,
          );
          var faaData = await faaRes.json();
          if (faaData.found) {
            var faaParts = [];
            var aircraft =
              (faaData.year ? faaData.year + ' ' : '') +
              faaData.manufacturer +
              ' ' +
              faaData.model;
            if (aircraft.trim()) faaParts.push('Aircraft: ' + aircraft.trim());
            if (faaData.serial) faaParts.push('Serial: ' + faaData.serial);
            if (faaData.type) faaParts.push('Type: ' + faaData.type);
            if (faaData.engineMfr)
              faaParts.push(
                'Engine: ' +
                  faaData.engineMfr +
                  (faaData.engineModel ? ' ' + faaData.engineModel : ''),
              );
            if (faaData.status) faaParts.push('Status: ' + faaData.status);
            if (faaData.city && faaData.state)
              faaParts.push('Location: ' + faaData.city + ', ' + faaData.state);
            if (faaParts.length > 0) {
              history[history.length - 1].content +=
                '\n[System: FAA Registry for N' +
                nClean +
                ':\n' +
                faaParts.join('\n') +
                '\nConfirm these details with the seller.]';
            }
          }
        } catch (e) {
          /* FAA lookup failed */
        }
      }

      listingActive =
        LISTING_UI_ENABLED &&
        (hasListingIntent(text) ||
          (intakeState && !intakeState.completed && !intakeState.cancelled));
      var requestOptions = {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: apiMessages,
          state: intakeState,
          listingUi: listingActive,
          ...(wantsSavedDraft(text) ? { resume: true } : {}),
        }),
      };
      var response = listingActive
        ? await sellerRequest(
            '/api/aircraft-sale/intake',
            requestOptions,
            sellerRequestContext,
          )
        : await fetch(apiUrl, requestOptions);

      if (!response.ok) {
        throw Object.assign(new Error('Chat request failed'), {
          status: response.status,
          sellerRequest: listingActive,
        });
      }

      var isStreaming = (response.headers.get('content-type') || '').includes(
        'text/event-stream',
      );
      var responseAction = null;

      if (isStreaming) {
        // ── Streaming mode: show words as they arrive ──
        removeThinkingIndicator();
        var streamRow = document.createElement('div');
        streamRow.className = 'jerry-widget-row assistant';
        var streamMsg = document.createElement('div');
        streamMsg.className = 'jerry-widget-msg';
        streamRow.appendChild(streamMsg);
        chat.appendChild(streamRow);
        chat.scrollTop = chat.scrollHeight;

        reply = '';
        var reader = response.body.getReader();
        var decoder = new TextDecoder();
        var sBuffer = '';

        while (true) {
          var chunk = await reader.read();
          if (listingActive && !currentSellerRequest(sellerRequestContext)) {
            await reader.cancel();
            streamRow.remove();
            throw sellerRequestError(401, true);
          }
          if (chunk.done) break;
          sBuffer += decoder.decode(chunk.value, { stream: true });
          var sLines = sBuffer.split('\n');
          sBuffer = sLines.pop() || '';

          for (var si = 0; si < sLines.length; si++) {
            if (sLines[si].startsWith('data: ')) {
              try {
                var sEvt = JSON.parse(sLines[si].slice(6));
                if (sEvt.token) {
                  reply += sEvt.token;
                  renderMessage(streamMsg, reply);
                  chat.scrollTop = chat.scrollHeight;
                }
                // v3 protocol: final frame carries structured state/action.
                // `undefined` = worker didn't touch it; `null` = clear; object = set.
                if (sEvt.done) {
                  if (Object.prototype.hasOwnProperty.call(sEvt, 'state')) {
                    intakeState = sEvt.state;
                  }
                  if (sEvt.action) responseAction = sEvt.action;
                  if (typeof sEvt.cleanReply === 'string' && sEvt.cleanReply) {
                    // Prefer server-cleaned text over raw token buffer.
                    reply = sEvt.cleanReply;
                  }
                }
              } catch (spe) {}
            }
          }
        }

        if (!reply) throw new Error('Empty stream');
        streamRow.remove(); // Will be re-added by normal message flow below
      } else {
        // ── Non-streaming fallback ──
        var data = await response.json();
        if (listingActive) checkSellerRequest(sellerRequestContext);
        var reply =
          data &&
          (data.reply ||
            data.message ||
            data.content ||
            (data.choices &&
              data.choices[0] &&
              data.choices[0].message &&
              data.choices[0].message.content));
        if (!reply) {
          throw new Error('No reply returned');
        }
        // v3 protocol: latch structured state/action and prefer cleanReply.
        if (data && Object.prototype.hasOwnProperty.call(data, 'state')) {
          intakeState = data.state;
        }
        if (data && data.action) responseAction = data.action;
        if (data && typeof data.cleanReply === 'string' && data.cleanReply) {
          reply = data.cleanReply;
        }
      }

      var rawReply = String(reply);
      // v3 protocol short-circuit: if worker surfaced a structured action,
      // synthesize the legacy marker text into a shim rawReply only for the
      // existing handleListingActions() manual draft handoff. This request's
      // action remains local, so a stale response cannot affect a later request.
      if (listingActive) checkSellerRequest(sellerRequestContext);
      var _v3Action = responseAction;
      var actionReplyShim = rawReply;
      if (_v3Action && _v3Action.type === 'listing_draft' && _v3Action.draft) {
        // Append marker block so existing extractTaggedJson picks it up.
        if (!/LISTING_DRAFT:/.test(actionReplyShim)) {
          actionReplyShim =
            actionReplyShim +
            '\n\nLISTING_DRAFT:' +
            JSON.stringify(_v3Action.draft);
        }
      }
      var actionMessages = listingActive
        ? await handleListingActions(
            actionReplyShim,
            _v3Action && _v3Action.type === 'listing_draft'
              ? _v3Action.draft
              : null,
          )
        : [];
      var cleanReply = rawReply;

      // Service completion text is never authorization for marketplace writes.
      cleanReply = cleanReply
        .replace(/INTAKE_COMPLETE:\{[\s\S]*?\}\s*$/m, '')
        .trim();
      cleanReply = cleanReply
        .replace(/LISTING_DRAFT:\{[\s\S]*?\}\s*$/m, '')
        .trim();
      cleanReply = cleanReply
        .replace(/LISTING_SAVE:\{[\s\S]*?\}\s*$/m, '')
        .trim();
      if (actionMessages.length) {
        cleanReply = cleanReply
          ? cleanReply + '\n\n' + actionMessages.join('\n')
          : actionMessages.join('\n');
      }
      history.push({ role: 'assistant', content: cleanReply });
      // Append listing-only guidance only on aircraft-for-sale pages.
      var isListingConvo =
        LISTING_UI_ENABLED &&
        history.some(function (m) {
          return m.role === 'user' && hasListingIntent(m.content);
        });
      if (isListingConvo && !cleanReply.includes('submitted')) {
        var lastMsg = history[history.length - 1];
        if (lastMsg && lastMsg.role === 'assistant') {
          lastMsg.content +=
            '\n\n_Your progress is saved privately. Review details and submit from the seller panel._';
        }
      }
      saveHistory();
      render();
    } catch (err) {
      if (
        (err.sellerRequest || listingActive) &&
        (err.status === 401 || err.status === 403) &&
        !err.staleSellerRequest
      ) {
        rejectSellerSession(sellerRequestContext);
        openSellerLoginModal();
      }
      var retryMessage =
        'Chat is temporarily unavailable. Your conversation is saved in this tab. Try again in a moment.';
      if (err.sellerRequest || listingActive) {
        retryMessage =
          'Aircraft listing service is temporarily unavailable. Your conversation is saved in this tab. Try again later.';
        if (err.status === 401)
          retryMessage =
            'Your seller session has expired. Sign in again to continue. Your conversation is saved in this tab.';
        else if (err.status === 403)
          retryMessage =
            'Your account cannot access this listing conversation. Your conversation is saved in this tab.';
      }
      if (err.status === 429)
        retryMessage =
          'Too many requests. Wait a moment before trying again. Your conversation is saved in this tab.';
      errorBox.textContent = retryMessage;
      errorBox.style.display = 'block';
    } finally {
      setLoading(false);
      input.focus();
    }
  }

  bubble.addEventListener('click', function () {
    setOpen(true);
  });
  backdrop.addEventListener('click', function () {
    setOpen(false);
  });
  closeBtn.addEventListener('click', function () {
    setOpen(false);
  });
  send.addEventListener('click', submitMessage);

  function renderUploadStatus(target, file, status, note, imageUrl) {
    target.textContent = '';
    if (imageUrl) {
      try {
        var parsed = new URL(imageUrl);
        if (
          parsed.protocol === 'https:' &&
          parsed.origin === 'https://sale-api.rogerwilcoaviation.com' &&
          parsed.pathname.startsWith('/files/')
        ) {
          var image = document.createElement('img');
          image.src = parsed.href;
          image.alt = 'Uploaded image preview';
          image.style.cssText =
            'max-width:180px;border:1px solid #ccc;margin:4px 0;display:block';
          target.appendChild(image);
        }
      } catch (_) {
        /* invalid media URL is not rendered */
      }
    }
    var name = document.createElement('strong');
    name.textContent = file.name;
    target.appendChild(name);
    var text = document.createElement('span');
    text.textContent = ' — ' + status;
    target.appendChild(text);
    if (note) {
      var detail = document.createElement('div');
      detail.textContent = String(note);
      target.appendChild(detail);
    }
  }

  // File upload handler
  var attachBtn = panel.querySelector('.jerry-widget-attach');
  var fileInput = panel.querySelector('.jerry-file-input');
  if (attachBtn && fileInput) {
    attachBtn.addEventListener('click', function () {
      fileInput.click();
    });
    fileInput.addEventListener('change', async function () {
      var files = Array.from(fileInput.files || []);
      if (!files.length) return;
      fileInput.value = '';
      for (var i = 0; i < files.length; i++) {
        var file = files[i];
        var ext = fileExt(file.name);
        var isImg =
          ['jpg', 'jpeg', 'png', 'gif', 'webp'].includes(ext) ||
          file.type.startsWith('image/');
        var uid = 'up-' + Date.now() + '-' + i;
        var row = document.createElement('div');
        row.className = 'jerry-widget-row user';
        row.id = uid;
        var msg = document.createElement('div');
        msg.className = 'jerry-widget-msg';
        msg.style.fontSize = '12px';
        renderUploadStatus(msg, file, 'uploading…');
        row.appendChild(msg);
        chat.appendChild(row);
        chat.scrollTop = chat.scrollHeight;
        try {
          var validationError = validateWidgetUpload(file);
          if (validationError) {
            var invalidEl = document.getElementById(uid);
            if (invalidEl)
              renderUploadStatus(
                invalidEl.querySelector('.jerry-widget-msg'),
                file,
                validationError,
              );
            continue;
          }
          if (LISTING_UI_ENABLED) {
            document.dispatchEvent(
              new CustomEvent('rwas:seller-draft', {
                detail: getPendingListing() || {},
              }),
            );
            var attachmentRow = document.getElementById(uid);
            if (attachmentRow)
              renderUploadStatus(
                attachmentRow.querySelector('.jerry-widget-msg'),
                file,
                'Add this file in your saved listing draft.',
              );
            continue;
          }
          throw new Error('Use the contact form to share service attachments.');
          var d = {};
          var el = document.getElementById(uid);
          if (el) {
            var m = el.querySelector('.jerry-widget-msg');
            if (d.ok) {
              renderUploadStatus(
                m,
                file,
                'uploaded',
                d.note,
                isImg ? d.url : null,
              );
              history.push({
                role: 'user',
                content:
                  '[Uploaded ' +
                  (isImg ? 'photo' : 'document') +
                  ': ' +
                  file.name +
                  ']',
              });
              saveHistory();
            } else {
              renderUploadStatus(m, file, d.error || 'failed');
            }
          }
        } catch (e) {
          var el = document.getElementById(uid);
          if (el)
            renderUploadStatus(
              el.querySelector('.jerry-widget-msg'),
              file,
              'Network error',
            );
        }
      }
    });
  }
  input.addEventListener('keydown', function (e) {
    if (e.key === 'Enter') submitMessage();
  });

  render();
  setOpen(false);

  // Expose global open function for nav links
  window.openJerryChat = function () {
    setOpen(true);
  };
  window.jerryChat = function (msg) {
    setOpen(true);
    if (msg) {
      input.value = msg;
      setTimeout(submitMessage, 300);
    }
  };

  // Auto-intercept Ask Jerry links
  document.addEventListener(
    'click',
    function (e) {
      var target = e.target;
      while (target && target !== document) {
        if (
          target.tagName === 'A' &&
          (target.textContent.trim() === 'Ask Jerry' ||
            target.getAttribute('href') === '#ask-jerry')
        ) {
          e.preventDefault();
          e.stopPropagation();
          setOpen(true);
          return;
        }
        target = target.parentElement;
      }
    },
    true,
  );
})();

// ---------------------------------------------------------------------------
// data-jerry-intent button wiring (fix #4 companion)
// Any button or anchor with data-jerry-intent="list-aircraft" opens Jerry and
// seeds the first intake message. Keyed on the intent string so future pages
// can add e.g. data-jerry-intent="pre-buy-inspection" without rewiring.
// ---------------------------------------------------------------------------
(function () {
  var INTENT_SEEDS = {
    'list-aircraft': 'I want to list my aircraft for sale.',
  };
  function onClick(e) {
    var node = e.target;
    while (node && node !== document) {
      if (node.dataset && node.dataset.jerryIntent) {
        var seed = INTENT_SEEDS[node.dataset.jerryIntent];
        if (seed && typeof window.jerryChat === 'function') {
          e.preventDefault();
          e.stopPropagation();
          window.jerryChat(seed);
          return;
        }
      }
      node = node.parentElement;
    }
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () {
      document.addEventListener('click', onClick, true);
    });
  } else {
    document.addEventListener('click', onClick, true);
  }
})();
