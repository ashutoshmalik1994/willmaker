import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { Pool, PoolClient } from 'pg';
import { PG_POOL } from '../database/database.module';
import { WillView } from './will.types';
import { PatchOp, WillPatch } from './patch.types';

/**
 * All database access for wills lives here. The service layer talks
 * to this repository and never writes SQL itself.
 */
@Injectable()
export class WillsRepository {
  constructor(@Inject(PG_POOL) private readonly pool: Pool) {}

  /** Create a fresh empty draft for a user. */
  async createWill(userId: string): Promise<string> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const { rows } = await client.query(
        'INSERT INTO wills (user_id) VALUES ($1) RETURNING id',
        [userId],
      );
      const willId = rows[0].id;
      await client.query(
        'INSERT INTO interview_state (will_id) VALUES ($1)',
        [willId],
      );
      await client.query('COMMIT');
      return willId;
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
  }

  async listWills(userId: string) {
    const { rows } = await this.pool.query(
      `SELECT id, full_name, status, updated_at
         FROM wills WHERE user_id = $1 ORDER BY updated_at DESC`,
      [userId],
    );
    return rows.map((r) => ({
      id: r.id,
      fullName: r.full_name,
      status: r.status,
      updatedAt: r.updated_at,
    }));
  }

  /** Confirm a will belongs to the user; throws 404 otherwise. */
  async assertOwnership(willId: string, userId: string): Promise<void> {
    const { rowCount } = await this.pool.query(
      'SELECT 1 FROM wills WHERE id = $1 AND user_id = $2',
      [willId, userId],
    );
    if (!rowCount) throw new NotFoundException('Will not found');
  }

  /**
   * Assemble the full will view with one query per table. The
   * asset -> shares -> beneficiary join is stitched in memory; small
   * data, and clearer than a single wide join with duplicated rows.
   */
  async getWillView(willId: string): Promise<WillView> {
    const will = await this.pool.query(
      `SELECT id, full_name, age, address, sound_mind, has_minor_kids,
              revocation_text, sign_date, sign_place, status
         FROM wills WHERE id = $1`,
      [willId],
    );
    if (!will.rowCount) throw new NotFoundException('Will not found');
    const w = will.rows[0];

    const [bens, assets, shares, exec, guard, wits] = await Promise.all([
      this.pool.query(
        'SELECT id, name, relationship FROM beneficiaries WHERE will_id=$1 ORDER BY created_at',
        [willId]),
      this.pool.query(
        'SELECT id, asset_type, description, est_value FROM assets WHERE will_id=$1 ORDER BY created_at',
        [willId]),
      this.pool.query(
        `SELECT s.id, s.asset_id, s.beneficiary_id, s.percentage, b.name AS beneficiary_name
           FROM shares s
           JOIN beneficiaries b ON b.id = s.beneficiary_id
          WHERE b.will_id = $1`,
        [willId]),
      this.pool.query('SELECT name, relationship FROM executors WHERE will_id=$1', [willId]),
      this.pool.query('SELECT name, relationship FROM guardians WHERE will_id=$1', [willId]),
      this.pool.query(
        'SELECT id, name, address FROM witnesses WHERE will_id=$1 ORDER BY id', [willId]),
    ]);

    const sharesByAsset = new Map<string, any[]>();
    for (const s of shares.rows) {
      const list = sharesByAsset.get(s.asset_id) ?? [];
      list.push({
        id: s.id,
        beneficiaryId: s.beneficiary_id,
        beneficiaryName: s.beneficiary_name,
        percentage: Number(s.percentage),
      });
      sharesByAsset.set(s.asset_id, list);
    }

    return {
      id: w.id,
      status: w.status,
      testator: {
        fullName: w.full_name,
        age: w.age,
        address: w.address,
        soundMind: w.sound_mind,
        hasMinorKids: w.has_minor_kids,
      },
      revocationText: w.revocation_text,
      signature: {
        date: w.sign_date ? w.sign_date.toISOString().slice(0, 10) : null,
        place: w.sign_place,
      },
      beneficiaries: bens.rows.map((b) => ({
        id: b.id, name: b.name, relationship: b.relationship,
      })),
      assets: assets.rows.map((a) => ({
        id: a.id,
        assetType: a.asset_type,
        description: a.description,
        estValue: a.est_value != null ? Number(a.est_value) : null,
        shares: sharesByAsset.get(a.id) ?? [],
      })),
      executor: exec.rows[0] ?? null,
      guardian: guard.rows[0] ?? null,
      witnesses: wits.rows.map((x) => ({
        id: x.id, name: x.name, address: x.address,
      })),
    };
  }

  /** Mark a draft as completed. */
  async markCompleted(willId: string): Promise<void> {
    await this.pool.query(
      `UPDATE wills SET status='completed', updated_at=now() WHERE id=$1`,
      [willId],
    );
  }

  // ---- interview memory --------------------------------------------------

  async getInterviewState(willId: string) {
    const { rows } = await this.pool.query(
      'SELECT summary, current_topic FROM interview_state WHERE will_id=$1',
      [willId],
    );
    return rows[0] ?? { summary: '', current_topic: 'testator' };
  }

  async saveInterviewState(willId: string, summary: string, topic: string) {
    await this.pool.query(
      `UPDATE interview_state
          SET summary=$2, current_topic=$3, updated_at=now()
        WHERE will_id=$1`,
      [willId, summary, topic],
    );
  }

  async getRecentTurns(willId: string, limit = 6) {
    const { rows } = await this.pool.query(
      `SELECT role, content FROM conversation_turns
        WHERE will_id=$1 ORDER BY created_at DESC LIMIT $2`,
      [willId, limit],
    );
    return rows.reverse(); // chronological order for the prompt
  }

  async getAllTurns(willId: string) {
    const { rows } = await this.pool.query(
      `SELECT role, content, created_at FROM conversation_turns
        WHERE will_id=$1 ORDER BY created_at`,
      [willId],
    );
    return rows;
  }

  async appendTurn(willId: string, role: 'user' | 'assistant', content: string) {
    await this.pool.query(
      'INSERT INTO conversation_turns (will_id, role, content) VALUES ($1,$2,$3)',
      [willId, role, content],
    );
  }

  // ---- patch application -------------------------------------------------

  /**
   * Apply a WillPatch atomically. `tempId`s used inside one patch
   * (e.g. an add_asset followed by an add_share that references it)
   * are resolved against the rows created in the same transaction.
   */
  async applyPatch(willId: string, patch: WillPatch): Promise<void> {
    if (!patch.ops?.length) return;
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');

      // tempId -> real UUID, for refs within this patch
      const assetIds = new Map<string, string>();
      const beneficiaryIds = new Map<string, string>();

      for (const op of patch.ops) {
        await this.applyOp(client, willId, op, assetIds, beneficiaryIds);
      }

      await client.query(
        'UPDATE wills SET updated_at=now() WHERE id=$1', [willId]);
      await client.query('COMMIT');
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
  }

  private async applyOp(
    client: PoolClient,
    willId: string,
    op: PatchOp,
    assetIds: Map<string, string>,
    beneficiaryIds: Map<string, string>,
  ): Promise<void> {
    switch (op.op) {
      case 'set_testator':
        await client.query(
          `UPDATE wills SET
             full_name      = COALESCE($2, full_name),
             age            = COALESCE($3, age),
             address        = COALESCE($4, address),
             sound_mind     = COALESCE($5, sound_mind),
             has_minor_kids = COALESCE($6, has_minor_kids)
           WHERE id=$1`,
          [willId, op.fullName ?? null, op.age ?? null, op.address ?? null,
           op.soundMind ?? null, op.hasMinorKids ?? null]);
        break;

      case 'set_signature':
        await client.query(
          `UPDATE wills SET
             sign_date  = COALESCE($2, sign_date),
             sign_place = COALESCE($3, sign_place)
           WHERE id=$1`,
          [willId, op.date ?? null, op.place ?? null]);
        break;

      case 'add_beneficiary': {
        // de-dupe by name within the will
        const existing = await client.query(
          'SELECT id FROM beneficiaries WHERE will_id=$1 AND lower(name)=lower($2)',
          [willId, op.name]);
        let id: string;
        if (existing.rowCount) {
          id = existing.rows[0].id;
        } else {
          const r = await client.query(
            `INSERT INTO beneficiaries (will_id, name, relationship)
             VALUES ($1,$2,$3) RETURNING id`,
            [willId, op.name, op.relationship ?? null]);
          id = r.rows[0].id;
        }
        beneficiaryIds.set(op.tempId, id);
        break;
      }

      case 'add_asset': {
        const existing = await client.query(
          'SELECT id FROM assets WHERE will_id=$1 AND lower(description)=lower($2)',
          [willId, op.description]);
        let id: string;
        if (existing.rowCount) {
          id = existing.rows[0].id;
        } else {
          const r = await client.query(
            `INSERT INTO assets (will_id, asset_type, description, est_value)
             VALUES ($1,$2,$3,$4) RETURNING id`,
            [willId, op.assetType ?? 'other', op.description, op.estValue ?? null]);
          id = r.rows[0].id;
        }
        assetIds.set(op.tempId, id);
        break;
      }

      case 'add_share': {
        const assetId = await this.resolveAsset(client, willId, op.assetRef, assetIds);
        const benId = await this.resolveBeneficiary(
          client, willId, op.beneficiaryRef, beneficiaryIds);
        if (!assetId || !benId) break; // ref could not be resolved -> skip
        // upsert: re-stating a share updates the percentage
        await client.query(
          `INSERT INTO shares (asset_id, beneficiary_id, percentage)
           VALUES ($1,$2,$3)
           ON CONFLICT (asset_id, beneficiary_id)
           DO UPDATE SET percentage = EXCLUDED.percentage`,
          [assetId, benId, op.percentage]);
        break;
      }

      case 'clear_shares': {
        const assetId = await this.resolveAsset(client, willId, op.assetRef, assetIds);
        if (assetId) {
          await client.query('DELETE FROM shares WHERE asset_id=$1', [assetId]);
        }
        break;
      }

      case 'set_executor':
        // 1:1 -- a change of mind overwrites the previous executor.
        await client.query(
          `INSERT INTO executors (will_id, name, relationship)
           VALUES ($1,$2,$3)
           ON CONFLICT (will_id)
           DO UPDATE SET name=EXCLUDED.name, relationship=EXCLUDED.relationship`,
          [willId, op.name, op.relationship ?? null]);
        break;

      case 'set_guardian':
        await client.query(
          `INSERT INTO guardians (will_id, name, relationship)
           VALUES ($1,$2,$3)
           ON CONFLICT (will_id)
           DO UPDATE SET name=EXCLUDED.name, relationship=EXCLUDED.relationship`,
          [willId, op.name, op.relationship ?? null]);
        break;

      case 'add_witness': {
        const existing = await client.query(
          'SELECT 1 FROM witnesses WHERE will_id=$1 AND lower(name)=lower($2)',
          [willId, op.name]);
        if (!existing.rowCount) {
          await client.query(
            'INSERT INTO witnesses (will_id, name, address) VALUES ($1,$2,$3)',
            [willId, op.name, op.address ?? null]);
        }
        break;
      }

      case 'remove_asset':
        await client.query(
          'DELETE FROM assets WHERE will_id=$1 AND lower(description)=lower($2)',
          [willId, op.description]);
        break;

      case 'remove_beneficiary':
        await client.query(
          'DELETE FROM beneficiaries WHERE will_id=$1 AND lower(name)=lower($2)',
          [willId, op.name]);
        break;
    }
  }

  /** Resolve an asset reference: a tempId from this patch, or a description. */
  private async resolveAsset(
    client: PoolClient, willId: string, ref: string,
    assetIds: Map<string, string>,
  ): Promise<string | null> {
    if (assetIds.has(ref)) return assetIds.get(ref)!;
    const r = await client.query(
      'SELECT id FROM assets WHERE will_id=$1 AND lower(description)=lower($2)',
      [willId, ref]);
    return r.rows[0]?.id ?? null;
  }

  private async resolveBeneficiary(
    client: PoolClient, willId: string, ref: string,
    beneficiaryIds: Map<string, string>,
  ): Promise<string | null> {
    if (beneficiaryIds.has(ref)) return beneficiaryIds.get(ref)!;
    const r = await client.query(
      'SELECT id FROM beneficiaries WHERE will_id=$1 AND lower(name)=lower($2)',
      [willId, ref]);
    return r.rows[0]?.id ?? null;
  }
}
