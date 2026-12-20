import { BadRequestException, Body, Controller, Delete, Get, HttpCode, Inject, Post, Query, Res } from "@nestjs/common";
import type { LibraryAction, User } from "@nimbus/shared";
import type { Response } from "express";
import { originalFiles, sendZip } from "../assets/zip.js";
import { AuthService } from "../auth/auth.service.js";
import { CurrentUser } from "../auth/auth.guard.js";
import { readIds } from "../http.js";
import { applyAction, cameras, deleteFailed, emptyTrash, mapPoints, memories, storage } from "./library.js";

@Controller("library")
export class LibraryController {
  constructor(@Inject(AuthService) private readonly auth: AuthService) {}

  /** Hapus permanen selalu meminta password, supaya sesi yang tertinggal terbuka tidak bisa menghapus semuanya. */
  private confirm(user: User, password: unknown) {
    return this.auth.confirmPassword(user.id, typeof password === "string" ? password : "");
  }

  @HttpCode(204)
  @Post("actions")
  async action(
    @CurrentUser() user: User,
    @Body("action") action: LibraryAction,
    @Body("ids") ids: unknown,
    @Body("password") password: unknown,
  ) {
    if (action === "purge") await this.confirm(user, password);
    return applyAction(user.id, action, readIds(ids));
  }

  /** Dipanggil lewat form biasa, supaya browser menyimpan unduhannya langsung ke disk. */
  @Post("zip")
  async zip(@CurrentUser() user: User, @Body("ids") ids: unknown, @Res() response: Response) {
    sendZip(response, "Nimbus.zip", await originalFiles(user.id, readIds(ids)));
  }

  @HttpCode(204)
  @Delete("trash")
  async emptyTrash(@CurrentUser() user: User, @Body("password") password: unknown) {
    await this.confirm(user, password);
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
