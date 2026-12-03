# schema_migrations

# Purpose

Служебный журнал применённых SQL-миграций. Создаётся автоматически при запуске мигратора (`src/database.js`) и используется для пропуска уже выполненных файлов миграций при повторном запуске.

# Fields

| # | Field name | Field Type | Required | Unique | Description |
|---|---|---|---|---|---|
| 1 | version | text | yes (PK) | yes | Имя файла миграции (например, `001_schema.sql`), которое однозначно идентифицирует применённую миграцию. |
| 2 | applied_at | timestamptz | yes | no | Момент успешного применения миграции. Значение по умолчанию — `now()`. |

Таблица создаётся выражением `CREATE TABLE IF NOT EXISTS` внутри `runMigrations`, поэтому отсутствует в файлах `database/migrations`. Миграции применяются в одной транзакции под advisory-блокировкой; запись в журнал добавляется только после успешного выполнения SQL.

# Links

- Нет внешних ключей.

# Change history

| Version | Date | Change |
|---|---|---|
| 1.0 | 2026-12-02 | Initial version |
