# Task 31 — acompanhamento, push e segunda leva no app

Data: 19/10/2026. Task: [31 · App do cliente · Catálogo, interesse, acompanhamento e push](https://app.clickup.com/t/86e34a90r).
Segue a frente 3 da task 29 (`2026-10-16-task-29-app-do-cliente-design.md`), que entregou o catálogo e o interesse
(itens 1 e 2 desta task). Anda junto com a frente 4 da 29 (identidade, renda, documentos da entrada,
pré-aprovação), escrita em paralelo.

## Por que

O cliente já entra no app, vê os imóveis e registra interesse. Depois disso o app não mostra mais nada: a aba
"Minha compra" e o "Perfil" estão desligados, nenhum aparelho se registra para push e a segunda leva de documentos
só chega pelo WhatsApp. Esta task fecha o resto da 31: o acompanhamento da compra (item 3), o push de visita
(item 4) e a segunda leva pelo app (item 5).

## Decisões (Gabriel, 19/10)

1. **Segunda leva pelo app.** O cliente envia pelo app o que a segunda leva pede e reenvia o que foi devolvido.
   Vale a decisão de 23/09 (os dois caminhos, app e corretor). A regra `UZS2i` do pen ("Documentos vão pelo
   WhatsApp, não pelo app") muda.
2. **O app mostra o corretor**: o primeiro nome e um botão de WhatsApp, do corretor da negociação ativa.
3. **Inconformidade aparece como "em análise"**, e conformidade como "análise concluída, falta assinar". O app
   nunca diz "aprovado" para o financiamento.
4. **Fora da 31:** a tela de Notificações (21) e qualquer push além do de visita.
5. **Push: o código entra já, desligado até o Firebase** (task 30). Só Android. Sem web push.
6. **Perfil mínimo com "Sair".** O "Sair" também tira o aparelho do push. Rota nova na API para os dados do
   cliente.
7. **Cliente com interesse e sem negociação vê "Interesse enviado em dd/mm"**, por uma leitura nova na API.

**Regras da 29 que valem aqui** (Gabriel, 19/10):

- O cliente não aprovado vê os imóveis e registra interesse, mas a negociação não começa. Na "Minha compra" ele
  fica no estado da decisão 7.
- O componente de upload é entregue pela frente 4 da 29. A 31 reusa, não cria outro.
- Os desenhos das duas tasks vão em série no mesmo `.pen`, a 29 primeiro.

**Decididas nesta spec** (sem pergunta ao Gabriel, para não travar):

- A devolução aparece ao cliente sem o motivo escrito pelo revisor. O motivo é texto livre, escrito para a equipe,
  e pode trazer dado interno. O app mostra "Precisa enviar de novo" e o botão de WhatsApp do corretor.
- A lista de documentos do app tem só o que o cliente pode fazer: as vagas vazias da segunda leva e as
  devoluções em aberto de qualquer leva da negociação ativa, mais o que ele enviou pelo app. As vagas vazias da
  primeira leva não aparecem (a entrada é da 29; o resto vem pelo corretor).
- "Sair" encerra a sessão também na API (rota nova), além de apagar o `Cofre`. Sem isso o refresh de 30 dias
  seguiria valendo depois do "Sair".
- O toque no push de visita abre a "Minha compra". O app não tem tela de visita.
- O pedido de permissão do push aparece uma vez, logo depois do interesse enviado (17). A visita só existe
  depois do interesse.

## API

**Acompanhamento**

- `GET /negociacao` ganha dois campos:
  - `corretor: { primeiroNome, whatsapp } | null` — o primeiro nome do `usuario.nome` do corretor da negociação
    e o `whatsapp` dele (só dígitos). Sem WhatsApp cadastrado, `whatsapp` vai nulo.
  - `atualizadoEm` — o `updated_at` da negociação.
  Nada mais muda: sem correspondente, sem id de interesse, sem dado do processo interno.
- `GET /interesse` (novo, singular, como `/negociacao`): o interesse mais recente do cliente ainda aberto
  (`encerrado_em` nulo). Devolve `{ empreendimentoId, empreendimentoNome, bairro, enviadoEm }`. Sem interesse
  aberto, **404 `INTERESSE_NAO_ENCONTRADO`**. Caminho distinto de `/interesses` (Hub), pelo mesmo motivo de
  `/negociacao` e `/negociacoes`.
- `GET /financiamento` não muda. O mapa `SITUACAO_NO_APP` também não: a palavra é do app (decisão 3).

**Perfil e sessão**

- `GET /cliente` (novo, singular): `{ nome, cpfMascarado, email, telefone, renda: { tipo, valor } | null }`. O CPF
  sai mascarado da API (`***.456.789-**`); o completo nunca volta. `nome` e `telefone` podem ser nulos (quem entra
  pelo app só informa CPF e e-mail).
- `POST /clientes/sessao/encerrar { refreshToken }` (novo): revoga a sessão daquele refresh. Responde 204 mesmo
  quando o token não existe ou já foi revogado, para não confirmar nada a quem tenta.

**Segunda leva**

- `GET /meus-documentos`: o que o cliente pode fazer, da negociação ativa. Uma linha por vaga:
  `{ tipo, situacao, documentoId | null }`, com `situacao` em `FALTA`, `EM_REVISAO`, `APROVADO` ou `DEVOLVIDO`.
  Entram as vagas da segunda leva (`exigencias('SEGUNDA', renda)`, hoje só o extrato de quem tem renda informal),
  as devoluções em aberto de qualquer leva e os documentos que o próprio cliente mandou por aqui. Monta com
  `montarChecklist`, a mesma regra do Hub. Sem negociação: 200 com a consulta da pré-aprovação; negociação cancelada: 404 `NEGOCIACAO_NAO_ENCONTRADA`.
- `POST /meus-documentos { tipo, nomeArquivo, contentType, tamanhoBytes }` e `POST /meus-documentos/:id/confirmar`:
  o upload em duas etapas, igual ao da entrada (URL assinada, depois a confirmação que confere o arquivo). Regras:
  - só com negociação ativa; o documento nasce preso a ela, com origem `APP` e `anexadoPor` nulo;
  - o `tipo` precisa ser uma vaga vazia da segunda leva ou ter devolução em aberto; senão **409
    `TIPO_NAO_EXIGIDO`**;
  - trava a negociação (`findByIdTravada`), como o `IniciarAnexo`, para dois envios não ocuparem a mesma vaga;
  - o reenvio fecha a devolução em aberto pela mesma regra do `ConfirmarAnexo`;
  - limite de tamanho e tipos de arquivo de `exigirDentroDoLimite` e do schema da entrada.
- A confirmação audita `confirmar_documento_da_leva`, que entra em `REGRAS_POR_ACAO` com a regra
  `documentoParaRevisar`: o revisor é avisado como no anexo do Hub.
- As duas rotas de escrita ficam atrás de `portaDoApp`. As leituras não, como `/negociacao` e `/financiamento`.
- Caminho `/meus-documentos`, e não `/documentos/...`: o Hub tem `GET /documentos/:id`, e um `GET
  /documentos/meus` disputaria o mesmo caminho (o comentário de `documento/handlers/external.ts` explica).

**Sem migration.** Tudo o que as rotas leem já existe (`interesse.created_at`, `negociacao.updated_at`,
`usuario.whatsapp`, `cliente.renda_*`, `sessao_do_app.revogada_em`). Se uma PR acabar pedindo coluna, vale a regra
do merge depois da migration em produção (`CLAUDE.md`).

## Pen

No `design/dw-aprova-e-hub.pen`, **depois** de mesclado o desenho da frente 4 da 29.

- **19 · Minha compra — vazia** (`UVzIJ`): fica como está.
- **19.1 · Minha compra — interesse enviado** (nova): o empreendimento, "Interesse enviado em dd/mm" e "A equipe
  da DW vai entrar em contato com você."
- **20 · Minha compra — negociação ativa** (`bN0jI`), ajustada:
  - o corretor pelo `C2 · Corretor` (primeiro nome e WhatsApp), no lugar de "fale com a Ana Paula";
  - os números do financiamento quando houver simulação: valor do imóvel, entrada e parcela estimada;
  - a linha do tempo: Interesse enviado → Documentos → Análise do financiamento → Assinatura → Contrato
    assinado → Imóvel entregue. Sai a etapa "Aprovado" (decisão 3);
  - "Documentos" leva à tela nova e diz quantos faltam.
- **20.1 · Meus documentos** (nova): a lista com os quatro estados (falta, em revisão, aprovado, precisa enviar
  de novo), usando o upload da 29.
- **22 · Perfil** (`zi0KG`), ajustada: sem "Nível Prata", sem "Análise de crédito", com "Sair". Campo nulo some.
- **Pedido do push** (nova variante da 17): depois do "Interesse enviado", "Quer aviso das suas visitas?", com
  "Quero" e "Agora não".
- **C2 · Tab Bar** (`zr7Nu`) com Explorar, Minha compra e Perfil ativos. Substitui a "só Explorar" (`i0RHZW`).
- Regra `UZS2i`: "A segunda leva e o reenvio de documento devolvido vão pelo app ou pelo corretor."

O Gabriel aprova o desenho antes das PRs de tela.

## O app (`packages/app`)

**Rotas.** Em arquivo próprio (`src/rotas/compra.tsx`), como `explorar.tsx`, para o conflito com a 29 ficar em
uma linha da árvore. Todas com `protegida(...)`: exigem sessão e não passam pela jornada. A guarda `/` e o
`lib/telas.ts` são da 29.

- `/minha-compra`: chama `GET /negociacao`. Com negociação, a 20 (e `GET /financiamento` para a análise e os
  números). Sem negociação (404), `GET /interesse`: com interesse, a 19.1; sem (404), a 19.
- `/minha-compra/documentos`: `GET /meus-documentos` e o upload.
- `/perfil`: `GET /cliente`.

**Linha do tempo.** Calculada no app a partir de `etapa` (negociação) e `situacao` (financiamento). Um mapa só
(`src/lib/compra.ts`), com teste que percorre os dois enums inteiros:

| Fonte | Valor | O que a tela diz |
|---|---|---|
| interesse | sempre concluído | "Interesse enviado", com a data quando o `GET /interesse` a dá (sem data se der 404) |
| meus documentos | vagas em `FALTA` ou `DEVOLVIDO` | "Documentos: faltam N"; sem nenhuma, "Documentos em dia" |
| financiamento | 404 | "Análise do financiamento: ainda não começou" |
| financiamento | `EM_ANDAMENTO`, `INCONFORME`, `CANCELADO` | "Em análise" |
| financiamento | `AGUARDANDO_ASSINATURA` | "Assinatura: o formulário está com você" |
| financiamento | `CONFORME` | "Análise concluída, falta assinar" |
| negociação | `INICIADA`, `FINANCIAMENTO_EM_ANDAMENTO` | contrato e entrega ainda por vir |
| negociação | `CONTRATO_ASSINADO` | "Contrato assinado" |
| negociação | `IMOVEL_ENTREGUE` | "Imóvel entregue" |
| negociação | `CANCELADA` | inalcançável (o `/negociacao` só devolve a ativa); se vier, a 19 |

Valor novo num dos enums sem linha no mapa quebra o teste. Nenhum texto diz "aprovado".

**Corretor.** O botão abre `https://wa.me/55<whatsapp>`. Sem `whatsapp`, abre o WhatsApp geral da DW (o mesmo da
"Fale com a DW").

**Barra de baixo.** As três abas ativas, com `aria-current` na aba da rota.

**Sair.** Na ordem, cada passo sem travar o seguinte se falhar: remove o aparelho (`POST /dispositivos/remocao`,
se houver token guardado), encerra a sessão (`POST /clientes/sessao/encerrar`), apaga o `Cofre` e vai para a 01.

**Push** (decisão 5)

- Plugin `@capacitor/push-notifications`, carregado só quando `Capacitor.isNativePlatform()` e a flag de build
  `VITE_PUSH=true`. Sem a flag, nada do push roda. Sem o `google-services.json`, o Android quebra ao registrar; a
  flag é o que impede isso.
- `android/app/google-services.json` não entra no git. O README diz onde pôr e quando ligar a flag.
- Com permissão concedida, o app registra o token no início de cada sessão e a cada rotação (`POST /dispositivos`,
  `plataforma: 'ANDROID'`). O token fica no `Cofre`, para o "Sair" removê-lo.
- O pedido de permissão sai da variante da 17, uma vez. A resposta fica guardada no aparelho; "Agora não" não
  pergunta de novo.
- O toque na notificação abre `/minha-compra`.
- Desligar: a permissão do sistema ou o "Sair". A API não tem preferência do cliente, e esta task não cria.

**Erros** (no mapa `src/api/erros.ts`, com teste)

| Código | Onde | O que a tela faz |
|---|---|---|
| `NEGOCIACAO_NAO_ENCONTRADA` | Minha compra | segue para o `GET /interesse` |
| `NEGOCIACAO_NAO_ENCONTRADA` | Meus documentos (negociação cancelada; sem negociação é 200 com a consulta da pré-aprovação) | volta para a Minha compra |
| `INTERESSE_NAO_ENCONTRADO` | Minha compra | mostra a 19 |
| `PROCESSO_NAO_ENCONTRADO` | Minha compra | "ainda não começou" na análise |
| `TIPO_NAO_EXIGIDO` | Meus documentos | "Esse documento não é mais pedido" e recarrega a lista |
| `ARQUIVO_ACIMA_DO_LIMITE` | Meus documentos | "Arquivo grande demais" com o limite |
| `DOCUMENTO_NAO_ENVIADO` | Meus documentos | "O arquivo não chegou. Tente de novo." |
| `ARQUIVO_DO_DOCUMENTO_INVALIDO` | Meus documentos | "Esse arquivo não abriu. Envie outro." |
| `UNIDADE_INDISPONIVEL` | Minha compra | a genérica, com "Tentar de novo" |

**Fidelidade.** Grupo novo `app-compra`: 19, 19.1, 20 (com e sem simulação, assinatura pendente), 20.1, 22, a
variante do push e a tab bar. O `app-explorar` troca a `i0RHZW` pela `zr7Nu`.

## Entrega

| PR | O que entra | Depende de |
|---|---|---|
| A | API: `/negociacao` com corretor e data, `GET /interesse`, `GET /cliente`, `POST /clientes/sessao/encerrar` | — |
| B | API: `/meus-documentos` (leitura, envio, confirmação) e o aviso ao revisor | — |
| C | Pen: 19.1, 20, 20.1, 22, pedido do push, tab bar, regra `UZS2i` (aprovação do Gabriel) | pen da frente 4 da 29 mesclado |
| D | App: barra de baixo, Minha compra (19, 19.1, 20), Perfil e Sair; grupo `app-compra` | A, C |
| E | App: Meus documentos (20.1) com o upload da 29 | B, C, D, upload da frente 4 da 29 |
| F | App: push (plugin, flag, registro, remoção no Sair, pedido na 17), README do Firebase | D |
| G | `BACKLOG.md`, `estado-do-projeto.md`, ClickUp e Projects Dashboard | D, E, F |

A e B começam já, em paralelo com a 29: não tocam no que a frente 4 mexe. C espera o pen da 29. D, E e F seguem
a ordem da tabela.

**Onde toca a 29**

- Pen: em série, a 29 primeiro.
- Upload: a 29 entrega, a 31 consome.
- `rotas/arvore.tsx` e `fidelity.config.json`: as duas acrescentam uma linha; o resto fica em arquivos próprios.
- Perfil: a renda aparece quando a 29 (ou o corretor) a gravou; sem renda, o campo some.

## Testes

- **API** (`bun test` de dentro de `packages/api`, Postgres na 5437):
  - `/negociacao` devolve o primeiro nome e o WhatsApp do corretor da negociação, e nenhum outro campo novo;
  - `/interesse` ignora o interesse encerrado e dá 404 sem interesse aberto;
  - `/cliente` nunca devolve o CPF inteiro;
  - encerrar a sessão revoga só aquele refresh, e o refresh revogado não renova;
  - `/meus-documentos` lista a vaga do extrato só para renda informal e as duas, e a devolução em aberto de
    qualquer leva;
  - enviar tipo fora da regra dá 409; enviar sem negociação dá 404; o reenvio fecha a devolução;
  - dois envios ao mesmo tempo para a mesma vaga: um só ocupa a vaga, contra o Postgres;
  - a confirmação avisa o revisor (`REGRAS_POR_ACAO`).
- **Lógica do app** (`bun test`):
  - o mapa da linha do tempo cobre os dois enums inteiros e nenhum texto tem "aprovado";
  - o "Sair" segue mesmo com a remoção do aparelho falhando;
  - sem a flag `VITE_PUSH`, nada do push é chamado.
- **Telas:** `bun fidelity --group app-compra` e `--group app-explorar` saindo com código 0.
- **e2e (Playwright)** contra a API local, em porta própria:
  - interesse sem negociação: a Minha compra mostra "Interesse enviado";
  - com negociação semeada e um extrato pedido: a 20, a lista, o envio e o "Em revisão";
  - Sair: volta à 01, e o refresh antigo não renova.
- **Prova do vermelho:** sem a trava da negociação no envio, o teste dos dois envios ao mesmo tempo falha.

## Fora desta task

- Tela de Notificações (21) e push de mudança de etapa, de documento ou de interesse não selecionado.
- Preferência de aviso guardada na API.
- Web push e iOS.
- Os pedidos de documento personalizado (task 89) pelo app.
- Validade do comprovante de residência (data de emissão).
- Provisionar o Firebase e o `FCM_SERVICE_ACCOUNT` (task 30, do Gabriel).

## Pronto quando

- As PRs A a G estão na `main`, com os testes acima passando e o vermelho provado.
- Um cliente com negociação vê a compra, o corretor e a segunda leva no app, e envia o extrato.
- Com o `google-services.json` e a flag, o APK registra o aparelho e o "Sair" o remove.
- O `BACKLOG.md` e o `docs/estado-do-projeto.md` registram a 31 como entregue.
