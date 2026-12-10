import { color } from "@obala/theme";

export interface PickedLocation {
  lat: number;
  lng: number;
  /** Razina približavanja karte; pribadača je dovoljno točna tek od oko 15. */
  zoom: number;
}

export interface LocationPickerProps {
  /** Spremljena lokacija objekta ili null (karta tada pokazuje cijelu obalu). */
  initial: { lat: number; lng: number } | null;
  onChange: (p: PickedLocation) => void;
  height?: number;
  /** Zaključana karta ne prima dodire: stranica se normalno pomiče preko nje, pribadača stoji. */
  locked?: boolean;
}

/** Ista verzija kao u turističkoj aplikaciji (apps/web). */
const MAPLIBRE = "https://unpkg.com/maplibre-gl@5.24.1/dist";
const STYLE = "https://tiles.openfreemap.org/styles/liberty";

/**
 * Karta za odabir lokacije, kao samostalna HTML stranica. Na mobitelu se prikazuje u WebViewu,
 * na webu u iframeu, pa isti kod radi u Expo Go i u pregledniku bez ključeva za karte.
 * Dodir na kartu zabija pribadaču; karta se zatim slobodno pomiče i približava, a pribadača
 * ostaje na svom mjestu. Pomiče se tek kad se na njoj zadrži prst pa povuče.
 */
export function mapHtml(initial: { lat: number; lng: number } | null): string {
  const start = initial
    ? `{ center: [${initial.lng}, ${initial.lat}], zoom: 16 }`
    : "{ bounds: [[13.3, 42.3], [19.5, 45.7]], fitBoundsOptions: { padding: 10 } }";
  const pin = initial ? `[${initial.lng}, ${initial.lat}]` : "null";
  return `<!doctype html>
<html><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no">
<link rel="stylesheet" href="${MAPLIBRE}/maplibre-gl.css">
<script src="${MAPLIBRE}/maplibre-gl.js"></script>
<style>
  html, body, #map { margin: 0; height: 100%; background: ${color.seaLight}; }
  .pin { width: 34px; height: 44px; touch-action: none; cursor: grab;
    filter: drop-shadow(0 3px 4px rgba(47, 58, 51, 0.35)); }
  .pin svg { display: block; width: 100%; height: 100%;
    transition: transform 120ms ease-out; transform-origin: 50% 100%; }
  .pin.lift { cursor: grabbing; filter: drop-shadow(0 10px 8px rgba(47, 58, 51, 0.4)); }
  .pin.lift svg { transform: translateY(-10px) scale(1.15); }
  .maplibregl-ctrl-attrib { font-size: 10px; }
</style>
</head><body>
<div id="map"></div>
<script>
  function send(o) {
    var s = JSON.stringify(o);
    if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(s);
    else if (window.parent !== window) window.parent.postMessage({ lito: o }, "*");
  }
  try {
    var map = new maplibregl.Map(Object.assign({
      container: "map", style: "${STYLE}", attributionControl: { compact: true },
      dragRotate: false, pitchWithRotate: false, doubleClickZoom: false
    }, ${start}));
    map.touchZoomRotate.disableRotation();

    var marker = null;
    // Razina karte kad je pribadača zabijena ili pomaknuta: tako se zna koliko je točna.
    var pinZoom = 0;
    function picked() {
      var p = marker.getLngLat();
      send({ type: "pick", lat: p.lat, lng: p.lng, zoom: pinZoom });
    }

    function makePin(lngLat) {
      var el = document.createElement("div");
      el.className = "pin";
      el.innerHTML = '<svg viewBox="0 0 32 42"><path d="M16 41S2 26.5 2 16a14 14 0 0 1 28 0C30 26.5 16 41 16 41z" fill="${color.buttonText}" stroke="#fff" stroke-width="2.5"/><circle cx="16" cy="16" r="5.5" fill="#fff"/></svg>';
      marker = new maplibregl.Marker({ element: el, anchor: "bottom" }).setLngLat(lngLat).addTo(map);

      // Zadrži prst (ili miš) na pribadači pa povuci. Kratak dodir ili povlačenje bez
      // zadržavanja ne pomiče ni pribadaču ni kartu.
      var timer = null, active = false, startX = 0, startY = 0, offX = 0, offY = 0;
      function stop(e) { e.stopPropagation(); }
      el.addEventListener("mousedown", stop);
      el.addEventListener("touchstart", stop, { passive: true });
      el.addEventListener("dblclick", stop);
      el.addEventListener("click", stop);
      el.addEventListener("pointerdown", function (e) {
        e.stopPropagation();
        startX = e.clientX; startY = e.clientY;
        var tip = map.project(marker.getLngLat());
        var box = map.getContainer().getBoundingClientRect();
        offX = tip.x - (e.clientX - box.left);
        offY = tip.y - (e.clientY - box.top);
        try { el.setPointerCapture(e.pointerId); } catch (_) {}
        clearTimeout(timer);
        timer = setTimeout(function () {
          active = true;
          el.classList.add("lift");
          if (navigator.vibrate) navigator.vibrate(15);
        }, 400);
      });
      el.addEventListener("pointermove", function (e) {
        if (!active) {
          if (Math.abs(e.clientX - startX) + Math.abs(e.clientY - startY) > 10) clearTimeout(timer);
          return;
        }
        var box = map.getContainer().getBoundingClientRect();
        marker.setLngLat(map.unproject([e.clientX - box.left + offX, e.clientY - box.top + offY]));
      });
      function end() {
        clearTimeout(timer);
        if (!active) return;
        active = false;
        el.classList.remove("lift");
        pinZoom = map.getZoom();
        picked();
      }
      el.addEventListener("pointerup", end);
      el.addEventListener("pointercancel", end);
    }

    function placePin(lngLat, zoom) {
      if (marker) marker.setLngLat(lngLat);
      else makePin(lngLat);
      pinZoom = zoom;
      picked();
    }

    // Dodir na kartu zabija pribadaču samo dok je još nema; poslije se pomiče samo zadržavanjem.
    map.on("click", function (e) {
      if (!marker) placePin(e.lngLat, map.getZoom());
    });

    var ready = false;
    map.on("load", function () {
      ready = true;
      send({ type: "ready" });
      var start = ${pin};
      if (start) placePin(start, map.getZoom());
    });
    // Pojedina pločica koja se ne učita nije greška; javljamo samo ako se karta uopće ne otvori.
    map.on("error", function (e) {
      if (!ready) send({ type: "error", message: String(e && e.error && e.error.message) });
    });
    // "Koristi moju trenutnu lokaciju": karta na to mjesto i pribadača na nj.
    window.lito = {
      setCenter: function (lat, lng, zoom) {
        var z = zoom || 17;
        map.jumpTo({ center: [lng, lat], zoom: z });
        placePin([lng, lat], z);
      }
    };
    window.addEventListener("message", function (e) {
      var d = e.data && e.data.lito;
      if (d && d.type === "center") window.lito.setCenter(d.lat, d.lng, d.zoom);
    });
  } catch (e) {
    send({ type: "error", message: String(e) });
  }
</script>
</body></html>`;
}
