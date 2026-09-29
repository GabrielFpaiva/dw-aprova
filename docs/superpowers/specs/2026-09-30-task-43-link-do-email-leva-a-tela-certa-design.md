# 43 · Hub · Link do e-mail leva à tela certa — design

> Origem: "P2 que ficaram de fora em 29/09" (`docs/BACKLOG.md:158-159`), da PR #132 (textos P0 e
> links das notificações). Task 43 no ClickUp.
>
> **Proposta, não implementada.** Dono sugerido: sem dono no ClickUp.

Dois buracos no mesmo caminho, "abri o e-mail, cliquei, caí no lugar errado". Um é do site (o login
esquece de onde a pessoa veio). O outro é da API (a notificação não sabe para onde apontar).

## Como é hoje

### A. O login não guarda o destino

- O e-mail de cada notificação leva um link absoluto para a tela da entidade
  (`api/src/shared/notificacao/email.ts:13-15,30-46,76-85`), por exemplo
  `/dwhub/negociacoes/<id>`.
- Sem sessão, o layout protegido manda para o login sem guardar a rota:
  `router.replace('/dwhub/login')` (`site/app/dwhub/(protegido)/layout.tsx:131-133`). A mesma coisa
  sem AAL (`:141-144`) e sem fator cadastrado (`:146-150`). Com o 2FA pendente, manda para
  `/dwhub/duas-etapas` (`:153-156`).
- Depois de entrar, o login vai sempre ao início:
  `router.push(resultado.precisaMfa ? '/dwhub/duas-etapas' : '/dwhub')`
  (`site/app/dwhub/login/page.tsx:72`). O 2FA também: `router.push('/dwhub')`
  (`site/app/dwhub/duas-etapas/page.tsx:148`).
- O 401 da API derruba a sessão para `/dwhub/login?sessao=encerrada` (`lib/auth/sair.ts:33`,
  `lib/hub/api.ts:97`), também sem destino.
- Resultado: quem abre o link do e-mail sem sessão (o caso comum: celular, outro computador, sessão
  vencida) entra e cai em `/dwhub`, e precisa achar o cliente de novo.

### B. A conformidade avisa o corretor sem a negociação

- A regra `retornoDaCaixa` (`shared/notificacao/regras.ts:201-233`) avisa o corretor do resultado da
  conformidade ("Em conformidade") e da inconformidade passada a ele ("Não está em conformidade").
  Ela **não** devolve `alvo`.
- Sem `alvo`, a notificação fica com a entidade do evento (`derivar.ts:66-67`), `processo_caixa`.
- `caminhoNoHub` leva `processo_caixa` à C02 só para o correspondente. Para o corretor e o Dono,
  leva a `/dwhub` (`email.ts:37-38`), porque a C02 não abre para eles (`ExigePapel`).
- A regra irmã `simulacaoPronta` já resolve do jeito certo: lê `negociacao.id` e devolve
  `alvo: { entidade: 'negociacao', entidadeId }`, "O aviso abre a negociação (a B08…); o processo (a
  C02) é do correspondente" (`regras.ts:397-420`).
- Com o corretor inativo, o aviso vai aos Donos (`responsavelOuDonos`), que também caem em `/dwhub`.

## O que muda

### A. O destino atravessa o login e o 2FA

**Regra.** Quem é mandado ao login por falta de sessão volta, depois de entrar, para a rota que
tentou abrir, se ela for uma rota do Hub. Qualquer outra coisa vai a `/dwhub`, como hoje.

**Função pura** `destinoDepoisDoLogin(bruto: string | null): string`, em `lib/auth/destino.ts`, com
teste antes:
- aceita só caminho relativo que comece por `/dwhub/` (ou seja `/dwhub`), com a query;
- recusa:
  - `//`, `/\`, esquema (`https:`, `javascript:`), `%2f%2f` decodificado e caminho fora do Hub.
    É o redirecionamento aberto: um link de phishing com `?destino=//outro.site` não pode sair do
    domínio depois do login;
  - as rotas de entrada (`/dwhub/login`, `/dwhub/duas-etapas`, `/dwhub/convite/…`,
    `/dwhub/recuperar-senha`), para não voltar em círculo;
- o que recusa vira `/dwhub`.

**Onde passa:**
1. `layout.tsx` (protegido): nos três `router.replace('/dwhub/login')`, acrescenta
   `?destino=${encodeURIComponent(pathname + search)}`. No `/dwhub/duas-etapas`, também.
2. `login/page.tsx`: lê `destino` da query depois da montagem, como já lê `sessao`
   (`page.tsx:47-50`). No sucesso, vai a `destinoDepoisDoLogin(destino)`, ou a
   `/dwhub/duas-etapas?destino=…` quando precisa do 2FA.
3. `duas-etapas/page.tsx:148`: `router.push(destinoDepoisDoLogin(destino))`.
4. `sairPorSessaoPerdida` (`lib/hub/api.ts:97`): o 401 no meio do uso também leva o destino
   (`/dwhub/login?sessao=encerrada&destino=…`). Ver a pergunta 2.

O "Sair" do menu (`MenuDePerfil.tsx:124`) **não** leva destino: quem sai de propósito entra de novo
no início, e outra pessoa pode entrar no mesmo computador.

**Papel errado.** Se o destino é de outro papel (o link da C02 aberto por um corretor), o
`ExigePapel` da página manda para `/dwhub/sem-permissao`, como hoje com sessão. Nada a mudar.

### B. A conformidade aponta para a negociação

`retornoDaCaixa` passa a ler `negociacao.id` no mesmo `select` (`regras.ts:210-214`) e a devolver
`alvo: { entidade: 'negociacao', entidadeId: linha.negociacaoId }` nos dois avisos (conformidade e
inconformidade passada ao corretor). O comentário ganha a frase da `simulacaoPronta`: o aviso abre a
B08, onde estão o painel do financiamento e a correção; a C02 é do correspondente.

- O corretor cai em `/dwhub/negociacoes/<id>` (a B08). O Dono, quando o corretor está inativo, cai
  na A06 da mesma negociação (`email.ts:33-34` já faz isso para os dois papéis).
- O que já foi enviado não muda: a linha antiga da notificação segue com `processo_caixa`.
- **Sem migration:** `notificacao.entidade` é texto livre (`shared/db/drizzle/schema/notificacao.ts:77-78`).

**Outras regras conferidas** (o corretor ou o Dono avisado de algo cuja entidade só o correspondente
abre):
- `correcaoFeita` (`regras.ts:244-274`) vai ao correspondente, e à C02 dele. Com ele inativo, vai
  aos Donos, que caem em `/dwhub`.
- `processoParado` (`regras.ts:428-446`) tem o mesmo desvio.
- Ver a pergunta 3.

## Fora do escopo

- Uma central de notificações (G02), que não existe.
- O resumo diário (`emailDoResumo`), que leva sempre a `/dwhub` de propósito: são vários avisos.
- Guardar o destino em `sessionStorage` em vez da URL.

## Perguntas em aberto (para o Gabriel)

1. **Destino na URL?** Proposta: sim, `?destino=`. Sobrevive ao recarregar e ao 2FA, e a função pura
   impede o redirecionamento para fora. O `sessionStorage` se perde quando o link abre noutra aba.
2. **O 401 no meio do uso também volta à tela?** O mesmo 401 é o da conta desativada
   (`sair.ts:30-32`). Proposta: sim. A conta desativada não entra de novo, e a ativa volta aonde
   estava. O risco é o computador de balcão: quem entra depois cai na tela da pessoa anterior. Mas a
   tela lê com a sessão de quem entrou, e o `ExigePapel` e o alcance da API valem.
3. **O Dono de reserva, com processo de correspondente inativo?** Hoje ele cai em `/dwhub`. Levá-lo à
   A06 exige a regra saber a negociação e mandar um `alvo` só para os Donos, o que a derivação ainda
   não separa por papel. Proposta: fica fora. O caso é raro, e a A01 dele já lista o que está
   parado.

## Pronto quando

- **`destinoDepoisDoLogin`**, teste unitário:
  - `/dwhub/negociacoes/abc` passa;
  - `/dwhub/clientes/1/documentos?aba=x` passa com a query;
  - viram `/dwhub`: `null`, `''`, `//evil.com`, `/\evil.com`, `https://evil.com`,
    `javascript:alert(1)`, `/%2F%2Fevil.com`, `/outra`, `/dwhub/login`, `/dwhub/duas-etapas`,
    `/dwhub/convite/tok`.
- **E2E** (`e2e/`, com `page.route` para `/equipe/me` e a leitura da B08), sem sessão:
  - abrir `/dwhub/negociacoes/<id>` leva a `/dwhub/login?destino=%2Fdwhub%2Fnegociacoes%2F<id>`;
  - entrar leva à B08;
  - com `NEXT_PUBLIC_EXIGIR_2FA=true` (`test:e2e:2fa`), o destino atravessa o `/dwhub/duas-etapas`;
  - `/dwhub/login?destino=//evil.com` leva a `/dwhub`.
- **E2E do 401:** uma leitura que responde 401 leva ao login com `sessao=encerrada` e o destino, e
  entrar volta à mesma tela.
- **Notificação** (teste de integração de `derivar` ou da regra, no Postgres local):
  - `registrar_retorno` de conformidade gera a notificação do corretor com `entidade = 'negociacao'`
    e o id dela, e `caminhoNoHub` devolve `/dwhub/negociacoes/<id>`;
  - a inconformidade com `abrePendencia` também;
  - com o corretor inativo, o Dono recebe o mesmo alvo.
- Regressão provada: tirar o `alvo` e ver o teste falhar.
- `/revisar-pr` antes de abrir. A seção de links do skill ganha o caso, se ainda não tiver.

## Tamanho e dependências

**Média**, na soma: A é site (layout, login, 2FA, `api.ts`, uma função pura e E2E); B é uma regra da
API com teste. Nenhuma migration. Podem ir em duas PRs, e a B é pequena o bastante para entrar antes.
Não depende de outra task.
