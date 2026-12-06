//Toink © 2026 — Original Creator: Toink — All Rights Reserved — Proof of Ownership of gerald jay abiera
import { once } from "node:events";
import { Router } from "express";
import type { PoolClient, QueryResultRow } from "pg";
import { pool } from "@workspace/db";
import { requireAdminAuth, requireMasterAdmin } from "../middleware/adminAuth";

const router = Router();
const APP_SCHEMA = "public";
const EXCLUDED_TABLES = new Set(["__drizzle_migrations"]);
const PAGE_SIZE = 500;

interface ExportTable {
  schema: string;
  name: string;
  key: string;
  columns: string[];
  primaryKey: string[];
}

function quoteIdentifier(identifier: string): string {
  return `"${identifier.replaceAll('"', '""')}"`;
}

function quoteTable(schema: string, table: string): string {
  return `${quoteIdentifier(schema)}.${quoteIdentifier(table)}`;
}

async function getApplicationTables(client: PoolClient): Promise<ExportTable[]> {
  const [tableRows, columnRows, primaryKeyRows] = await Promise.all([
    client.query<{ table_schema: string; table_name: string }>(
      `SELECT table_schema, table_name
         FROM information_schema.tables
        WHERE table_schema = $1 AND table_type = 'BASE TABLE'
        ORDER BY table_schema, table_name`,
      [APP_SCHEMA],
    ),
    client.query<{
      table_schema: string;
      table_name: string;
      column_name: string;
      ordinal_position: number;
    }>(
      `SELECT table_schema, table_name, column_name, ordinal_position
         FROM information_schema.columns
        WHERE table_schema = $1
        ORDER BY table_name, ordinal_position`,
      [APP_SCHEMA],
    ),
    client.query<{
      table_schema: string;
      table_name: string;
      column_name: string;
      ordinal_position: number;
    }>(
      `SELECT tc.table_schema, tc.table_name, kcu.column_name, kcu.ordinal_position
         FROM information_schema.table_constraints tc
         JOIN information_schema.key_column_usage kcu
           ON tc.constraint_name = kcu.constraint_name
          AND tc.table_schema = kcu.table_schema
          AND tc.table_name = kcu.table_name
        WHERE tc.constraint_type = 'PRIMARY KEY'
          AND tc.table_schema = $1
        ORDER BY tc.table_name, kcu.ordinal_position`,
      [APP_SCHEMA],
    ),
  ]);

  return tableRows.rows
    .filter((table) => !EXCLUDED_TABLES.has(table.table_name))
    .map((table) => ({
      schema: table.table_schema,
      name: table.table_name,
      key: `${table.table_schema}.${table.table_name}`,
      columns: columnRows.rows
        .filter((column) => column.table_schema === table.table_schema && column.table_name === table.table_name)
        .map((column) => column.column_name),
      primaryKey: primaryKeyRows.rows
        .filter((column) => column.table_schema === table.table_schema && column.table_name === table.table_name)
        .map((column) => column.column_name),
    }));
}

async function writeChunk(res: import("express").Response, chunk: string): Promise<void> {
  if (!res.write(chunk)) await once(res, "drain");
}

router.get(
  "/admin/database-export",
  requireAdminAuth,
  requireMasterAdmin,
  async (req, res): Promise<void> => {
    const client = await pool.connect();
    let transactionOpen = false;

    try {
      await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
      transactionOpen = true;
      const tables = await getApplicationTables(client);
      const exportedAt = new Date().toISOString();
      const fileDate = exportedAt.slice(0, 10);

      res.status(200);
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      res.setHeader("Content-Disposition", `attachment; filename="r1-loyalty-data-export-${fileDate}.json"`);
      res.setHeader("Cache-Control", "private, no-store");
      res.setHeader("X-Content-Type-Options", "nosniff");

      await writeChunk(
        res,
        `{"format":"r1-loyalty-data-export","version":1,"exportedAt":${JSON.stringify(exportedAt)},"tables":{`,
      );

      for (let tableIndex = 0; tableIndex < tables.length; tableIndex += 1) {
        const table = tables[tableIndex];
        if (tableIndex > 0) await writeChunk(res, ",");
        await writeChunk(
          res,
          `${JSON.stringify(table.key)}:{"columns":${JSON.stringify(table.columns)},"rows":[`,
        );

        let offset = 0;
        let wroteRow = false;
        while (true) {
          const orderBy = table.primaryKey.length > 0
            ? ` ORDER BY ${table.primaryKey.map(quoteIdentifier).join(", ")}`
            : "";
          const result = await client.query<QueryResultRow>(
            `SELECT * FROM ${quoteTable(table.schema, table.name)}${orderBy} LIMIT $1 OFFSET $2`,
            [PAGE_SIZE, offset],
          );
          if (result.rows.length === 0) break;

          for (const row of result.rows) {
            if (wroteRow) await writeChunk(res, ",");
            await writeChunk(res, JSON.stringify(row));
            wroteRow = true;
          }
          offset += result.rows.length;
        }

        await writeChunk(res, "]}");
      }

      await writeChunk(res, "}}");
      await client.query("COMMIT");
      transactionOpen = false;
      res.end();
    } catch (error) {
      if (transactionOpen) await client.query("ROLLBACK").catch(() => {});
      req.log.error({ err: error, adminId: req.admin?.adminId }, "Database data export failed");
      if (!res.headersSent) {
        res.status(500).json({ error: "Could not export database data." });
      } else {
        res.destroy(error instanceof Error ? error : undefined);
      }
    } finally {
      client.release();
    }
  },
);

export default router;
