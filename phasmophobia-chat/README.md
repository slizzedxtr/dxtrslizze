# Чат Phasmophobia на Render

На GitHub Pages чат отвечает по данным справочника. Чтобы подключить ответы модели, запустите backend из этого репозитория как Node Web Service в Render. Команды запускаются из корня репозитория.

| Настройка | Значение |
| --- | --- |
| Build Command | `node --check phasmophobia-chat/server.mjs` |
| Start Command | `node phasmophobia-chat/server.mjs` |
| Health Check Path | `/health` |
| Версия Node | 22 или новее |

В Render добавьте секрет `OPENAI_API_KEY`. Модель по умолчанию — `gpt-6-luna`. Сервис ограничивает ответ 600 токенами и по умолчанию принимает до 60 запросов к модели в сутки на один процесс. Значение меняется через `CHAT_DAILY_REQUESTS`. Этот счётчик хранится в памяти процесса и сбрасывается при перезапуске. Короткие ответы из справочника обрабатываются локально.

После развёртывания укажите публичный URL сервиса с путём `/chat` в `content` метатега `phasmo-chat-endpoint` в `phasmophobia/index.html`. В серверном `CHAT_ALLOWED_ORIGINS` по умолчанию разрешён `https://whuberal.com`.
