import { config as loadEnv } from "dotenv";
import { join } from "path";
import { Body, Controller, Post } from "@nestjs/common";
import { Module } from "@nestjs/common";
import { JwtModule } from "@nestjs/jwt";
import { PassportModule } from "@nestjs/passport";
import { AuthService } from "./auth.service";
import { AuthCredentialsDto } from "./auth.dto";
import { JwtStrategy } from "./jwt.strategy";

loadEnv({ path: join(__dirname, "..", "..", ".env") });

@Controller("auth")
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Post("signup")
  signup(@Body() dto: AuthCredentialsDto) {
    return this.auth.signup(dto);
  }

  @Post("login")
  login(@Body() dto: AuthCredentialsDto) {
    return this.auth.login(dto);
  }
}

@Module({
  imports: [
    PassportModule,
    JwtModule.register({
      secret: process.env.JWT_SECRET || "dev-secret",
      signOptions: { expiresIn: process.env.JWT_EXPIRES_IN || "2h" },
    }),
  ],
  controllers: [AuthController],
  providers: [AuthService, JwtStrategy],
  exports: [JwtStrategy, PassportModule, JwtModule],
})
export class AuthModule {}
