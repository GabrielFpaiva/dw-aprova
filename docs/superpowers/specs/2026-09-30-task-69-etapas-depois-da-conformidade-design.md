# Task 69 · API + Hub · Etapas depois da conformidade

Da supertask da reunião de 29/09 (noite), frente G, decisão 10
(`2026-09-29-supertask-reuniao-gerente-design.md`), sobre o módulo da task 68
(`2026-09-30-task-68-modulo-financeiro-design.md`, seção "Para as tasks seguintes"). A 68 deixou na API o
financeiro de cada negociação conforme (`GET/POST /negociacoes/:id/financeiro…`); esta task põe o Hub
em cima dele: a fila de quem registra, o painel nas telas da negociação, a raiz do Hub para o papel
`FINANCEIRO`, o papel no convite e o aviso da venda conforme.

É um recorte ponta a ponta, **sem migration**: o PDF da nota fica para uma task seguinte (ver "Fica
para depois"). O número 0056 reservado não foi usado.

Marcado **(Claude)** é decisão tomada sem o Gabriel; quem pegar a continuação pode reabrir, com o motivo.

## O que muda

### API

1. **A fila: `GET /financeiros?etapa=`** (`hub/usecases/FilaDoFinanceiro.ts`, leitura em
   `hub/repositories/DrizzleLeiturasDoFinanceiro.ts`). Papéis: os que registram
   (`QUEM_REGISTRA_O_FINANCEIRO`, Gerente e financeiro). Cada item traz a negociação (id, cliente,
   unidade "Empreendimento · bloco · número", corretor) e o financeiro na forma de
   `GET /negociacoes/:id/financeiro` (`vistaDoFinanceiro`, pelo mesmo `restore` da entidade).
   - Sem `etapa`: os **em aberto** (tudo menos `ENCERRADO`), do que espera há mais tempo
     (`atualizado_em asc, id`) para o mais recente. `ENCERRADO`: do mais recente para o mais antigo.
   - `contagem` por aba (`EM_ABERTO` e as cinco etapas), sem o corte; a lista vem com até 100 linhas
     (`LIMITE_DA_FILA_DO_FINANCEIRO`) e a tela avisa quantas ficaram de fora.
   - **A negociação cancelada depois da conformidade fica de fora** (da lista e da contagem): o
     financeiro dela não anda (409 `NEGOCIACAO_ENCERRADA`) e seria um item sem ação. A entregue fica.
   - A rota fica fora de `/hub`, ao lado das rotas do módulo que ela lista.
2. **O financeiro nas leituras da negociação**: campo `financeiro` (a mesma forma, ou `null` antes da
   conformidade) na B08 (`/hub/corretor/negociacoes/:id`), na A06/D05 (`/hub/admin/negociacoes/:id`) e
   na C02 (`/hub/correspondente/processos/:id`, só quando foi aquele processo que o abriu). Por isso o
   `FinanceiroOutput` ganhou `processoId` (aditivo na rota do módulo).
3. **A ação do Gerente na A06**: `acoes` ganha `REGISTRAR_FINANCEIRO` quando o financeiro anda
   (`financeiroAnda`, em `financeiro/objects/anda.ts`: não encerrado e negociação não cancelada; a
   entregue anda). É a mesma regra que tira a cancelada da fila: a tela não oferece o que volta 409.
4. **O papel no convite e na troca**: `PAPEIS_CONVIDAVEIS` ganha `FINANCEIRO`. As consequências, uma a
   uma:
   - `ConvidarUsuario`: convida sem CRECI/WhatsApp/CPF (são só do corretor, `Convite.create`).
   - `AceitarConvite`, `Usuario`, `MeuPerfil`: já aceitavam (`PAPEIS_INTERNOS`, task 68).
   - `EditarPermissoes`: o "último Gerente" já barra `GERENTE → FINANCEIRO` (`!== GERENTE`), e a carteira
     do corretor já barra `CORRETOR → FINANCEIRO`. **Novo (Claude):** o correspondente com processo
     aberto não troca de papel (409 `PROCESSOS_NAO_VAZIOS`), para nenhum destino — os processos ficavam
     presos a quem não os alcança mais (o `FINANCEIRO` não alcança negociação nenhuma). Era uma brecha de
     antes (correspondente → corretor), que o papel novo alargava. Passam antes, pela desativação com
     destino ou pela redistribuição.
   - A11 (equipe): o `FINANCEIRO` não tem aba; aparece em "Todos" (com Permissões e Desativar, como o
     Gerente), e o convite pendente dele também — "Todos" é a lista sem filtro (review da #184). Uma aba
     própria mudaria o desenho da D03; fica para quando houver mais de um.
   - Desativar o financeiro não pede destino (não tem carteira nem processo).
5. **O aviso da venda conforme**: a regra `retornoDaCaixa` (`shared/notificacao/regras.ts`), quando o
   evento `registrar_retorno` traz `financeiroId` (a conformidade abriu o financeiro), devolve um segundo
   aviso, "Venda pronta para o financeiro", a todo `FINANCEIRO` ativo; sem nenhum, aos Gerentes (que
   também registram). O alvo é o financeiro, e o e-mail leva à fila (`caminhoNoHub`: `financeiro` →
   `/dwhub/financeiro` para Gerente e financeiro). **(Claude)** O tipo é o mesmo `RETORNO_DA_CAIXA`
   ("Conformidade" na G04): um tipo novo pediria migration de enum para dizer a mesma coisa. As etapas
   seguintes (nota, pagamento, encerramento) não avisam ninguém: quem registra é quem acompanha.

### Hub

1. **A fila do financeiro** (`/dwhub/financeiro`, `components/hub/financeiro/`): cabeçalho, abas "Em
   aberto" e uma por etapa (com a contagem da API), e a tabela (cliente, unidade, corretor, valor já
   registrado, desde quando, etapa, próximo passo). A aba mora na URL (`?etapa=`) e vai à API. A ação da
   linha abre o diálogo do passo seguinte. `ExigePapel` com `FINANCEIRO` e `GERENTE`; o nome leva à A06 só
   para o Gerente (o financeiro não abre negociação). Entra em `LEITURAS_VIVAS`: Gerente e financeiro
   mexem nas mesmas vendas, e a conformidade põe venda nova.
2. **A raiz do Hub para o `FINANCEIRO`** é a fila (antes, a porta provisória). A navbar dele tem só
   "Financeiro" (`AREAS_DO_FINANCEIRO`, área nova `financeiro` no menu) e **sem a busca global**, que a
   API não abre para ele. O menu do avatar dele tem "Alertas por e-mail", e a G04 passou a abrir para ele
   (ele recebe o aviso da venda conforme).
3. **O Gerente chega à fila pelo menu do avatar** ("Financeiro", entre Auditoria e Configurações).
   **(Claude)** No avatar, e não na navbar: é tarefa de fechamento, e a navbar do Gerente é a do pen em
   todas as telas dele. A story da D02 (`Vnnm7`) segue medida sem o item novo, e uma story ao lado mostra
   o menu de hoje.
4. **O diálogo do passo** (`DialogoDoFinanceiro`, casca `Dialogo`): prefeitura (data), nota (número,
   data, valor), pagamento (data, valor, forma), encerramento (confirmação). A validação
   (`corpoDoRegistro`, `lib/hub/financeiro.ts`) repete a da entidade antes da API: data que existe, não
   antes de 2000, não depois de hoje em Fortaleza/João Pessoa; valor positivo com até 2 casas e 10
   dígitos inteiros; número aparado, até 60 (o teste lê `NUMERO_DA_NOTA` da entidade). Sem `maxLength`
   nativo (a máscara e o trim contam). Salvando, campos só de leitura e o diálogo travado; o duplo
   clique não passa (`useAcao`). Gravado, relê e só então fecha, com o aviso verde.
   `TRANSICAO_DE_FINANCEIRO_INVALIDA`, `NEGOCIACAO_ENCERRADA` e `FINANCEIRO_NAO_ENCONTRADO` relêem a
   tela e fecham o diálogo; o erro fica sobre a tela relida, que já não oferece o passo
   (`useRegistrarFinanceiro`). O diálogo aberto também some se a releitura tirar o passo.
5. **O painel "Financeiro"** (`PainelDoFinanceiro`): etapa, aberto em, prefeitura, nota, pagamento e
   encerrado em ("—" apagado no que não chegou). Na B08 do corretor (lateral da Jornada e aba
   Financiamento, também embutida na B16), só leitura; na D05 (a B08 em leitura do Gerente) e na A06,
   com o registro da próxima etapa quando a API oferece `REGISTRAR_FINANCEIRO`; na C02 do correspondente,
   na lateral, só leitura.
6. **O papel no convite**: `PAPEL_LEGIVEL` (as duas cópias) ganha `FINANCEIRO`, e a lista `FORA_DO_CONVITE`
   da task 68 sai. O teste de `papeis` lê `PAPEIS_CONVIDAVEIS` da API e compara com a lista do convite.
7. **Rótulos**: `ETAPA_DO_FINANCEIRO` e `FORMA_DE_PAGAMENTO` num lugar só (`lib/hub/financeiro.ts`), com
   selo neutro e o valor lido para o que a tela não conhece (a API à frente do site); a A12 passa a ler
   a etapa dali. O teste compara as listas com os enums da API.

### O pen

Nada disto está no `design/dw-hub.pen` (nem a fila, nem o painel, nem o diálogo, nem o item do avatar).
Foi montado com os componentes do Hub (`Painel`, `ListaDados`, `Tabela`, `Abas`, `Dialogo`, `Campo`,
`CampoDeEscolha`, `LinkDeAcao`) e tokens, sem valor arbitrário. As stories
(`components/hub/financeiro/FilaDoFinanceiro.stories.tsx`, `MenuDoPerfilComFinanceiro`) ficam sem
`parameters.fidelity`: **vão para a lista da task 36** desenhar e medir.

## Transição

- **Sem migration.** A API desta task lê a tabela `financeiro` da 0053, que vai no lote antes dela.
- **Site novo com a API de antes**: o painel lê `financeiro ?? null` e não aparece; o Gerente que abre
  "Financeiro" no avatar vê o erro de leitura da fila (a rota não existe) até o Render subir; o convite
  oferece "Financeiro", e a API de antes responde 400 nesses minutos. Aceito: é a janela do deploy.
- **API nova com o site de antes**: os campos novos das leituras são ignorados; o `REGISTRAR_FINANCEIRO`
  em `acoes` não é lido pela D05 de antes; o `FINANCEIRO` cai na porta provisória, como hoje.

## Fica para depois

- **O PDF da nota.** Coluna `nota_pdf_chave` (e tipo/tamanho, como a simulação), bucket privado no
  Storage (precedente da 0047, pela porta `DocumentoStorage` ou uma irmã), `POST …/financeiro/nota/pdf`
  para iniciar o envio, confirmação, e a leitura por URL assinada auditada. Não coube num recorte
  revisável junto das telas: é migration, porta de Storage, dois usecases e a área de envio no diálogo.
  A 0056 reservada ficou sem uso: a 0057 (task 70) já está no journal, então vai o próximo número
  livre, com `when` maior que o da última entrada.
- **Comissão na nota (depende da task 70, PR #188).** A 70 grava na negociação `vgv`,
  `comissao_percentual` e `comissao` (migration 0057). Com as duas no ar, o `ObterFinanceiro` (e o item
  da fila) pode expor a `comissao`, e o diálogo da nota vir com o valor preenchido — sem amarrar: a
  nota é o que a prefeitura emitiu (spec da 68).
- **Corrigir uma etapa registrada errada**: ação nova com motivo e evento, se o Gabriel pedir.
- **Aba "Financeiro" na A11** e a troca de papel no Hub (o "Permissões" da A11 ainda é pendência).
- **Busca na fila** (cliente, unidade, número da nota), quando o volume pedir.
- O pen (task 36): fila, painel, diálogo e o item do avatar.

## Pronto quando

- API: `FilaDoFinanceiro.test.ts` (ordem, abas e contagem iguais à lista, cancelada fora, entregue
  dentro, encerrados, papéis, etapa inválida), os testes das leituras (`DetalheDaNegociacao`,
  `NegociacaoDoCorretor`, `ProcessoDoCorrespondente`) com o `financeiro` e o `REGISTRAR_FINANCEIRO`,
  `anda.test.ts`, `ConvidarUsuario.test.ts` e `AdministracaoDaEquipe.test.ts` (convite e troca para
  financeiro, último Gerente, correspondente com processo), `derivar.test.ts` (o aviso e o fallback aos
  Gerentes) e `email.test.ts` (o link, cruzado com o `ExigePapel` da página); a bateria nas 27 falhas
  conhecidas.
- Site: `lib/hub/financeiro.test.ts` (enums e limite lidos da API, fallback, validação com fuso e ano),
  os testes da fila, do painel e do diálogo, da B08, da A06, de `papeis`, do menu e das leituras vivas;
  `tsc` dos dois pacotes.
- E2E mockado (`e2e/financeiro.spec.ts`): a raiz do financeiro, o registro com duplo clique e data
  futura, a nota com valor inválido, a recusa porque outra pessoa registrou antes, a aba dos encerrados,
  o Gerente na A06 e o corretor na B08 (com a API de antes, sem painel).
