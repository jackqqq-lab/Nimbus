import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  Res,
} from "@nestjs/common";
import type { User } from "@nimbus/shared";
import type { Request, Response } from "express";
import { sendZip } from "../assets/zip.js";
import { CurrentUser } from "../auth/auth.guard.js";
import { isUuid, readText } from "../http.js";
import {
  appendUpload,
  cleanName,
  createFolder,
  emptyDriveTrash,
  filesInside,
  listFolder,
  listTrash,
  locate,
  moveNode,
  purgeNode,
  restoreNode,
  startUpload,
  trashNode,
  uploadOffset,
} from "./drive.js";
import { sendDriveFile } from "./send-file.js";

function readParent(value: unknown): string | null {
  if (value === undefined || value === null || value === "") return null;
  if (!isUuid(value)) throw new BadRequestException("Folder tidak valid");
  return value;
}

@Controller("drive")
export class DriveController {
  @Get("folder")
  folder(@CurrentUser() user: User, @Query("id") id: unknown) {
    return listFolder(user.id, readParent(id));
  }

  @Get("trash")
  trash(@CurrentUser() user: User) {
    return listTrash(user.id);
  }

  @HttpCode(204)
  @Delete("trash")
  emptyTrash(@CurrentUser() user: User) {
    return emptyDriveTrash(user.id);
  }

  @Post("folders")
  createFolder(@CurrentUser() user: User, @Body() body: Record<string, unknown>) {
    return createFolder(user.id, readParent(body.parentId), cleanName(readText(body.name, "Nama folder")));
  }

  @HttpCode(204)
  @Patch("nodes/:id")
  move(@CurrentUser() user: User, @Param("id", ParseUUIDPipe) id: string, @Body() body: Record<string, unknown>) {
    return moveNode(user.id, id, {
      name: body.name === undefined ? undefined : cleanName(readText(body.name, "Nama")),
      parentId: body.parentId === undefined ? undefined : readParent(body.parentId),
    });
  }

  @HttpCode(204)
  @Post("nodes/:id/trash")
  trashNode(@CurrentUser() user: User, @Param("id", ParseUUIDPipe) id: string) {
    return trashNode(user.id, id);
  }

  @HttpCode(204)
  @Post("nodes/:id/restore")
  restore(@CurrentUser() user: User, @Param("id", ParseUUIDPipe) id: string) {
    return restoreNode(user.id, id);
  }

  @HttpCode(204)
  @Delete("nodes/:id")
  purge(@CurrentUser() user: User, @Param("id", ParseUUIDPipe) id: string) {
    return purgeNode(user.id, id);
  }

  @Get("nodes/:id/file")
  async file(
    @CurrentUser() user: User,
    @Param("id", ParseUUIDPipe) id: string,
    @Query("download") download: unknown,
    @Res() response: Response,
  ) {
    const { node, path } = await locate(user.id, id);
    if (node.isFolder) sendZip(response, `${node.name}.zip`, await filesInside(node, path));
    else sendDriveFile(response, path, node.name, download !== undefined);
  }

  @Post("uploads")
  startUpload(@CurrentUser() user: User, @Body() body: Record<string, unknown>) {
    const { size, folders } = body;
    if (!Number.isSafeInteger(size) || (size as number) < 0) throw new BadRequestException("Ukuran tidak valid");
    if (folders !== undefined && (!Array.isArray(folders) || folders.length > 50))
      throw new BadRequestException("Folder tidak valid");
    return startUpload({
      ownerId: user.id,
      parentId: readParent(body.parentId),
      folders: ((folders as unknown[]) ?? []).map((name) => cleanName(readText(name, "Nama folder"))),
      name: cleanName(readText(body.name, "Nama file", 255)),
      size: size as number,
    });
  }

  @Get("uploads/:id")
  uploadOffset(@CurrentUser() user: User, @Param("id", ParseUUIDPipe) id: string) {
    return uploadOffset(user.id, id);
  }

  @Patch("uploads/:id")
  append(
    @CurrentUser() user: User,
    @Param("id", ParseUUIDPipe) id: string,
    @Query("offset") offset: string,
    @Req() request: Request,
  ) {
    if (!request.is("application/octet-stream")) throw new BadRequestException("Format upload tidak valid");
    return appendUpload(user.id, id, Number(offset), request);
  }
}
