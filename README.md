# Agora Mundo

Centre commercial en ligne sur Pi Network : des boutiques validées vendent leurs produits, les acheteurs paient en Pi.

- `server/` : API Fastify + PostgreSQL (`migrations/`, `src/`, `test/`)
- `web/` : application React (mobile d'abord, français et anglais)

## Démarrage

Node 22+ et PostgreSQL avec les extensions `pg_trgm` et `unaccent`.

```bash
npm run build
npm start
```

Les variables nécessaires sont listées dans `.env.example`. Aucun secret ne doit entrer dans le dépôt.
