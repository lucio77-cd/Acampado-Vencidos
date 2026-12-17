// Service worker: deixa o app instalável e abre mais rápido.
// Estratégia "rede primeiro": quando há internet, sempre pega a versão mais nova
// dos arquivos (assim, quando você atualizar o GitHub, o app atualiza junto).
// Sem internet, usa a última cópia guardada. Dados do Firebase nunca são guardados aqui.
const CACHE = "vencimentos-v1";
const BASICOS = [
  "index.html",
  "css/estilo.css",
  "js/firebase.js",
  "js/util.js",
  "js/pwa.js",
  "js/instalar.js",
  "js/pages/index.js",
  "manifest.webmanifest",
  "icons/icon.svg",
  "icons/logo.svg"
];

self.addEventListener("install", (evento) => {
  evento.waitUntil(
    caches.open(CACHE)
      .then((cache) => Promise.allSettled(BASICOS.map((url) => cache.add(url))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (evento) => {
  evento.waitUntil(
    caches.keys()
      .then((nomes) => Promise.all(nomes.filter((n) => n !== CACHE).map((n) => caches.delete(n))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (evento) => {
  const req = evento.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // Firebase e bibliotecas externas: direto na rede

  evento.respondWith(
    fetch(req)
      .then((resp) => {
        if (resp && resp.ok) {
          const copia = resp.clone();
          caches.open(CACHE).then((cache) => cache.put(req, copia));
        }
        return resp;
      })
      .catch(() =>
        caches.match(req).then((guardado) => {
          if (guardado) return guardado;
          if (req.mode === "navigate") return caches.match("index.html");
          return Response.error();
        })
      )
  );
});
