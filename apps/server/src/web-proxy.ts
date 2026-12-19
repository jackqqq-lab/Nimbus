import { type IncomingMessage, request, type Server, type ServerResponse } from "node:http";
import type { Duplex } from "node:stream";
import { config } from "./config.js";

const isApi = (url: string | undefined) => /^\/api(\/|\?|$)/.test(url ?? "");

const toWeb = (incoming: IncomingMessage) =>
  request({
    host: "127.0.0.1",
    port: config.webPort,
    method: incoming.method,
    path: incoming.url,
    headers: incoming.headers,
  });

/**
 * API menjadi satu-satunya pintu masuk, lalu halaman web diteruskan ke Next.js.
 * Arah sebaliknya tidak bisa dipakai, karena Next.js memotong body di atas 10 MB.
 */
export function webProxy(incoming: IncomingMessage, outgoing: ServerResponse, next: () => void): void {
  if (isApi(incoming.url)) return next();

  const upstream = toWeb(incoming);
  upstream.on("response", (response) => {
    outgoing.writeHead(response.statusCode ?? 502, response.headers);
    response.pipe(outgoing);
  });
  upstream.on("error", () => {
    if (outgoing.headersSent) return void outgoing.destroy();
    outgoing.writeHead(502, { "Content-Type": "text/plain; charset=utf-8" }).end("Halaman web belum siap. Muat ulang sebentar lagi.");
  });
  outgoing.on("close", () => upstream.destroy());
  incoming.pipe(upstream);
}

/** Meneruskan WebSocket, yang dipakai Next.js untuk memuat ulang halaman saat development. */
export function proxyWebSockets(server: Server): void {
  server.on("upgrade", (incoming: IncomingMessage, socket: Duplex, head: Buffer) => {
    const upstream = toWeb(incoming);
    const close = () => {
      upstream.destroy();
      socket.destroy();
    };
    upstream.on("upgrade", (response, upstreamSocket, upstreamHead) => {
      const headers = Object.entries(response.headers).map(([name, value]) => `${name}: ${value}`);
      socket.write(`HTTP/1.1 101 Switching Protocols\r\n${headers.join("\r\n")}\r\n\r\n`);
      socket.write(upstreamHead);
      upstreamSocket.write(head);
      upstreamSocket.on("error", close).pipe(socket).pipe(upstreamSocket);
    });
    upstream.on("response", close).on("error", close);
    socket.on("error", close);
    upstream.end();
  });
}
