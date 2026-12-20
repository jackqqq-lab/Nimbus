import { BadRequestException, Body, Controller, Delete, Get, HttpCode, Post, Query, Res } from "@nestjs/common";
import type { LibraryAction, User } from "@nimbus/shared";
import type { Response } from "express";
import { originalFiles, sendZip } from "../assets/zip.js";
import { CurrentUser } from "../auth/auth.guard.js";
import { readIds } from "../http.js";
import { applyAction, cameras, deleteFailed, emptyTrash, mapPoints, memories, storage } from "./library.js";

@Controller("library")
export class LibraryController {
  @HttpCode(204)
  @Post("actions")
  action(@CurrentUser() user: User, @Body("action") action: LibraryAction, @Body("ids") ids: unknown) {
    return applyAction(user.id, action, readIds(ids));
  }

  /** Dipanggil lewat form biasa, supaya browser menyimpan unduhannya langsung ke disk. */
  @Post("zip")
  async zip(@CurrentUser() user: User, @Body("ids") ids: unknown, @Res() response: Response) {
    sendZip(response, "Nimbus.zip", await originalFiles(user.id, readIds(ids)));
  }

  @HttpCode(204)
  @Delete("trash")
  emptyTrash(@CurrentUser() user: User) {
    return emptyTrash(user.id);
  }

  @HttpCode(204)
  @Delete("failed")
  deleteFailed(@CurrentUser() user: User) {
    return deleteFailed(user.id);
  }

  @Get("memories")
  memories(@CurrentUser() user: User, @Query("today") today: unknown) {
    if (typeof today !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(today))
      throw new BadRequestException("Tanggal tidak valid");
    return memories(user.id, today);
  }

  @Get("map")
  map(@CurrentUser() user: User) {
    return mapPoints(user.id);
  }

  @Get("cameras")
  cameras(@CurrentUser() user: User) {
    return cameras(user.id);
  }

  @Get("storage")
  storage(@CurrentUser() user: User) {
    return storage(user.id);
  }
}
