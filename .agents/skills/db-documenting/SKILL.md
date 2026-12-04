---
name: db-documenting
description: >
  Acts as an experienced database engineer responsible for documenting database structure, tables description, description tables relationships.
  Use when during development any table is created, modified or deleted.
---

# Database Schema Documentation

## When to use

Run this skill after every database structure change in a task:
- a new table is created;
- a field is added, removed, or changed (type, name, constraints);
- a primary key, foreign key, or unique constraint is modified;
- a migration affecting the schema is written or applied.


## Where the documentation lives

All schema documentation resides in **docs/tables-descriptions/**:

- **One table — one file.** Each table has its own markdown file named after the table: `docs/tables-descriptions/<table-name>.md`. Never combine multiple tables in one file.
- **docs/tables-descriptions/OVERVIEW.md** — the specification of all tables: a list of every documented table with a link to its table file. Create it from `templates/overview.md` if it does not exist.

## What to update

After every schema change, always update **all** applicable files:

1. **docs/tables-descriptions/<table-name>.md** — the table card (create it from `templates/table.md` if the file does not exist yet).
2. **docs/tables-descriptions/OVERVIEW.md** — add a new table to the list (or update/keep the existing entry); keep the entry description in sync with the table's purpose.

## Rules

- Write descriptions as full sentences — do not just restate the field name.
- Derive the purpose of fields and tables from the task context and the code that uses them; never invent details. If the purpose is unclear, mark it as `TODO: clarify purpose`.
- The source of truth is the current schema in code/migrations, not old docs. Apply code changes first, then sync the documentation.
- In OVERVIEW.md, link each table entry to its file with a relative markdown link: `[<table-name>](<table-name>.md)`.
- File and table names are case-sensitive: `<table-name>.md` must match the actual table name exactly (e.g. `order_items.md` for the `order_items` table).
- Do not delete existing content from table cards without a reason: when a field changes, update its row and add a changelog entry; when a field is removed, delete it and add a changelog entry. When a table is dropped, delete its file and remove its entry from OVERVIEW.md.
- Replace only `{{...}}` placeholders in the table template; all other text, including section headings, is literal and must be preserved.
- Do not modify the schema itself within this skill — documentation only.

## Table card format

Follow the template in `templates/table.md` (see `templates/table.example.md` for a filled-in card). Only `{{...}}` fragments are placeholders and must be replaced with actual values. Everything else in the template — headings after `#`, labels, table headers — is literal and must be kept exactly as written. Explanations in HTML comments are guidance for the author and are not copied into the finished card.

1. **Table name** — the actual name in the database, substituted into the heading `# Таблица: <name>`.
2. **Purpose** — 1–3 sentences: what the table stores, who uses it.
3. **Fields** — a table with columns information.
   - "Required" means NOT NULL (for the primary key, write "yes (PK)").
   - "Unique" means a UNIQUE constraint or unique index exists (for the primary key, write "yes").
   - In "Field Type", specify the actual database type (e.g. `varchar(255)`, `timestamp with time zone`), not the ORM type, if they differ.
   - Below the table, list foreign keys, if any.
4. **Change history** — entries with: date, what changed, and the task/PR context.

## Changelog

Each adding or deleting table is one line in OVERVIEW.md file.