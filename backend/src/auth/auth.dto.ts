import { IsEmail, IsString, MinLength } from 'class-validator';

export class AuthCredentialsDto {
  @IsEmail({}, { message: 'A valid email is required' })
  email: string;

  // 8+ chars keeps the demo simple but not trivially weak.
  @IsString()
  @MinLength(8, { message: 'Password must be at least 8 characters' })
  password: string;
}
