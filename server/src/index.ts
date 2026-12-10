import { createServer } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import { Server as SocketIOServer } from "socket.io";
import { GIT_SHA } from "./version.js";
import { registerRoomHandlers } from "./rooms.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT ?? 3100);
const CLIENT_DIST = path.resolve(__dirname, "../../client/dist");

const app = express();
const httpServer = createServer(app);
const io = new SocketIOServer(httpServer, {
  cors: { origin: "*" },
});

app.get("/healthz", (_req, res) => {
  res.json({ ok: true, sha: GIT_SHA });
});

app.use(express.static(CLIENT_DIST));
app.get("*", (_req, res) => {
  res.sendFile(path.join(CLIENT_DIST, "index.html"));
});

registerRoomHandlers(io);

httpServer.listen(PORT, () => {
  console.log(`[shuttle] server listening on :${PORT} (sha=${GIT_SHA})`);
});
