import { Module } from '@nestjs/common';
import { WillsController } from './wills.controller';
import { WillsService } from './wills.service';
import { WillsRepository } from './wills.repository';
import { InterviewService } from '../interview/interview.service';
import { WillDocumentService } from '../will-document/will-document.service';
import { AiModule } from '../ai/ai.module';

/**
 * Bundles everything that operates on a will: the repository (SQL),
 * the service (completion gating), the interview engine (Part 3) and
 * the PDF generator (Part 5). Kept in one module because they share
 * the WillsRepository and form one cohesive feature.
 */
@Module({
  imports: [AiModule],
  controllers: [WillsController],
  providers: [
    WillsService,
    WillsRepository,
    InterviewService,
    WillDocumentService,
  ],
})
export class WillsModule {}
