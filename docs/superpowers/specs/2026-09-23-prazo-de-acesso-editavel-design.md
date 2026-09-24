# Prazo de acesso do corretor editável na G05 — design

> Desenhado em 2026-09-23. Task: *Documento · tornar editável o prazo de acesso do corretor (30
> dias)*, que saiu de `2026-09-23-regras-operacionais-design.md` ("Por que os 30 dias não destravam
> aqui"). Decisões revisadas pelo PO em 23/09. Empilhada sobre `feat/hub-regras-operacionais`.

## O problema

O corretor alcança os documentos até 30 dias depois que a negociação encerra (LGPD, B09). O prazo
não é gravado: `alcanca()` calcula `agora − encerrada_em ≤ 30` a cada leitura, com o 30 fixo em
`DIAS_DE_ACESSO_APOS_ENCERRAMENTO`. Se o valor virasse editável assim, baixá-lo de 30 para 15
cortaria na hora o acesso de quem está no dia 20 — o contrário do aviso da G05.

## Decisões

| Decisão | Escolha | Por quê |
|---|---|---|
| O que se grava | **a data**, `negociacao.acesso_corretor_ate` | decisão do PO: a regra só compara datas, e o backfill fica simples |
| Quando | **no encerramento** (entrega do imóvel ou cancelamento), com o prazo vigente naquele instante | é o que torna "vale daqui pra frente" verdade por construção |
| Backfill | `encerrada_em + 30 dias` | reproduz exatamente a regra de hoje; ninguém ganha nem perde acesso na virada |
| Consistência | `CHECK`: encerrada ⇔ tem `acesso_corretor_ate` | negociação encerrada sem data seria acesso eterno ou nenhum, conforme quem lê |
| Liberação por quem libera (hoje `ADMIN_GERAL`; o Dono na fase 2 de `hub-sem-admin`) | **usa o prazo vigente no momento da concessão**; as já dadas mantêm a `expira_em` que têm | decisão fechada aqui, a pedido do PO; a concessão já grava a própria data |
| Onde vive a regra | na **entidade** `Negociacao`, que recebe o prazo no encerramento | é regra de domínio; um trigger esconderia do código quem decide |
| Como o usecase obtém o prazo | `prazosVigentes(tx)`, na transação do encerramento | o mesmo caminho das leituras A02/B01, sem injeção nova em cada registry |

## O que muda

**Tabela `regra_operacional`** ganha `acesso_apos_fim_dias` (integer, default 30, no mesmo `CHECK`
de 1 a 365). `RegraOperacional` passa a ter quatro prazos; na G05 o item sai de `fixos` e vira
editável, com auditoria de antes/depois como os outros.

**Tabela `negociacao`** ganha `acesso_corretor_ate` (timestamptz, anulável) e o `CHECK`
`negociacao_acesso_do_corretor_no_encerramento`: `(encerrada_em is null) = (acesso_corretor_ate is null)`.
Três migrations, todas geradas pelo drizzle-kit, nenhuma editada à mão: `0024` cria as colunas,
`0025` (`--custom`) preenche as já encerradas com `encerrada_em + interval '30 days'`, e `0026` cria
o `CHECK` — que só pode vir depois do backfill.

**Entidade `Negociacao`**: `avancar(prazoDeAcessoDias)` e `cancelar(motivo, prazoDeAcessoDias)`.
Ao encerrar, grava `encerradaEm` e `acessoCorretorAte = encerradaEm + prazo`. `restore` recusa
negociação encerrada sem a data (e aberta com ela), como já faz com `encerradaEm`. O prazo é
parâmetro obrigatório: um padrão aqui deixaria o usecase que esquecer de ler a regra passar calado.

**Quem encerra lê o prazo**: `AvancarEtapa` (inclusive pelo caminho do financiamento) e
`AprovarSolicitacao` (cancelamento) chamam `prazosVigentes(tx)` e passam `acessoAposFimDias`.

**`alcanca()`**: o contexto troca `negociacaoEncerradaEm` por `acessoDoCorretorAte` (nulo =
negociação aberta). `DENTRO_DO_PRAZO` passa a ser `agora ≤ acessoDoCorretorAte`. Mesma fronteira de
hoje: o dia 30 inteiro ainda alcança.

**Concessão por quem libera (hoje `ADMIN_GERAL`; o Dono na fase 2 de `hub-sem-admin`)** (`ConcessoesDeAcessoAoDocumento.conceder`): `expiraEm = agora + prazo
vigente`, lido de `prazosVigentes(tx)`.

**`DIAS_DE_ACESSO_APOS_ENCERRAMENTO`** deixa de ser regra e vira o padrão do pen em `PRAZOS_PADRAO`.

## Critérios de aceite

1. Mudar o prazo não altera o acesso de nenhuma negociação já encerrada nem de nenhuma concessão já
   dada.
2. A negociação encerrada depois da mudança recebe `acesso_corretor_ate` com o prazo novo.
3. A concessão feita por quem libera (hoje `ADMIN_GERAL`; o Dono na fase 2 de `hub-sem-admin`) depois da mudança expira com o prazo novo.
4. O backfill não muda o acesso de ninguém: os testes da regra dos 30 dias continuam passando.
5. A mudança do prazo vai para a auditoria com antes e depois.

**A B09 mostra a data real** (decisão adotada na spec `2026-09-23-hub-sem-admin-design.md`). O
"30 dias" fixo mentiria com o prazo editável: `ListarDocumentosDoCliente` devolve, por documento,
`acessoTerminaEm` (a data gravada; nula com a negociação aberta). O selo escreve "Acesso até 25/10"
com a negociação da ficha encerrada, e a linha expirada, "acesso expirou em 01/09", como o pen já
desenhava. O texto da regra no pen (nó `d6mtO0`) passou a "o acesso vai até a data ao lado"; essa
mudança do `.pen` entra com o PR dos pedidos do titular, que é onde o arquivo foi editado.

**Papel concentrado:** `regra/papeis.ts` (`QUEM_CONFIGURA`), usado pelos dois usecases e pelos
testes — a fase 2 de `hub-sem-admin` troca o papel para o Dono numa linha.

## Fora de escopo

- **"Pedido enviado ao Dono em dd/mm"** na B09, depois do pedido de liberação (decisão adotada em
  `hub-sem-admin`): depende do Dono existir; fica para a fase 2.
