# Supertask · Reunião de 29/09 (noite): Gerente, triagem, crédito e financeiro

Escrita em 29/09 sobre a `main` em `51348d2` (PR #168), a partir das anotações consolidadas da reunião
e das decisões do Gabriel na mesma noite. Vira as tasks **55 a 74** do `docs/BACKLOG.md` e do ClickUp.
Cada task abre a própria spec (`2026-MM-DD-task-NN-...-design.md`) antes do código, como as 32–54.

Marcado **(Claude)** é o que foi decidido sem o Gabriel ter dito, e aprovado por ele em bloco. Quem
pegar a task pode reabrir, com o motivo.

## 1. O que muda no negócio

| Antes (`main` hoje) | Depois |
|---|---|
| O lead é "o acompanhamento comercial de um bloqueio" (`schema/lead.ts`): nasce do Serasa bloqueado ou do "Novo lead" do Hub | O lead é a **porta de entrada** de todo cliente, com a origem comercial gravada |
| O Serasa decide quem continua (consulta, reconsulta, liberação automática da #158) | **O Serasa sai do fluxo.** Código e tabelas ficam, desligados, para uso futuro |
| O cliente vai ao corretor de menor carga (`EscolherCorretor`) | Todo lead cai na fila do **Gerente**, que tria e atribui; o corretor tem 5 min para aceitar |
| O Dono só lê (spec hub-sem-admin, decisões 10 e 11) | O **Gerente** opera: tria, distribui, analisa crédito |
| Não há análise de crédito como etapa | **Análise de crédito** entre os documentos e a simulação, só Gerente ou correspondente |
| Simulação só do correspondente | O corretor também simula, pelo mesmo fluxo |
| O processo encerra em `CONFORME` | Depois do `CONFORME` vem o **financeiro**: pagamento da prefeitura, nota, pagamento, encerramento |
| Certidão de nascimento, FGTS e certidão de estado civil pedidos sempre na 2ª leva | Opcionais; o estado civil é declarado e gravado |

## 2. Decisões

1. **Gerente no banco.** `DONO` vira `GERENTE` no enum `Papel`, no `usuario.papel`, no
   `app_metadata.papel` do Auth, nas rotas (`/dwhub/dono` → `/dwhub/gerente`, `/hub/dono` →
   `/hub/gerente`) e nas pastas (`components/hub/dono` → `gerente`). Migration de dados como a `0035`.
   O Gerente mantém tudo o que o Dono faz hoje.
2. **Serasa desligado, não apagado.** Nenhum fluxo chama `ConsultarCredito`; a rotina
   `ReconsultarCreditoPendente` sai do `pg_cron`; `consulta_serasa` e o módulo `credito` ficam. O
   "Novo lead" volta a não pedir autorização de consulta (desfaz a parte automática da #158). Em
   produção, o bureau fica sem configuração.
3. **Captura própria (Gabriel).** A DW ainda não tem anúncio. O destino de todo anúncio, bio e link
   de corretor é uma página do site com UTM (`utm_source`, `utm_campaign`, `utm_content`, `corretor`).
   A página pede nome e WhatsApp, grava o lead com a origem e manda para o `wa.me` da DW com a mensagem
   pronta. Sem API do WhatsApp nem integração com a Meta agora. O webhook do formulário instantâneo da
   Meta (`leadgen`) pode virar uma segunda porta depois, caindo na mesma fila.
4. **Origem imutável.** O lead grava uma vez: canal (`CAPTURA`, `HUB`, `APP`), campanha, anúncio, link
   (a URL com UTM) e `corretor_origem_id`. Redistribuir muda só o responsável (`cliente.corretor_id`).
   O follow-up volta sempre ao corretor de origem; sem ele, ao responsável **(Claude)**.
   **Já existe parte disto:** a #169 (task 18, migration `0045`) criou `lead.origem`, um enum declarado à mão
   (`INDICACAO`, `PLANTAO_LOJA`, `INSTAGRAM`, `FACEBOOK`, `WHATSAPP`, `SITE`, `OUTRO`), e `lead.observacao`.
   A 60 reaproveita a `origem` como o canal e acrescenta campanha, anúncio, link e `corretor_origem_id`,
   sem criar uma segunda coluna de origem. A captura (61) grava `origem` a partir do `utm_source`.
5. **Triagem.** Campo do lead: `NOME_LIMPO`, `NOME_SUJO`, `NOME_LIMPAVEL`, `CARTA_COM_OUTRO_CORRESPONDENTE`,
   `OUTRO` (com descrição obrigatória). Não é análise de crédito. Faz o Gerente; ele pode delegar a
   triagem de um lead a um correspondente (`triagem_delegada_a`).
6. **Atribuição com aceite.** Tabela nova, uma linha por envio: lead, corretor, quem enviou, `enviada_em`,
   `expira_em` (+5 min), `aceita_em`, `recusada_em`. Um envio vivo por lead. A expiração é calculada na
   leitura, sem rotina **(Claude)**: passou o prazo sem aceite, o lead volta à fila do Gerente, que pode
   mandar ao mesmo ou a outro. O corretor recebe notificação no envio. A busca do corretor é por nome,
   e-mail ou CRECI, com autocomplete.
7. **Análise de crédito é etapa do processo.** `EtapaProcesso.ANALISE_CREDITO` entre
   `DOCUMENTOS_RECEBIDOS` e `SIMULACAO`. Registra Gerente ou correspondente; o corretor não.
   Resultados: `APROVADO_30`, `APROVADO_25` (o percentual do imóvel que o banco financia, Gabriel),
   `RECUSADO`, `CONDICIONADO` (com a condição em texto).
   - Aprovado segue para `SIMULACAO`.
   - Recusado e condicionado encerram o processo e agendam o follow-up **(Claude)**.
8. **Simulação pelo corretor.** O corretor ganha as ações da simulação (C04 e as rotas dela) na
   carteira dele, com as mesmas regras do correspondente. A análise de crédito continua fora do alcance
   dele.
9. **Etapas personalizadas** são anotações da linha do tempo da negociação: texto curto, autor, data,
   evento de auditoria. Corretor e correspondente escrevem. Não trocam nem pulam etapa oficial.
10. **Financeiro é um módulo novo** (`packages/api/src/financeiro`), com um registro por negociação que
    chegou a `CONFORME`: `AGUARDANDO_PREFEITURA` → `PREFEITURA_PAGOU` → `NOTA_EMITIDA` (número, data,
    valor, PDF) → `PAGAMENTO_EFETUADO` (data, valor, forma) → `ENCERRADO`. O cliente não vê nada
    disso; Gerente, corretor e correspondente veem; registra o Gerente. O papel `FINANCEIRO` entra no
    enum, na matriz de permissões e na auditoria já, mas não aparece no convite ainda.
11. **VGV e comissão (Claude).** O VGV é o valor da unidade, congelado na negociação quando o contrato
    é assinado. A comissão é VGV × percentual, com o percentual em `regra_operacional` (um só para
    todos, até alguém pedir por corretor).
12. **Metas (Claude).** Quantidade de vendas por mês por corretor, definida pelo Gerente. "Venda" é
    negociação com contrato assinado no mês. O painel mostra meta, realizado e VGV.
13. **Follow-up mensal.** Nasce do crédito recusado, do condicionado e da desistência pela parcela
    (motivo novo no cancelamento da negociação). Guarda a próxima data (+30 dias), o motivo e o
    corretor. Uma rotina diária notifica o corretor no dia; registrar o contato agenda o próximo ou
    encerra.
14. **Documentos.** `FGTS`, `CERTIDAO_NASCIMENTO` e `CERTIDAO_ESTADO_CIVIL` saem de `exigencias()` e
    viram "aparece, não conta" (como a carteira de trabalho). O cliente ganha `estado_civil`, declarado
    no cadastro. Para a renda formal, a 2ª leva fica vazia: a trava da 2ª leva (task 03) precisa saber
    disso. O rótulo do `RG_CPF` vira "Documento de identidade (RG, CPF ou carteira de motorista)".
15. **Convite de corretor** exige CRECI, WhatsApp, e-mail e CPF (`usuario.creci`, `whatsapp`, `cpf`,
    obrigatórios só para `CORRETOR`, por `CHECK`).
16. **Fotos do empreendimento** vão para um bucket público `empreendimentos` no Storage. A
    `empreendimento.galeria` passa a guardar os caminhos do bucket; o cadastro e a edição do Hub fazem o
    upload; a landing e o app leem dali.

## 3. As frentes e as tasks

A ordem das frentes é a de entrega. Dentro da frente, as tasks podem correr juntas, cada uma no seu
worktree.

### A · Ajustes rápidos (nada depende delas)

| # | Task | Itens da ata | Migration |
|---|---|---|---|
| 55 | Hub · Telas do correspondente: Disponibilidade na navbar, sem botão bloqueado, sem "Nova simulação" na visão geral, um "Registrar conformidade" só | 15 | não |
| 56 | Hub · "Abrir negociação" verde com texto branco (hover e foco) e o novo rótulo do documento de identidade | 16 | não |
| 57 | API · Certidões e FGTS opcionais, estado civil declarado | 12 | sim (`cliente.estado_civil`) |

Onde mexer: `components/hub/correspondente/{VisaoGeral,Processo,Disponibilidade}.tsx`;
`documento/objects/Exigencias.ts`.

### B · Serasa fora do fluxo

| # | Task | Itens | Migration |
|---|---|---|---|
| 58 | API · O Serasa sai do fluxo | 1 | não (revisado pela task 58: o job sai à mão, a rota responde sem efeito) |

Desfaz: a análise automática do `CadastrarLeadPeloHub` e o `TentarCreditoDoLead` (#158); o bloqueio
por crédito na jornada do app (`CPF_INFORMADO` → `PODE_CONTINUAR` direto); o lead que nasce do
`BLOQUEADO` (`AplicarResultadoDeCredito`). Fica: o módulo `credito`, a tabela, o provider.

### C · Dono vira Gerente

| # | Task | Itens | Migration |
|---|---|---|---|
| 59 | API + Hub · Dono vira Gerente | 2 | sim (dados de `usuario.papel` e `auth.users`) |

Uma PR só, feita com a fila de PRs vazia: toca ~190 arquivos e conflita com tudo. Antes de começar,
avisar o time.

### D · Lead como porta de entrada (depende de B e C)

| # | Task | Itens | Migration |
|---|---|---|---|
| 60 | API · Lead para todo cliente, com origem, na fila do Gerente | 1, 2, 18 | sim |
| 61 | Landing · Página de captura com UTM que leva ao WhatsApp | 1 | não (usa a 60) |
| 62 | Hub · Triagem do lead e delegação ao correspondente | 3 | sim |

A 60 muda o sentido da tabela `lead` (comentário, `CHECK`, estados) e acaba com o `EscolherCorretor`
automático. A A02 do Dono (task 53, #157) vira a fila do Gerente.

### E · Atribuição (depende de D)

| # | Task | Itens | Migration |
|---|---|---|---|
| 63 | API + Hub · Atribuir lead ao corretor com aceite em 5 min | 4 | sim |
| 64 | Hub · Convite de corretor com CRECI, WhatsApp e CPF | 17 | sim |

A 63 absorve a task 51 ("Dar corretor a um cliente"): fechar a 51 apontando para a 63. A 64 vem antes
da busca por CRECI da 63 fazer sentido, mas as duas correm juntas.

### F · Jornada (depende de C)

| # | Task | Itens | Migration |
|---|---|---|---|
| 65 | API + Hub · Análise de crédito como etapa do processo | 5 | sim (etapa e resultado) |
| 66 | Hub · Simulação pelo corretor | 6 | não |
| 67 | API + Hub · Etapas personalizadas na linha do tempo | 7 | sim |

### G · Financeiro (depende de C e F)

| # | Task | Itens | Migration |
|---|---|---|---|
| 68 | API · Módulo financeiro e papel `FINANCEIRO` | 9 | sim |
| 69 | API + Hub · Etapas depois da conformidade | 8 | sim (usa a 68) |
| 70 | API + Hub · VGV e comissão | 14 | sim |

### H · Acompanhamento (depende de D, E e F)

| # | Task | Itens | Migration |
|---|---|---|---|
| 71 | API + Hub · Follow-up mensal | 11 | sim (tabela e job diário) |
| 72 | Hub · Filtros e etiquetas da fila do Gerente | 10 | não |
| 73 | API + Hub · Metas e desempenho dos corretores | 13 | sim |
| 74 | API + Hub · Fotos do empreendimento no Storage | 19 | sim (bucket) |

A 74 não depende de nada e pode entrar a qualquer hora.

## 4. O que isto faz com o backlog atual

- **51** (dar corretor a um cliente): absorvida pela 63.
- **53** (leads do Dono, entregue): vira a base da fila do Gerente na 60.
- **18** (cadastrar lead pelo Hub): o cadastro fica; a consulta automática da #158 sai na 58.
- **03** (etapa pós-simulação e trava da 2ª leva): a trava precisa da decisão 14 (2ª leva vazia na
  renda formal).
- **23** (central de notificações): o aceite da 63 e o follow-up da 71 notificam; se a central ainda
  não existir, usar o e-mail e a notificação que já existem.

## 5. Regras para toda task

As da supertask de 29/09 (seção 2 daquela spec) valem sem mudança: worktree próprio da `origin/main`,
testes da API só de dentro de `packages/api`, migration local com a URL explícita, `/revisar-pr` antes
de abrir a PR. E mais uma, desta vez: **migration de produção vai à mão, depois do merge e com o ok do
Gabriel** (o Render não roda o `preDeployCommand`, ver `CLAUDE.md`). A PR diz na descrição se tem
migration e se a API depende dela.
