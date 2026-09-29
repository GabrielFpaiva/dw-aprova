# 48 · Hub · Textos e mensagens que sobraram — design

> Três achados de "Fora desta PR": o 403 genérico nas ações fora do `useAcao` (#137), a data
> repetida na linha "Em análise" da C02 (#140) e o "O correspondente foi avisado" da B09 com o
> correspondente inativo (#140). Registrados em `docs/BACKLOG.md:164,170,171`.
>
> **Proposta, não implementada.** Dono sugerido: quem pegar a próxima PR de Hub (Pablo); o item 3
> mexe na API do documento (uma linha de leitura).
> Referências de linha da `origin/main` em `dd3dd749`.

## 1. O 403 das ações fora do `useAcao`

### Como é hoje

O texto de uma ação que falha passa por `mensagemDaAcao` (`site/lib/hub/falhas.ts:37-46`), que dá
texto próprio, em qualquer tela, a três casos antes do mapa da tela:

- 401 → "A sua sessão expirou. Entre de novo.";
- 403 → "Você não tem permissão para fazer isso.";
- falha depois do commit (`aAcaoPodeTerAcontecido`, a `SAIDA_INVALIDA`) → "O pedido chegou ao servidor
  e pode já ter sido concluído. Confira a tela antes de tentar de novo.", para não duplicar a ação.

Só passa por ele quem usa o `useAcao` (`lib/hub/useAcao.ts:37`) ou um mapa que o chama por dentro
(`errosDaNegociacao.ts:64`, `errosDoLead.ts:28`, `mensagemAoSalvar` em `falhas.ts:53`). As ações com
`try/catch` próprio chamam o mapa direto, e nenhum destes mapas trata 403 (conferido: nenhum
`motivoDaFalha`, `mensagemDaAcao` nem `403` neles):

| Tela | Ação | Onde | Mapa | O que diz no 403 |
|---|---|---|---|---|
| A11/D03 Equipe | desativar (com e sem destino), convidar, reenviar convite | `dono/conectadas/EquipeConectada.tsx:161-252` | `mensagemDoErroDaEquipe`, `mensagemDoErroDoConvite` (`lib/hub/dono.ts:77-94,150-168`) | "Não foi possível concluir. Tente de novo." |
| B09 Documentos | anexar (três passos) | `corretor/conectadas/DocumentosConectada.tsx:437-480` | `mensagemDoAnexo` (`lib/hub/anexo.ts:88-95`, só trata 401) | "Não foi possível anexar agora. Tente de novo." |
| B09 Documentos | declarar a renda | `DocumentosConectada.tsx:296-304` | nenhum (`catch {}`) | "Não foi possível salvar a renda. Tente de novo." |
| C03 Documento | aprovar/devolver, baixar | `correspondente/conectadas/DocumentoConectada.tsx:97-133` | nenhum (`catch {}`) | "…o documento pode já ter sido revisado. Recarregue." / "Não foi possível baixar o arquivo. Tente de novo." |
| C04 Simulação | ler o PDF, salvar | `correspondente/conectadas/CadastrarSimulacaoConectada.tsx:116,140` | `mensagemDoErroDoPdf`, `mensagemDoErroAoSalvar` (`lib/hub/simulacao.ts:309-330`) | "Não foi possível ler o PDF…" / o genérico do salvar |

Os mesmos mapas também não conhecem a falha depois do commit: no "Salvar" da C04 e no convite, um
"Tente de novo" depois de uma `SAIDA_INVALIDA` duplica a ação (a C04 já trata o `PDF_JA_USADO`, o
convite o `EMAIL_JA_CONVIDADO`, mas só por sorte do código).

Outras telas com o mesmo formato, fora das três que a task nomeia (conferido por `grep` de `catch` nos
`*Conectada.tsx`): C06 disponibilidade e alertas já usam `mensagemAoSalvar` (tratam 403); retorno da
C05 (`RegistrarRetornoConectada.tsx:85`, `mensagemDoErroDoRetorno`), estoque do Dono
(`FormularioDeEmpreendimentoConectada.tsx:132,165`, `FormularioDeUnidadeConectada.tsx:74`), B10
(`ImoveisConectada.tsx:156,168`), B07 (`NovaNegociacaoConectada.tsx:86`), interesses
(`InteressesConectada.tsx:207`) e pedidos do titular (`PedidoDoTitularConectada.tsx:504,582`) não
tratam.

### O que muda

**Regra:** todo texto de erro de ação do Hub passa por `mensagemDaAcao`. Em vez de trocar cada
`try/catch` por `useAcao` (os diálogos da Equipe e o anexo têm estados que o `useAcao` não modela: erro
do diálogo separado do da tela, `EMAIL_DO_CONVITE_FALHOU` fechando o diálogo, o anexo em três passos),
os **mapas** passam a chamar `mensagemDaAcao` por dentro, como o `mensagemDoErro` da negociação já faz:

- `lib/hub/dono.ts`: `mensagemDoErroDaEquipe`, `mensagemDoErroDoConvite`, `mensagemDoErroDaLiberacao`,
  `mensagemDoErroDoBloqueio`;
- `lib/hub/anexo.ts`: `mensagemDoAnexo` (o 401 próprio sai, fica o de `mensagemDaAcao`); a renda da B09
  ganha o mesmo tratamento, com o texto de hoje como genérico;
- `lib/hub/simulacao.ts`: `mensagemDoErroAoSalvar`, `mensagemDoErroDoPdf`;
- `lib/hub/pedidoDeAcesso.ts`, `retornoDoProcesso.ts`, `filaDeInteresses.ts`, `negociacaoDoCliente.ts`,
  `novaNegociacao.ts`, `cadastroDoEstoque.ts` (`mensagemDoEnvioDaImagem`), e o do pedido do titular.

Passar pelo `mensagemDaAcao` duas vezes (mapa chamado pelo `useAcao`) é inofensivo: o 401/403 sai na
primeira, e o resto cai no mapa.

A **C03** ganha um mapa (`mensagemDaDecisao` em `lib/hub/`, ao lado do `avisoDaDecisao`) no lugar do
`catch {}`: 403 e 401 pelo `mensagemDaAcao`; `TRANSICAO_DE_DOCUMENTO_INVALIDA` (409, `api/src/documento/handlers/internal.ts:52-63`) com o texto atual "…pode já ter sido revisado. Recarregue."; o resto, "Não foi
possível registrar a decisão. Tente de novo." O download também passa pelo `mensagemDaAcao`.

Os textos ficam os de hoje; nenhum texto novo além do da C03.

## 2. A data repetida na linha "Em análise" da C02

### Como é hoje

A C02 monta o detalhe de cada etapa como `[data da etapa, complemento]`
(`correspondente/conectadas/ProcessoConectada.tsx:176-182`). O complemento de `EM_ANALISE` já começa
com a data, "desde DD/MM" (`correspondente/conectadas/processo.ts:99-107`), e as duas datas vêm da
mesma fonte (`quando.get('EM_ANALISE')`, `api/src/hub/repositories/DrizzleLeiturasDoCorrespondente.ts:129,413`).
A linha sai assim:

> Em análise — 18/09 · desde 18/09 · sem resposta há 3 dias

O pen, pela story (`correspondente/Processo.stories.tsx:45`), escreve **"desde 23/08 · sem resposta há
11 dias"**, sem a data na frente; as outras etapas levam a data na frente (`:39-44`).

### O que muda

- Etapa atual em análise: o detalhe é só o complemento, como no pen: **"desde 18/09 · sem resposta há
  3 dias"** (ou "desde 29/09 · sem resposta desde hoje").
- Etapa já feita (o processo passou de `EM_ANALISE`): **"18/09"**, como toda etapa feita. Hoje sai
  "18/09 · desde 18/09".

Implementação: `complementosDasEtapas` deixa de pôr "desde" quando a etapa não é a atual, e a C02 não
prefixa a data quando o complemento de `EM_ANALISE` já a traz. Ou, mais simples: o complemento de
`EM_ANALISE` perde o "desde DD/MM" e fica só "sem resposta…", e a C02 escreve "desde" antes da data só
nessa linha. Qualquer das duas; o teste é o mesmo.

## 3. "O correspondente foi avisado" com o correspondente inativo

### Como é hoje

- A leitura da B09 diz se a negociação ativa tem correspondente:
  `correspondenteNaNegociacao: Boolean(negociacaoAtiva?.correspondenteId)`
  (`api/src/documento/usecases/ListarDocumentosDoCliente.ts:151,293`), sem olhar se ele está ativo.
- A tela usa isso na nota do modal e no aviso de sucesso (`site/lib/hub/anexo.ts:40-54`,
  `DocumentosConectada.tsx:385,465`): "O correspondente é avisado assim que você anexar." e
  "RG e CPF anexado. O correspondente foi avisado."
- Quem recebe de fato é `responsavelOuDonos(correspondenteId)` (`api/src/shared/notificacao/regras.ts:77-86`,
  usado em `:155`): o correspondente se estiver ativo, senão **todos os Donos ativos**.

**Quando isso acontece hoje.** Desde a #141, desativar um correspondente com processo aberto exige
destino e move os processos (`equipe/usecases/DesativarUsuario.ts:155-190`). Sobram: correspondente
desativado **antes** da #141, com negociação ainda aberta; e o achado vizinho abaixo (troca de papel).
É raro, mas é exatamente o caso em que ninguém do processo está olhando, e a tela promete o contrário.

### O que muda

**API.** A leitura da B09 passa a dizer **quem** o anexo avisa, com o mesmo critério da regra de
notificação:

```ts
/** Quem o anexo avisa (`documentoParaRevisar` + `responsavelOuDonos`): nulo antes da sinalização. */
avisoDoAnexo: z.enum(['CORRESPONDENTE', 'DONO']).nullable(),
```

calculado com um `select` do `usuario.ativo` do `correspondenteId` da negociação ativa, dentro da
mesma transação da leitura. O critério fica num lugar só: `responsavelOuDonos` é exportado de
`shared/notificacao/regras.ts` como `quemRecebe(responsavelId, tx): 'RESPONSAVEL' | 'DONOS'` (ou
parecido), e a leitura o usa. Sem migration.

**Compatibilidade de deploy** (API no Render e site na Vercel saem em momentos diferentes): a API
passa a mandar os dois campos numa primeira PR, e `correspondenteNaNegociacao` sai numa limpeza depois
que o site novo estiver no ar. Ou a mesma PR manda os dois e o site lê o novo com fallback no velho.

**Tela (B09, modal de anexo).** `textoDoAviso` e `notaDoAnexo` recebem `avisoDoAnexo`:

| `avisoDoAnexo` | Nota do modal | Aviso de sucesso |
|---|---|---|
| `CORRESPONDENTE` | O correspondente é avisado assim que você anexar. | RG e CPF anexado. O correspondente foi avisado. |
| `DONO` | O correspondente deste cliente está inativo. O Dono é avisado assim que você anexar. | RG e CPF anexado. O correspondente está inativo, e o Dono foi avisado. |
| `null` | O correspondente vê o documento quando for atribuído a este cliente. | RG e CPF anexado. |

### Achado vizinho (fora do escopo, registrar no backlog)

`EditarPermissoes` (`equipe/usecases/EditarPermissoes.ts:55-69`) trava a troca de papel do corretor com
carteira (`CARTEIRA_NAO_VAZIA`), mas **não** a do correspondente com processo aberto. Trocado para
corretor, ele continua como `correspondenteId` das negociações, ativo, e `responsavelOuDonos` o
escolhe: o aviso vai a quem não é mais correspondente, e a B09 diz certo ("o correspondente foi
avisado") para a pessoa errada. Proposta: `PROCESSOS_NAO_VAZIOS` no molde de `CARTEIRA_NAO_VAZIA`, numa
task própria de API.

## Fora do escopo

- Trocar os `try/catch` por `useAcao` (o comportamento de travar duplo clique já existe em cada um).
- O achado vizinho da troca de papel (acima).
- O 403 de leitura (`EstadoDaTela`), já tratado na #137.

## Perguntas em aberto

1. **O texto do Dono no anexo.** Proposta: "O correspondente está inativo, e o Dono foi avisado." Com
   mais de um Dono, todos recebem; "o Dono" fica no singular como papel, igual ao resto do Hub
   ("Fale com o Dono").
2. **A C02 segue o pen** ("desde DD/MM" na linha em análise) ou a regra das outras etapas (data na
   frente, "sem resposta…" depois)? Proposta: seguir o pen.
3. **Os mapas das telas que a task não nomeia** (C05, estoque, B10, B07, interesses, titular) entram
   nesta PR? Proposta: sim, é a mesma linha em cada mapa e o mesmo teste parametrizado; deixar de fora
   faria a lista reaparecer na próxima auditoria.

## Pronto quando

- **Teste de lib parametrizado** (`lib/hub/falhas.test.ts` ou um novo `mensagensDeAcao.test.ts`): para
  cada mapa exportado de erro de ação, `ErroDaApi(403, 'NAO_AUTORIZADO')` dá "Você não tem permissão
  para fazer isso." e `ErroDaApi(401)` dá o texto da sessão; o erro de saída inválida dá o "pode já
  ter sido concluído". Volta um mapa sem o `mensagemDaAcao` e o teste falha.
- Teste do mapa novo da C03.
- **E2E com `page.route`**: um 403 no `PATCH /equipe/:id/ativo` (desativar confirmado) mostra "Você não
  tem permissão para fazer isso." no diálogo (junto de `e2e/desativar-da-equipe.spec.ts`); um 403 no
  `POST /documentos` (início do anexo) mostra o mesmo no modal da B09 (junto de `e2e/documentos-do-corretor.spec.ts`).
- **C02:** `processo.test.ts` troca as expectativas de `EM_ANALISE` (hoje `:32,43,49-50`) e ganha o
  teste da linha montada (atual e feita), sem data repetida.
- **B09:** teste da leitura na API (`ListarDocumentosDoCliente`): negociação com correspondente ativo
  → `CORRESPONDENTE`; inativo → `DONO`; sem correspondente → `null`. Teste de `anexo.test.ts` para as
  três notas e os três avisos. O e2e de documentos confere o aviso com `avisoDoAnexo: 'DONO'`.

## Tamanho e dependências

**Pequena**, espalhada: cerca de dez mapas de lib, uma linha da C02, um campo na leitura da B09.
Conflita em arquivo com a 46 (`correspondente/Documento.tsx` fica, mas `DocumentoConectada.tsx` é
vizinho) e com a 44 (Leads e anexo da B09): combinar a ordem.
