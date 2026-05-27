import {
  ConflictException,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Pool } from 'pg';
import * as bcrypt from 'bcryptjs';
import { PG_POOL } from '../database/database.module';
import { AuthCredentialsDto } from './auth.dto';

const BCRYPT_ROUNDS = 10;

@Injectable()
export class AuthService {
  constructor(
    @Inject(PG_POOL) private readonly pool: Pool,
    private readonly jwt: JwtService,
  ) {}

  /** Create an account. The raw password is never stored. */
  async signup(dto: AuthCredentialsDto) {
    const email = dto.email.toLowerCase().trim();

    const existing = await this.pool.query(
      'SELECT 1 FROM users WHERE email = $1',
      [email],
    );
    if (existing.rowCount) {
      throw new ConflictException('An account with that email already exists');
    }

    const hash = await bcrypt.hash(dto.password, BCRYPT_ROUNDS);
    const { rows } = await this.pool.query(
      'INSERT INTO users (email, password_hash) VALUES ($1, $2) RETURNING id, email',
      [email, hash],
    );
    return this.issueToken(rows[0].id, rows[0].email);
  }

  /** Verify credentials and hand back a fresh JWT. */
  async login(dto: AuthCredentialsDto) {
    const email = dto.email.toLowerCase().trim();
    const { rows } = await this.pool.query(
      'SELECT id, email, password_hash FROM users WHERE email = $1',
      [email],
    );
    const user = rows[0];

    // Same generic error whether the email is unknown or the
    // password is wrong -- avoids leaking which emails exist.
    if (!user || !(await bcrypt.compare(dto.password, user.password_hash))) {
      throw new UnauthorizedException('Invalid email or password');
    }
    return this.issueToken(user.id, user.email);
  }

  private issueToken(userId: string, email: string) {
    const token = this.jwt.sign({ sub: userId, email });
    return { accessToken: token, user: { id: userId, email } };
  }
}
