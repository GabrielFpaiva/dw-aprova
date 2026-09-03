# DW Aprova

Monorepo do aplicativo DW Aprova e do painel DW Hub.

## Como rodar

```bash
bun install
cp .env.example .env
bun run stack:up
bun x nx run api:migrate:dev
bun x nx run api:dev
```

A API sobe em http://localhost:3333.

## Comandos

| Comando | O que faz |
|---|---|
| `bun run tsc` | Checagem de tipos em todos os packages |
| `bun run test` | Testes de todos os packages |
| `bun run lint` | Biome em modo erro |
| `bun run stack:up` | Sobe o Postgres local na porta 5437 |
| `bun run stack:reset` | Derruba o Postgres e apaga o volume |

## Estrutura

```
packages/api    Bun + Drizzle, organizado por agregado
assets/brand    logo oficial
docker          Postgres local
docs            specs, planos e o handoff da landing
```

## Documentos

- Arquitetura: `docs/superpowers/specs/2026-09-02-dw-aprova-arquitetura-design.md`
- Plano em execução: `docs/superpowers/plans/2026-09-02-fundacao-monorepo-e-jornada.md`
