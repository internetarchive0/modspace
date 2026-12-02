# Соответствие требованиям ПМ4

| Требование | Реализация |
|---|---|
| Node.js ES Modules, Express, Prisma, PostgreSQL | package.json, src, prisma/schema.prisma |
| CRUD основной сущности | /api/mods и /api/mods/:id |
| Связанный запрос | services/platform.js, include author/game/releases |
| User, регистрация, вход, Argon2id, JWT | services/platform.js |
| user/admin, проверка владельца | middleware/auth.js, service owned |
| Валидация и HTTP ошибки | middleware/validate.js, errors.js |
| Миграции и тестовые данные | prisma/migrations, prisma/seed.js |
| Документация каждого endpoint | README.md |
| ER и матрица прав | README.md и explanatory-note.md |
| Тестирование | tests/api.test.js, tests/integration.test.js |
| GitHub | инструкция в README; публикация выполняется владельцем |
| Пояснительная записка от 25 страниц | требуется отдельное оформление курсовой; explanatory-note.md содержит техническую основу |

Тема, ER, маршруты и права подлежат согласованию с преподавателем. Факт такого согласования проектом не утверждается.

Дополнительно реализованы профиль с аватаркой, загрузка изображений модов и игр, отдельная страница публикации и панель администратора. Новые поля и маршруты описаны в README; актуальная ER-диаграмма одинакова в README и пояснительной основе.

Добавлена пятая сущность Comment: ветки обсуждений и ответы, JWT при публикации, автор/admin при удалении, FK и каскадное удаление с модом. Высота баннера сохраняется в Mod.bannerHeight.
