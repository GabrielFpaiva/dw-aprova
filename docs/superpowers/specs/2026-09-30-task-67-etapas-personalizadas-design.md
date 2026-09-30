# Task 67 · API + Hub · Etapas personalizadas na linha do tempo

Da supertask da reunião de 29/09 (noite), frente F, decisão 9 da ata
(`2026-09-29-supertask-reuniao-gerente-design.md`): "Etapas personalizadas são anotações da linha do
tempo da negociação: texto curto, autor, data, evento de auditoria. Corretor e correspondente
escrevem. Não trocam nem pulam etapa oficial." Migration `0049_anotacao_da_negociacao`.

## Como é hoje

- A linha do tempo é o `LinhaDoTempo.tsx`, com as etapas oficiais só: a jornada comercial na B08 do
  corretor (`corretor/conectadas/NegociacaoConectada.tsx`, também embutida na B16 e, só leitura, na
  D05 do Gerente), a mesma jornada na A06 do Gerente (`gerente/conectadas/NegociacaoConectada.tsx`) e as etapas
  do processo na aba "Etapas" da C02 (`correspondente/conectadas/ProcessoConectada.tsx`).
- O que acontece fora das etapas (o cliente pediu para esperar o 13º, o banco pediu uma certidão)
  não tem onde ficar: ou vai para o WhatsApp, ou para o motivo de alguma outra ação.

## O que muda

### API

1. **Módulo novo `anotacao`**, espelhando `jornada/`: `entities/Anotacao.ts` (+ teste),
   `errors/`, `repositories/` (token abstrato, `Mock*`, `Drizzle*`, teste de contrato contra os dois e
   dos `CHECK`s), `usecases/AnotarEtapa.ts` (+ teste), `handlers/internal.ts` (+ teste HTTP) e
   `registry.ts`, ligado em `src/index.ts`.
2. **Tabela `anotacao_da_negociacao`**: `id`, `negociacao_id` (FK), `texto varchar(140)`, `autor_id`
   (FK `usuario`), `autor_papel varchar(24)` (cópia do papel no dia: o papel da pessoa muda), `em
   timestamptz default now()`. Índice `(negociacao_id, em)`. `CHECK`s: texto aparado com 2 a 140
   caracteres; papel `CORRETOR` ou `CORRESPONDENTE`. Só insere: não há edição nem exclusão — o que foi
   escrito errado se corrige com outra anotação, como numa ata.
3. **A regra do texto** (`TEXTO_DA_ANOTACAO = { minimo: 2, maximo: 140 }`, na entidade): pontas
   aparadas e toda sequência de espaço ou quebra de linha vira um espaço (é uma linha da linha do
   tempo). O tamanho conta depois de normalizar e em pontos de código (`[...texto].length`), como o
   zod e o `char_length`/`varchar` do banco: um emoji é um caractere, nos quatro lugares (review da
   #179). O mesmo limite no `CHECK`, no schema zod do usecase e no diálogo do Hub, que tem um teste
   lendo o arquivo da entidade.
4. **`POST /negociacoes/:id/anotacoes` (`AnotarEtapa`)**, papéis `CORRETOR` e `CORRESPONDENTE`,
   `{ texto }` → 201 `{ id, em }`. O alcance é o de `carregarNegociacaoNoAlcance`: o corretor na
   carteira dele, o correspondente na negociação atribuída a ele; fora disso 404. O Gerente recebe 403:
   ele lê, não escreve (decisão 11 do Hub sem admin). Negociação encerrada (`IMOVEL_ENTREGUE`,
   `CANCELADA`) responde 409 `NEGOCIACAO_ENCERRADA`. A negociação é lida com trava (`FOR UPDATE`): um
   cancelamento simultâneo termina antes, e a anotação não entra depois do fim. Não grava a negociação:
   a etapa oficial segue a mesma.
5. **A leitura** (`hub/repositories/DrizzleAnotacoes.ts`, `anotacoesDaNegociacao`): as anotações de
   uma negociação, da mais antiga para a mais nova, com o nome e o papel de quem escreveu. Entra nas
   três leituras que alimentam linhas do tempo, e não numa rota nova (não precisa de entrada em
   `LEITURAS_VIVAS`, e as três já estão lá):
   - `GET /hub/corretor/negociacoes/:id` (B08) e `GET /hub/admin/negociacoes/:id` (A06, D05), pelo
     `negociacaoCompleta`: campo `anotacoes`;
   - `GET /hub/correspondente/processos/:id` (C02): `negociacaoId`, `podeAnotar` (a negociação está
     ativa) e `anotacoes`.
6. **A cópia dos dados do titular** (`titular/`) passa a levar as anotações de cada negociação, com
   autor e data: são texto livre sobre o titular, e a cópia é "tudo" (spec
   `2026-09-24-copia-dos-dados-do-titular-design.md`).

### Auditoria

`anotar_etapa`, na `negociacao` (`entidade_id` = a negociação, `cliente_id` = o cliente), com
`dados: { anotacaoId, caracteres }`. **O texto não vai à auditoria.** Decisão tomada pelo mesmo
critério da observação do lead na #169 (`cadastrar_lead_pelo_hub` guarda estado, corretor e
consentimento, e o teste confere que a observação não está em `dados`): texto livre pode falar do
cliente, e a auditoria é append-only, sem como apagar nem corrigir. O texto mora na tabela, que tem
alcance, entra na cópia do titular e pode ser tratado num pedido de eliminação. Pelo `entidade_id`, o
evento aparece na aba Histórico da negociação e do cliente e na A12, com o título "Etapa personalizada
anotada" (`leituraDaAuditoria.ts`).

### Hub

1. **`LinhaDoTempo`**: o passo ganha `anotacao?: boolean` e `chave?: string`. A anotação tem marcador
   quadrado no tom de informação (`--info`), com um lápis, e o selo "Anotação" antes do texto; o
   detalhe é "28/09 · Marcos Silva · corretor". Não é verde (concluída) nem navy (atual): não se lê
   como etapa oficial. O pen não desenha a anotação; os valores são os tokens do selo `info`.
2. **Intercalar pela data** (`lib/hub/anotacao.ts`, `comAnotacoes`): cada anotação entra antes da
   primeira etapa cuja data — ou a da próxima etapa datada, para a etapa sem data — é posterior a ela.
   Na prática, depois da última etapa alcançada antes dela e antes das que não chegaram; uma etapa
   pulada, sem data, entre duas datadas, não puxa a anotação para trás.
   **Dois relógios, aceito.** O `em` da anotação é o `new Date()` da API; as datas das etapas vêm de
   `evento_auditoria.em`, o relógio do banco. A ordem entre uma anotação e uma etapa só pode inverter
   quando as duas caem a milissegundos uma da outra; é só visual, e fica assim.
3. **"Adicionar etapa"** na ação do painel da linha do tempo: "Etapa comercial" da B08 (e da B16, que
   a embute) e "Etapas" da C02. Abre o `DialogoDeAnotacao` (casca `Dialogo`, campo `AreaDeTexto`), que
   conta os caracteres depois de normalizar, recusa acima de 140 com "Use até 140 caracteres (tem N)"
   e desliga o primário abaixo de 2. Sem `maxLength` nativo (contaria os espaços das pontas). Salvando,
   a caixa fica `readOnly`, o diálogo não fecha (Esc e Cancelar travados) e o duplo clique não passa
   (`useAcao`). Salvo, a tela relê e só então o diálogo fecha, com o aviso "Etapa adicionada à linha
   do tempo." (`useAdicionarEtapa`). Uma falha da releitura depois do POST não vira "Tente de novo":
   a anotação já está gravada.
4. **Quem vê o "Adicionar etapa"**: o corretor na B08 com a negociação viva e o correspondente na C02
   com `podeAnotar`. O Gerente (A06, e a D05 com a B08 `somenteLeitura`) só lê. O diálogo aberto some se
   a releitura tirar a ação; `NEGOCIACAO_ENCERRADA` e `NEGOCIACAO_NAO_ENCONTRADA` fecham o diálogo e o
   erro fica sobre a tela relida.

## Ordem de deploy

- **Site antes da API**: a leitura velha não manda `anotacoes`, `negociacaoId` nem `podeAnotar`. A
  linha do tempo lê `anotacoes ?? []` (via `comAnotacoes`) e o "Adicionar etapa" só aparece com o
  campo presente — a API de antes não tem a rota de escrita. Coberto no E2E ("B08 com a API de antes
  da task").
- **API antes do site**: os campos novos da leitura são ignorados pela tela de antes.
- **Migration**: a API nova lê `anotacao_da_negociacao` nas três leituras; sem a tabela, a B08, a A06
  e a C02 respondem 500. Por isso a tabela vai para produção **antes** de a API do lote entrar no ar.
  É tabela nova, que a API de antes não toca: aplicá-la antes do merge na `main` é seguro. Está no lote
  da `integracao/supertask-gerente` (`docs/migrations-pendentes.md`).

## Fora

- Editar ou apagar anotação: não há, de propósito (ata). Se pedirem, vira task.
- Anotação na jornada do cliente sem negociação (D05, `gerente/Cliente.tsx`): a decisão fala da linha do
  tempo da negociação.
- Notificar o outro lado (o corretor quando o correspondente anota): a decisão não pede; a leitura já
  está em `LEITURAS_VIVAS` e aparece na releitura.
- O pen: a anotação e o diálogo não têm nó; vão para a lista da task 36 junto com os outros diálogos
  sem desenho.

## Pronto quando

- API: `Anotacao.test.ts`, `AnotacaoRepository.test.ts` (Drizzle e Mock, e os `CHECK`s),
  `AnotarEtapa.test.ts`, `Anotacao.http.test.ts`, os testes das três leituras
  (`NegociacaoDoCorretor`, `DetalheDaNegociacao`, `ProcessoDoCorrespondente`), a cobertura da
  auditoria e a cópia do titular (`LeiturasDaCopia`, `PdfLibMontadorDaCopia`);
- Site: `lib/hub/anotacao.test.ts` (limite igual ao da API, normalização, intercalação, erros),
  `LinhaDoTempo.test.tsx` (selo, marcador e o diálogo), story `C02 Adicionar etapa`;
- E2E mockado `e2e/etapas-personalizadas.spec.ts`: B08 (adicionar, limite, duplo clique, posição na
  linha do tempo), negociação encerrada, API de antes, C02.
