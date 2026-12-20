import { Body, Controller, Delete, Get, HttpCode, Post } from "@nestjs/common";
import { currentJob, deleteLeftover, dismissJob, startMove, storageLocation } from "./storage.js";

@Controller("storage")
export class StorageController {
  @Get()
  location() {
    return storageLocation();
  }

  /** Ringan, supaya bisa ditanyakan terus dari halaman mana pun selama pemindahan. */
  @Get("job")
  job() {
    return currentJob() ?? { phase: "idle" };
  }

  @HttpCode(202)
  @Post("move")
  move(@Body("path") path: unknown) {
    return startMove(path);
  }

  @HttpCode(204)
  @Delete("job")
  dismiss() {
    dismissJob();
  }

  @HttpCode(204)
  @Delete("old")
  deleteOld() {
    return deleteLeftover();
  }
}
