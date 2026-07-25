import http from "node:http";
import express from "express";
import compression from "compression";
import { WebSocketServer, type WebSocket } from "ws";
import { config } from "./config";
import { ConnectionHandler } from "./ConnectionHandler";

const app = express();

// Ees ei ole reverse-proxyt (vt ecosystem.config.cjs), seega gzip peab tulema
// siit. JS-bundle 980 kB → ~290 kB; HDR-failid ~35% väiksemad. Juba pakitud
// vorminguid (webp, glb, png) compression ise vahele jätta ei oska — filtreeri.
const PRECOMPRESSED = /\.(webp|png|jpe?g|glb|woff2?|ico)$/i;
app.use(
  compression({
    filter: (req, res) =>
      !PRECOMPRESSED.test(req.path) && compression.filter(req, res),
  }),
);

app.use(
  express.static(config.staticDir, {
    // Vite'i /assets/* on sisuräsiga → võib igavesti cache'ida. Ülejäänu
    // (public/ varad, index.html) käib ETag-iga uuesti valideerimise kaudu.
    setHeaders: (res, path) => {
      if (path.includes("/assets/")) {
        res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
      } else if (path.endsWith(".html") || path.endsWith("sw.js")) {
        res.setHeader("Cache-Control", "no-cache");
      } else {
        res.setHeader("Cache-Control", "public, max-age=86400");
      }
    },
  }),
);

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: "/ws", maxPayload: 32 * 1024 });
const handler = new ConnectionHandler();

interface AliveSocket extends WebSocket {
  isAlive?: boolean;
}

wss.on("connection", (socket: AliveSocket) => {
  socket.isAlive = true;
  socket.on("pong", () => (socket.isAlive = true));
  handler.handleConnection(socket);
});

// Heartbeat: 2 vahelejäänud pongi → ühendus maha
setInterval(() => {
  for (const s of wss.clients as Set<AliveSocket>) {
    if (s.isAlive === false) {
      s.terminate();
      continue;
    }
    s.isAlive = false;
    s.ping();
  }
}, 15_000);

server.listen(config.port, () => {
  console.log(`Boatrace server kuulab pordil ${config.port}`);
  console.log(`Staatika: ${config.staticDir}`);
});
