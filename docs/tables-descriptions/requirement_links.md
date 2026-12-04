# Таблица: requirement_links

# Назначение

Связи между требованиями в рамках одного проекта. Каждая запись соединяет два разных требования и указывает тип связи; направленные типы задают порядок «A → B», а ненаправленные — неупорядоченную пару.

# Описание полей

| # | Имя поля | Тип поля | Обязательность | Уникальность | Описание |
|---|---|---|---|---|---|
| 1 | id | text | yes (PK) | yes | Стабильный идентификатор связи. |
| 2 | project_id | text | yes | no | Проект, в котором существуют оба связываемых требования. Обеспечивает связь только между требованиями одного проекта. |
| 3 | requirement_a_id | text | yes | no | Первое требование связи. Не может совпадать со вторым (ограничение `CHECK (requirement_a_id <> requirement_b_id)`). |
| 4 | requirement_b_id | text | yes | no | Второе требование связи. |
| 5 | type_id | text | yes | no | Тип связи из справочника `requirement_link_types`. |
| 6 | sort_order | integer | yes | no | Порядок хранения и выдачи связей. Значение по умолчанию — `0`. |

Уникальный индекс `requirement_links_pair_idx` по `LEAST(requirement_a_id, requirement_b_id), GREATEST(requirement_a_id, requirement_b_id)` запрещает дублирование связи между одной и той же парой требований независимо от порядка. Индекс `requirement_links_project_idx` ускоряет выборку связей проекта. Составные внешние ключи гарантируют, что оба требования принадлежат указанному проекту.

# Связи

- FK: `project_id` → `projects.id` (ON DELETE CASCADE)
- FK: `(requirement_a_id, project_id)` → `requirements(id, project_id)` (ON DELETE CASCADE)
- FK: `(requirement_b_id, project_id)` → `requirements(id, project_id)` (ON DELETE CASCADE)
- FK: `type_id` → `requirement_link_types.id` (ON DELETE RESTRICT)

# История изменений

| Версия | Дата | Изменение |
|---|---|---|
| 1.0 | 2026-12-02 | Initial version |
| 1.1 | 2026-12-04 | Карточка приведена к новому шаблону: русские заголовки разделов и колонок, заголовок оформлен как `# Таблица: requirement_links`. |
