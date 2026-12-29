import { BadRequestException, Body, Controller, Get, HttpCode, Inject, Post, Req, Res } from "@nestjs/common";
import type { AuthState, User } from "@nimbus/shared";
import type { Request, Response } from "express";
import { CurrentUser, Public, readSessionToken, SESSION_COOKIE } from "./auth.guard.js";
import { AuthService, SESSION_DAYS } from "./auth.service.js";

const COOKIE_OPTIONS = { httpOnly: true, secure: true, sameSite: "lax", path: "/" } as const;

function parseCredentials(body: unknown): { email: string; password: string } {
  const { email, password } = (body ?? {}) as Record<string, unknown>;
  if (typeof email !== "string" || typeof password !== "string" || password.length > 1024) {
    throw new BadRequestException("Email and password are required");
  }
  return { email: email.trim().toLowerCase(), password };
}

@Controller("auth")
export class AuthController {
  constructor(@Inject(AuthService) private readonly auth: AuthService) {}

  @Public()
  @Get("me")
  async me(@Req() request: Request): Promise<AuthState> {
    const token = readSessionToken(request);
    const user = token ? await this.auth.findUser(token) : null;
    return { user, needsSetup: user ? false : await this.auth.needsSetup() };
  }

  @Public()
  @Post("setup")
  async setup(@Body() body: unknown, @Res({ passthrough: true }) response: Response): Promise<User> {
    const { email, password } = parseCredentials(body);
    if (!/^\S+@\S+$/.test(email)) throw new BadRequestException("Invalid email");
    if (password.length < 10) throw new BadRequestException("Password must be at least 10 characters");

    const user = await this.auth.setup(email, password);
    await this.startSession(user, response);
    return user;
  }

  @Public()
  @HttpCode(200)
  @Post("login")
  async login(@Body() body: unknown, @Res({ passthrough: true }) response: Response): Promise<User> {
    const { email, password } = parseCredentials(body);
    const user = await this.auth.login(email, password);
    await this.startSession(user, response);
    return user;
  }

  @HttpCode(204)
  @Post("verify")
  verify(@CurrentUser() user: User, @Body("password") password: unknown): Promise<void> {
    if (typeof password !== "string" || password.length > 1024) throw new BadRequestException("Password is required");
    return this.auth.confirmPassword(user.id, password);
  }

  @HttpCode(204)
  @Post("logout")
  async logout(@Req() request: Request, @Res({ passthrough: true }) response: Response): Promise<void> {
    const token = readSessionToken(request);
    if (token) await this.auth.deleteSession(token);
    response.clearCookie(SESSION_COOKIE, COOKIE_OPTIONS);
  }

  private async startSession(user: User, response: Response): Promise<void> {
    const token = await this.auth.createSession(user.id);
    response.cookie(SESSION_COOKIE, token, { ...COOKIE_OPTIONS, maxAge: SESSION_DAYS * 24 * 60 * 60 * 1000 });
  }
}
