# Таблица: requirements

# Назначение

Требования проектов — основная сущность системы. Таблица хранит краткое и подробное описание требования, его классификацию (тип, приоритет, сложность, статус), принадлежность к проекту и группе, номер релиза и версию для контроля параллельных изменений.

# Описание полей

| # | Имя поля | Тип поля | Обязательность | Уникальность | Описание |
|---|---|---|---|---|---|
| 1 | id | text | yes (PK) | yes | Стабильный идентификатор требования. Используется в связях между требованиями и в API. |
| 2 | number | text | yes | yes (в рамках проекта) | Номер требования, автоматически формируемый по шаблону `<префикс>-<порядковый номер>`. Уникален в пределах проекта (ограничение `UNIQUE (project_id, number)`) и не меняется после создания. |
| 3 | description | text | yes | no | Краткое описание требования, отображаемое в таблице требований и используемое при поиске. |
| 4 | details_markdown | text | yes | no | Подробное описание требования в формате Markdown. Значение по умолчанию — пустая строка. |
| 5 | type_id | text | yes | no | Тип требования из справочника `requirement_types`. |
| 6 | priority | text | yes | no | Приоритет (важность) требования из справочника `requirement_priorities`. |
| 7 | complexity | text | no | no | Уровень сложности из справочника `requirement_complexities`. Может отсутствовать (`NULL`); пустая строка при импорте преобразуется в `NULL`. |
| 8 | status | text | yes | no | Статус требования из справочника `requirement_statuses`. |
| 9 | release | text | yes | no | Номер релиза, к которому относится требование. Пустая строка означает, что релиз не указан. |
| 10 | project_id | text | yes | no | Проект, которому принадлежит требование. Определяет права доступа и область видимости. |
| 11 | group_id | text | no | no | Группа требований внутри проекта. `NULL` означает, что требование не привязано к группе. Составной внешний ключ не позволяет привязать требование к группе другого проекта. |
| 12 | version | integer | yes | no | Номер версии требования для оптимистической блокировки. Начинается с `1` и увеличивается при каждом успешном изменении; ограничение `CHECK (version > 0)`. |
| 13 | sort_order | integer | yes | no | Порядок хранения и выдачи требований. Значение по умолчанию — `0`. |

Составное ограничение `UNIQUE (id, project_id)` служит целью внешних ключей из таблицы `requirement_links`. Индексы `requirements_project_type_idx`, `requirements_project_status_idx` и `requirements_group_idx` ускоряют фильтрацию по типу, статусу и группе.

# Связи

- FK: `type_id` → `requirement_types.id` (ON DELETE RESTRICT)
- FK: `priority` → `requirement_priorities.id` (ON DELETE RESTRICT)
- FK: `complexity` → `requirement_complexities.id` (ON DELETE RESTRICT)
- FK: `status` → `requirement_statuses.id` (ON DELETE RESTRICT)
- FK: `project_id` → `projects.id` (ON DELETE CASCADE)
- FK: `(group_id, project_id)` → `requirement_groups(id, project_id)` (ON DELETE RESTRICT, DEFERRABLE INITIALLY DEFERRED)
- На `(id, project_id)` ссылается таблица `requirement_links`.

# История изменений

| Версия | Дата | Изменение |
|---|---|---|
| 1.0 | 2026-12-02 | Initial version. Учтены изменения миграции `003_requirement_reference_data.sql`: `complexity` стал nullable, добавлены внешние ключи на справочники статусов, приоритетов и сложности. |
| 1.1 | 2026-12-04 | Карточка приведена к новому шаблону: русские заголовки разделов и колонок, заголовок оформлен как `# Таблица: requirements`. |
