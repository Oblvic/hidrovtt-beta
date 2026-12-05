# bd

No app de PC as campanhas são salvas em **Documentos\Hidro VTT\Campanhas** (uma pasta por campanha).
Esta pasta `bd/worlds` só é usada quando o servidor roda sozinho (`npm run server`) sem `--data`.

Formato atual de `world.json`:

```json
{
  "id": "a-queda-de-vel-amar",
  "name": "A Queda de Vel'Amar",
  "system": "D&D 5e",
  "description": "",
  "createdAt": "2026-12-03T22:00:00.000Z",
  "lastPlayed": null
}
```

Quando entrarem cenas, tokens e fichas, isto vira um banco SQLite por mundo (ver `docs/ARQUITETURA.md`).
