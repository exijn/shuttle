import type { Server as SocketIOServer, Socket } from "socket.io";

/**
 * 방 관리는 Milestone 3(온라인 1:1)에서 본격적으로 구현한다.
 * Milestone 1에서는 연결 로그만 남겨 소켓 서버가 살아있는지 확인한다.
 */
export function registerRoomHandlers(io: SocketIOServer): void {
  io.on("connection", (socket: Socket) => {
    console.log(`[shuttle] socket connected: ${socket.id}`);
    socket.on("disconnect", () => {
      console.log(`[shuttle] socket disconnected: ${socket.id}`);
    });
  });
}
