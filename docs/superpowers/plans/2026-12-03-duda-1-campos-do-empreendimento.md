# Duda 1 · Campos do empreendimento — plano

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task.

**Goal:** a gerente preenche no Hub a parcela "a partir de", os quartos, a metragem e a entrega de cada empreendimento.

**Architecture:** quatro campos opcionais no agregado `Empreendimento`, do banco ao formulário, pelo mesmo caminho do `valor` (task 93).
A landing e o app não mudam: a `VitrineDeEmpreendimentos` não ganha os campos.

**Tech Stack:** Drizzle, Zod, Next.js, `bun test`, Playwright.

**Spec:** `docs/superpowers/specs/2026-11-28-atendimento-instagram-design.md`, D-17 e entrega 1.

## Global Constraints

- Duas PRs, nesta ordem: **1A** API e banco; **1B** site, só depois da 1A no ar. O site e a API publicam em momentos diferentes, e a API
  de antes descartaria o campo novo calada.
- **A migration da 1A vai a produção antes do merge**, por `scripts/release/manual.ts` (`CLAUDE.md`), com o ok do Gabriel. Só `ADD COLUMN` anulável.
- Campo ausente no pedido mantém o que estava; `null` ou em branco apaga. É a regra do `valor`.
- Parcela: até 8 dígitos inteiros e 2 de centavos, maior que zero. `quartos` e `metragem` até 40 caracteres, `entrega` até 60, aparados.
- Testes da API de dentro de `packages/api` com `bun test`; nunca da raiz.

## Review Focus

- O site no ar salva a edição sem os campos novos: a parcela preenchida tem de continuar.
- Texto só de espaços vira `null`, e não um campo "preenchido" vazio, que a Duda leria.
- Parcela digitada "850", "850,00" e "1.050,50" chega certa; "2.5" não vira 25.
- Texto maior que o limite: o formulário diz qual campo, e não um erro genérico da API.
- A vitrine pública continua sem a parcela.

## PR 1A · API e banco

### Task 1: os campos no agregado e no banco

**Files:** `packages/api/src/estoque/entities/Empreendimento.ts` e `.test.ts`; `shared/db/drizzle/schema/estoque.ts`; migration `0081_*`;
`estoque/repositories/DrizzleEstoqueRepository.ts`, `MockEstoqueRepository.ts` e o teste do mock.

**Produces:** em `EmpreendimentoProps`, opcionais, e no agregado, `readonly … : string | null`: `parcelaAPartirDe`, `quartos`, `metragem`, `entrega`.
Colunas: `parcela_a_partir_de numeric(10,2)`, `quartos varchar(40)`, `metragem varchar(40)`, `entrega varchar(60)`.

- [ ] Testes da entidade, vermelhos: `criar({ ...base, parcelaAPartirDe: '850' }).parcelaAPartirDe` é `'850.00'`; sem os campos, os quatro são `null`;
  `quartos: '  2 ou 3 quartos '` vira `'2 ou 3 quartos'`; `entrega: '   '` vira `null`; parcela `'0'`, `'-1'` e `'abc'` lançam `EMPREENDIMENTO_CORROMPIDO`.
- [ ] Implementar na entidade, com `dinheiroNormalizado` para a parcela.
- [ ] Schema e `bunx drizzle-kit generate --name campos_do_empreendimento`. O `.sql` só tem quatro `ADD COLUMN`.
- [ ] Repositórios: `toEmpreendimento`, `save` (insert e update), `updateMetadata` e `copiarEmpreendimento`. Teste de ida e volta no Postgres e no mock.
- [ ] `bun test src/estoque` verde. Commit.

### Task 2: criar, editar e ler

**Files:** `packages/api/src/estoque/usecases/index.ts`, `EstoqueUsecases.test.ts`.

**Consumes:** os campos da Task 1. **Produces:** os quatro em `empreendimentoInput` (`.nullish()`), em `empreendimentoViewSchema` e na saída do `EditarEmpreendimento` (`.nullable()`).

- [ ] Testes, vermelhos: cria com os quatro e o `ObterEmpreendimento` os devolve; edita sem eles e continuam; edita com `null` e somem; parcela `'0'` e `quartos` de 41
  caracteres dão `ZodError`; a saída da `VitrineDeEmpreendimentos` não tem `parcelaAPartirDe`.
- [ ] Implementar. `bun test src/estoque`, `tsc` e `biome` verdes. Commit, `/revisar-pr`, PR.

## PR 1B · Formulário da gerente

### Task 3: os campos no formulário

**Files:** `packages/site/lib/hub/cadastroDoEstoque.ts` e `.test.ts`; `components/hub/gerente/FormularioDeEmpreendimento.tsx`; `e2e/estoque.spec.ts`.

**Consumes:** os nomes da Task 2. **Produces:** `CampoDoEmpreendimento` com `'parcelaAPartirDe' | 'quartos' | 'metragem' | 'entrega'`.

- [ ] Testes, vermelhos: `corpoDoEmpreendimento` manda `'850.00'` para "850,00" e `null` em branco; `valoresDoEmpreendimento` de uma leitura sem os campos os deixa em branco;
  `validarEmpreendimento` recusa parcela "0" e "abc", e `quartos` de 41 caracteres com "Quartos passa de 40 caracteres.".
- [ ] Formulário: rótulos "Parcela a partir de", "Quartos", "Metragem" e "Entrega", depois do valor. Ajuda da parcela: "Por mês. É o valor que o atendimento do Instagram
  informa, sempre com \"depende da sua renda\".". Exemplos: "2 ou 3 quartos", "45 a 52 m²", "Pronto para morar".
- [ ] E2E: cria com os quatro e o corpo do `POST` os leva; abre a edição e eles estão lá.
- [ ] Testes, `tsc`, `biome` e `/revisar-pr`. PR com print da tela a 1440 e 390 px.
