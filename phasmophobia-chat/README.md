# Чат Phasmophobia на Render

На GitHub Pages чат отвечает по данным справочника. Для дополнительных ответов используется GPT-OSS 20B на бесплатном тарифе Groq. Создайте [ключ Groq](https://console.groq.com/keys) в организации на тарифе Free. Сведения о квотах доступны в [документации Groq](https://console.groq.com/docs/rate-limits).

Запустите backend как [бесплатный Node Web Service в Render](https://render.com/docs/free). Чтобы Render при исчерпании квот приостанавливал сервис без списаний за перерасход, используйте workspace без добавленного способа оплаты. Команды запускаются из корня репозитория.

| Настройка | Значение |
| --- | --- |
| Build Command | `node --check phasmophobia-chat/server.mjs` |
| Start Command | `node phasmophobia-chat/server.mjs` |
| Health Check Path | `/health` |
| Версия Node | 22 или новее |
| Тариф сервиса | Free |

В Render добавьте секрет `GROQ_API_KEY`. Дополнительно сервис ограничивает ответ 600 токенами и по умолчанию принимает до 200 запросов к модели в сутки на один процесс. Значение меняется через `CHAT_DAILY_REQUESTS`. Счётчик хранится в памяти процесса и сбрасывается при перезапуске. При исчерпании квот ответы из справочника остаются доступны.

После развёртывания укажите публичный URL сервиса с путём `/chat` в `content` метатега `phasmo-chat-endpoint` в `phasmophobia/index.html`. В серверном `CHAT_ALLOWED_ORIGINS` по умолчанию разрешён `https://whuberal.com`.
