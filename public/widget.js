/* Agentio chat widget. Paste before </body>:
   <script src="https://YOUR-AGENTIO-DOMAIN/widget.js" data-bot="pk_..." async></script>
   Optional, to match the site:
     data-color="#0a74d6"            button colour before the chat has loaded
     data-color-dark="#2b95ff"       the same colour for the site's dark theme, if it has its own
     data-theme="light|dark"         default: follows <html data-theme="dark"> or <html class="dark">, live
     data-font="Inter"  data-heading-font="Bricolage Grotesque"   Google Fonts names
     data-name="ZAP POS"  data-welcome="Hi! Ask me anything."     shown at once, before the server has answered
     data-questions="First question|Second question"              shown when the chat opens (up to 4)
   Position, from the site's CSS: :root { --agentio-right: 18px; --agentio-bottom: 94px; --agentio-z: 41 } */
(function () {
  var s = document.currentScript || document.querySelector('script[data-bot][src*="widget.js"]');
  if (!s || window.__agentio) return;
  window.__agentio = true;
  var key = s.getAttribute("data-bot");
  if (!/^pk_[a-f0-9]{24}$/.test(key || "")) return console.warn("Agentio: data-bot key is missing or wrong");
  var origin = new URL(s.src).origin, frame = null, open = false, html = document.documentElement;
  var opt = function (n) { return s.getAttribute("data-" + n) || ""; };
  var theme = function () {
    return opt("theme") || (html.getAttribute("data-theme") === "dark" || html.classList.contains("dark") ? "dark" : "light");
  };

  var css = document.createElement("style");
  css.textContent =
    "#agentio-button{position:fixed;right:var(--agentio-right,20px);bottom:var(--agentio-bottom,20px);width:58px;height:58px;padding:0;border:0;border-radius:50%;cursor:pointer;z-index:var(--agentio-z,2147483000);display:grid;place-items:center;color:#fff;background:var(--agentio-c,#1B1B20);transition:transform .18s ease;box-shadow:0 14px 30px -10px rgba(6,12,26,.55),0 4px 10px rgba(6,12,26,.18),inset 0 1px 0 rgba(255,255,255,.22)}" +
    "#agentio-button.dark{background:var(--agentio-c-dark,var(--agentio-c,#1B1B20))}" +
    "#agentio-button:active{transform:scale(.95)}" +
    "#agentio-button:focus-visible{outline:3px solid var(--agentio-c,#1B1B20);outline-offset:3px}" +
    "#agentio-button svg{grid-area:1/1;transition:transform .22s ease,opacity .16s ease}" +
    "#agentio-button .x,#agentio-button.on .b{opacity:0;transform:scale(.6) rotate(-30deg)}" +
    "#agentio-button.on .x{opacity:1;transform:none}" +
    "#agentio-frame{position:fixed;right:var(--agentio-right,20px);bottom:calc(var(--agentio-bottom,20px) + 72px);width:340px;height:min(420px,calc(100vh - var(--agentio-bottom,20px) - 84px));border:0;border-radius:18px;background:#fff;z-index:2147483001;box-shadow:0 34px 70px -24px rgba(6,12,26,.5),0 0 0 1px rgba(6,12,26,.08);opacity:0;visibility:hidden;transform:translateY(14px) scale(.98);transform-origin:100% 100%;transition:opacity .18s ease,transform .22s cubic-bezier(.2,.8,.2,1),visibility .22s}" +
    "#agentio-frame.dark{background:#0a1122;box-shadow:0 34px 80px -20px rgba(0,0,0,.9),0 0 0 1px #24324f}" +
    "#agentio-frame.on{opacity:1;visibility:visible;transform:none}" +
    // The robot looks around and blinks.
    "#agentio-button .eyes{animation:agentio-look 7s ease-in-out infinite}" +
    "#agentio-button .eyes ellipse{transform-box:fill-box;transform-origin:center;animation:agentio-blink 7s ease-in-out infinite}" +
    "@keyframes agentio-look{0%,18%,100%{transform:none}22%,34%{transform:translate(-3px,0)}39%,51%{transform:translate(3px,-1px)}56%,66%{transform:none}70%,80%{transform:translate(2.5px,2px)}84%{transform:none}}" +
    "@keyframes agentio-blink{0%,10%,14%,53%,57%,60%,64%,100%{transform:none}12%,55%,62%{transform:scaleY(.1)}}" +
    "@media (hover:hover){#agentio-button:hover{transform:translateY(-2px)}}" +
    // Very short windows (a phone on its side): the open chat takes the button's place; its own x closes it.
    "@media (max-height:440px){#agentio-frame{bottom:10px;height:calc(100vh - 20px)}#agentio-button.on{visibility:hidden}}" +
    "@media (max-width:600px){#agentio-button{width:54px;height:54px}#agentio-frame{inset:0;width:100%;height:100%;border-radius:0;box-shadow:none;transform:translateY(24px)}#agentio-button.on{visibility:hidden}}" +
    "@media (prefers-reduced-motion:reduce){#agentio-button,#agentio-button svg,#agentio-frame{transition:none}#agentio-button .eyes,#agentio-button .eyes ellipse{animation:none}}";
  document.head.appendChild(css);

  var btn = document.createElement("button");
  btn.id = "agentio-button";
  btn.type = "button";
  btn.setAttribute("aria-label", "Open chat");
  btn.innerHTML =
    '<svg class="b" width="34" height="34" viewBox="0 0 64 64" aria-hidden="true"><path d="M32 19V12" stroke="#fff" stroke-width="3.4" stroke-linecap="round"/><circle cx="32" cy="10" r="4.6" fill="#fff"/><path d="M23 18h18a12 12 0 0 1 12 12v10a12 12 0 0 1-12 12H24l-7.5 5.2c-.9.6-2-.2-1.8-1.2l1.1-6.3A12 12 0 0 1 11 40V30a12 12 0 0 1 12-12z" fill="#fff"/><rect x="17" y="25" width="30" height="20" rx="10" fill="#0b1220"/><g class="eyes" fill="#fff"><ellipse cx="25.5" cy="35" rx="3.4" ry="4"/><ellipse cx="38.5" cy="35" rx="3.4" ry="4"/></g></svg>' +
    '<svg class="x" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';
  var paint = function (c, name) { if (/^#[0-9a-f]{6}$/i.test(c || "")) html.style.setProperty(name || "--agentio-c", c); };
  paint(opt("color"));
  paint(opt("color-dark"), "--agentio-c-dark");

  function sync() {
    var t = theme();
    btn.classList.toggle("dark", t === "dark");
    if (!frame) return;
    frame.classList.toggle("dark", t === "dark");
    frame.contentWindow && frame.contentWindow.postMessage({ agentio: "theme", theme: t }, origin);
  }
  var loaded = false, wanted = "";
  function tell(what) { // messages sent before the chat has loaded would be lost, so the last one waits
    if (loaded) frame.contentWindow.postMessage({ agentio: what }, origin);
    else wanted = what;
  }
  function load() {
    if (frame) return;
    frame = document.createElement("iframe");
    frame.id = "agentio-frame";
    var q = new URLSearchParams({ key: key, page: location.href, theme: theme() });
    ["name", "welcome", "color", "color-dark", "font", "heading-font", "questions"].forEach(function (n) { if (opt(n)) q.set(n, opt(n)); });
    frame.src = origin + "/widget.html?" + q;
    frame.title = "Chat";
    frame.allow = "clipboard-write";
    frame.classList.toggle("dark", theme() === "dark");
    document.body.appendChild(frame);
    frame.getBoundingClientRect(); // so the first opening animates too
  }
  function wake() {
    load();
    if (!open) tell("wake");
  }
  function toggle() {
    open = !open;
    load();
    frame.classList.toggle("on", open);
    btn.classList.toggle("on", open);
    btn.setAttribute("aria-label", open ? "Close chat" : "Open chat");
    btn.setAttribute("aria-expanded", String(open));
    if (open) tell("open");
    else {
      wanted = "";
      btn.focus({ preventScroll: true });
    }
  }
  btn.onclick = toggle;
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && open) toggle(); });
  window.addEventListener("message", function (e) {
    if (e.origin !== origin || !e.data || !frame || e.source !== frame.contentWindow) return;
    if (e.data.agentio === "close" && open) toggle();
    if (e.data.agentio === "ready") {
      loaded = true;
      paint(e.data.color);
      sync();
      if (wanted) tell(wanted);
      wanted = "";
    }
  });
  new MutationObserver(sync).observe(html, { attributes: true, attributeFilter: ["data-theme", "class"] });
  sync();
  document.body.appendChild(btn);
  // Load the window's own small files once the page is done, and the bot's settings when the visitor reaches for the button.
  btn.addEventListener("pointerenter", wake);
  btn.addEventListener("touchstart", wake, { passive: true });
  btn.addEventListener("focus", wake);
  var idle = function () { (window.requestIdleCallback || setTimeout)(load, { timeout: 4000 }); };
  if (document.readyState === "complete") idle();
  else window.addEventListener("load", idle);
})();
