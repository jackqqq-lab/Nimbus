import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  Inject,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  Res,
} from "@nestjs/common";
import type { User } from "@nimbus/shared";
import type { Request, Response } from "express";
import { randomUUID } from "node:crypto";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, parse } from "node:path";
import { isH264Mp4, makeJpeg, readMetadata } from "../worker/tools.js";
import { CurrentUser } from "../auth/auth.guard.js";
import { AssetsService } from "./assets.service.js";
import { encodedVideoPath, previewPath, thumbnailPath } from "./files.js";
import { type Filter, parseFilter } from "./filter.js";
import { sendMedia } from "./send-media.js";
import { sendZip } from "./zip.js";

function decodeFileName(header: string | undefined): string {
  try {
    if (header) return decodeURIComponent(header);
  } catch {
    // Handled by the error below.
  }
  throw new BadRequestException("Invalid file name");
}

@Controller()
export class AssetsController {
  constructor(@Inject(AssetsService) private readonly assets: AssetsService) {}

  @Get("timeline/days")
  async days(@CurrentUser() user: User, @Query() query: Record<string, unknown>) {
    return this.assets.days(user.id, parseFilter(query));
  }

  @Get("timeline/months/:month")
  async month(@CurrentUser() user: User, @Param("month") month: string, @Query() query: Record<string, unknown>) {
    return this.assets.month(user.id, month, parseFilter(query));
  }

  /** The file contents are sent directly as the body, without multipart. */
  @Post("assets")
  upload(
    @CurrentUser() user: User,
    @Req() request: Request,
    @Headers("x-file-name") fileName?: string,
    @Headers("x-last-modified") lastModified?: string,
  ) {
    if (!request.is("application/octet-stream")) throw new BadRequestException("Invalid upload format");
    const modified = new Date(Number(lastModified));
    const valid = lastModified && !Number.isNaN(modified.getTime());
    return this.assets.upload(user.id, decodeFileName(fileName), valid ? modified : new Date(), request);
  }

  @Get("assets/status")
  status(@CurrentUser() user: User) {
    return this.assets.status(user.id);
  }

  @HttpCode(204)
  @Post("assets/stop-processing")
  stopProcessing(@CurrentUser() user: User) {
    return this.assets.stopProcessing(user.id);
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

  @Get("assets/:id/live-candidates")
  liveCandidates(@CurrentUser() user: User, @Param("id", ParseUUIDPipe) id: string) {
    return this.assets.liveCandidates(user.id, id);
  }

  @HttpCode(204)
  @Post("assets/:id/live")
  linkLive(
    @CurrentUser() user: User,
    @Param("id", ParseUUIDPipe) id: string,
    @Body("otherId", ParseUUIDPipe) otherId: string,
  ) {
    return this.assets.linkLive(user.id, id, otherId);
  }

  @HttpCode(204)
  @Delete("assets/:id/live")
  unlinkLive(@CurrentUser() user: User, @Param("id", ParseUUIDPipe) id: string) {
    return this.assets.unlinkLive(user.id, id);
  }

  @Get("assets/:id/live-pair")
  async livePair(@CurrentUser() user: User, @Param("id", ParseUUIDPipe) id: string, @Res() response: Response) {
    const { name, files } = await this.assets.livePair(user.id, id);
    sendZip(response, name, files);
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

  /** The most compatible download: JPEG for photos, MP4 H.264 for videos. If the original file is already that, it is sent as is. */
  @Get("assets/:id/compatible")
  async compatible(@CurrentUser() user: User, @Param("id", ParseUUIDPipe) id: string, @Res() response: Response) {
    const { kind, path, originalName } = await this.assets.findFile(user.id, id);
    const base = parse(originalName).name;
    const done = (error?: Error | null) => {
      if (error && !response.headersSent) response.status(404).end();
    };
    if (kind === "video") {
      if (await isH264Mp4(path)) return void response.download(path, originalName, { dotfiles: "allow" }, done);
      return void response.download(encodedVideoPath(id), `${base}.mp4`, { dotfiles: "allow" }, done);
    }
    if (/\.jpe?g$/i.test(originalName)) return void response.download(path, originalName, { dotfiles: "allow" }, done);

    const output = join(tmpdir(), `nimbus-${randomUUID()}.jpg`);
    try {
      await makeJpeg(path, (await readMetadata(path)).displayP3, output);
    } catch {
      await rm(output, { force: true });
      throw new NotFoundException();
    }
    response.download(output, `${base}.jpg`, (error) => {
      done(error);
      void rm(output, { force: true });
    });
  }

  @Get("assets/:id/original")
  async original(@CurrentUser() user: User, @Param("id", ParseUUIDPipe) id: string, @Res() response: Response) {
    const { path, originalName } = await this.assets.findFile(user.id, id);
    response.download(path, originalName, { dotfiles: "allow" }, (error) => {
      if (error && !response.headersSent) response.status(404).end();
    });
  }
}
