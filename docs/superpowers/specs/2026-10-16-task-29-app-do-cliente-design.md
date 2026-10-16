# Task 29, frente 3 — o app do cliente: entrada e explorar

Data: 16/10/2026. Task: [29 · App do cliente · Onboarding até criar a conta](https://app.clickup.com/t/86e34a903).
Segue a frente 1 (`2026-10-15-task-29-codigo-antes-do-token-design.md`, o contrato da identificação) e a frente 2
(`2026-10-16-task-29-documentos-da-entrada-design.md`). A frente 4 (prova de vida) continua sem fornecedor.

## Por que

A API do app está pronta até a análise de crédito e o interesse, mas o `packages/app` não existe: o
`APP_DO_CLIENTE_ABERTO` segue `false` porque não há cliente que use as rotas. Esta frente cria o app e entrega o
caminho que já funciona de ponta a ponta: entrar pelo CPF, confirmar o código do e-mail, passar pela análise e
explorar os imóveis, registrando interesse.

## Decisões (Gabriel, 16/10)

1. **Escopo: entrada e explorar.** Identidade (04A–04H), pré-aprovação (05A–05K), renda e documentos ficam para
   depois da face: sem ela, ninguém passa da `IDENTIDADE_INTRO`. O endpoint em que o cliente escolhe a renda
   (`rendaInformada`) vai junto com as telas da pré-aprovação, não aqui.
2. **Onde roda: web e Android.** Site mobile num projeto novo da Vercel, para o Gabriel testar, e um APK de teste
   gerado pelo Capacitor no fim da frente, instalado à mão. Loja fica para quando houver conta paga.
3. **Jornada na 04A: explorar com faixa.** O app mostra o explorar com a faixa "Em breve você confirma sua
   identidade por aqui; enquanto isso, veja os imóveis". O cliente registra interesse, como já pode.
4. **Telas que faltam no pen são desenhadas antes do código.** Código, e-mail do CPF novo, "Fale com a DW" e a
   faixa do explorar entram no `design/dw-aprova-e-hub.pen` pelo Pencil, e o Gabriel aprova o desenho. A régua de
   fidelidade passa a valer para o app.
5. **Arquitetura A: rotas que seguem a jornada.** Depois do token, quem decide a tela é o `GET /jornada`; o app não
   deduz. Sem máquina de estados no app (duplicaria a regra da API) e sem o cliente RPC do Hono (as rotas usam o
   `rota.post` do projeto, que o `hc` não enxerga).
6. **Consentimento registrado.** A 03 continua, com texto novo (não há mais consulta a bureau desde a task 58, e
   "fica registrada no meu histórico de crédito" é falso). O aceite vai para a API com a versão dos termos.
7. **Termos: página `/termos` no site**, com um rascunho escrito aqui e aprovado pelo Gabriel. Antes de abrir o
   app em produção, o texto passa por alguém da DW ou por um advogado.
8. **A jornada nasce na verificação.** Desde a task 58 nada chama o `IniciarJornada`: o cliente que entra pelo
   código fica sem jornada, e o `GET /jornada` dá 404. O `VerificarCodigo` passa a iniciá-la na mesma transação,
   para o cliente novo e para o que já existe sem jornada (o cadastrado no Hub começa na primeira entrada no app).
9. **Execução pelo pipeline de cinco agentes** (implementador, revisor, aprovador que vigia as reviews,
   comunicação e testes), depois do plano aprovado.

## API

- `POST /clientes/identificacao { cpf, codigoCorretor?, aceite: { versao } }`. `aceite` é obrigatório; a versão
  aceita é só a vigente, `TERMOS_VIGENTES = '2026-10'` (constante na API, exportada para o app e o site). Outra
  versão, ou `aceite` ausente, dá **422 `TERMOS_DESATUALIZADOS`**. A verificação do código
  (`/clientes/identificacao/codigo`) dá o mesmo 422 ao desafio aberto com outra versão ou sem aceite, antes de contar
  tentativa (review do Codex na #272). Nada mais no contrato muda.
- **Migration 0074, só aditiva:** `termos_versao text` e `termos_aceitos_em timestamptz`, anuláveis, em
  `desafio_de_identificacao` e em `cliente`. O `IdentificarCliente` grava o aceite no desafio; o `VerificarCodigo`
  copia para o cliente, o novo e o que já existe (o aceite mais recente vale). O desafio de `FALE_COM_A_DW` não
  existe, então esse aceite fica só na auditoria.
- **Auditoria:** o evento da identificação passa a levar `termosVersao`. Nunca o CPF nem o e-mail.
- **Jornada na verificação (decisão 8):** `JornadaRepository.iniciarSeAusente(jornada, tx)` grava com
  `on conflict (cliente_id) do nothing` e diz se gravou; o `VerificarCodigo` chama na mesma transação e o evento
  dele leva `jornadaIniciada`. Sem exceção dentro da transação, que no Postgres a abortaria.
- **CORS:** não muda código. A lista vem de `CORS_ORIGINS` (`src/index.ts`); o Gabriel acrescenta no Render o
  domínio do projeto novo na Vercel e `https://localhost`, que é a origem do Capacitor no Android.
- Nenhuma rota nova.

## Site

- Página `/termos` (grupo `(marketing)`), com o texto em linguagem simples: que dados pedimos (CPF, e-mail,
  telefone quando houver), para que servem (identificar, mostrar imóveis do perfil, levar o interesse ao corretor
  e ao correspondente), com quem são compartilhados (corretor e correspondente da DW), por quanto tempo ficam
  guardados, como pedir a exclusão (o WhatsApp geral da DW) e a versão `2026-10` no rodapé.
- A página entra no `sitemap.ts`.

## Pen

No `design/dw-aprova-e-hub.pen`, no estilo das 04 · CPF e 08 · Cadastro:

- **Código** — seis caixas, o e-mail mascarado do destino, "Reenviar" depois de 30 s, a mensagem de tentativas
  restantes.
- **E-mail** — o CPF novo informa o e-mail que vai receber o código.
- **Fale com a DW** — o CPF cadastrado sem e-mail: o botão abre o WhatsApp geral da DW (o `WHATSAPP` de
  `packages/site/lib/conteudo.ts`, nunca o do corretor).
- **Faixa do explorar** — variante da 13 com a faixa da decisão 3.
- **03 · Consentimento** — o texto novo: "Autorizo o uso do meu CPF para me identificar e mostrar imóveis do meu
  perfil." O resto da tela não muda.

O Gabriel aprova o desenho antes das PRs de tela.

## O app (`packages/app`)

**Pilha:** Vite, React 19, TanStack Router e TanStack Query, Tailwind 4, Capacitor (Android). Os tokens de cor,
tipo e espaço saem do `dw-aprova-e-hub.pen`. Os componentes do Hub não entram: são outro visual.

**Pastas**

```
src/api/       cliente fetch, sessão, Cofre, mapa de erros
src/rotas/     uma rota por tela, e a guarda `/`
src/telas/     componentes de tela, com a story ao lado
src/ui/        componentes do app (botão, campo, caixa do código, faixa, barra de baixo)
src/lib/       funções puras: mapa de telas, máscaras, mensagens
```

**Cliente da API (`src/api/`)**

- Base da URL pela env (`VITE_API_URL`). Tipos e schemas zod importados de `@dw-aprova/api`, como o site faz, e
  `@dw-aprova/api` vai como dependência de dev.
- O token curto (30 min) fica em memória. O refresh token (30 dias) fica no **`Cofre`**, uma interface com duas
  implementações: `localStorage` na web e o Secure Storage do Capacitor no Android.
- No 401, renova **uma vez** e repete o pedido. Vários 401 ao mesmo tempo esperam a mesma renovação (uma promessa
  só). Se a renovação falha (`SESSAO_INVALIDA`), a sessão é apagada e o app vai para a 01 com o aviso "Sua sessão
  terminou. Entre de novo com o seu CPF."
- O refresh usado de novo derruba todas as sessões na API (frente 1). A promessa única é o que impede o app de
  fazer isso consigo mesmo.

**Risco do `localStorage` na web.** O refresh de 30 dias fica exposto a XSS. Para reduzir: CSP rígida no
`vercel.json` do app (`script-src 'self'`, sem script de terceiros, sem analytics) e nenhum HTML vindo da API
renderizado cru. O cookie `httpOnly` seria mais seguro, mas exige a API no mesmo domínio, e ela está no Render.

**Rotas e a guarda**

- `TelaId` vira caminho num mapa só (`src/lib/telas.ts`), com teste que percorre o enum inteiro: tela nova na API
  sem rota no app quebra o teste.
- `/` é a guarda. Sem sessão, vai para a 01. Com sessão, lê o `GET /jornada` e redireciona para a rota da `tela`.
  As telas fora do escopo (identidade e pré-aprovação) caem no explorar com a faixa; as outras telas desta
  frente têm rota própria.

**Fluxo**

1. **01 · Abertura.** Guarda o `?c=` do link do corretor (o `codigoCorretor`) até a identificação.
2. **03 · Consentimento**, depois **04 · CPF**, que manda `{ cpf, aceite: { versao: TERMOS_VIGENTES },
   codigoCorretor }`. A `situacao` decide:
   - `CODIGO_ENVIADO` → **Código**, com o `destino` mascarado;
   - `INFORME_CONTATO` → **E-mail** (`POST /clientes/identificacao/contato`) → **Código**;
   - `FALE_COM_A_DW` → **Fale com a DW**.
3. **Código** (`POST /clientes/identificacao/codigo { desafioId, codigo, cpf }`). Com o token, a sessão é gravada
   e o app vai para `/`. "Reenviar" (`/reenviar`) aparece depois de 30 s.
4. **05 · Analisando** (jornada em `CPF_INFORMADO`): chama `POST /jornada/credito`, fica na tela pelo menos 2 s e
   segue para a **06 · Pode continuar** ou a **07 · Precisa avaliar**, conforme o estado devolvido. As duas levam
   ao explorar.
5. **13 · Explorar** (`GET /vitrine/empreendimentos`), com a faixa quando a jornada pede identidade. **16 ·
   Detalhe** (`GET /empreendimentos/:id` e `/unidades`). **17 · Confirmar interesse** (`POST /interesses`).
6. **Barra de baixo:** só o Explorar funciona. Minha compra, Notificações e Perfil aparecem desligados com
   "em breve" (a regra do Hub: ação de tela que não existe nasce desabilitada).

**Erros**

| Código | Onde | O que a tela faz |
|---|---|---|
| `TERMOS_DESATUALIZADOS` | CPF, Código | volta à 03 para aceitar de novo |
| `CODIGO_INVALIDO` | Código | "Código errado. Restam N tentativas." |
| `DESAFIO_EXPIRADO`, `DESAFIO_INVALIDO` | Código, E-mail | volta ao CPF: "O código venceu. Peça outro." |
| `IDENTIFICACAO_EM_EXCESSO` | CPF, Reenviar | "Muitas tentativas. Espere alguns minutos." |
| `ENVIO_INDISPONIVEL` | CPF, E-mail, Reenviar | "Não conseguimos mandar o e-mail agora. Tente de novo." |
| `SESSAO_INVALIDA` | qualquer | apaga a sessão, vai para a 01 com aviso |
| rede, 5xx | qualquer | "Não foi possível agora" e "Tentar de novo" |

Toda mensagem mora num mapa só (`src/api/erros.ts`), com teste que cobre cada código que as rotas usadas podem
devolver; código desconhecido cai na mensagem genérica, nunca na tela em branco.

**Fidelidade.** Storybook no app, com story de dado fixo para cada tela e `parameters.fidelity = { pen }`. O
app ganha o próprio `packages/app/fidelity.config.json` (pen do app, alvos em `design/telas-app`, stories em
`src`, build do Storybook do app). O motor já procura o config subindo a partir da pasta atual, então rodado de
dentro de `packages/app` ele mede o app, e da raiz continua medindo o Hub, sem mudar uma linha do motor. Grupos novos: `app-entrada` (01, 03, 04, E-mail, Código, Fale com a DW) e `app-explorar`
(05, 06, 07, 13 com e sem faixa, 16, 17, barra de baixo).

**Deploy**

- Projeto novo na Vercel, raiz `packages/app`, publicando só a `main` (`git.deploymentEnabled`, como o site).
- APK: `bunx cap sync android` e o build de debug, rodados à mão, com o passo a passo em `packages/app/README.md`.
- O `APP_DO_CLIENTE_ABERTO` segue `false` em produção. Abrir é decisão do Gabriel, depois do texto dos termos
  revisado.

## Entrega

| PR | O que entra | Depende de |
|---|---|---|
| A | API: aceite dos termos, migration 0074, jornada na verificação. Site: `/termos` | — |
| B | Pen: as quatro telas novas, o texto da 03 e a faixa (aprovação do Gabriel) | — |
| C | Esqueleto: Vite, Router, Query, tokens, Capacitor, cliente com refresh e `Cofre`, guarda `/`, mapa de telas, Storybook, fidelity com segundo alvo, Vercel | A |
| D | Entrada: 01, 03, 04, E-mail, Código, Fale com a DW; grupo `app-entrada` | B, C |
| E | 05, 06/07, explorar com faixa, detalhe, interesse, barra de baixo; grupo `app-explorar` | B, C |
| F | APK de teste, `BACKLOG.md`, `estado-do-projeto.md`, Projects Dashboard | D, E |

A e B andam em paralelo; D e E também.

## Testes

- **API** (`bun test` de dentro de `packages/api`, Postgres na 5437): identificar sem `aceite` ou com versão velha
  dá 422; o aceite chega ao cliente novo e ao que já existe; a auditoria leva a versão; a migration passa no
  verificador do release como só aditiva.
- **Lógica do app** (`bun test`, funções puras):
  - dois 401 ao mesmo tempo fazem um refresh só;
  - a renovação que falha apaga a sessão;
  - o mapa de telas cobre o enum `TelaId` inteiro;
  - o mapa de erros cobre todo código das rotas usadas, e o desconhecido cai na genérica;
  - a máscara do CPF e a caixa do código aceitam colar.
- **Telas:** `bun fidelity --group app-entrada` e `--group app-explorar` saindo com código 0.
- **e2e (Playwright)** contra a API local, numa porta própria:
  - CPF novo: aceite, CPF, e-mail, código, analisando, explorar, interesse registrado;
  - CPF cadastrado: código direto pelo destino mascarado;
  - sessão vencida: o token curto expira e o app renova sem sair da tela.
  O e2e lê o código pelo envio de teste da API, registrado só no registry de integração, nunca no real.
- **Prova do vermelho:** sem o refresh no cliente, o e2e da sessão vencida falha.

## Fora desta frente

- Identidade, face, pré-aprovação, renda e documentos (frente 4 e seguintes).
- Sair da conta (vai com o Perfil), Minha compra, Notificações e push.
- Publicação nas lojas.
- Abrir o `APP_DO_CLIENTE_ABERTO` em produção.
- Ajustar no pen as telas de cadastro com senha e login (08–12), que a frente 1 deixou sem uso.

## Pronto quando

- As seis PRs estão na `main`, com os testes acima passando e o vermelho provado.
- O app está no ar na Vercel e conversa com a API de produção (CORS), com o `APP_DO_CLIENTE_ABERTO` ainda `false`.
- O APK de teste instala e entra num Android.
- O `BACKLOG.md` e o `docs/estado-do-projeto.md` registram a frente 3 como entregue.
