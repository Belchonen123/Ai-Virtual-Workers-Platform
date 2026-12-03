/**
 * P9.1 — Drop-in embed: loads the hosted form in an iframe.
 *
 * Usage on any site:
 * <script
 *   src="https://YOUR_DOMAIN/embed-vwp-form.js"
 *   data-form="your-form-slug"
 *   data-base="https://YOUR_DOMAIN"
 *   async
 * ></script>
 *
 * - data-form: required. Form slug from the dashboard.
 * - data-base: optional. Origin of your Actualizer app (defaults to script host).
 */
(function () {
  var script = document.currentScript;
  if (!script) return;
  var slug = script.getAttribute("data-form");
  if (!slug || !String(slug).trim()) {
    console.warn("[embed-vwp-form] Missing data-form (slug).");
    return;
  }
  var baseAttr = script.getAttribute("data-base");
  var base =
    (baseAttr && String(baseAttr).replace(/\/$/, "")) ||
    (function () {
      try {
        var u = new URL(script.src);
        return u.origin;
      } catch (e) {
        return "";
      }
    })();
  if (!base) {
    console.warn("[embed-vwp-form] Could not resolve base URL; set data-base.");
    return;
  }
  var src =
    base +
    "/embed/form/" +
    encodeURIComponent(String(slug).trim());
  var iframe = document.createElement("iframe");
  iframe.src = src;
  iframe.title = "Form";
  iframe.style.width = "100%";
  iframe.style.border = "0";
  iframe.style.minHeight = "420px";
  iframe.setAttribute("loading", "lazy");
  iframe.setAttribute(
    "sandbox",
    "allow-forms allow-scripts allow-same-origin allow-popups",
  );
  var wrap = document.createElement("div");
  wrap.style.width = "100%";
  wrap.style.maxWidth = "640px";
  wrap.appendChild(iframe);
  script.parentNode.insertBefore(wrap, script.nextSibling);
})();
