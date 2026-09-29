# Hub · Visão do corretor — telas B01–B10

> Task: [Hub · Visão do corretor (10 telas)](https://app.clickup.com/t/86e34a8yu). Desenho:
> `design/dw-hub.pen`, y=4400 e y=5500, frames B01–B13.
> Irmã de `2026-09-21-hub-admin-leitura-design.md` e `2026-09-22-hub-correspondente-design.md`:
> mesmas decisões — uma leitura por tela, na API; o back devolve dado, o front devolve texto; sem
> Mock do repositório de leitura; quem não alcança recebe **404**, não 403. Aqui só o que muda.

## O recorte

Tudo do corretor é a **carteira dele**, e o recorte entra na consulta:

| O que | Pela coluna |
|---|---|
| clientes | `cliente.corretor_id` |
| leads | o cliente do lead |
| interesses | `interesse.corretor_id` |
| negociações, documentos e visitas | `negociacao.corretor_id` |

Cliente de outra carteira responde 404. É a regra que `ObterCliente` e `AbrirLead` já seguem, com
`escopoDe(ctx.usuario)`.

**A navbar do corretor não tem Financiamentos** (o pen desliga o item nas treze telas): ele vê o
resumo do financiamento dentro da negociação, não a fila da Caixa.

## Rotas do site

A mesma rota serve papéis diferentes, como já acontece com o correspondente.

| Rota | ADMIN_GERAL | CORRETOR |
|---|---|---|
| `/dwhub` | A01 | **B01** |
| `/dwhub/leads` | A02 | **B02**, com o diálogo **B03** |
| `/dwhub/clientes` | A03 | **B04** |
| `/dwhub/interesses` | — | **B05**, com os diálogos **B06**, **B11** e **B13** |
| `/dwhub/negociacoes/:id` | A06 | **B08** |
| `/dwhub/negociacoes/nova?cliente=` | — | **B07**, e **B12** quando a unidade já foi tomada |
| `/dwhub/clientes/:id/documentos` | — | **B09** |
| `/dwhub/imoveis` | A09 | **B10**, só consulta |

## Leituras — `GET /hub/corretor/...`, papel `CORRETOR`

### B01 · Visão geral — `/hub/corretor/visao-geral`
Três indicadores e a fila do dia.

| Indicador | Número | Complemento |
|---|---|---|
| Seus clientes | clientes da carteira | quantos entraram no mês |
| Negociações ativas | negociações não encerradas | quantas esperam a Caixa (`EM_ANALISE`, `DOCUMENTACAO_ENVIADA`) |
| Precisa de você | os itens da fila | quantos passaram do prazo de contato |

A **fila do dia** junta o que espera ação dele, cada linha com cliente, motivo, tempo e o selo:
lead sem contato, interesse novo, documento devolvido, visita amanhã, cliente escolheu a unidade,
visita a confirmar. Ordem: primeiro o que já passou do prazo, depois por tempo de espera. A tela
mostra seis e o total.

### B02 e B03 · Meus leads — `/hub/corretor/leads`
Contagem por estado (`NOVO`, `CONTATO_PENDENTE`, `CONTATO_REALIZADO`, `EM_AVALIACAO`,
`SEM_POSSIBILIDADE`) e as linhas: cliente, **CPF mascarado**, motivo do bloqueio, espera, estado.
A B03 é um diálogo por cima, com o motivo obrigatório; usa `LiberarContinuacao`, que já existe.

### B04 · Meus clientes — `/hub/corretor/clientes`
Abas próprias, **diferentes das do administrador**: Todos, Em negociação, Aguardando documento
(cliente com documento devolvido ou pendente), Sem negociação. Cada linha: cliente, CPF mascarado,
unidade, correspondente, quando mudou, etapa.

### B05, B06, B11 e B13 · Interesses — `/hub/corretor/interesses`
Interesses ativos da carteira, por tempo desde a manifestação, com unidade, metragem, valor,
situação e a ação que cabe: atender, agendar visita, reagendar, cancelar ou iniciar negociação.
Os três diálogos usam `AgendarVisita`, `ReagendarVisita` e `CancelarVisita`, que já existem, e o
link do Google Agenda sai da API.

### B07 e B12 · Iniciar negociação — `/hub/corretor/negociacao/nova?cliente=`
As unidades em que o cliente manifestou interesse, cada uma com o estado no estoque, para o
corretor escolher. `IniciarNegociacao` já faz o resto — bloqueia a unidade, encerra os outros
interesses e escolhe o correspondente. Quando a unidade foi tomada entre a leitura e a confirmação,
a resposta é a corrida que o usecase já trata, e a tela mostra a **B12**.

### B08 · Negociação — `/hub/corretor/negociacoes/:id`
Cabeçalho (cliente, unidade, valor, quando começou), a etapa comercial como linha do tempo, o que o
correspondente registrou (nome, situação, parcela, entrada, última atualização) e a pendência aberta
com o corretor. As ações são as que existem: `AvancarEtapa`, e `AbrirSolicitacao` para pedir troca
ou cancelamento — o corretor pede, o administrador decide.

### B09 · Documentos do cliente — `/hub/corretor/clientes/:id/documentos`
O checklist do processo com a situação de cada tipo, quem anexou e quando, mais o aviso de acesso:
enquanto a negociação está aberta, e por 30 dias depois dela encerrar. Anexar usa `IniciarAnexo` e
`ConfirmarAnexo`; pedir de volta o acesso expirado usa `PedirLiberacaoDeAcesso`.

### B10 · Estoque — `/hub/imoveis`, papel `CORRETOR` acrescentado
Sem leitura nova: `EstoquePorEmpreendimento` e `UnidadesDoEmpreendimento` passam a aceitar
`CORRETOR`, em consulta. A tela desenha cartões em vez da tabela do administrador.

## Lacunas — o pen mostra, o domínio não tem

Como na spec do correspondente, nenhuma vira dado inventado: sai `null`, e a tela omite ou desliga.

1. **Motivo do bloqueio do lead** (B02). O lead não guarda por que a simulação bloqueou — isso nasce
   com a consulta de crédito ([86e3cu3de](https://app.clickup.com/t/86e3cu3de)). Coluna com travessão.
2. ~~**"Reabrir" um lead sem possibilidade** (B02). Não existe usecase; `SEM_POSSIBILIDADE` é
   terminal.~~ **Corrigido na implementação (22/09):** `SEM_POSSIBILIDADE` não é terminal —
   `Lead.TRANSICOES` deixa ele voltar para `CONTATO_PENDENTE`, e `RegistrarContato` documenta isso
   como o caminho do "retomar". O botão "Reabrir" está ligado e usa `PATCH /leads/:id/contato`.

   **Lacuna nova no lugar dela:** o pen desenha "Registrar" também na linha `EM_AVALIACAO`, e desse
   estado `registrarContato()` não tem para onde ir — ele só sai por liberação ou encerramento. A
   leitura devolve `proximoContato: null` e a tela desliga o link, em vez de oferecer uma chamada
   que a API recusaria. **Decisão do time:** ou o pen tira o link dessa linha, ou o domínio ganha um
   destino para `EM_AVALIACAO`.
3. **"Registrar interesse" pelo Hub** (B10). Registrar interesse só existe na porta do app, com o
   token do cliente. É a mesma lacuna da A14.3. Botão desligado.
4. **"Trocar" o correspondente** (B08). `EscolherCorrespondente` não tem rota de propósito, e trocar
   é redistribuição, do administrador. Some para o corretor.
5. **"Compartilhar link"** (B10). O link com o código do corretor existe no domínio
   (`usuario.codigo_corretor`), mas o `MeuPerfil` não devolve o código. Botão desligado até alguém
   decidir o formato do link.
6. ~~**"Novo lead" na navbar** (B01). `AbrirLead` precisa de um cliente bloqueado; não há tela para
   escolher. A ação leva para a carteira.~~ **Resolvida em 30/09 (task 18):** enquanto o app não
   existe, os leads entram pelo Hub. O botão abre um diálogo (nome, CPF, telefone, e-mail opcional) e
   `POST /leads/cadastro` (`CadastrarLeadPeloHub`) cria o cliente `HUB`, sem jornada nem consulta de
   crédito, na carteira do corretor, com o lead em `NOVO`, numa transação auditada. CPF repetido
   responde como a B14. O Dono também cadastra, da visão geral dele (decisão do Gabriel, 30/09): o lead
   vai para o corretor do `EscolherCorretor`, e sem corretor ativo é `SEM_CORRETOR_ATIVO`, como na B14.
   O pen não desenha o diálogo. Lead vivo (não `RECUPERADO`) trava a negociação
   até a liberação (`exigirCreditoLiberado` e o `creditoPendente` da B07 e da B16), com ou sem jornada.
7. **Prazo de contato** (B01, "vencendo o prazo hoje"). O prazo vive na `G05`, que ainda não é
   editável; vale o padrão de 2 dias, como a leitura do administrador já faz.

## O que a reunião de 22/09 muda aqui

O relato (`docs/reuniao-correspondente-2026-09-22.md`, na branch `docs/spec-consulta-de-credito`)
acrescenta trabalho do corretor **depois** da simulação: ver a simulação e o PDF, imprimir o
formulário, devolver o papel assinado e colher a segunda leva de documentos. O Gabriel registrou na
task que isso **não entra** nestas dez telas: vira tela nova depois de desenhada, e a API é a
[86e3cunjb](https://app.clickup.com/t/86e3cunjb).

O que encosta na B09 é o checklist: hoje são nove tipos numa lista única, e a
[86e3cunh8](https://app.clickup.com/t/86e3cunh8) vai reparti-lo em duas levas por tipo de renda. A
B09 lê `EXIGIDOS_NO_PROCESSO` como ele está hoje; quando a lista virar duas levas, a tela acompanha
sem mudar de forma.

## Entrega em três fatias

Cada uma fecha sozinha, com PR próprio e a régua de fidelidade passando nas telas dela.

| Fatia | Telas | O que entra |
|---|---|---|
| 1 | B01, B02, B03 | a navbar do corretor, as rotas por papel, `LeiturasDoCorretor` e as duas primeiras leituras |
| 2 | B04, B05, B06, B11, B13 | carteira, interesses e os três diálogos de visita |
| 3 | B07, B08, B09, B10, B12 | negociação, documentos e estoque |

## Testes

Por leitura, no molde do correspondente: o recorte (carteira alheia não aparece e responde 404), os
números dos indicadores, a ordem da fila, as contagens das abas e o papel (`CORRESPONDENTE` e
`ADMIN_IMOVEIS` são recusados). Nas telas, uma story por frame com `parameters.fidelity`, e o grupo
`corretor` no `fidelity.config.json`.

## O que a implementação mudou (22/09)

As treze telas entraram. O que a implementação descobriu e que este desenho não previa:

**Regras que mudaram**

1. **O corretor lê o estoque.** A B10 só existe se ele ler `EstoquePorEmpreendimento` e
   `UnidadesDoEmpreendimento`, que até aqui recusavam o papel dele — havia até um teste afirmando
   que não lia. O teste foi atualizado de propósito: ele lê, e continua sem poder mexer, porque
   bloquear e liberar unidade recusam o papel dele na porta daqueles usecases. O correspondente
   segue fora do estoque.
2. **`SEM_POSSIBILIDADE` não é terminal** (lacuna 2, corrigida acima). O "Reabrir" da B02 está
   ligado.

**A régua de fidelidade corrigiu um achado antigo**

A navbar estava documentada como estourando a largura em telas com ação longa ("Novo
empreendimento", A09), e isso constava como divergência contra o pen. Não é: o pen **aperta a busca
global** até a linha caber. Deixar a busca encolher levou a A09 de 0,9928 para 0,9962 e zerou os
ladrilhos que três telas do administrador reprovavam. Achado encerrado.

**Lacunas novas, para o time decidir**

8. **"Registrar" no lead `EM_AVALIACAO`** (B02). O pen desenha o link nessa linha, e
   `Lead.TRANSICOES` não dá destino a esse estado — dele só se sai por liberação ou encerramento.
   A leitura devolve `proximoContato: null` e a tela desliga o link. **Ou o pen tira o link, ou o
   domínio ganha um destino.**
9. **"Pedir cancelamento" e "Pedir troca de unidade"** (B08). Os dois botões estão desenhados;
   `AbrirSolicitacao` exige motivo (e a unidade nova, na troca), e nenhuma das treze telas desenha
   esse diálogo. Os botões estão desligados. **Falta desenhar o diálogo.**
10. **As abas da B08** (Documentos 7, Visitas 2) vêm sem contagem: nenhuma leitura devolve esses
    números hoje, e as abas em si estão fora destas telas.

**Decisões de leitura que valem registrar**

- A **etapa da B04** ganhou três valores além dos da A03 — `SEM_CONTATO`, `TROCA_SOLICITADA` e
  `DOCUMENTOS` —, todos derivados do que o domínio já sabe. As abas saem dessa mesma etapa, para
  que o que a tabela mostra e o que a aba conta nunca discordem.
- A **B08 reusa a consulta da A06** em vez de copiá-la: duas cópias da mesma jornada divergiriam na
  primeira mudança de regra. Só os dois blocos exclusivos dela vêm do módulo do corretor.
- Na **B05**, quem decide o que a linha oferece é a **visita viva**, não o rótulo do interesse:
  visita cancelada devolve a linha para "agendar" ainda que o interesse siga em `VISITA_AGENDADA`.
- O **formato de dinheiro e metragem ficou na tela**, não na leitura: a API devolve o decimal, como
  o resto do Hub já fazia.
