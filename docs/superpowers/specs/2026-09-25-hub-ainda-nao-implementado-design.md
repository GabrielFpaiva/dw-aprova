# Hub · "Ainda não implementado": nenhum clique morto, e o backlog à vista

**Data:** 2026-09-25 · **Task:** [Hub · Ligar os botões que já têm destino, e tirar "Caixa" dos textos](https://app.clickup.com/t/86e3dbpx7), entrega 1 de 2
**Base:** `main` em `a5769c9` (fases 2 e 3 do Hub sem admin, e a limpeza do pen, já dentro)
**Inventário:** feito em 25/09 sobre essa base, com 81 pontos de clique morto.

## Por que existe

O Hub tem dezenas de controles que não fazem nada quando alguém clica. Há 18 botões verdes da navbar, links para rota que não existe, o sino, a busca, os filtros e ações de linha que a tela aceita mas quem a monta não liga. Quem testa acha que é bug, ou esquece. E o backlog perde o que cada botão promete e não entrega.

Esta entrega faz duas coisas:

1. **Nenhum clique morto.** Cada controle ou faz o que promete, ou leva a uma tela que diz "isso ainda não existe". Nenhum continua mudo.
2. **O backlog à vista.** A lista do que falta mora no código, e cada item aponta para a task que o resolve. O que ainda não tem task aparece como tal. Atualizar o backlog vira abrir uma página.

A entrega 2 (glossário: "Caixa" → "banco", verbo com objeto, "liberar" com um sentido só, "pendência", restos de "administrador") vem depois, em PR própria. Aqui só mudam textos para fazer o controle funcionar.

## Decisões

| # | Decisão | Origem |
|---|---|---|
| 1 | Uma tela de "ainda não implementado", e todo controle sem destino leva a ela. | Cauet |
| 2 | Uma **lista única** do que falta (`lib/hub/pendencias.ts`), que também vira uma página. | Cauet (proposta aceita) |
| 3 | **Trava de tipo**: o botão verde da navbar, quando existe, precisa de ação ou de `desabilitado`. | Cauet (proposta aceita) |
| 4 | A tela aparece **em todo ambiente**. Em produção só com o texto amigável; o link da task e o "sem task ainda" aparecem só no local e nas prévias. | Cauet (opção c) |
| 5 | Filtros, buscas e o sino também levam à tela. Os interruptores "fixo por enquanto" da G05 ficam como estão, porque já dizem por que estão travados. | Cauet |
| 6 | Nenhum botão é **removido** nesta entrega. Redundantes viram pendentes marcados "talvez remover", e remover fica com o Gabriel, no pen. | proposta |
| 7 | Onde uma task já tem decisão tomada para o ponto, **a decisão dela vale** e o ponto fica fora daqui (ver "Fica com outra task"). | proposta |

## O que muda

### 1. A lista: `packages/site/lib/hub/pendencias.ts`

```ts
export const PENDENCIAS = {
	'convidar-usuario': {
		titulo: 'Convidar usuário',
		telas: ['D03'],
		falta: 'A tela de convite (62 do mapa). A API já tem ConvidarUsuario; o front só tem o aceite.',
		task: null,
	},
	// …
} as const satisfies Record<string, Pendencia>

export type IdDaPendencia = keyof typeof PENDENCIAS
/** A ação de clique que leva à tela "ainda não implementado". */
export function pendente(id: IdDaPendencia): () => void
/** O endereço dessa tela, para `href`. */
export function rotaDaPendencia(id: IdDaPendencia): string
```

- `task` é o id do ClickUp (`'86e3dbq6d'`) ou `null`.
- `talvezRemover?: true` marca o botão redundante, que é decisão de desenho.
- O id é o contrato. Um id que não existe não compila.

### 2. A tela: `/dwhub/em-construcao/[id]` (G06 no pen)

Fica dentro do layout protegido: qualquer papel logado abre.

- **Em todo ambiente:** título "Ainda não implementado", "Esta parte do Hub ainda está sendo construída", o nome do que foi clicado (`titulo`) e **Voltar**, que chama `router.back()` e, sem histórico, vai para `/dwhub`.
- **Só fora de produção:**
  - as telas de origem e o `falta`;
  - com `task`, o link da task;
  - sem `task`, o aviso **"Sem task ainda. Crie uma e registre em `lib/hub/pendencias.ts`."**
- **Id desconhecido:** a mesma tela, sem o nome, e o id aparece fora de produção.

O ambiente vem de `process.env.NEXT_PUBLIC_VERCEL_ENV`: `'production'` é produção, e qualquer outra coisa, inclusive vazio no local, não é. Isso fica numa função pura (`lib/hub/ambiente.ts`), testada.

### 3. A página da lista: `/dwhub/em-construcao` (G06.1 no pen)

- Todas as pendências, **as sem task primeiro**. Cada linha mostra o título, as telas, o que falta, a task ou "sem task", e "talvez remover" quando for o caso.
- Fica fora do menu. Em produção redireciona para `/dwhub`.

### 4. O aviso na própria tela, para abas e painéis sem conteúdo

Aba não navega, então abas sem conteúdo (D05/B16, B08, "Histórico" da C02) mostram, no corpo, um bloco `AvisoEmConstrucao` com o mesmo texto e a mesma regra de ambiente. Ele usa o mesmo `id` da lista.

### 5. A trava: o tipo da ação da navbar

```ts
type AcaoDaNavbar = { rotulo: string; icone: LucideIcon } & (
	| { aoClicar: () => void }
	| { desabilitado: true; dica?: string }
)
```

- `acao?` continua opcional, porque o Dono lê e não tem botão.
- Os 18 botões mortos de hoje passam a não compilar. O `EstadoDaTela` (carregando e erro) passa `desabilitado: true`.
- O `Botao` comum não ganha trava: ele fica legitimamente sem ação enquanto salva. Os mortos dele passam a usar `aoClicar={pendente(…)}`.

### 6. O teste que mantém a lista honesta

`lib/hub/pendencias.test.ts` varre `components/hub/**` e `app/dwhub/**` atrás de `pendente('…')`, `rotaDaPendencia('…')` e `<AvisoEmConstrucao id="…">`, e afirma duas coisas:
- todo id usado existe na lista (o `tsc` também pega);
- **todo item da lista é usado** em algum lugar. Pendência resolvida sai da lista junto com o botão, senão a página mente.

## Ponto a ponto

Legenda: **pendente** leva à G06; **aviso** é o bloco na própria tela; **ligar** faz o que promete com o que já existe; **desabilitar** deixa desligado com dica.

### Botão verde da navbar, no estado normal (18)

| # | Tela | Rótulo | Decisão | Pendência / como | Task |
|---|---|---|---|---|---|
| 1 | A03 (correspondente) | Nova simulação | pendente | `nova-simulacao-pela-lista`: falta escolher o processo. A simulação é por processo (C04). | sem task |
| 2 | A07 | Nova simulação | pendente | idem | sem task |
| 3 | C01 | Nova simulação | pendente | idem | sem task |
| 4 | A12 | Ver detalhe | pendente | `detalhe-do-evento-de-auditoria` (tela 70 do mapa) | sem task |
| 5 | D03 | Convidar usuário | pendente | `convidar-usuario` (tela 62) | sem task |
| 6 | A09 | Novo empreendimento | pendente | `cadastrar-empreendimento` | [86e3dbq47](https://app.clickup.com/t/86e3dbq47) |
| 7 | A10 | Nova unidade | pendente | `cadastrar-unidade` | [86e3dbq47](https://app.clickup.com/t/86e3dbq47) |
| 8 | G05 | Nova ação | pendente, talvez remover | `nova-acao-sem-definicao`: o pen desenhou, e ninguém definiu a ação | sem task |
| 9 | G04 | Nova ação | pendente, talvez remover | idem | sem task |
| 10 | B16 | Nova ação | pendente, talvez remover | idem | sem task |
| 11 | B01 | Novo lead | pendente | `cadastrar-lead`: hoje o lead só nasce na B14 | sem task |
| 12 | B02 | Registrar contato | pendente, talvez remover | `registrar-contato-pela-navbar`: falta escolher o lead; a ação já está na linha | sem task |
| 13 | B05 | Agendar visita | pendente, talvez remover | `agendar-visita-pela-navbar`: falta escolher o interesse; a ação já está na linha | sem task |
| 14 | B10 | Iniciar negociação | pendente | `iniciar-negociacao-pelo-estoque`: a B07 exige `?cliente=`, e falta escolher o cliente | sem task |
| 15 | B09 | Anexar documento | **ligar** | rola até o formulário da coluna lateral e foca o primeiro campo | — |
| 16 | B08 | Atualizar etapa | **desabilitar / pendente** | Desde a fase 1D, o único passo desta rota (`PATCH /negociacoes/:id/etapa`) é a entrega (`CONTRATO_ASSINADO → IMOVEL_ENTREGUE`); o resto avança pelo financiamento. Fora de `CONTRATO_ASSINADO`: desabilitado, com a dica "A etapa avança pelo financiamento". Em `CONTRATO_ASSINADO`: pendente `registrar-entrega-do-imovel`, porque falta a confirmação (um clique solto marcaria a entrega sem volta). A API está pronta. | sem task |
| 17 | B07 | Iniciar negociação | **ligar** | a mesma ação de "Confirmar bloqueio" da tela; desabilitado enquanto não há unidade escolhida | — |
| 18 | B14 | Novo cliente | **ligar / desabilitar** | nos estados "criado": começa outro cadastro, como "Cadastrar outro". No formulário: desabilitado, com a dica "Você já está no cadastro" | — |

A decisão da linha 17 (a navbar da B07 faz o mesmo que o botão da tela) foi deixada para "quem pegar" na própria task 86e3dbpx7. Esta é a proposta, para o Gabriel confirmar na revisão.

### Botão verde sem ação só em alguns estados (4 condicionais e 22 no carregando/erro)

| Onde | Decisão |
|---|---|
| C03 "Aprovar documento" com o documento já decidido ou ocupado | desabilitar, com a dica "Este documento já foi revisado" |
| C04, C05 e C06 enquanto salvam | desabilitar |
| Todo `EstadoDaTela` (carregando e erro) | `desabilitado: true` |
| C06 "Pausar recebimento" fixo no carregando | desabilitar, com o rótulo que a tela terá |

### Links e controles

| # | Tela | Controle | Decisão | Pendência | Task |
|---|---|---|---|---|---|
| 19 | B09 | "Ver histórico" (`href="#"`) | pendente | `historico-de-documentos` | sem task |
| 20 | B09 | "Abrir" (documento), que cai em sem-permissão | pendente | `ver-documento-pelo-corretor`: o visualizador existe só para o correspondente (C03) | sem task |
| 21 | todas | sino | pendente | `central-de-notificacoes` (G02) | [86e3dbq6d](https://app.clickup.com/t/86e3dbq6d) |
| 22 | todas | busca da navbar | pendente | `busca-global` (G01) | sem task |
| 23–26 | D04/A03, D03, A07, A10 | buscas das listas (4) | pendente | `busca-nas-listas` | [86e3dbq8w](https://app.clickup.com/t/86e3dbq8w) |
| 27–40 | D04/A03, A12 (5), D03, A07, A09, C01, B01, B04, B02, B05 | filtros com seta (14) | pendente | `filtros-das-listas` | [86e3dbq8w](https://app.clickup.com/t/86e3dbq8w) |
| 41 | A10 | "Ocultar do app" | pendente | `publicar-empreendimento-no-app` | [86e3dbq47](https://app.clickup.com/t/86e3dbq47) |
| 42 | A10 | "Editar" | pendente | `editar-empreendimento` | [86e3dbq47](https://app.clickup.com/t/86e3dbq47) |
| 43 | C03 | ícones de zoom e girar do visualizador | pendente | `visualizador-de-documento`: hoje é o desenho de exemplo do pen (lacuna 2) | sem task |
| 44 | C02 | aba "Histórico" | aviso | `historico-do-processo` | sem task |

Na busca, a pendência dispara no **foco** do campo: o campo não aceita digitar enquanto não filtra nada.

### Ações que a tela aceita e quem a monta não liga

| # | Tela | Controle | Decisão | Pendência | Task |
|---|---|---|---|---|---|
| 45 | A12 | "Ver detalhe" na linha | pendente | `detalhe-do-evento-de-auditoria` | sem task |
| 46 | D03 | "Redistribuir" na linha | pendente | `redistribuir-carteira-pela-linha`: a fase 2B redistribui ao desativar, mas a ação avulsa não está ligada | sem task |
| 47 | D03 | "Permissões" na linha | pendente | `permissoes-do-usuario` (tela 63) | sem task |
| 48 | D03 | "Reenviar convite" na linha | pendente | `convidar-usuario` | sem task |
| 49 | A10 | "Histórico" na linha | pendente | `historico-da-unidade` (tela 58) | sem task |
| 50–55 | D05/B16 | abas Interesses, Documentos, Negociação, Financiamento, Visitas, Histórico | aviso | `abas-do-cliente` | [86e3dbq00](https://app.clickup.com/t/86e3dbq00) |
| 56 | B16 | "Abrir negociação" fora de `UNIDADE_ESCOLHIDA` | desabilitar | dica: "O cliente ainda não escolheu a unidade" | — |
| 57–60 | B08 | abas Documentos, Financiamento, Visitas, Histórico | aviso | `abas-da-negociacao` (as contagens fixas em 0 somem até existir o conteúdo) | sem task |
| 61 | B09 | campo "Tipo do documento" | **ligar** | a apresentação já recebe `aoEscolherTipo`; a `DocumentosConectada` passa o estado. Se a API do anexo não aceitar o tipo, vira pendente, e o plano confere | — |
| 62 | B09 | "Pedir ao admin" sem negociação | desabilitar | dica: "Sem negociação ativa, não há acesso a pedir" (o texto "admin" é da entrega 2) | — |
| 63 | B14 | "Registrar um interesse" | pendente | `registrar-interesse-pelo-hub`: hoje só existe pelo app | sem task |

### Fica com outra task (não muda aqui)

| Ponto | Por quê | Task |
|---|---|---|
| A09 "Ver unidades" e "Gerenciar" (rota quebrada) | O Gabriel decidiu em 23/09: **desabilitados** até existir a tela 56. | [86e3dbptv](https://app.clickup.com/t/86e3dbptv) (Pablo) |
| B02 "Como funciona" (404) | Decidido: sai. | 86e3dbptv |
| D03 "Convidar" (`#convidar`) | Decidido: sai a âncora. O botão da navbar vira pendente aqui (linha 5). | 86e3dbptv |
| B10 "Ver detalhes" (sem-permissão) e o filtro de empreendimento da B10 | Decidido: o corretor entra na tela de unidades em modo consulta. | 86e3dbptv |
| G05, os interruptores "fixo por enquanto" | Já dizem por que estão travados. | — |
| B06 "Abrir no Google Agenda…" e B12 "Avisar o cliente" | São promessa de texto, não clique morto. | entrega 2 |

## Pen

- **G06 · Ainda não implementado**, em duas variações: produção (só o texto amigável) e prévia (com as telas, o que falta e a task, ou "sem task ainda"). Montada com os componentes existentes (Navbar, Painel, Botão, Selo).
- **G06.1 · Lista do que falta.**
- **Bloco "em construção"** para as abas, desenhado dentro da B08 e da D05, porque as stories dessas telas com a aba aberta passam a ter alvo.
- As telas cujo botão muda de estado (desabilitado) conferem com o pen. Se o pen desenha o botão ativo e o código agora o desliga, isso é divergência de desenho e volta para o Gabriel.

## Aceite

- Nenhum controle das 63 linhas acima continua mudo: ou faz o que promete, ou leva à G06 ou mostra o aviso, ou aparece desabilitado com dica.
- Um botão verde da navbar sem `aoClicar` e sem `desabilitado` **não compila**.
- Em produção (`NEXT_PUBLIC_VERCEL_ENV=production`), a G06 não mostra link de task nem "sem task", e `/dwhub/em-construcao` leva a `/dwhub`.
- Fora de produção, `/dwhub/em-construcao` lista primeiro as pendências sem task.
- O teste da lista falha se um item não for usado, ou se um id usado não existir.
- `bun fidelity`: nenhuma tela que passa hoje passa a reprovar. G06 e G06.1 entram na régua.

## Testes

- **Unidade** (`bun test` no site): `ambiente.ts` (produção, prévia, vazio); `pendencias.ts` (a rota, e o teste de uso descrito em "O teste que mantém a lista honesta"); a ordem da página, com as sem task primeiro.
- **E2E** (Playwright): clicar em "Convidar usuário" na D03 e cair na G06 com o título certo; "Voltar" devolve para a D03; a busca da navbar leva à G06 de `busca-global`.
- **Tipos:** `tsc` do site. É ele que prova a trava.
- **Régua:** `bun fidelity` completo.

## Fora de escopo

- Construir qualquer funcionalidade pendente. Esta entrega só dá destino e nome ao que falta.
- O glossário, que é a entrega 2.
- Criar as tasks que faltam no ClickUp. A página mostra quais são; criar é um passo à parte, depois do merge. Hoje são 27 pendências: 19 sem task e 8 com task (86e3dbq47, 86e3dbq6d, 86e3dbq8w e 86e3dbq00).
