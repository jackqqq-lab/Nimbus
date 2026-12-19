import {
  BadRequestException,
  Controller,
  Get,
  Headers,
  HttpCode,
  Inject,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  Res,
} from "@nestjs/common";
import type { User } from "@nimbus/shared";
import type { Request, Response } from "express";
import { CurrentUser } from "../auth/auth.guard.js";
import { AssetsService } from "./assets.service.js";
import { encodedVideoPath, previewPath, thumbnailPath } from "./files.js";

// File turunan tidak pernah berubah untuk id yang sama, jadi aman disimpan browser.
const CACHE_FOREVER = "private, max-age=31536000, immutable";

function sendMedia(response: Response, path: string, contentType: string): void {
  response.sendFile(
    path,
    { dotfiles: "allow", cacheControl: false, headers: { "Content-Type": contentType, "Cache-Control": CACHE_FOREVER } },
    (error) => {
      if (!error || response.headersSent) return;
      response.removeHeader("Cache-Control");
      response.status(404).end();
    },
  );
}

function decodeFileName(header: string | undefined): string {
  try {
    if (header) return decodeURIComponent(header);
  } catch {
    // Ditangani oleh error di bawah.
  }
  throw new BadRequestException("Nama file tidak valid");
}

@Controller()
export class AssetsController {
  constructor(@Inject(AssetsService) private readonly assets: AssetsService) {}

  @Get("timeline/days")
  days(@CurrentUser() user: User) {
    return this.assets.days(user.id);
  }

  @Get("timeline/months/:month")
  month(@CurrentUser() user: User, @Param("month") month: string) {
    return this.assets.month(user.id, month);
  }

  /** Isi file dikirim langsung sebagai body, tanpa multipart. */
  @Post("assets")
  upload(
    @CurrentUser() user: User,
    @Req() request: Request,
    @Headers("x-file-name") fileName?: string,
    @Headers("x-last-modified") lastModified?: string,
  ) {
    if (!request.is("application/octet-stream")) throw new BadRequestException("Format upload tidak valid");
    const modified = new Date(Number(lastModified));
    const valid = lastModified && !Number.isNaN(modified.getTime());
    return this.assets.upload(user.id, decodeFileName(fileName), valid ? modified : new Date(), request);
  }

  @Get("assets/status")
  status(@CurrentUser() user: User) {
    return this.assets.status(user.id);
  }

  @HttpCode(204)
  @Post("assets/retry-failed")
  retryFailed(@CurrentUser() user: User) {
    return this.assets.retryFailed(user.id);
  }

  @Get("assets/:id")
  detail(@CurrentUser() user: User, @Param("id", ParseUUIDPipe) id: string) {
    return this.assets.detail(user.id, id);
  }

  @Get("assets/:id/thumbnail")
  async thumbnail(@CurrentUser() user: User, @Param("id", ParseUUIDPipe) id: string, @Res() response: Response) {
    await this.assets.findFile(user.id, id);
    sendMedia(response, thumbnailPath(id), "image/webp");
  }

  @Get("assets/:id/preview")
  async preview(@CurrentUser() user: User, @Param("id", ParseUUIDPipe) id: string, @Res() response: Response) {
    await this.assets.findFile(user.id, id);
    sendMedia(response, previewPath(id), "image/webp");
  }

  @Get("assets/:id/video")
  async video(@CurrentUser() user: User, @Param("id", ParseUUIDPipe) id: string, @Res() response: Response) {
    const { kind } = await this.assets.findFile(user.id, id);
    if (kind !== "video") throw new NotFoundException();
    sendMedia(response, encodedVideoPath(id), "video/mp4");
  }

  @Get("assets/:id/original")
  async original(@CurrentUser() user: User, @Param("id", ParseUUIDPipe) id: string, @Res() response: Response) {
    const { path, originalName } = await this.assets.findFile(user.id, id);
    response.download(path, originalName, { dotfiles: "allow" }, (error) => {
      if (error && !response.headersSent) response.status(404).end();
    });
  }
}
