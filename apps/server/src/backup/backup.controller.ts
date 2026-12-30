import { Body, Controller, Get, HttpCode, Post, Put } from "@nestjs/common";
import { backupState, requestBackup, saveBackupSettings } from "./backup.js";

/** Backups are optional: nothing happens until a folder is chosen here. */
@Controller("backup")
export class BackupController {
  @Get()
  state() {
    return backupState();
  }

  @HttpCode(204)
  @Put()
  save(@Body() body: Record<string, unknown>) {
    return saveBackupSettings(body);
  }

  /** Only records the request. The worker is a separate process and starts the backup within a minute. */
  @HttpCode(202)
  @Post("run")
  run(@Body("verify") verify: unknown) {
    return requestBackup(verify === true);
  }
}
