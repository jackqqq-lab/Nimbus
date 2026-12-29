import {
  type CanActivate,
  createParamDecorator,
  type ExecutionContext,
  Inject,
  Injectable,
  SetMetadata,
  UnauthorizedException,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import type { User } from "@nimbus/shared";
import type { Request } from "express";
import { AuthService } from "./auth.service.js";

export const SESSION_COOKIE = "nimbus_session";

const PUBLIC = "public";
export const Public = () => SetMetadata(PUBLIC, true);

type RequestWithUser = Request & { user?: User };

export const CurrentUser = createParamDecorator(
  (_: unknown, context: ExecutionContext) => context.switchToHttp().getRequest<RequestWithUser>().user,
);

export function readSessionToken(request: Request): string | null {
  const match = request.headers.cookie?.match(new RegExp(`(?:^|;\\s*)${SESSION_COOKIE}=([\\w-]+)`));
  return match?.[1] ?? null;
}

/** Every route requires login, except those marked @Public(). */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(AuthService) private readonly auth: AuthService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (this.reflector.get<boolean>(PUBLIC, context.getHandler())) return true;

    const request = context.switchToHttp().getRequest<RequestWithUser>();
    const token = readSessionToken(request);
    const user = token ? await this.auth.findUser(token) : null;
    if (!user) throw new UnauthorizedException();

    request.user = user;
    return true;
  }
}
