import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  Post,
  Res,
  UseGuards,
} from '@nestjs/common';
import { Response } from 'express';
import { JwtAuthGuard, CurrentUser } from '../auth/jwt-auth.guard';
import { WillsService } from './wills.service';
import { WillsRepository } from './wills.repository';
import { InterviewService } from '../interview/interview.service';
import { WillDocumentService } from '../will-document/will-document.service';
import { validateWill } from './validity';

/**
 * Every route here is behind JwtAuthGuard and every will action
 * re-checks ownership in the service layer.
 */
@Controller('wills')
@UseGuards(JwtAuthGuard)
export class WillsController {
  constructor(
    private readonly wills: WillsService,
    private readonly repo: WillsRepository,
    private readonly interview: InterviewService,
    private readonly document: WillDocumentService,
  ) {}

  /** List the current user's wills. */
  @Get()
  list(@CurrentUser() user: { userId: string }) {
    return this.wills.list(user.userId);
  }

  /** Start a new will draft. */
  @Post()
  create(@CurrentUser() user: { userId: string }) {
    return this.wills.create(user.userId);
  }

  /** Fetch a will with its live validity report (drives the preview). */
  @Get(':id')
  get(
    @Param('id') id: string,
    @CurrentUser() user: { userId: string },
  ) {
    return this.wills.getWithValidity(id, user.userId);
  }

  /** Get the opening question / current interview state. */
  @Get(':id/interview')
  async getInterview(
    @Param('id') id: string,
    @CurrentUser() user: { userId: string },
  ) {
    await this.repo.assertOwnership(id, user.userId);
    return this.interview.start(id);
  }

  /** Send a message into the interview; returns updated will + chat. */
  @Post(':id/interview')
  async sendMessage(
    @Param('id') id: string,
    @Body('message') message: string,
    @CurrentUser() user: { userId: string },
  ) {
    await this.repo.assertOwnership(id, user.userId);
    if (!message?.trim()) {
      throw new BadRequestException('Message cannot be empty');
    }
    return this.interview.processTurn(id, message.trim());
  }

  /** Mark the will completed -- gated by the Part 4 validity rules. */
  @Post(':id/complete')
  complete(
    @Param('id') id: string,
    @CurrentUser() user: { userId: string },
  ) {
    return this.wills.complete(id, user.userId);
  }

  /** Download the will as a PDF. Only works once it is completable. */
  @Get(':id/document')
  async downloadDocument(
    @Param('id') id: string,
    @CurrentUser() user: { userId: string },
    @Res() res: Response,
  ) {
    await this.repo.assertOwnership(id, user.userId);
    const will = await this.repo.getWillView(id);

    // Part 5 requirement: document only available once Part 4 passes.
    const validity = validateWill(will);
    if (!validity.canComplete) {
      throw new BadRequestException({
        message: 'The will is not valid yet, so no document can be produced.',
        validity,
      });
    }

    const pdf = await this.document.generatePdf(will);
    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="will-${id}.pdf"`,
    });
    res.send(pdf);
  }
}
