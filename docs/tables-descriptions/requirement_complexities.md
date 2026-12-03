# requirement_complexities

# Purpose

Справочник уровней сложности требований (например, «Низкая», «Средняя», «Высокая»). Определяет допустимые значения необязательного поля `requirements.complexity` и порядок их отображения.

# Fields

| # | Field name | Field Type | Required | Unique | Description |
|---|---|---|---|---|---|
| 1 | id | text | yes (PK) | yes | Стабильный идентификатор уровня сложности, на который ссылается поле `requirements.complexity`. |
| 2 | name | text | yes | yes (без учёта регистра) | Отображаемое название уровня сложности. Уникальность обеспечивается функциональным индексом `requirement_complexities_name_lower_idx` по `lower(name)`. |
| 3 | sort_order | integer | yes | no | Порядок отображения уровня сложности в фильтрах и выпадающих списках. Значение по умолчанию — `0`. |

# Links

- Нет исходящих внешних ключей.
- На `requirement_complexities.id` ссылается таблица `requirements` (поле может быть `NULL`).

# Change history

| Version | Date | Change |
|---|---|---|
| 1.0 | 2026-12-02 | Initial version |
