# requirement_priorities

# Purpose

Справочник приоритетов (важности) требований (например, «Критическая», «Высокая»). Определяет допустимые значения поля `requirements.priority` и порядок их отображения.

# Fields

| # | Field name | Field Type | Required | Unique | Description |
|---|---|---|---|---|---|
| 1 | id | text | yes (PK) | yes | Стабильный идентификатор приоритета, на который ссылается поле `requirements.priority`. |
| 2 | name | text | yes | yes (без учёта регистра) | Отображаемое название приоритета. Уникальность обеспечивается функциональным индексом `requirement_priorities_name_lower_idx` по `lower(name)`. |
| 3 | sort_order | integer | yes | no | Порядок отображения приоритета в фильтрах и выпадающих списках. Значение по умолчанию — `0`. |

# Links

- Нет исходящих внешних ключей.
- На `requirement_priorities.id` ссылается таблица `requirements`.

# Change history

| Version | Date | Change |
|---|---|---|
| 1.0 | 2026-12-02 | Initial version |
