# DW Hub — o que falta de infraestrutura para as 33 telas

**Status:** levantamento feito em 2026-09-03, a partir do código em `packages/api`
**Decisão tomada:** Supabase para banco, arquivos e autenticação. O ambiente local passa a ser
o Supabase CLI, no lugar do `docker-compose`. Ver `superpowers/specs/2026-09-03-supabase-banco-e-storage-design.md`.
**Telas cobertas:** 5 de acesso, 12 do admin, 10 do corretor, 6 do correspondente

## Onde o backend está hoje

| Item | Situação |
|---|---|
| Banco | Postgres 16 em container, porta 5437, uma migration aplicada |
| ORM | Drizzle sobre `pg`, schema com uma tabela (`jornada`) |
| Domínio | Um agregado (`Jornada`), dois usecases (`IniciarJornada`, `ObterJornada`) |
| HTTP | Hono, com `createRouter` expondo usecase como endpoint |
| Autorização | `papeis` / `publico` no `Handler`, valendo para HTTP e para job |
| Autenticação | Middleware é passagem; falta o verificador de sessão do Supabase |
| Storage | Não existe |
| E-mail | Não existe |
| Auditoria | Não existe |

O que está pronto atende o app do cliente até a criação da conta. Nenhuma das 33 telas do
Hub tem persistência hoje.

## 1. Plataforma

| Item | Por que | Onde |
|---|---|---|
| Projeto Supabase, região São Paulo | Dados pessoais de terceiros com CPF e documento | — |
| `DATABASE_URL` por ambiente | Local segue no container, produção no Supabase | `.env` |
| TOTP no segundo fator | Telas 01, 02 e 04 exigem segundo fator | Supabase Auth |
| Convite por e-mail | Tela 04 · criar senha e ativar 2FA | Supabase Auth |
| Bucket privado de documentos | Nenhum arquivo pode ter URL pública | Supabase Storage |
| URL assinada com prazo | Base do visualizador e do acesso que expira | Supabase Storage |
| RLS negando tudo para `anon` | Rede de proteção, não autorização | Postgres |
| Backup diário verificado | Restaurar precisa ser testado, não presumido | Supabase Pro |
| Provedor de e-mail transacional | Sete alertas previstos no mapa de wireframes | Resend ou similar |

**Regra:** a autorização mora nos usecases, em um lugar só. RLS entra apenas como barreira
contra credencial vazada. Duplicar permissão em policy SQL repete o problema das rules do
jogo diário — duas fontes da verdade que ninguém testa juntas.

**Regra:** o schema é definido pelas migrations do Drizzle. Nada de criar ou alterar tabela
pelo painel do Supabase.

## 2. Base da API

Antes de qualquer tela, a API precisa deixar de ser um `if/else`:

1. ~~**Roteador**~~ — feito: Hono, com `createRouter` expondo usecase como endpoint
2. ~~**Middleware de autenticação**~~ — feito: valida o JWT e põe o usuário no contexto
3. ~~**Autorização por papel**~~ — feita: `papeis` / `publico` declarados no próprio `Handler`
4. ~~**Validação de entrada com Zod**~~ — já vinha do `Handler`
5. ~~**UnitOfWork**~~ — já existia via `Transaction` e `withTransaction`

Falta ligar o Supabase Auth: verificador de sessão no middleware, a tabela `usuario` com
papel e situação, TOTP e convite. O login do cliente por CPF fica para quando o agregado
`cliente` existir — o Hub só tem perfis internos, que entram por e-mail.

## 3. Agregados que faltam

| Agregado | Telas que dependem | Observação |
|---|---|---|
| `Usuario` | Acesso, A11 | Espelha o Auth com papel, código do corretor e situação |
| `Lead` | A02, B02, B03 | Estados e o motivo obrigatório da liberação manual |
| `Cliente` | A03, A04, B04 | Carteira por corretor; correspondente só enxerga o que lhe cabe |
| `Empreendimento` / `Unidade` | A09, A10, B10 | Situação individual por unidade e histórico do estoque |
| `Interesse` | B05, B07 | Não bloqueia unidade; encerra como `Não selecionado` |
| `Visita` | B06 | Link do Google Agenda é URL montada, não precisa de API |
| `Negociacao` | A05, A06, B07, B08 | Bloqueio da unidade e etapas comerciais |
| `Solicitacao` | A01, A06, B08 | Troca, cancelamento e liberação, com decisão do admin |
| `ProcessoCaixa` | A07, A08, C01 a C05 | Protocolo, etapas bancárias e datas |
| `Simulacao` | C04 | Oito campos; o app mostra só cinco |
| `RetornoCaixa` | C05 | Exigência, aprovação, recusa, contrato |
| `Documento` | B09, C03, C07 | Tipo, origem, situação e tentativa |
| `AcessoDocumento` | B09, C03 | Prazo de acesso por papel e por negociação |
| `DownloadDocumento` | C07 | Quem baixou, quando, para quê |
| `EventoAuditoria` | A12 | Append-only, sem update nem delete |
| `Notificacao` | Todas | Fila do Hub e disparo de e-mail |

## 4. Regras que precisam de garantia no banco

- **Uma negociação ativa por unidade.** Índice único parcial. É o que produz o estado de
  conflito quando dois corretores clicam quase juntos.
- **Troca de unidade é atômica.** Libera a anterior e bloqueia a nova na mesma transação.
- **Auditoria não aceita `UPDATE` nem `DELETE`.** Revogar o privilégio na role da API.
- **Distribuição do correspondente.** Menor carga, empate aleatório, só depois que a
  negociação começa.

## 5. Trabalho periódico

Alguém precisa rodar isso sem ninguém pedir:

| Rotina | Frequência |
|---|---|
| Aviso de visita 24 h antes e 2 h antes | contínua |
| ~~Processo parado há X dias~~ · feito | diária |
| ~~Cliente sem contato há X dias~~ · feito | diária |
| Expiração de acesso a documento | diária |
| ~~Resumo por e-mail conforme as preferências~~ · feito | diária |
| ~~Recolher `ENVIANDO` abandonado~~ · feito em 23/09 | diária |

`pg_cron` no Supabase resolve o agendamento; o envio fica na API.

A varredura de `ENVIANDO` órfão saiu maior do que "faxina": a linha abandonada segurava a vaga do
índice único de tipo, travando o reanexo daquele documento. Ela agora vira `ABANDONADO` na rotina
diária, e **o arquivo no Storage não é apagado** — depende do prazo de guarda abaixo.

## 6. Push no app do cliente

As notificações de visita (confirmação, 24 h antes, 2 h antes) e de decisão administrativa
vão para o app, não para o Hub. Falta escolher o serviço — Expo Push ou FCM — e guardar o
token do dispositivo por cliente.

## 7. Ordem sugerida

1. Projeto Supabase, `DATABASE_URL` por ambiente, bucket privado
2. ~~Roteador, papéis, Zod, UnitOfWork~~ · falta o Supabase Auth
3. `Usuario` e as cinco telas de acesso
4. `Empreendimento` e `Unidade` (todo o resto referencia estoque)
5. `Cliente`, `Lead`, `Interesse`, `Visita`
6. `Negociacao` e `Solicitacao`, com o índice único da unidade
7. `Documento`, `AcessoDocumento`, `DownloadDocumento`
8. `ProcessoCaixa`, `Simulacao`, `RetornoCaixa`
9. `EventoAuditoria` e `Notificacao`
10. Rotinas periódicas e push

Auditoria aparece no fim da lista por dependência, não por prioridade: ela registra os
outros agregados, então precisa deles definidos. Se a implementação for demorar, vale
gravar os eventos desde o item 3 e só desenhar a consulta depois.

## Fora deste levantamento

Duas frentes de LGPD ficaram decididas mas não desenhadas nem dimensionadas:

- **Prazo de guarda e eliminação** dos documentos após venda, cancelamento ou lead perdido —
  **agora também cobre o arquivo do upload abandonado**, que a varredura de 23/09 deixa no
  Storage de propósito, sem dono e sem prazo, esperando esta decisão
- **Pedidos do titular** — a entrega 1 (fila, prazo, histórico, correção, "com quem
  compartilhamos", resposta por e-mail) está na branch `feat/pedidos-do-titular`. Faltam a
  entrega 2 (cópia dos dados: PDF + `.zip` com marca d'água, link curto) e a 3 (eliminação
  documento por documento, anonimização, aviso para apagar cópias fora do Hub). Spec
  `2026-09-23-pedidos-do-titular-design.md`

Ambas mexem em `Documento` e em `Cliente`, então decidir antes do item 7 evita retrabalho.
