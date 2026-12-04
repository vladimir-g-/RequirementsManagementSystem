# Database Schema Overview

Спецификация всех таблиц базы данных. Каждая запись ссылается на подробную карточку таблицы.

| Table | Purpose |
|-------|---------|
| [projects](projects.md) | Реестр проектов, изолирующих требования, группы, префиксы номеров и права доступа. |
| [requirement_types](requirement_types.md) | Справочник типов требований, используемых для классификации и настройки префиксов номеров. |
| [users](users.md) | Учётные записи пользователей с логином, хешем пароля, отображаемым именем и ролью. |
| [user_project_permissions](user_project_permissions.md) | Права доступа пользователей к отдельным проектам (создание, чтение, изменение, удаление). |
| [requirement_groups](requirement_groups.md) | Иерархические группы требований внутри проекта. |
| [requirements](requirements.md) | Требования проектов с описанием, классификацией, группой, релизом и версией для параллельного контроля. |
| [requirement_prefixes](requirement_prefixes.md) | Префиксы номеров требований по паре «проект — тип требования». |
| [requirement_link_types](requirement_link_types.md) | Общий каталог типов связей между требованиями. |
| [requirement_links](requirement_links.md) | Связи между требованиями одного проекта с указанием типа связи. |
| [requirement_statuses](requirement_statuses.md) | Справочник статусов требований. |
| [requirement_priorities](requirement_priorities.md) | Справочник приоритетов (важности) требований. |
| [requirement_complexities](requirement_complexities.md) | Справочник уровней сложности требований. |
| [data_imports](data_imports.md) | Журнал импорта JSON-снимков, защищающий от повторного и смешанного импорта. |
| [schema_migrations](schema_migrations.md) | Служебный журнал применённых SQL-миграций. |

## Схема связей

- `projects` — корневая сущность: на неё ссылаются права пользователей, группы, требования, префиксы и связи.
- `requirement_types`, `requirement_statuses`, `requirement_priorities`, `requirement_complexities` и `requirement_link_types` — справочники.
- `requirement_groups` образует дерево внутри проекта; `requirements` может быть привязано к группе того же проекта.
- `requirement_links` соединяет две записи `requirements` одного проекта и ссылается на `requirement_link_types`.
- `user_project_permissions` связывает `users` и `projects` и хранит флаги прав.
- `schema_migrations` и `data_imports` — служебные таблицы, не связанные внешними ключами с прикладными данными.

## История изменений

| Версия | Дата | Изменение |
|---|---|---|
| 1.0 | 2026-12-02 | Initial version: описаны все таблицы текущей схемы — `projects`, `requirement_types`, `users`, `user_project_permissions`, `requirement_groups`, `requirements`, `requirement_prefixes`, `requirement_link_types`, `requirement_links`, `requirement_statuses`, `requirement_priorities`, `requirement_complexities`, `data_imports`, `schema_migrations`. |
| 1.1 | 2026-12-04 | Карточки всех таблиц приведены к новому шаблону (`templates/table.md`): разделы «Назначение», «Описание полей», «Связи», «История изменений»; колонки полей и истории изменений переведены на русские названия; заголовки карточек оформлены как `# Таблица: <name>`. |
