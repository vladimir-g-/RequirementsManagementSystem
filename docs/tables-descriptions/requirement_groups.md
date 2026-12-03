# requirement_groups

# Purpose

Иерархические группы требований внутри проекта. Группы образуют дерево неограниченной вложенности и служат для организации требований; данные группы не могут выходить за пределы одного проекта.

# Fields

| # | Field name | Field Type | Required | Unique | Description |
|---|---|---|---|---|---|
| 1 | id | text | yes (PK) | yes | Стабильный идентификатор группы, на который ссылаются требования и дочерние группы. |
| 2 | name | text | yes | no | Отображаемое название группы. |
| 3 | project_id | text | yes | no | Проект, которому принадлежит группа. Ограничивает видимость и дерево вложенности рамками одного проекта. |
| 4 | parent_id | text | no | no | Идентификатор родительской группы. `NULL` означает группу верхнего уровня. Внешний ключ гарантирует, что родитель относится к тому же проекту. |
| 5 | sort_order | integer | yes | no | Порядок отображения группы среди соседних групп. Значение по умолчанию — `0`. |

Составное ограничение `UNIQUE (id, project_id)` используется как цель составного внешнего ключа из таблицы `requirements` и из самой `requirement_groups`. Внешний ключ `requirement_groups_parent_same_project` отложенный (`DEFERRABLE INITIALLY DEFERRED`), что позволяет перестраивать иерархию в одной транзакции. Удаление группы, на которую ссылаются требования или дочерние группы, запрещено (`ON DELETE RESTRICT`). Индексы `requirement_groups_project_idx` и `requirement_groups_parent_idx` ускоряют выборку дерева.

# Links

- FK: `project_id` → `projects.id` (ON DELETE CASCADE)
- FK: `(parent_id, project_id)` → `requirement_groups(id, project_id)` (ON DELETE RESTRICT, DEFERRABLE INITIALLY DEFERRED)
- На `(id, project_id)` ссылаются `requirements` и `requirement_groups.parent_id`.

# Change history

| Version | Date | Change |
|---|---|---|
| 1.0 | 2026-12-02 | Initial version |
