import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Res,
} from "@nestjs/common";
import type { Album, User } from "@nimbus/shared";
import { and, eq, inArray, sql } from "drizzle-orm";
import type { Response } from "express";
import { filterAssets } from "../assets/filter.js";
import { originalFiles, sendZip } from "../assets/zip.js";
import { CurrentUser } from "../auth/auth.guard.js";
import { db } from "../db/client.js";
import { albumAssets, albums, assets } from "../db/schema.js";
import { readIds, readText } from "../http.js";

async function findAlbum(ownerId: string, id: string) {
  const [album] = await db
    .select()
    .from(albums)
    .where(and(eq(albums.id, id), eq(albums.ownerId, ownerId)));
  if (!album) throw new NotFoundException();
  return album;
}

@Controller("albums")
export class AlbumsController {
  @Get()
  list(@CurrentUser() user: User): Promise<Album[]> {
    return db
      .select({
        id: albums.id,
        name: albums.name,
        count: sql<number>`count(${assets.id})`.mapWith(Number),
        coverId: sql<
          string | null
        >`(array_agg(${assets.id} order by ${assets.takenLocal} desc) filter (where ${assets.id} is not null))[1]`,
      })
      .from(albums)
      .leftJoin(albumAssets, eq(albumAssets.albumId, albums.id))
      .leftJoin(assets, and(eq(assets.id, albumAssets.assetId), filterAssets(user.id, {})))
      .where(eq(albums.ownerId, user.id))
      .groupBy(albums.id)
      .orderBy(sql`lower(${albums.name})`);
  }

  @Post()
  async create(@CurrentUser() user: User, @Body("name") name: unknown) {
    const [album] = await db
      .insert(albums)
      .values({ ownerId: user.id, name: readText(name, "Album name") })
      .returning({ id: albums.id });
    return album;
  }

  @HttpCode(204)
  @Patch(":id")
  async rename(@CurrentUser() user: User, @Param("id", ParseUUIDPipe) id: string, @Body("name") name: unknown) {
    await findAlbum(user.id, id);
    await db
      .update(albums)
      .set({ name: readText(name, "Album name") })
      .where(eq(albums.id, id));
  }

  /** Only the album. The photos stay in the library. */
  @HttpCode(204)
  @Delete(":id")
  async remove(@CurrentUser() user: User, @Param("id", ParseUUIDPipe) id: string) {
    await findAlbum(user.id, id);
    await db.delete(albums).where(eq(albums.id, id));
  }

  @HttpCode(204)
  @Post(":id/assets")
  async add(@CurrentUser() user: User, @Param("id", ParseUUIDPipe) id: string, @Body("ids") ids: unknown) {
    await findAlbum(user.id, id);
    const owned = await db
      .select({ assetId: assets.id })
      .from(assets)
      .where(and(eq(assets.ownerId, user.id), eq(assets.isArchived, false), inArray(assets.id, readIds(ids))));
    if (owned.length > 0)
      await db
        .insert(albumAssets)
        .values(owned.map(({ assetId }) => ({ albumId: id, assetId })))
        .onConflictDoNothing();
  }

  @HttpCode(204)
  @Delete(":id/assets")
  async removeAssets(@CurrentUser() user: User, @Param("id", ParseUUIDPipe) id: string, @Body("ids") ids: unknown) {
    await findAlbum(user.id, id);
    await db.delete(albumAssets).where(and(eq(albumAssets.albumId, id), inArray(albumAssets.assetId, readIds(ids))));
  }

  @Get(":id/zip")
  async zip(
    @CurrentUser() user: User,
    @Param("id", ParseUUIDPipe) id: string,
    @Query("live") live: unknown,
    @Res() response: Response,
  ) {
    const { name } = await findAlbum(user.id, id);
    const items = await db
      .select({ id: assets.id })
      .from(assets)
      .where(filterAssets(user.id, { album: id }));
    sendZip(
      response,
      `${name}.zip`,
      await originalFiles(
        user.id,
        items.map((item) => item.id),
        live !== "0",
      ),
    );
  }
}
