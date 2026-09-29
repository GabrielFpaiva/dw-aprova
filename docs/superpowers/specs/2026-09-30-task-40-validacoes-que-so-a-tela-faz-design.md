# 40 · API · Validações que só a tela faz — design

> Origem: "P2 que ficaram de fora em 29/09" (`docs/BACKLOG.md:154,168`), das PRs #129 (diálogo de
> envio ao banco da C02) e #137 (erros, vazio e sessão). Task 40 no ClickUp.
>
> **Proposta, não implementada.** Dono sugerido: quem pegar a próxima PR da API do financiamento
> (sem dono no ClickUp).

Duas regras que só a tela confere hoje. Qualquer cliente da API que não seja o Hub (um `curl`, uma
aba velha, outra tela no futuro) passa por elas. As duas são pequenas e vão na mesma PR.

## Como é hoje

### A. `enviadoEm` no futuro, no envio ao banco

- A rota `POST /processos-caixa/:id/envio` (`financiamento/handlers/internal.ts:54`) chama
  `RegistrarEnvioACaixa`, cujo schema aceita qualquer data:
  `enviadoEm: z.coerce.date()` (`financiamento/usecases/RegistrarEnvioACaixa.ts:13`).
- A entidade só recusa data inválida (`NaN`), e com `PROCESSO_CORROMPIDO`
  (`financiamento/entities/ProcessoCaixa.ts:101-106`). Data no futuro e ano 1970 passam.
- Quem barra é a tela: `corpoDoEnvio` (`site/lib/hub/envioAoBanco.ts:45-65`) recusa o ano antes de
  2000 (`PRIMEIRO_ANO_DIGITAVEL`, `lib/hub/formatar.ts:160`) e o dia depois de hoje ("A data do envio
  não pode ser depois de hoje."). O comentário diz por quê: "A API aceita qualquer data
  (`z.coerce.date()`), então quem barra o envio no futuro é a tela" (`envioAoBanco.ts:41`).
- Detalhe que a API precisa respeitar: para **hoje**, a tela manda o instante do registro, no relógio
  do navegador (`envioAoBanco.ts:63`). Para outro dia, manda o meio-dia de Fortaleza desse dia.
  Um navegador com o relógio adiantado uns minutos manda um "agora" que, para o servidor, ainda é
  futuro.
- O módulo `titular` já tem a regra irmã: `PedidoDoTitular.registrar(novo, agora)` recusa
  `RECEBIDO_EM_NO_FUTURO` (`titular/entities/PedidoDoTitular.ts:121-124`), mapeado para 422
  (`titular/handlers/internal.ts:41`).

### B. O limite de 72 da senha do convite

- `AceitarConviteInputSchema`: `senha: z.string().min(12).max(72)`
  (`equipe/usecases/AceitarConvite.ts:21-24`). O `max` do Zod conta **unidades UTF-16** do JS, não
  bytes.
- A tela do convite confere `senha.length > 72` e diz "A senha pode ter no máximo 72 caracteres."
  (`site/app/dwhub/convite/[token]/page.tsx:146-151`), com o comentário "o teto da API
  (`AceitarConvite`), que é o do bcrypt no Auth". O `ENTRADA_INVALIDA` vira "A senha precisa ter de
  12 a 72 caracteres." (`page.tsx:52`).
- A senha vai ao GoTrue do Supabase pelo `POST /auth/v1/admin/users`
  (`shared/auth/SupabaseContasDeAcesso.ts:43-58`). O bcrypt conta **bytes** e para em 72. Uma senha
  de 72 caracteres com acento ("ç", "ã" ocupam 2 bytes em UTF-8) ou emoji (4 bytes, 2 unidades
  UTF-16) passa pelo Zod e pela tela e tem mais de 72 bytes.
- **O que o GoTrue faz com ela não foi confirmado:** a versão em uso não está no repositório. Ou
  recusa, e o erro cai no `FALHA_NA_CONTA_DE_ACESSO` genérico (`SupabaseContasDeAcesso.ts:79-82`),
  que a tela mostra como "Não foi possível criar sua conta agora. Tente novamente em instantes."
  (`page.tsx:51`): a pessoa tenta de novo e falha igual. Ou aceita e o bcrypt ignora o que passa de
  72 bytes: a senha "vale" com um final diferente, sem ninguém saber.
- A redefinição de senha (`site/app/dwhub/recuperar-senha/page.tsx:254-266`) não confere tamanho
  nenhum e vai direto ao Supabase. O texto de senha fraca de lá pede "ao menos 10 caracteres"
  (`recuperar-senha/mensagens-erro.ts:17`), e o convite pede 12. Ver "Fora do escopo".

## O que muda

### A. Envio ao banco no futuro

**Regra.** O dia do envio, no calendário de Fortaleza, não pode ser depois de hoje. Também não pode
ser antes de 2000, o mesmo piso da tela. Comparar **o dia**, e não o instante, é a regra da tela, e
absorve o relógio adiantado do navegador (só erra na virada da meia-noite, em que a tela também
recusaria).

**Entidade** (teste antes, em `financiamento/entities/Financiamento.test.ts`):
- `registrarEnvio(protocolo, enviadoEm, agora = new Date())`. Recusa com
  `ENVIADO_EM_NO_FUTURO` quando o dia de `enviadoEm` em Fortaleza é depois do dia de `agora`, e com
  `ENVIADO_EM_INVALIDO` quando o ano é antes de 2000. Os dois vão para `DomainErrors`
  (`financiamento/errors/index.ts`), com um comentário de uma linha cada.
- A data `NaN` segue em `PROCESSO_CORROMPIDO`: é o que o Zod já barra antes, e a entidade só se
  protege.
- O dia de Fortaleza: um helper `diaEmFortaleza(instante)` ao lado do `Relogio`
  (`hub/objects/Relogio.ts` já documenta que o fuso é -03:00 o ano inteiro). Se não couber em
  `hub/objects` por dependência de módulo, vai para `shared/utils/`.

**Usecase.** `RegistrarEnvioACaixa` passa o `agora`. Ele não tem relógio injetado hoje. Proposta: o
usecase passa `new Date()`, e o teste da entidade cobre as bordas com `agora` fixo, como o
`PedidoDoTitular` faz.

**Rota.** `ENVIADO_EM_NO_FUTURO: 422` e `ENVIADO_EM_INVALIDO: 422` em `ERROS_FINANCIAMENTO`
(`financiamento/handlers/internal.ts:18-43`).

**Tela.** A validação de `corpoDoEnvio` fica (erro no campo, sem ida à API). O `MENSAGEM` de
`envioAoBanco.ts:71-80` ganha os dois códigos, para o caso de a API recusar o que a tela deixou
passar (virada do dia com o diálogo aberto):
- `ENVIADO_EM_NO_FUTURO`: "A data do envio não pode ser depois de hoje."
- `ENVIADO_EM_INVALIDO`: "Confira o ano: o envio ao banco não é de antes de 2000."

Os mesmos textos do campo, para as duas camadas dizerem igual. O comentário de `envioAoBanco.ts:41`
passa a dizer que a API recusa pela mesma regra.

### B. Senha em bytes

**Regra.** De 12 a 72 caracteres **e** no máximo 72 bytes em UTF-8.

**Usecase** (teste antes, em `equipe/usecases/AceitarConvite.test.ts`):
- `senha: z.string().min(12).max(72).refine(s => new TextEncoder().encode(s).length <= 72, …)`.
- O código continua `ENTRADA_INVALIDA` (400): o Router já responde assim ao erro de schema da entrada (`shared/http/Router.test.ts:228`), e um código
  novo só para isto pediria mudar o contrato de erros do schema.
- Testes:
  - 72 letras ASCII passam;
  - 72 caracteres com um "ç" (73 bytes) são recusados;
  - 36 emojis (72 unidades UTF-16, 144 bytes) são recusados;
  - 12 caracteres passam.

**Tela** (`convite/[token]/page.tsx`):
- A conferência passa a ser por bytes, numa função pura em `lib/auth/` (`senhaCabeNoLimite`), com
  teste unitário, usada pela página.
- Texto novo, sem falar em "bytes": _"A senha passou do tamanho máximo. Letras com acento e emojis
  ocupam mais espaço: use uma senha um pouco mais curta."_
- O `ENTRADA_INVALIDA` (`page.tsx:52`) continua "A senha precisa ter de 12 a 72 caracteres.": é o
  que sobra para quem pulou a tela.

Sem migration, sem auditoria nova, sem notificação nas duas partes.

## Fora do escopo

- **A redefinição de senha.** Ela vai direto ao Supabase, sem passar pela API, e o texto dela
  ("ao menos 10 caracteres, com letra e número") não bate com o convite (12, sem composição). Vale
  uma task própria para alinhar as duas telas e decidir se o Supabase ganha `minimum_password_length
  = 12` (`supabase/config.toml:209` está em 6, no local; o remoto não foi conferido).
- Outras datas digitadas na API (visita, pedido do titular) já têm regra própria (`VISITA_NO_PASSADO`,
  `RECEBIDO_EM_NO_FUTURO`).
- Um piso de `enviadoEm` pela data de abertura do processo: ver pergunta 2.

## Perguntas em aberto (para o Gabriel)

1. **Dia ou instante?** Proposta: dia de Fortaleza, como a tela. Recusar pelo instante exigiria uma
   folga arbitrária para o relógio do navegador.
2. **O envio pode ser anterior à abertura do processo?** Hoje pode. O processo nasce na sinalização
   "documentação anexada" (fase 1D), antes de qualquer envio, então uma data anterior é quase certo
   erro de digitação. Proposta: não travar agora. Quem registra depois, digitando a data real, não
   pode ser barrado por um processo aberto tarde no Hub.
3. **Código próprio para a senha longa?** Proposta: não; `ENTRADA_INVALIDA` com a tela conferindo
   antes basta. Se o GoTrue recusar a senha com código próprio, mapear esse código para a mesma
   mensagem em `SupabaseContasDeAcesso` fica para quando aparecer.

## Pronto quando

- `POST /processos-caixa/:id/envio` com `enviadoEm` de amanhã responde 422 `ENVIADO_EM_NO_FUTURO`, e
  o processo segue na etapa de antes (teste de usecase com o repositório Mock). Com o "agora" de hoje
  adiantado 5 minutos, passa.
- Com ano 1999, responde 422 `ENVIADO_EM_INVALIDO`.
- Teste da entidade nas bordas: 23h59 de hoje em Fortaleza passa; 00h00 de amanhã é recusado;
  `agora` às 23h e `enviadoEm` às 01h do dia seguinte (UTC do mesmo dia) é recusado.
- Teste HTTP em `financiamento/handlers/Financiamento.http.test.ts`: o 422 com o código.
- `mensagemDoErroDoProcesso` tem teste para os dois códigos (`envioAoBanco.test.ts`).
- `POST /equipe/convites/:token/aceitar` (`equipe/handlers/internal.ts:45`) com 72 caracteres e um "ç" responde
  `ENTRADA_INVALIDA` sem chamar o `ContasDeAcesso` (teste com o Mock contando chamadas).
- `senhaCabeNoLimite` tem teste unitário com ASCII, acento e emoji. A página do convite mostra o
  texto novo, num teste de componente ou E2E com `page.route`.
- Regressão provada: voltar a regra e ver o teste falhar, e desfazer.
- `/revisar-pr` antes de abrir.

## Tamanho e dependências

**Pequena.** Nenhuma migration. Não depende de outra task. Toca `financiamento` e `equipe` na API e
`envioAoBanco.ts` e a página do convite no site.
