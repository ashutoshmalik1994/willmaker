import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { ValidationPipe, Logger } from '@nestjs/common';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  // CORS so the Next.js frontend can call the API in dev.
  app.enableCors({ origin: true, credentials: true });

  // Global validation: DTOs are enforced, unknown props stripped.
  app.useGlobalPipes(
    new ValidationPipe({ whitelist: true, transform: true }),
  );

  app.setGlobalPrefix('api');

  const port = Number(process.env.BACKEND_PORT) || 3001;
  await app.listen(port);
  new Logger('Bootstrap').log(`Backend listening on http://localhost:${port}/api`);
}
bootstrap();
