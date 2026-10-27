/* ════════════════════════════════════════════════════════════════════════════════════
   rastreo-whatsapp.js · de qué video de YouTube viene cada persona que te escribe

   QUÉ HACE
   1. Cuando alguien entra a tu web desde un link de la descripción de un video, la dirección
      trae ?utm_source=youtube&utm_content=ID_DEL_VIDEO. Este código guarda ese ID en el
      navegador de la persona durante 7 días (por si vuelve otro día sin el link).
   2. A todos los links de WhatsApp de la página (wa.me, api.whatsapp.com, web.whatsapp.com)
      les agrega al final del mensaje prellenado una marca corta:
            (ref yt-ID_DEL_VIDEO)
      La persona la manda junto con su mensaje. Así, en Chatwoot, cada charla nueva dice de qué
      video vino, y scripts/llegadas.py de la skill las cuenta.
   3. También marca los links que aparecen después (ventanas emergentes, botones que la página
      carga más tarde) y los que se abren con window.open.

   DÓNDE SE PEGA
   · GoHighLevel (sitios y embudos): en la configuración del sitio o del embudo, «Tracking Code»
     (código de seguimiento) > «Footer Code». Pegalo ENTERO entre <script> y </script>:
            <script>
              ...todo este archivo...
            </script>
     Ponelo en el del sitio o el embudo entero, no página por página: así ninguna queda sin
     marcar. Guardá y volvé a publicar.
   · Cualquier otra web (WordPress, Webflow, HTML propio): igual, justo antes de </body>.

   CÓMO SE PRUEBA
     Abrí tu web agregándole a la dirección ?utm_source=youtube&utm_content=PRUEBA12345 y tocá
     el botón de WhatsApp: el mensaje tiene que terminar con «(ref yt-PRUEBA12345)».

   QUÉ NO HACE
   · No manda nada a ningún lado: ni servidor, ni cookies, ni nombres, ni teléfonos. Lo único que
     guarda es el ID del video, en el navegador de la persona (localStorage).
   · No sirve con acortadores (wa.link, bit.ly...) ni con los links de mensaje de WhatsApp
     Business (wa.me/message/...): no dejan agregar texto. Usá links directos:
            https://wa.me/NUMERO?text=MENSAJE   (el número con código de país, sin + ni espacios)

   SI TU WEB ES PARA EUROPA (ley de cookies)
     Guardar el video en el navegador cuenta como almacenamiento que no es imprescindible. Si
     tu web pide consentimiento de cookies: nombralo en tu política de cookies y cargá este
     código en la categoría de análisis o marketing de tu banner. Si preferís no guardar nada,
     poné GUARDAR = false: igual marca los links de la página a la que llegó desde el video,
     pero si la persona vuelve otro día sin el link, ya no sabe de qué video venía.
   ════════════════════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  /* ── AJUSTES: lo único que se toca ─────────────────────────────────────────────── */
  var GUARDAR = true;               // false = no guarda nada en el navegador (ver «SI TU WEB ES PARA EUROPA»)
  var DIAS = 7;                     // cuántos días se acuerda del video
  var PREFIJO = 'ref yt-';          // la marca queda «(ref yt-ID)». Si lo cambiás, cambiá también
                                    // «prefijo_marca» en el config.json de la skill: tienen que ser iguales
  var SEPARADOR = '\n\n';           // entre el mensaje y la marca (dos saltos = un renglón en blanco)
  var TEXTO_SI_NO_HAY = '¡Hola!';   // si el link de WhatsApp no trae mensaje, arranca con esto
  var SOLO_FUENTE = 'youtube';      // guarda el video solo si utm_source es este ('' = cualquiera)
  var CLAVE = 'rastreo_video_yt';   // nombre con el que queda guardado en el navegador
  /* ─────────────────────────────────────────────────────────────────────────────── */

  if (window.rastreoWhatsApp) { return; }   // si quedó pegado dos veces, corre una sola

  var MS = DIAS * 24 * 60 * 60 * 1000;
  var ID_VALIDO = /^[A-Za-z0-9_-]{6,64}$/;   // un ID de video; cualquier otra cosa se descarta

  function videoDeLaDireccion() {
    try {
      var p = new URLSearchParams(window.location.search || '');
      var fuente = (p.get('utm_source') || '').toLowerCase();
      if (SOLO_FUENTE && fuente !== SOLO_FUENTE.toLowerCase()) { return ''; }
      var v = (p.get('utm_content') || p.get('utm_campaign') || '').trim();
      return ID_VALIDO.test(v) ? v : '';
    } catch (e) { return ''; }
  }

  // El navegador puede no dejar guardar (modo privado, cookies bloqueadas): por eso los try/catch.
  function guardar(v) {
    try { window.localStorage.setItem(CLAVE, JSON.stringify({ v: v, t: Date.now() })); } catch (e) {}
  }

  function guardado() {
    try {
      var d = JSON.parse(window.localStorage.getItem(CLAVE) || 'null');
      if (!d || !ID_VALIDO.test(String(d.v || ''))) { return ''; }
      if (!(Date.now() - d.t <= MS)) {             // pasaron más de 7 días: se olvida
        window.localStorage.removeItem(CLAVE);
        return '';
      }
      return d.v;
    } catch (e) { return ''; }
  }

  // La visita que trae el video manda (y vuelve a contar 7 días). Sin video en la dirección,
  // vale el guardado: la persona que vuelve mañana escribiendo tu web a mano.
  var deLaDireccion = videoDeLaDireccion();
  if (deLaDireccion && GUARDAR) { guardar(deLaDireccion); }
  var VIDEO = deLaDireccion || (GUARDAR ? guardado() : '');

  function escapar(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
  var MARCA_VIEJA = new RegExp('\\s*\\(' + escapar(PREFIJO) + '[A-Za-z0-9_-]+\\)\\s*$');

  function esWhatsApp(u) {
    if (u.protocol === 'whatsapp:') { return true; }
    var h = (u.hostname || '').toLowerCase().replace(/^www\./, '');
    if (h !== 'wa.me' && h !== 'api.whatsapp.com' && h !== 'web.whatsapp.com') { return false; }
    return !/^\/message\//i.test(u.pathname || '');   // wa.me/message/... no acepta texto
  }

  // El link con la marca del video al final del mensaje. Si ya la tiene, queda igual; si tiene
  // la de otro video, se cambia. Cualquier cosa rara: el link queda como estaba.
  function conMarca(href) {
    if (!VIDEO || !href) { return href; }
    var u;
    try { u = new URL(href, window.location.href); } catch (e) { return href; }
    if (!esWhatsApp(u)) { return href; }
    var marca = '(' + PREFIJO + VIDEO + ')';
    var query = (u.search || '').replace(/^\?/, '');
    var pares = query ? query.split('&') : [];
    var texto = null, pos = -1;
    for (var i = 0; i < pares.length; i++) {
      var clave = pares[i].split('=')[0];
      if (clave.toLowerCase() === 'text') {
        try { texto = decodeURIComponent(pares[i].slice(clave.length + 1).replace(/\+/g, ' ')); }
        catch (e) { return href; }                   // mensaje mal codificado: no se toca
        pos = i;
        break;
      }
    }
    if (texto !== null && texto.indexOf(marca) !== -1) { return href; }
    var base = (texto || '').replace(MARCA_VIEJA, '').replace(/\s+$/, '') || TEXTO_SI_NO_HAY;
    var par = 'text=' + encodeURIComponent(base ? base + SEPARADOR + marca : marca);
    if (pos === -1) { pares.push(par); } else { pares[pos] = par; }
    u.search = '?' + pares.join('&');
    return u.toString();
  }

  function marcarLink(a) {
    try {
      if (!a || !a.getAttribute || !a.getAttribute('href')) { return; }
      var actual = a.href || a.getAttribute('href');
      var nuevo = conMarca(actual);
      if (nuevo && nuevo !== actual) { a.setAttribute('href', nuevo); }
    } catch (e) {}
  }

  function marcarTodo() {
    var links;
    try { links = document.querySelectorAll('a[href]'); } catch (e) { return; }
    for (var i = 0; i < links.length; i++) { marcarLink(links[i]); }
  }

  // Juntar los cambios de la página y revisar una sola vez: hay páginas que cambian muchas veces por segundo.
  var pendiente = false;
  function revisarEnUnRato() {
    if (pendiente) { return; }
    pendiente = true;
    setTimeout(function () { pendiente = false; marcarTodo(); }, 50);
  }

  if (VIDEO) {
    marcarTodo();
    try {
      new MutationObserver(revisarEnUnRato).observe(document.documentElement, {
        childList: true, subtree: true, attributes: true, attributeFilter: ['href']
      });
    } catch (e) {}
    try {
      if (document.readyState === 'loading') { document.addEventListener('DOMContentLoaded', marcarTodo); }
      // Justo antes de que se abra el link: por si la página le cambió el href recién.
      document.addEventListener('click', function (ev) {
        var el = ev && ev.target;
        var a = el && el.closest ? el.closest('a[href]') : null;
        if (a) { marcarLink(a); }
      }, true);
    } catch (e) {}
    try {
      // Algunos botones no son links: abren WhatsApp por código, con window.open.
      var abrirOriginal = window.open;
      if (typeof abrirOriginal === 'function') {
        window.open = function (url) {
          var args = Array.prototype.slice.call(arguments);
          if (url !== undefined && url !== null && url !== '') { args[0] = conMarca(String(url)); }
          return abrirOriginal.apply(window, args);
        };
      }
    } catch (e) {}
  }

  // Para quien arme links de WhatsApp con su propio código:
  //   window.rastreoWhatsApp.marcar('https://wa.me/34000000000?text=Hola')  → el link con la marca
  //   window.rastreoWhatsApp.video()                                        → el ID guardado ('' si no hay)
  window.rastreoWhatsApp = { video: function () { return VIDEO; }, marcar: conMarca, revisar: marcarTodo };
})();
