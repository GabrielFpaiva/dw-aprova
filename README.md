# DW Aprova

Monorepo do aplicativo DW Aprova e do painel DW Hub.

## Como rodar

O ambiente local é o Supabase CLI, então precisa de um Docker rodando antes do
`stack:up` — é ele que sobe Postgres, Auth, Storage e Studio, os mesmos de produção.

```bash
bun install
cp .env.example .env
bun run stack:up
supabase seed buckets --local
bun x nx run api:migrate:dev
bun x nx run api:dev
```

A API sobe em http://localhost:3333 e o Studio em http://127.0.0.1:54323.

O seed prepara o bucket privado `documentos` declarado em `supabase/config.toml`.
Rode também em uma stack local já existente: sem o bucket, os testes de Storage
falham com `ARQUIVO_NAO_ENCONTRADO` ao solicitar a URL de upload.

O `.env.example` já vem com as chaves locais do Supabase CLI, que são fixas e iguais para
todo mundo. Se alguma divergir, `bun run stack:status` mostra as da sua máquina.

## Comandos

| Comando | O que faz |
|---|---|
| `bun run tsc` | Checagem de tipos em todos os packages |
| `bun run test` | Testes de todos os packages |
| `bun run lint` | Biome em modo erro |
| `bun run stack:up` | Sobe o Supabase local (Postgres na 5437, Studio na 54323) |
| `bun run stack:down` | Derruba o Supabase local |
| `bun run stack:status` | Mostra as URLs e as chaves locais |
| `bun run stack:reset` | Recria o banco do zero e reaplica as migrations do Drizzle |

## Schema

O schema é o que está nas migrations do Drizzle, em
`packages/api/src/shared/db/drizzle/migrations`. `supabase/migrations` fica vazio de
propósito, e **não se cria nem se altera tabela pelo Studio** — editar pelos dois lados faz
o ambiente divergir em uma semana.

## Estrutura

```
packages/api    Bun + Drizzle, organizado por agregado
assets/brand    logo oficial
supabase        ambiente local do Supabase CLI
docs            specs, planos e o handoff da landing
```

## Documentos

- Sprint atual e diagnóstico: `docs/sprint-atual.md`
- Arquitetura: `docs/superpowers/specs/2026-09-02-dw-aprova-arquitetura-design.md`
- Banco, arquivos e autenticação: `docs/superpowers/specs/2026-09-03-supabase-banco-e-storage-design.md`
- Plano em execução: `docs/superpowers/plans/2026-09-02-fundacao-monorepo-e-jornada.md`
