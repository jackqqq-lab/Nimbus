import "reflect-metadata";
import { Module } from "@nestjs/common";
import { APP_GUARD, NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { AssetsController } from "./assets/assets.controller.js";
import { AssetsService, QUEUE } from "./assets/assets.service.js";
import { AuthController } from "./auth/auth.controller.js";
import { AuthGuard } from "./auth/auth.guard.js";
import { AuthService } from "./auth/auth.service.js";
import { config } from "./config.js";
import { startQueue } from "./queue.js";
import { proxyWebSockets, webProxy } from "./web-proxy.js";

@Module({
  controllers: [AuthController, AssetsController],
  providers: [
    AuthService,
    AssetsService,
    { provide: QUEUE, useFactory: startQueue },
    { provide: APP_GUARD, useClass: AuthGuard },
  ],
})
class AppModule {}

const app = await NestFactory.create<NestExpressApplication>(AppModule, { logger: ["error", "warn"] });
app.setGlobalPrefix("api");
app.disable("x-powered-by");
app.use(webProxy);

const server = app.getHttpServer();
// Upload video besar boleh lama, asalkan datanya masih mengalir.
server.requestTimeout = 0;
server.timeout = 5 * 60 * 1000;
proxyWebSockets(server);

await app.listen(config.port, "127.0.0.1");
console.log(`Nimbus siap di http://localhost:${config.port}`);
