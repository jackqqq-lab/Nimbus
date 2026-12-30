import { access } from "node:fs/promises";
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
import type { AnalysisStatus, Person, PersonSuggestion, User } from "@nimbus/shared";
import { and, count, desc, eq, inArray, isNotNull, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type { Response } from "express";
import { previewPath } from "../assets/files.js";
import { filterAssets } from "../assets/filter.js";
import { CurrentUser } from "../auth/auth.guard.js";
import { db } from "../db/client.js";
import { assets, faces, people, personSuggestions } from "../db/schema.js";
import { readIds, readText } from "../http.js";
import { cropFace } from "../worker/tools.js";
import { activeFaceModel } from "./active.js";
import { installModels, installState } from "./install.js";
import { FACE_MODEL, modelsInstalled } from "./models.js";

/** A person who appears in only one photo is usually a passer-by. */
const MIN_PHOTOS = 2;

async function findPerson(ownerId: string, id: string) {
  const [person] = await db
    .select()
    .from(people)
    .where(and(eq(people.id, id), eq(people.ownerId, ownerId)));
  if (!person) throw new NotFoundException();
  return person;
}

/** All of this person's faces move to another person, then this person is deleted. */
async function mergeInto(tx: Pick<typeof db, "update" | "delete">, id: string, targetId: string) {
  await tx.update(faces).set({ personId: targetId }).where(eq(faces.personId, id));
  await tx.delete(people).where(eq(people.id, id));
}

@Controller("people")
export class PeopleController {
  @Get()
  async list(@CurrentUser() user: User): Promise<Person[]> {
    const model = await activeFaceModel();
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
      .where(and(eq(people.ownerId, user.id), eq(faces.model, model), filterAssets(user.id, {})))
      .groupBy(people.id)
      .having(or(isNotNull(people.name), sql`${photos} >= ${MIN_PHOTOS}`))
      .orderBy(desc(photos), people.id);
  }

  @Get("status")
  async status(@CurrentUser() user: User): Promise<AnalysisStatus> {
    const [row] = await db
      .select({ total: count(), done: sql<number>`count(*) filter (where ${assets.facesModel} = ${FACE_MODEL})`.mapWith(Number) })
      .from(assets)
      .where(filterAssets(user.id, { view: "all" }));
    return { installed: modelsInstalled(), ...installState(), ...row! };
  }

  /** The Scan faces button: downloads the models if they are missing. Photos are then analyzed in the background by the worker. */
  @HttpCode(204)
  @Post("scan")
  scan() {
    installModels();
  }

  /** New groups that might be a person who already has a name. The user decides. */
  @Get("suggestions")
  async suggestions(@CurrentUser() user: User): Promise<PersonSuggestion[]> {
    const candidate = alias(people, "candidate");
    return db
      .select({
        id: personSuggestions.id,
        personId: personSuggestions.personId,
        candidateId: personSuggestions.candidateId,
        name: sql<string>`${candidate.name}`,
        faceId: sql<string>`(array_agg(${faces.id} order by ${faces.width} * ${faces.height} * ${faces.score} desc))[1]`,
      })
      .from(personSuggestions)
      .innerJoin(people, eq(people.id, personSuggestions.personId))
      .innerJoin(candidate, eq(candidate.id, personSuggestions.candidateId))
      .innerJoin(faces, eq(faces.personId, people.id))
      .where(and(eq(people.ownerId, user.id), isNotNull(candidate.name)))
      .groupBy(personSuggestions.id, candidate.name);
  }

  /** "Yes, this is that person": the group joins the named person. */
  @HttpCode(204)
  @Post("suggestions/:id/accept")
  async accept(@CurrentUser() user: User, @Param("id", ParseUUIDPipe) id: string) {
    const [suggestion] = await db
      .select({ personId: personSuggestions.personId, candidateId: personSuggestions.candidateId })
      .from(personSuggestions)
      .innerJoin(people, eq(people.id, personSuggestions.personId))
      .where(and(eq(personSuggestions.id, id), eq(people.ownerId, user.id)));
    if (!suggestion) throw new NotFoundException();
    await db.transaction((tx) => mergeInto(tx, suggestion.personId, suggestion.candidateId));
  }

  /** "No, it isn't": the suggestion is dropped and the group stays as it is. */
  @HttpCode(204)
  @Delete("suggestions/:id")
  async dismiss(@CurrentUser() user: User, @Param("id", ParseUUIDPipe) id: string) {
    const owned = db.select({ id: people.id }).from(people).where(and(eq(people.id, personSuggestions.personId), eq(people.ownerId, user.id)));
    const gone = await db
      .delete(personSuggestions)
      .where(and(eq(personSuggestions.id, id), sql`exists (${owned})`))
      .returning({ id: personSuggestions.id });
    if (gone.length === 0) throw new NotFoundException();
  }

  /** A name that is already used means the same person, so the two are merged. */
  @Patch(":id")
  async rename(
    @CurrentUser() user: User,
    @Param("id", ParseUUIDPipe) id: string,
    @Body("name") value: unknown,
  ): Promise<{ id: string }> {
    const name = readText(value, "Name", 100);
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
      await mergeInto(tx, id, same.id);
      return same;
    });
  }

  /** All of this person's faces move to another person, then this person is deleted. The name in use stays with the target. */
  @HttpCode(204)
  @Post(":id/merge")
  async merge(@CurrentUser() user: User, @Param("id", ParseUUIDPipe) id: string, @Body("targetId") targetId: unknown) {
    if (typeof targetId !== "string" || targetId === id) throw new NotFoundException();
    await findPerson(user.id, id);
    await findPerson(user.id, targetId);
    await db.transaction((tx) => mergeInto(tx, id, targetId));
  }

  /** The faces in the selected photos move to a new person without a name. */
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

  /** The person is deleted along with their grouping; the photos are not deleted, and face analysis won't make them reappear. */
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
    // A preview missing from disk isn't the server's fault, so answer 404 instead of a raw ffmpeg error.
    const preview = previewPath(face.assetId);
    await access(preview).catch(() => {
      throw new NotFoundException();
    });
    const image = await cropFace(preview, face);
    response.set({ "Content-Type": "image/webp", "Cache-Control": "private, max-age=31536000, immutable" }).send(image);
  }
}
