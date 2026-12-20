import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
} from "@nestjs/common";
import type { User } from "@nimbus/shared";
import { CurrentUser } from "../auth/auth.guard.js";
import { isUuid } from "../http.js";
import { createLink, listLinks, revokeLink } from "./links.js";

@Controller("shares")
export class SharesController {
  @Get()
  list(@CurrentUser() user: User) {
    return listLinks(user.id);
  }

  @Post()
  create(@CurrentUser() user: User, @Body() body: Record<string, unknown>) {
    const { albumId, nodeId, assetId, days, password, allowDownload } = body;
    if (!isUuid(albumId) && !isUuid(nodeId) && !isUuid(assetId))
      throw new BadRequestException("Pilih album, foto, atau file yang dibagikan");
    if (password && typeof password !== "string") throw new BadRequestException("Password tidak valid");
    return createLink(user.id, {
      albumId: isUuid(albumId) ? albumId : undefined,
      nodeId: isUuid(nodeId) ? nodeId : undefined,
      assetId: isUuid(assetId) ? assetId : undefined,
      days: Number(days),
      password: (password as string) || null,
      allowDownload: allowDownload !== false,
    });
  }

  @HttpCode(204)
  @Delete(":id")
  revoke(@CurrentUser() user: User, @Param("id", ParseUUIDPipe) id: string) {
    return revokeLink(user.id, id);
  }
}
