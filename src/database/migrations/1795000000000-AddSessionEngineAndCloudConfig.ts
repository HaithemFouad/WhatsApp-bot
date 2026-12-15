import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Adds per-session `engine` and `cloudConfig` columns to `sessions` so a gateway can host
 * WhatsApp Cloud API sessions alongside `whatsapp-web.js` / `baileys` sessions.
 * Idempotent: guards both columns with `hasColumn` so SQLite `synchronize` deployments adopt safely.
 */
export class AddSessionEngineAndCloudConfig1795000000000 implements MigrationInterface {
  name = 'AddSessionEngineAndCloudConfig1795000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    if (!(await queryRunner.hasTable('sessions'))) return;

    if (!(await queryRunner.hasColumn('sessions', 'engine'))) {
      await queryRunner.query(`ALTER TABLE "sessions" ADD COLUMN "engine" varchar(32) NULL`);
    }
    if (!(await queryRunner.hasColumn('sessions', 'cloudConfig'))) {
      await queryRunner.query(`ALTER TABLE "sessions" ADD COLUMN "cloudConfig" text NULL`);
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    if (!(await queryRunner.hasTable('sessions'))) return;

    if (await queryRunner.hasColumn('sessions', 'cloudConfig')) {
      await queryRunner.query(`ALTER TABLE "sessions" DROP COLUMN "cloudConfig"`);
    }
    if (await queryRunner.hasColumn('sessions', 'engine')) {
      await queryRunner.query(`ALTER TABLE "sessions" DROP COLUMN "engine"`);
    }
  }
}
