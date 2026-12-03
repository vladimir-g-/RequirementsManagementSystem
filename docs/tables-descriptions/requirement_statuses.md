# requirement_statuses

# Purpose

Справочник статусов требований (например, «Черновик», «В работе», «Согласовано»). Определяет допустимые значения поля `requirements.status` и порядок их отображения.

# Fields

| # | Field name | Field Type | Required | Unique | Description |
|---|---|---|---|---|---|
| 1 | id | text | yes (PK) | yes | Стабильный идентификатор статуса, на который ссылается поле `requirements.status`. |
| 2 | name | text | yes | yes (без учёта регистра) | Отображаемое название статуса. Уникальность обеспечивается функциональным индексом `requirement_statuses_name_lower_idx` по `lower(name)`. |
| 3 | sort_order | integer | yes | no | Порядок отображения статуса в фильтрах и выпадающих списках. Значение по умолчанию — `0`. |

# Links

- Нет исходящих внешних ключей.
- На `requirement_statuses.id` ссылается таблица `requirements`.

# Change history

| Version | Date | Change |
|---|---|---|
| 1.0 | 2026-12-02 | Initial version |
