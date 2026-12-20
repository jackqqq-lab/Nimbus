import { createHash, randomBytes } from "node:crypto";
import { HttpException, Injectable } from "@nestjs/common";
import type { User } from "@nimbus/shared";
import { and, eq, gt, lt, sql } from "drizzle-orm";
import { db } from "../db/client.js";
import { sessions, users } from "../db/schema.js";
import { hashPassword, verifyPassword } from "./password.js";

export const SESSION_DAYS = 30;

const MAX_FAILURES = 5;
const LOCK_MS = 60_000;
// Dipakai saat email tidak dikenal, supaya waktu responsnya sama dengan password salah.
const dummyHash = hashPassword(randomBytes(16).toString("hex"));

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

@Injectable()
export class AuthService {
  private failures = 0;
  private lockedUntil = 0;

  async needsSetup(): Promise<boolean> {
    const found = await db.select({ id: users.id }).from(users).limit(1);
    return found.length === 0;
  }

  /** Membuat satu-satunya akun. Gagal kalau akun sudah ada. */
  async setup(email: string, password: string): Promise<User> {
    const passwordHash = await hashPassword(password);
    return db.transaction(async (tx) => {
      await tx.execute(sql`LOCK TABLE ${users} IN EXCLUSIVE MODE`);
      const existing = await tx.select({ id: users.id }).from(users).limit(1);
      if (existing.length > 0) throw new HttpException("Akun sudah dibuat", 409);

      const [user] = await tx.insert(users).values({ email, passwordHash }).returning({ id: users.id, email: users.email });
      return user!;
    });
  }

  async login(email: string, password: string): Promise<User> {
    if (Date.now() < this.lockedUntil) throw new HttpException("Terlalu banyak percobaan", 429);

    const [user] = await db.select().from(users).where(eq(users.email, email));
    const valid = await verifyPassword(password, user?.passwordHash ?? (await dummyHash));
    if (!user || !valid) {
      this.failures++;
      if (this.failures >= MAX_FAILURES) {
        this.failures = 0;
        this.lockedUntil = Date.now() + LOCK_MS;
      }
      throw new HttpException("Email atau password salah", 401);
    }

    this.failures = 0;
    return { id: user.id, email: user.email };
  }

  /** Memastikan password milik pemilik akun yang sedang masuk, untuk halaman dan aksi yang dikunci. */
  async confirmPassword(userId: string, password: string): Promise<void> {
    if (Date.now() < this.lockedUntil) throw new HttpException("Terlalu banyak percobaan", 429);
    const [user] = await db.select({ hash: users.passwordHash }).from(users).where(eq(users.id, userId));
    if (!user || !(await verifyPassword(password, user.hash))) {
      if (++this.failures >= MAX_FAILURES) {
        this.failures = 0;
        this.lockedUntil = Date.now() + LOCK_MS;
      }
      throw new HttpException("Password salah", 401);
    }
    this.failures = 0;
  }

  async createSession(userId: string): Promise<string> {
    await db.delete(sessions).where(lt(sessions.expiresAt, new Date()));

    const token = randomBytes(32).toString("base64url");
    const expiresAt = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000);
    await db.insert(sessions).values({ tokenHash: hashToken(token), userId, expiresAt });
    return token;
  }

  async findUser(token: string): Promise<User | null> {
    const [user] = await db
      .select({ id: users.id, email: users.email })
      .from(sessions)
      .innerJoin(users, eq(users.id, sessions.userId))
      .where(and(eq(sessions.tokenHash, hashToken(token)), gt(sessions.expiresAt, new Date())));
    return user ?? null;
  }

  async deleteSession(token: string): Promise<void> {
    await db.delete(sessions).where(eq(sessions.tokenHash, hashToken(token)));
  }
}
