import {
  createParamDecorator,
  ExecutionContext,
  Injectable,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';

/** Drop-in guard: @UseGuards(JwtAuthGuard) protects a route. */
@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {}

/** Pulls the authenticated user out of the request. */
export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): { userId: string; email: string } => {
    return ctx.switchToHttp().getRequest().user;
  },
);
