# Zero Drop

[Бесплатные игры на ПК](https://muertosa.github.io/free-games/) с датами раздач, трейлерами и ссылками на магазины. Время указано по Москве (UTC+3).

- [Раздачи игр в Steam](https://muertosa.github.io/free-games/steam/) и [активация ключей](https://muertosa.github.io/free-games/steam/keys/)
- [Бесплатные игры Epic Games Store](https://muertosa.github.io/free-games/epic-games/) и [календарь анонсов](https://muertosa.github.io/free-games/epic-games/calendar/)
- [Все игры и архив](https://muertosa.github.io/free-games/games/)
- [Уведомления о новых раздачах в Telegram](https://t.me/ZeroDropGames)

## Обновление каталога

Команда `node scripts/build.mjs` собирает страницы из локального каталога. Флаг `--refresh` обновляет данные из магазинов. Проверки запускаются командой `node scripts/check.mjs`.

После публикации обновлений GitHub Actions проверяет изменённые страницы и отправляет их адреса в Яндекс через IndexNow. Ответ сервиса подтверждает приём запроса. Статус индексации и поисковые позиции проверяются отдельно в кабинетах поисковых систем.
