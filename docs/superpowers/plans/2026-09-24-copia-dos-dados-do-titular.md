# LGPD · Pedidos do titular — entrega 2 (cópia dos dados) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** o pedido `COPIA` gera `dados.pdf` e `documentos.zip` (carimbados), guarda por 7 dias num bucket privado próprio e entrega por link assinado de 72 h — por e-mail, ou copiado na A16 para o titular sem e-mail.

**Architecture:** portas novas `CopiaStorage` (bucket de cópias) e `MontadorDaCopia` (PDF com `pdf-lib`, zip em streaming com `fflate`), leitura `LeiturasDaCopia` em SQL direto. Usecases no agregado `titular/`: gerar (lê → monta e sobe fora de transação → transação curta), reenviar link, registrar link copiado, e `ExpirarCopias` na rotina diária. `ResponderPedido` exige a cópia viva no pedido `COPIA` e põe os links só no e-mail.

**Tech Stack:** Bun, Hono, Drizzle, tsyringe-neo, zod 4, pdf-lib, fflate (novo), Supabase Storage via `fetch`, Next 16 + régua de fidelidade.

**Spec:** `docs/superpowers/specs/2026-09-24-copia-dos-dados-do-titular-design.md`

## Global Constraints

- Domínio em português, infra em inglês. Commits em inglês, sem `Co-Authored-By`.
- `// biome-ignore lint/style/useImportType` em todo import de token de DI; **nunca** separar o comentário do import (um `biome --write` depois converte em `import type` e a DI quebra em runtime).
- TDD na entidade e nos usecases; erro assíncrono com `erroDe(p)` (`tests/support/erro.ts`), **nunca** `.rejects`/`.resolves`.
- Testes **só** pelo executor, de dentro de `packages/api`, e só na vez dada pela `dw-aprova-e1`: `bun C:/Users/detup/Desktop/dw-aprova-ferramentas/bateria.ts <filtros>`.
- Migration só pelo `drizzle-kit generate` (SQL que o kit não emite: `--custom`). Nunca editar migration gerada.
- Nenhum conteúdo da cópia em log, auditoria ou histórico — só contagens e ids. URL assinada nunca é gravada.
- Pen só na vez dada pela orquestração; texto com crase nunca por dentro de script no shell (use o Edit).
- Gate de cada fatia: tsc api e site, `bun x biome check --diagnostic-level=error <caminhos tocados>`, e `bun fidelity --group titular` quando a tela mudar.

---

## Fatia 1 — banco e domínio

### Task 1: Dependência

- [ ] `cd packages/api && bun add fflate`; conferir `package.json` e `bun.lock`.
- [ ] **Commit** `build(api): add fflate for the data subject copy`.

### Task 2: Schema e migration

**Files:** `schema/titular.ts` (colunas `copia_chave_pdf`, `copia_chave_zip`, `copia_gerada_em`, `copia_expira_em`; CHECKs "todas ou nenhuma" e "só `COPIA` tem cópia"; tipos de evento `COPIA_GERADA`, `LINK_REENVIADO`, `LINK_COPIADO`, `COPIA_EXPIRADA`; `autor_id` anulável com CHECK `autor_id is not null or tipo = 'COPIA_EXPIRADA'`), migration gerada, `titular.constraints.test.ts`.

- [ ] Testes que falham: cópia pela metade é recusada; cópia em pedido `CORRECAO` é recusada; evento sem autor só em `COPIA_EXPIRADA`.
- [ ] Schema → `env -u DATABASE_URL bun x drizzle-kit generate --config=drizzle.config.ts --name=copia_dos_dados`. Os `ALTER TYPE ... ADD VALUE` não podem ser usados na mesma migration.
- [ ] Migrar o schema de teste (`bun --env-file=.env.test.local scripts/migrar-no-schema.ts`).
- [ ] **Commit** `feat(titular): store the data subject copy on the request`.

### Task 3: Entidade

**Files:** `titular/enums` (`GUARDA_DA_COPIA_DIAS = 7`, `VALIDADE_DO_LINK_HORAS = 72`, `MAXIMO_DA_COPIA_BYTES`), `titular/errors` (`COPIA_NAO_GERADA`, `COPIA_EXPIRADA`, `COPIA_EM_PEDIDO_DE_OUTRO_TIPO`, `COPIA_GRANDE_DEMAIS`), `PedidoDoTitular.ts` + teste.

**Interfaces:**
```ts
registrarCopia(c: { chavePdf: string; chaveZip: string; secoes: number; arquivos: number; bytes: number }, autorId: string, agora?: Date): void // COPIA + EM_ANALISE; expira em agora + 7 dias
copiaViva(agora?: Date): { chavePdf: string; chaveZip: string; expiraEm: Date } | null
exigirCopiaViva(agora?: Date): void          // COPIA_NAO_GERADA | COPIA_EXPIRADA
registrarLinkReenviado(autorId: string, agora?: Date): void
registrarLinkCopiado(autorId: string, agora?: Date): void   // dados { canal: 'TELEFONE' }, sem URL
expirarCopia(agora?: Date): { chavePdf: string; chaveZip: string } | null  // COPIA_EXPIRADA sem autor
```
`responder` passa a exigir cópia viva quando `tipo = COPIA`. `EventoNovo.autorId` vira `string | null`.

- [ ] Testes que falham para cada regra acima (inclusive: gerar de novo substitui a anterior; expirar o que não expirou devolve `null`).
- [ ] Implementar; `restore` revalida os CHECKs.
- [ ] **Commit** `feat(titular): model the data subject copy and its expiry`.

## Fatia 2 — portas

### Task 4: `CopiaStorage`

**Files:** `shared/storage/CopiaStorage.ts`, `MockCopiaStorage.ts`, `SupabaseCopiaStorage.ts`, `shared/registry.ts`.

```ts
abstract class CopiaStorage {
  subir(chave: string, corpo: ReadableStream<Uint8Array> | Uint8Array, contentType: string): Promise<{ bytes: number }>
  urlAssinada(chave: string, segundos: number): Promise<SignedUrl>
  remover(chaves: string[]): Promise<void>
  listar(prefixo: string): Promise<{ chave: string; criadoEm: Date }[]>
}
```
Supabase: `fetch` com `duplex: 'half'` no upload por stream; bucket `SUPABASE_BUCKET_COPIAS ?? 'copias-titular'`; chaves validadas por `validarChave`. Mock guarda em memória e conta bytes.

- [ ] Teste do Mock (contrato). O Supabase entra na lista de ambiente.
- [ ] **Commit** `feat(storage): a private bucket for the data subject copies`.

### Task 5: `LeiturasDaCopia`

**Files:** `titular/repositories/LeiturasDaCopia.ts` (abstrato) + `DrizzleLeiturasDaCopia.ts`.

`dadosDoTitular(clienteId): Promise<DadosDoTitular>` — as 12 seções da spec, cada uma um array tipado; auditoria **sem** `dados`, dispositivo **sem** token, pedidos **sem** comentários.

- [ ] Teste que falha no Postgres de teste: semeia **dois** titulares com dados em todas as seções; a leitura de um não traz nada do outro; seção vazia vem `[]`.
- [ ] **Commit** `feat(titular): read everything the Hub holds about a data subject`.

### Task 6: `MontadorDaCopia`

**Files:** `titular/objects/MontadorDaCopia.ts` (porta), `PdfLibMontadorDaCopia.ts`, `MockMontadorDaCopia.ts`.

```ts
pdf(dados: DadosDoTitular, geradoEm: Date): Promise<Uint8Array>
zip(arquivos: AsyncIterable<{ nome: string; bytes: Uint8Array }>): ReadableStream<Uint8Array>  // fflate Zip + ZipDeflate
```
O zip aborta com `COPIA_GRANDE_DEMAIS` ao passar de `MAXIMO_DA_COPIA_BYTES`.

- [ ] Testes reais sem banco: o PDF abre no `pdf-lib`, tem as 12 seções e "nada registrado" nas vazias; o zip abre no `fflate` (`unzipSync`) com os nomes `NN-tipo-nome.pdf`; o teto dispara.
- [ ] **Commit** `feat(titular): assemble the readable PDF and the streamed zip`.

## Fatia 3 — usecases

### Task 7: `GerarCopiaDosDados`

`POST /titular/pedidos/:id/copia`. Lê (transação só de leitura) → para cada documento vivo: `DocumentoStorage.baixar` → `Carimbador.carimbar` (marca "Cópia do titular" · "Pedido do titular" · pedidoId) → alimenta o zip; `pdf` → `CopiaStorage.subir` dos dois (chaves `copia/{pedidoId}/{geracaoId}.pdf|.zip`) → transação curta: `registrarCopia` + auditoria `gerar_copia_do_titular { secoes, arquivos }`. Falhou depois de subir: remove os objetos subidos.

- [ ] Testes (mocks de storage e montador, `erroDe`): ordem subir → commit; nada de conteúdo em auditoria/histórico; pedido de outro tipo; limpeza quando a transação falha.
- [ ] **Commit** `feat(titular): generate the data subject copy`.

### Task 8: Resposta, reenvio e link copiado

- [ ] `ResponderPedido`: `COPIA` exige `exigirCopiaViva`; o e-mail (depois do commit) leva o texto e duas URLs novas de `VALIDADE_DO_LINK_HORAS`; o histórico guarda só o texto.
- [ ] `ReenviarLinkDaCopia` (`POST .../copia/reenvio`, em `RESPONDIDO`): cópia viva → URLs novas + e-mail + `LINK_REENVIADO`; expirada → gera de novo (reusa o serviço da Task 7) e envia.
- [ ] `RegistrarLinkCopiado` (`POST .../copia/links`): exige cópia viva e titular sem e-mail; devolve as duas URLs e grava `LINK_COPIADO`.
- [ ] Auditoria: `reenviar_link_da_copia {}`, `registrar_link_copiado {}`.
- [ ] **Commit** `feat(titular): deliver the copy by e-mail, resend and copy links`.

### Task 9: `ExpirarCopias` na rotina

- [ ] Pedidos com `copia_expira_em < agora`: `expirarCopia` → `CopiaStorage.remover` → salvar; órfãos no prefixo `copia/` com mais de um dia e sem pedido: remover. Contagens no output de `RodarRotinaDiaria`.
- [ ] Auditoria `expirar_copia_do_titular {}` com autor `SISTEMA`.
- [ ] **Commit** `feat(rotina): expire the data subject copies`.

## Fatia 4 — telas

### Task 10: Leitura do detalhe

- [ ] `DetalheDoPedidoDoTitular` ganha `copia: { geradaEm, expiraEm, arquivos, bytes } | null`; histórico conhece os tipos novos (`LINK_COPIADO` sem autor exposto além do nome).
- [ ] **Commit** `feat(hub): the copy state in the request detail`.

### Task 11: Pen (pedir a vez à orquestração)

- [ ] Painel "Cópia dos dados" na coluna esquerda da A16 para `COPIA` (o que entra; estado não gerada / gerada em · expira em / expirada; "Gerar cópia"; para titular sem e-mail, os dois links com "Copiar"); "Reenviar link" no cabeçalho em `RESPONDIDO`. Frames novos por estado, só com `Copy` + `Update` (o `Insert` não renderiza neste app). Exportar alvos, entrar no grupo `titular`. Avisar ao sair; Ctrl+S é do Pablo.

### Task 12: Site

- [ ] `ColunaDoPedido.CopiaDosDados` + stories com `parameters.fidelity`; A16 conectada liga as quatro ações; `bun fidelity --group titular` com código 0.
- [ ] **Commit** `feat(site): the data subject copy panel (A16)`.

### Task 13: Gate e docs

- [ ] Na vez dada: bateria dos afetados; tsc api e site; biome; fidelity titular.
- [ ] Spec: "o que a implementação mudou"; `dw-hub-wireframe-map.md` e `estado-do-projeto.md`.
- [ ] Push e título/corpo do PR para a `dw-aprova-e1`.
