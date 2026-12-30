import "reflect-metadata";
import { Module } from "@nestjs/common";
import { APP_GUARD, NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { AssetsController } from "./assets/assets.controller.js";
import { AssetsService, QUEUE } from "./assets/assets.service.js";
import { AlbumsController } from "./library/albums.controller.js";
import { LibraryController } from "./library/library.controller.js";
import { ImportsController } from "./imports/imports.controller.js";
import { DriveController } from "./drive/drive.controller.js";
import { PeopleController } from "./ai/people.controller.js";
import { SharesController } from "./share/shares.controller.js";
import { BackupController } from "./backup/backup.controller.js";
import { HealthController } from "./health.controller.js";
import { StorageController } from "./storage/storage.controller.js";
import { SystemController } from "./system/system.controller.js";
import { AuthController } from "./auth/auth.controller.js";
import { AuthGuard } from "./auth/auth.guard.js";
import { AuthService } from "./auth/auth.service.js";
import { config } from "./config.js";
import { startQueue } from "./queue.js";
import { proxyWebSockets, webProxy } from "./web-proxy.js";

@Module({
  controllers: [
    AuthController,
    AssetsController,
    LibraryController,
    AlbumsController,
    ImportsController,
    DriveController,
    SharesController,
    PeopleController,
    StorageController,
    BackupController,
    HealthController,
    SystemController,
  ],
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
// An id list from a selection of thousands of photos exceeds the default 100 KB limit.
app.useBodyParser("json", { limit: "2mb" });
app.useBodyParser("urlencoded", { limit: "2mb", extended: false });

const server = app.getHttpServer();
// A large video upload may take long, as long as the data keeps flowing.
server.requestTimeout = 0;
server.timeout = 5 * 60 * 1000;
proxyWebSockets(server);

await app.listen(config.port, "127.0.0.1");
console.log(`Nimbus ready at http://localhost:${config.port}`);
