import { config as loadEnv } from "dotenv";
import { join } from "path";
import { Injectable } from "@nestjs/common";
import { PassportStrategy } from "@nestjs/passport";
import { ExtractJwt, Strategy } from "passport-jwt";

loadEnv({ path: join(__dirname, "..", "..", ".env") });

export interface JwtPayload {
  sub: string; // user id
  email: string;
}

/** Validates the Bearer token and attaches { userId, email } to req.user. */
@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor() {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: process.env.JWT_SECRET || "dev-secret",
    });
  }

  async validate(payload: JwtPayload) {
    return { userId: payload.sub, email: payload.email };
  }
}
