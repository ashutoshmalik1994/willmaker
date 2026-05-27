import {
  BadRequestException,
  Injectable,
} from '@nestjs/common';
import { WillsRepository } from './wills.repository';
import { validateWill, ValidityReport } from './validity';
import { WillView } from './will.types';

/**
 * Application logic for wills: creating them, viewing them with a
 * fresh validity report, and gating the "mark complete" transition
 * on the Part 4 rules.
 */
@Injectable()
export class WillsService {
  constructor(private readonly repo: WillsRepository) {}

  create(userId: string) {
    return this.repo.createWill(userId).then((id) => ({ id }));
  }

  list(userId: string) {
    return this.repo.listWills(userId);
  }

  /** A will plus its live validity report -- what the preview uses. */
  async getWithValidity(
    willId: string,
    userId: string,
  ): Promise<{ will: WillView; validity: ValidityReport }> {
    await this.repo.assertOwnership(willId, userId);
    const will = await this.repo.getWillView(willId);
    return { will, validity: validateWill(will) };
  }

  /**
   * Mark a will completed. The validity gate lives HERE, in the
   * service -- a single chokepoint. Both the API and (later) the PDF
   * route go through it, so a will can never be "completed" with a
   * blocking error or missing information.
   */
  async complete(willId: string, userId: string) {
    await this.repo.assertOwnership(willId, userId);
    const will = await this.repo.getWillView(willId);
    const validity = validateWill(will);

    if (!validity.canComplete) {
      throw new BadRequestException({
        message: 'The will cannot be completed yet.',
        validity, // the frontend shows exactly which issues block it
      });
    }
    await this.repo.markCompleted(willId);
    return this.getWithValidity(willId, userId);
  }
}
