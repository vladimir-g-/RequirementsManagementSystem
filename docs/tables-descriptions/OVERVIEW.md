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

## Схема таблиц (PlantUML)

Диаграмма отражает текущую схему БД: поля, первичные и внешние ключи, кратность связей. Источник — SQL-миграции в `database/migrations` и определение `schema_migrations` в `src/database.js`. Для отображения нужен PlantUML-совместимый рендерер.

```plantuml
@startuml
hide circle
skinparam linetype ortho
skinparam nodesep 40
skinparam ranksep 50

entity "projects" as projects {
  * id : text <<PK>>
  --
  * name : text
  * code : text
  * sort_order : integer
}

entity "users" as users {
  * id : text <<PK>>
  --
  * username : text
  * password_hash : text
  * name : text
  * role : text
  * sort_order : integer
}

entity "user_project_permissions" as permissions {
  * user_id : text <<PK,FK>>
  * project_id : text <<PK,FK>>
  --
  * can_create : boolean
  * can_read : boolean
  * can_update : boolean
  * can_delete : boolean
  * sort_order : integer
}

entity "requirement_groups" as req_groups {
  * id : text <<PK>>
  --
  * name : text
  * project_id : text <<FK>>
  parent_id : text <<FK>>
  * sort_order : integer
}

entity "requirements" as requirements {
  * id : text <<PK>>
  --
  * number : text
  * description : text
  * details_markdown : text
  * type_id : text <<FK>>
  * priority : text <<FK>>
  complexity : text <<FK>>
  * status : text <<FK>>
  * release : text
  * project_id : text <<FK>>
  group_id : text <<FK>>
  * version : integer
  * sort_order : integer
}

entity "requirement_types" as req_types {
  * id : text <<PK>>
  --
  * name : text
  * sort_order : integer
}

entity "requirement_statuses" as req_statuses {
  * id : text <<PK>>
  --
  * name : text
  * sort_order : integer
}

entity "requirement_priorities" as req_priorities {
  * id : text <<PK>>
  --
  * name : text
  * sort_order : integer
}

entity "requirement_complexities" as req_complexities {
  * id : text <<PK>>
  --
  * name : text
  * sort_order : integer
}

entity "requirement_prefixes" as prefixes {
  * project_id : text <<PK,FK>>
  * type_id : text <<PK,FK>>
  --
  * prefix : text
}

entity "requirement_link_types" as link_types {
  * id : text <<PK>>
  --
  * name : text
  * directed : boolean
  * sort_order : integer
}

entity "requirement_links" as links {
  * id : text <<PK>>
  --
  * project_id : text <<FK>>
  * requirement_a_id : text <<FK>>
  * requirement_b_id : text <<FK>>
  * type_id : text <<FK>>
  * sort_order : integer
}

entity "data_imports" as imports {
  * fingerprint : text <<PK>>
  --
  * source : text
  * imported_at : timestamp with time zone
}

entity "schema_migrations" as migrations {
  * version : text <<PK>>
  --
  * applied_at : timestamp with time zone
}

note bottom of imports : Внешних ключей нет
note bottom of migrations : Внешних ключей нет

projects ||--o{ permissions : "project_id"
users ||--o{ permissions : "user_id"

projects ||--o{ req_groups : "project_id"
req_groups |o--o{ req_groups : "parent_id, project_id"

projects ||--o{ requirements : "project_id"
req_groups |o--o{ requirements : "group_id, project_id"
req_types ||--o{ requirements : "type_id"
req_statuses ||--o{ requirements : "status"
req_priorities ||--o{ requirements : "priority"
req_complexities |o--o{ requirements : "complexity"

projects ||--o{ prefixes : "project_id"
req_types ||--o{ prefixes : "type_id"

projects ||--o{ links : "project_id"
link_types ||--o{ links : "type_id"
requirements ||--o{ links : "requirement_a_id, project_id"
requirements ||--o{ links : "requirement_b_id, project_id"

legend right
  Маркер * — обязательное поле (NOT NULL)
  Поле без маркера — допускает NULL
  Связь || — ровно одна запись
  Связь |o — ноль или одна запись
  Связь o{ — ноль или много записей
endlegend

@enduml
```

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
| 1.2 | 2026-12-04 | Добавлена PlantUML-диаграмма таблиц со связями: поля, первичные и внешние ключи, кратность связей. |
