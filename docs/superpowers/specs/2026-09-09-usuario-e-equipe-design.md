# Usuário e equipe — design

**Task:** [API · Usuario e equipe](https://app.clickup.com/t/86e34a8rj) · **Spec de origem:** `docs/specs/api-usuario-e-equipe.md`
**Escrito em:** 2026-09-09 · **Branch:** `feat/usuario-e-equipe`, saindo de `feat/cliente-e-lead`

A spec da task decide o domínio: quais usecases existem, quem pode chamar cada um, o que o
código do corretor promete e como o correspondente é escolhido. Este documento decide as
três coisas que ela não decide, porque nenhuma delas é sobre o negócio — são sobre o que já
existe no repositório e o que ainda não existe.

## As três lacunas

### 1. Quem cria a conta no Supabase Auth

`usuario.id` referencia `auth.users(id)` desde a migration 0003. Convidar alguém, então,
não é só inserir uma linha: alguém precisa criar a conta do outro lado.

A spec pede token de convite próprio — hasheado, com validade, de uso único, e com
`CONVITE_EXPIRADO` e `CONVITE_JA_UTILIZADO` como erros distintos. Delegar o convite ao
`inviteUserByEmail` do Supabase entregaria o e-mail de graça, mas custa as três coisas:

- **A distinção entre expirado e já usado não sobrevive.** O Supabase responde link
  inválido, e só. A tela precisa dizer "peça outro convite" num caso e "você já criou sua
  senha, faça login" no outro — a spec é explícita quanto a isso.
- **Nome e papel são dados nossos.** O Auth não tem onde guardá-los, então uma tabela nossa
  apareceria de qualquer forma. A diferença seria ela não guardar o token, que é justamente
  a parte que decide o comportamento acima.
- **Conta criada no convite fica órfã se ninguém aceitar**, e o `unique` de e-mail em
  `usuario` passa a impedir reconvidar o mesmo endereço.

**Decisão:** tabela `convite` nossa, e a conta no Auth nasce no aceite, por um port.

`ContasDeAcesso` vive em `shared/auth` e entra no `SHARED_REGISTRY`, no mesmo molde do
`DocumentoStorage`: classe abstrata, `MockContasDeAcesso` para os testes e
`SupabaseContasDeAcesso` batendo em `POST /auth/v1/admin/users` com a service role. Fica em
`shared` e não em `equipe` porque é infraestrutura de identidade, não regra de equipe — o
mesmo motivo que põe `buscarPerfilNoBanco` lá.

**O 2FA não é da API.** O enroll de MFA do Supabase é feito pelo cliente, com a sessão da
própria pessoa; a API nunca vê o segredo TOTP nem poderia guardá-lo. A tela 4 do mapa de
wireframes cria a senha pelo nosso `AceitarConvite` e faz o enroll depois, já autenticada.
A spec descreve a tela, não a divisão de trabalho — esta é a divisão.

### 2. Carga e redistribuição sem agregado de financiamento

A carga do correspondente é contagem de processos abertos, e `RedistribuirProcessos` move
processos. `Negociacao` e o processo da Caixa são da próxima sprint: não existe tabela.

**Decisão:** o módulo `equipe` declara o port `ProcessosDoCorrespondente` — contar abertos
por correspondente, listar, transferir em lote. `MockProcessosDoCorrespondente` sustenta os
nove testes que a spec exige, inclusive o do lote atômico. A implementação Drizzle responde
zero e vazio enquanto não houver tabela, e é trocada depois sem que nenhum usecase mude.

A alternativa era criar agora uma tabela `processo_financiamento` mínima. Ela provaria mais,
e por isso mesmo é pior: define o schema de um agregado que é de outra task, e quem pegar
aquela task herda um modelo que não desenhou.

O que isso custa, dito com clareza: contra a implementação real, hoje, `ListarEquipe` mostra
carga zero para todo mundo e `RedistribuirProcessos` não move nada. A atomicidade do lote
está provada contra o mock, não contra o Postgres. Quando a tabela existir, o teste de
integração daquele lote precisa ser refeito contra ela — está anotado no critério de pronto.

### 3. Onde a auditoria da redistribuição mora

A spec exige que cada processo movido deixe origem, destino, autor e data. `EventoAuditoria`
não existe, e a auditoria consultável é de outra sprint.

**Decisão:** tabela `redistribuicao`, append-only, criada nesta migration. É o mesmo caminho
que `lead` já tomou com `motivo_liberacao`/`liberado_por`/`liberado_em`: rastro concreto
agora, migrado para o agregado de auditoria quando ele existir.

O registro é gravado **dentro da transação do lote**. Auditoria escrita fora da transação
sobrevive ao rollback e passa a afirmar um movimento que não aconteceu — que é pior do que
não ter auditoria, porque parece confiável.

## Banco — migration 0008

`usuario` ganha uma coluna:

| Coluna | Tipo | Nota |
|---|---|---|
| `disponivel` | `boolean not null default true` | só significa algo para `CORRESPONDENTE` |

`codigo_corretor` e `ativo` **já existem** desde a 0000; a spec os lista como novos porque
foi escrita contra o domínio, não contra o schema. Não se refazem.

`disponivel` nasce `true`: correspondente convidado entra no rodízio sem precisar de um
segundo passo, e quem não é correspondente carrega a coluna sem efeito — a escolha filtra
por papel antes de olhar a disponibilidade. Não há `CHECK` amarrando a coluna ao papel
porque o papel muda (`EditarPermissoes`) e o valor antigo não atrapalha.

Pelo mesmo motivo não há `CHECK` amarrando `codigo_corretor` a `papel = 'CORRETOR'`: o
código é **permanente**, e um corretor promovido a administrador continua com o dele. A
spec é explícita — nem desativar libera o código.

Tabela `convite`:

| Coluna | Nota |
|---|---|
| `id` | uuid |
| `email` | o endereço convidado |
| `nome`, `papel` | o que vira `usuario` no aceite |
| `token_hash` | SHA-256 do token. O token em claro só existe na resposta do convite |
| `expira_em` | prazo |
| `aceito_em` | nulo enquanto pendente; é o que distingue os dois erros |
| `criado_por` | FK para `usuario` |

Índice único parcial em `email` onde `aceito_em is null`: um convite pendente por endereço.
Convidar de novo alguém que já aceitou é outro assunto — o `unique` de e-mail em `usuario`
é quem barra.

Tabela `redistribuicao`: `processo_id`, `origem_id`, `destino_id`, `movido_por`, `movido_em`.
Sem `updated_at` de propósito — append-only não tem atualização.

Ambas com `enableRLS()` e sem policy, como todas as outras: fecha a tabela para a Data API
do Supabase, que expõe o schema `public` para a chave `anon` que vai no front.

## Estrutura

`packages/api/src/equipe/`, espelhando `src/lead/`:

```
entities/     Usuario, Convite
objects/      CodigoCorretor
errors/       DomainErrors e ApplicationErrors
repositories/ UsuarioRepository, ConviteRepository, ProcessosDoCorrespondente (+ Mock/Drizzle)
usecases/     os oito da spec
handlers/     internal.ts
registry.ts
```

`ContasDeAcesso`, `MockContasDeAcesso` e `SupabaseContasDeAcesso` vão para
`src/shared/auth/`, pelo motivo da seção 1.

## O código do corretor

Seis caracteres do alfabeto Crockford — que já tira `I`, `L`, `O` e `U` — sem o `0` e o `1`
também: a spec pede sem ambiguidade visual, e o par `0/O` só deixa de confundir se os dois
saírem. Sobra `23456789ABCDEFGHJKMNPQRSTVWXYZ`, 30 símbolos, e 30⁶ ≈ 729 milhões de
combinações — folgado para uma imobiliária e curto o bastante para caber num link ditado
por telefone.

Gerado uma vez, na criação do usuário com papel `CORRETOR`, dentro da entidade. Colisão é
tratada pela unicidade do banco, com nova tentativa — não por consulta prévia, que é uma
corrida disfarçada.

## Duas regras que só quebram sob concorrência

**O último `ADMIN_GERAL`.** A checagem é uma contagem, e contagem lida fora de lock mente:
dois administradores se desativando ao mesmo tempo passam os dois pela verificação, e o
sistema fica sem quem administre — exatamente o que a regra existe para impedir. A contagem
vai dentro da transação, com `FOR UPDATE` nas linhas de `ADMIN_GERAL` ativos.

O mesmo vale para `EditarPermissoes`: rebaixar o último administrador geral tem o mesmo
efeito que desativá-lo, e cai na mesma regra.

**A redistribuição em lote.** Uma transação só, incluindo a auditoria. Lote parcial deixa a
carga inconsistente e sem como reconstruir quem estava com o quê.

## Escolha do correspondente

`EscolherCorrespondente` não tem rota e não é público: `papeis` fica indefinido, o que no
`Handler` significa "basta estar autenticado". Quem o chama é o usecase de negociação, com o
`ctx` que ele recebeu — o corretor que iniciou a negociação. É por isso que a permissão vive
no `Handler` e não na rota, como a spec observa.

Menos processos abertos vence; empate sai por sorteio entre os empatados. `SEM_CORRESPONDENTE_DISPONIVEL`
é resposta, não exceção: a negociação segue sem atribuição e entra na fila do administrador.
Atribuir a alguém inativo para "não travar" é o erro que a spec proíbe por escrito.

## Testes

Os nove da spec, mais os de permissão por papel. O sorteio do desempate é provado em duas
afirmações: todo resultado pertence ao conjunto dos empatados, e cinquenta execuções
produzem mais de um vencedor — um sorteio que sempre devolve o mesmo passaria na primeira e
falha na segunda.

## Fora desta task

Processo de financiamento de verdade, auditoria consultável, envio do e-mail de convite
(o convite devolve o token; quem o entrega é assunto de notificação) e as telas A11 e C06.
