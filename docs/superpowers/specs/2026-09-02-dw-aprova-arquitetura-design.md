# DW Aprova — Arquitetura e estrutura do monorepo

**Data:** 2026-09-02
**Status:** aprovado
**Autor:** Gabriel Paiva

## Contexto

DW Aprova é o aplicativo de clientes de uma imobiliária de João Pessoa que vende
apartamentos do Minha Casa Minha Vida. O público é de baixa renda, inclui pessoas mais
velhas, e o objetivo é sair do aluguel comprando o primeiro imóvel.

A jornada de entrada é a parte crítica do produto. O cliente não cria conta ao informar o
CPF: a conta só é liberada depois de confirmar identidade (documento com foto e leitura
facial) e passar por uma pré-aprovação de crédito com documentos de renda e residência.
São 18 telas já desenhadas no Pencil, que juntas formam uma máquina de estados.

> **Desde a task 85 (reunião de 08/10/2026):** a pré-aprovação não prende o cliente. Esperando a
> análise (ou a triagem), ele vê os imóveis e registra interesse; a conta continua vindo depois da
> pré-aprovação, e a negociação continua esperando o crédito. Ver
> `2026-10-08-task-85-sem-triagem-nao-trava-design.md`.

O briefing completo do produto está em `psb/briefing-dw-aprova.md`. O design está no
arquivo Pencil do projeto.

Este documento cobre a arquitetura e a estrutura do repositório. Não cobre o desenho das
telas nem as regras comerciais do catálogo.

## Decisões

| Área | Decisão | Motivo |
|---|---|---|
| Repositório | `GabrielFpaiva/dw-aprova`, privado | Pablo entra como colaborador com write |
| Monorepo | Bun workspaces + Nx | Mesmo padrão do `Medscall/monorepo` |
| API | Bun, com o roteamento em `controllers/` e `handlers/` próprios | Padrão Medscall; o wiring exato sai da leitura de `packages/api/src/shared` do Medscall na task 1 |
| ORM | Drizzle | Padrão Medscall; já usado no Daybid |
| Banco | Neon Postgres | Já usado no Daybid e no Revenue API |
| Arquivos | Cloudflare R2, bucket privado | Sem cobrança de egress, e o hub relê documento o dia inteiro |
| Auth | Better Auth | Sessões no próprio Postgres; CPF como identificador |
| App do cliente | Vite + React + TanStack Router + Capacitor | Capacitor exige build estático; Next com SSR briga com isso |
| Site e hub | Next (App Router) | A landing precisa de SEO |
| Animações | `motion` | Restrito a `transform` e `opacity` |
| Contratos | SDK gerado do OpenAPI | Ninguém escreve tipo à mão |
| Lint | Biome + ESLint | Padrão Medscall |
| Testes | `bun test` colado ao usecase; Playwright em `packages/e2e` | Padrão Medscall |
| Deploy web | Vercel | Preview por PR sem configuração |
| Deploy API | Render | Servidor contínuo: upload e chamada externa não cabem em função serverless |

### Do Medscall, o que não vem

Mastra/AI, OpenTelemetry, BullMQ, i18next e Storybook. Nenhum tem uso no MVP. Entram
quando aparecer a necessidade concreta.

### Domínios

- `dwimoveisjp.com.br` — landing pública, feita pelo Pablo
- `dwimoveisjp.com.br/dwhub` — painel de corretor e admin, mesma aplicação Next
- `app.dwaprova.com.br` — app do cliente em web, e o conteúdo da casca Capacitor
- `api.dwaprova.com.br` — API

## Estrutura do repositório

```
dw-aprova/
  packages/
    api/          Bun + Drizzle + Better Auth
    app/          Vite + React + TanStack Router + Capacitor
    site/         Next: landing + /dwhub
    sdk/          gerado do OpenAPI da api
    ui/           tokens e componentes do Pencil
    e2e/          Playwright
  docker/         Postgres local
  scripts/        cli.ts
  docs/
  .specs/  .plans/
  nx.json  biome.jsonc  bun.lock  package.json
```

`CODEOWNERS` divide o trabalho:

```
packages/site/app/(marketing)/   @pablo
packages/site/app/dwhub/         @GabrielFpaiva
packages/api/  packages/app/     @GabrielFpaiva
packages/ui/                     @GabrielFpaiva @pablo
```

## Agregados da API

Cada agregado tem a mesma forma interna, copiada do Medscall:

```
packages/api/src/<agregado>/
  entities/      objects/     enums/     errors/    events/
  usecases/      regra de negócio, com o .test.ts ao lado
  services/      portas para o mundo externo
  repositories/  persistência
  controllers/   um arquivo por ação
  handlers/      external.ts (público) e internal.ts (hub)
  middlewares/
  registry.ts    wiring
  index.ts
```

Agregados do MVP:

- **`shared/`** — `CPF`, `Telefone`, `Dinheiro`, `Arquivo`, `Resultado`, além de db, erros e eventos
- **`cliente/`** — `Cliente`, `NivelInterno` (bronze, prata, ouro)
- **`identidade/`** — `DocumentoIdentidade`, `ProvaDeVida`, `ConfirmacaoIdentidade`
- **`credito/`** — `ConsultaSerasa`, `PreAprovacao`, `TipoRenda`, `DocumentoExigido`, `DocumentoEnviado`
- **`corretor/`** — `Corretor`, `CodigoAtribuicao`
- **`jornada/`** — `Jornada`, a máquina de estados do onboarding

`imovel/` e `interesse/` ficam para depois. O catálogo só tem público quando alguém
consegue criar conta.

## `jornada` — a máquina de estados

As 18 telas do Pencil são uma máquina de estados só. Ela existe em um lugar; o app e o
hub leem, nenhum dos dois recalcula.

```
CPF_INFORMADO
  → consulta Serasa
      PODE_CONTINUAR
      BLOQUEADO_CORRETOR        (encerra: cadastro bloqueado)

PODE_CONTINUAR
  → DOCUMENTO_ENVIADO
  → FACE_CONFIRMADA             (ou FACE_FALHOU, que volta para DOCUMENTO_ENVIADO)
  → IDENTIDADE_CONFIRMADA

IDENTIDADE_CONFIRMADA
  → TIPO_RENDA_ESCOLHIDO
  → DOCUMENTOS_PENDENTES (n de 4)
  → EM_ANALISE
      APROVADA
      PENDENTE                  (documento ilegível: volta para DOCUMENTOS_PENDENTES)
      RECUSADA                  (encerra: cadastro bloqueado, vai para o corretor)

APROVADA
  → CONTA_LIBERADA
  → cadastro em 4 passos
  → CONTA_CRIADA
```

`GET /jornada` devolve o estado atual e o que falta. É essa resposta que decide qual tela
abrir.

Três consequências que justificam o agregado:

Fechar o app no meio do fluxo não perde nada. O cliente reabre e a jornada diz onde parou.

O corretor no hub vê o mesmo estado com o mesmo nome, sem tradução no meio.

Os testes de `usecases/` cobrem a máquina inteira sem subir banco nem navegador, que é
onde bug de fluxo costuma se esconder.

## Autenticação

Better Auth com adapter do Drizzle, sessões no Postgres. Login por CPF e senha. Papéis:
`cliente`, `corretor`, `admin`.

No app, o token vai no Secure Storage do Capacitor. Não em `localStorage`: a WebView
compartilha storage e isso já vazou sessão em aplicativos de terceiros.

No hub, cookie `httpOnly` com `SameSite`.

Recuperação de senha por código, com o cliente escolhendo entre SMS e e-mail, conforme o
briefing.

## Documentos e armazenamento

```
app → POST /documentos/upload-url     API devolve URL assinada do R2
app → PUT  <url do R2>                arquivo vai direto, não passa pela API
app → POST /documentos/confirmar      API marca o documento como "enviado"
API → adapter de identidade           "validando" → "aprovado" ou "recusado"
hub → GET  /documentos/:id/url        URL assinada, validade de 5 minutos
```

O arquivo nunca trafega pela API. Um servidor pequeno no Render não segura upload de foto
de documento em paralelo, e a queda aconteceria justamente no pico.

Estados de `DocumentoEnviado`: `pendente`, `enviado`, `validando`, `aprovado`, `recusado`.
São os mesmos nomes que aparecem nas telas.

### Retenção

A selfie da prova de vida é apagada assim que a validação termina. O documento com foto
fica retido enquanto durar a relação com o cliente. Essa distinção precisa constar na
política de privacidade.

Documento com foto e imagem facial são dado pessoal sensível pela LGPD. O bucket é
privado, sem leitura anônima, e todo acesso passa por URL assinada de validade curta.

## Integrações externas

Cada integração entra por uma porta no agregado, com adaptador trocável:

```
credito/services/ConsultaCreditoPort        → SerasaAdapter          contratado
identidade/services/VerificacaoIdentidade   → FakeAdapter            fornecedor a definir
shared/services/EnvioCodigoPort             → FakeAdapter            fornecedor a definir
shared/services/NotificacaoPort             → adapter de push
```

O adaptador fake devolve cenário controlado por variável de ambiente: aprovado, pendente,
recusado, timeout. Com isso as 18 telas ficam navegáveis desde o primeiro dia, sem
depender de contrato, e os cenários de erro ficam testáveis.

A prova de vida provavelmente exigirá SDK nativo. O Capacitor permite chamá-lo mesmo com a
tela em web, então a escolha do fornecedor não fica travada pela arquitetura.

## Testes

`bun test` com o arquivo de teste ao lado do usecase, como no Medscall. TDD nos usecases.

Playwright em `packages/e2e` cobrindo a jornada do CPF até a conta criada, usando os
adaptadores fake para forçar cada desfecho.

## CI e deploy

GitHub Actions. Em pull request roda `nx affected` com tsc, biome e test. E2E roda só
quando o PR toca `packages/api` ou `packages/app`.

A Vercel cria preview por PR sozinha. O Render sobe na `main`. Branch protection na `main`
exigindo CI verde e uma revisão.

## Ordem de construção

1. Esqueleto do monorepo, CI e Postgres local via docker
2. `shared` e `jornada`, com os testes escritos antes
3. Better Auth e `cliente`
4. `identidade` com adaptador fake
5. `credito` com Serasa real e upload no R2
6. `app` consumindo o SDK, telas na ordem do Pencil
7. `/dwhub` para o corretor validar documento
8. Capacitor e submissão nas lojas

## Fora de escopo

Catálogo de imóveis, favoritos, indicação entre clientes, saldo de pontos, chatbot com IA,
e o assistente flutuante do corretor. Todos estão no briefing como fase posterior ou como
evolução pós-MVP.

## Riscos e pendências

**Conta Apple Developer PJ.** Exige número D-U-N-S da empresa e costuma levar de uma a três
semanas. Precisa ser solicitada antes de o código ficar pronto, ou vira o gargalo do
lançamento.

**Política de privacidade.** Obrigatória nas duas lojas. No caso do DW Aprova precisa de
texto jurídico de verdade, porque há coleta de documento com foto e imagem facial.

**App Store, guideline 4.2.** A Apple rejeita aplicativo que é só um site embrulhado. A
casca precisa entregar câmera, push e prova de vida nativos para passar.

**Fornecedor de identidade indefinido.** Enquanto não houver contrato, o fluxo roda com
adaptador fake. A troca é de um arquivo, mas o prazo de homologação do fornecedor é
desconhecido.

**Landing em domínio compartilhado.** A landing e o `/dwhub` são a mesma aplicação Next, o
que resolve o roteamento por path. Se a landing sair do repositório no futuro, o hub passa
a precisar de subdomínio próprio.

**Desempenho em aparelho modesto.** O público-alvo usa celular de entrada. As animações com
`motion` ficam restritas a `transform` e `opacity`, e `prefers-reduced-motion` é
respeitado.
