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
  Res,
} from "@nestjs/common";
import type { AnalysisStatus, Person, User } from "@nimbus/shared";
import { and, count, desc, eq, inArray, isNotNull, or, sql } from "drizzle-orm";
import type { Response } from "express";
import { previewPath } from "../assets/files.js";
import { filterAssets } from "../assets/filter.js";
import { CurrentUser } from "../auth/auth.guard.js";
import { db } from "../db/client.js";
import { assets, faces, people } from "../db/schema.js";
import { readIds, readText } from "../http.js";
import { cropFace } from "../worker/tools.js";
import { modelsInstalled } from "./models.js";

/** Orang yang baru muncul di satu foto biasanya hanya orang lewat. */
const MIN_PHOTOS = 2;

async function findPerson(ownerId: string, id: string) {
  const [person] = await db
    .select()
    .from(people)
    .where(and(eq(people.id, id), eq(people.ownerId, ownerId)));
  if (!person) throw new NotFoundException();
  return person;
}

@Controller("people")
export class PeopleController {
  @Get()
  list(@CurrentUser() user: User): Promise<Person[]> {
    const photos = sql<number>`count(distinct ${assets.id})`.mapWith(Number);
    return db
      .select({
        id: people.id,
        name: people.name,
        count: photos,
        faceId: sql<string>`(array_agg(${faces.id} order by ${faces.width} * ${faces.height} * ${faces.score} desc))[1]`,
      })
      .from(people)
      .innerJoin(faces, eq(faces.personId, people.id))
      .innerJoin(assets, eq(assets.id, faces.assetId))
      .where(and(eq(people.ownerId, user.id), filterAssets(user.id, {})))
      .groupBy(people.id)
      .having(or(isNotNull(people.name), sql`${photos} >= ${MIN_PHOTOS}`))
      .orderBy(desc(photos), people.id);
  }

  @Get("status")
  async status(@CurrentUser() user: User): Promise<AnalysisStatus> {
    const [row] = await db
      .select({ total: count(), done: count(assets.analyzedAt) })
      .from(assets)
      .where(filterAssets(user.id, { view: "all" }));
    return { installed: modelsInstalled(), ...row! };
  }

  /** Nama yang sudah dipakai berarti orang yang sama, jadi keduanya digabung. */
  @Patch(":id")
  async rename(
    @CurrentUser() user: User,
    @Param("id", ParseUUIDPipe) id: string,
    @Body("name") value: unknown,
  ): Promise<{ id: string }> {
    const name = readText(value, "Nama", 100);
    await findPerson(user.id, id);
    return db.transaction(async (tx) => {
      const [same] = await tx
        .select({ id: people.id })
        .from(people)
        .where(
          and(eq(people.ownerId, user.id), sql`lower(${people.name}) = lower(${name})`, sql`${people.id} <> ${id}`),
        );
      if (!same) {
        await tx.update(people).set({ name }).where(eq(people.id, id));
        return { id };
      }
      await tx.update(faces).set({ personId: same.id }).where(eq(faces.personId, id));
      await tx.delete(people).where(eq(people.id, id));
      return same;
    });
  }

  /** Semua wajah orang ini dipindah ke orang lain, lalu orang ini dihapus. Nama yang dipakai tetap milik tujuan. */
  @HttpCode(204)
  @Post(":id/merge")
  async merge(@CurrentUser() user: User, @Param("id", ParseUUIDPipe) id: string, @Body("targetId") targetId: unknown) {
    if (typeof targetId !== "string" || targetId === id) throw new NotFoundException();
    await findPerson(user.id, id);
    await findPerson(user.id, targetId);
    await db.transaction(async (tx) => {
      await tx.update(faces).set({ personId: targetId }).where(eq(faces.personId, id));
      await tx.delete(people).where(eq(people.id, id));
    });
  }

  /** Wajah di foto terpilih dipindah ke orang baru tanpa nama. */
  @HttpCode(204)
  @Post(":id/split")
  async split(@CurrentUser() user: User, @Param("id", ParseUUIDPipe) id: string, @Body("ids") value: unknown) {
    const ids = readIds(value);
    await findPerson(user.id, id);
    await db.transaction(async (tx) => {
      const [created] = await tx.insert(people).values({ ownerId: user.id }).returning({ id: people.id });
      await tx
        .update(faces)
        .set({ personId: created!.id })
        .where(and(eq(faces.personId, id), inArray(faces.assetId, ids)));
    });
  }

  /** Orang dihapus beserta pengelompokannya; foto tidak ikut terhapus, dan analisis wajah tidak membuatnya muncul lagi. */
  @HttpCode(204)
  @Delete(":id")
  async remove(@CurrentUser() user: User, @Param("id", ParseUUIDPipe) id: string) {
    await findPerson(user.id, id);
    await db.delete(people).where(eq(people.id, id));
  }

  @Get("faces/:id")
  async face(@CurrentUser() user: User, @Param("id", ParseUUIDPipe) id: string, @Res() response: Response) {
    const [face] = await db
      .select({ assetId: faces.assetId, x: faces.x, y: faces.y, width: faces.width, height: faces.height })
      .from(faces)
      .innerJoin(assets, eq(assets.id, faces.assetId))
      .where(and(eq(faces.id, id), filterAssets(user.id, {})));
    if (!face) throw new NotFoundException();
    const image = await cropFace(previewPath(face.assetId), face);
    response.set({ "Content-Type": "image/webp", "Cache-Control": "private, max-age=31536000, immutable" }).send(image);
  }
}
