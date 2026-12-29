import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
} from "@nestjs/common";
import type { ImportRun, ImportSource, User } from "@nimbus/shared";
import { and, desc, eq, inArray } from "drizzle-orm";
import { isAbsolute, normalize } from "node:path";
import type { PgBoss } from "pg-boss";
import { QUEUE } from "../assets/assets.service.js";
import { CurrentUser } from "../auth/auth.guard.js";
import { db } from "../db/client.js";
import { importRuns } from "../db/schema.js";
import { readText } from "../http.js";
import { enqueueImport } from "../queue.js";
import { icloudState, saveIcloudSettings } from "./icloud.js";

/** Doesn't make a second queue entry if the same import is still running. */
export async function requestImport(
  boss: PgBoss,
  ownerId: string,
  source: ImportSource,
  path: string | null = null,
): Promise<boolean> {
  const active = await db
    .select({ path: importRuns.path })
    .from(importRuns)
    .where(and(eq(importRuns.source, source), inArray(importRuns.status, ["queued", "running"])));
  if (active.some((run) => run.path === path)) return false;
  const [run] = await db.insert(importRuns).values({ ownerId, source, path }).returning({ id: importRuns.id });
  await enqueueImport(boss, run!.id);
  return true;
}

@Controller("imports")
export class ImportsController {
  constructor(@Inject(QUEUE) private readonly boss: PgBoss) {}

  @Get()
  async list(@CurrentUser() user: User): Promise<ImportRun[]> {
    const rows = await db
      .select()
      .from(importRuns)
      .where(eq(importRuns.ownerId, user.id))
      .orderBy(desc(importRuns.createdAt))
      .limit(20);
    return rows.map(({ ownerId: _, createdAt, finishedAt, ...run }) => ({
      ...run,
      createdAt: createdAt.toISOString(),
      finishedAt: finishedAt?.toISOString() ?? null,
    }));
  }

  @HttpCode(202)
  @Post("folder")
  async folder(@CurrentUser() user: User, @Body("path") input: unknown) {
    // Windows copies a path with quotes through "Copy as path".
    const path = normalize(readText(input, "Location", 1000).replace(/^"(.*)"$/, "$1"));
    if (!isAbsolute(path)) throw new BadRequestException("Enter the full location, for example D:\\Downloads");
    if (!(await requestImport(this.boss, user.id, "folder", path)))
      throw new ConflictException("This import is still running");
  }

  /** Files that were already imported are kept. The worker stops after reading this status. */
  @HttpCode(204)
  @Post(":id/cancel")
  async cancel(@CurrentUser() user: User, @Param("id", ParseUUIDPipe) id: string) {
    const cancelled = await db
      .update(importRuns)
      .set({ status: "cancelled", finishedAt: new Date() })
      .where(
        and(eq(importRuns.id, id), eq(importRuns.ownerId, user.id), inArray(importRuns.status, ["queued", "running"])),
      )
      .returning({ id: importRuns.id });
    if (cancelled.length === 0) throw new ConflictException("This import is no longer running");
  }

  @Get("icloud")
  icloud() {
    return icloudState();
  }

  @HttpCode(204)
  @Put("icloud")
  async saveIcloud(@Body() body: Record<string, unknown>) {
    const username = readText(body.username, "Email Apple").toLowerCase();
    if (!/^[\w.+][\w.+-]*@[\w-]+(\.[\w-]+)+$/.test(username)) throw new BadRequestException("Invalid Apple email");
    await saveIcloudSettings({ username, enabled: body.enabled === true });
  }

  @HttpCode(202)
  @Post("icloud")
  async runIcloud(@CurrentUser() user: User) {
    if (!(await requestImport(this.boss, user.id, "icloud"))) throw new ConflictException("This import is still running");
  }
}
