# Backlog a atualizar no ClickUp

> **Atualizado no ClickUp em 22/09/2026:** as 5 tasks abaixo foram criadas no Backlog
> (86e3cn6u4, 86e3cn6v7, 86e3cn6vn, 86e3cn6w3, 86e3cn6we), as decisões viraram comentários nas
> tasks de Notificações e de Rotinas, e Rotinas foi para `review` com o PR #42. "Avisar antes de o
> acesso expirar" ficou só aqui: não virou task.

> Arquivo local, fora do git. Junta o que saiu das tasks de Notificações (PR #40) e de Rotinas
> periódicas para virar task ou comentário no board (GPC Tech > DW Aprova) no fim.
> Regra: são observações para quem tem contexto decidir — não decisões tomadas.

## Tasks novas a criar

1. **Lembretes de visita (24 h, 2 h, confirmação, alteração, cancelamento).** A fila
   `visita_lembrete` está pronta e o `pg_cron` passa a existir com a task de Rotinas. Falta o canal:
   quem recebe é o cliente, e o push (Expo Push ou FCM) não foi escolhido (backlog de infra,
   seção 6). Depende dessa escolha.
2. **Tela `G05 · Regras operacionais` + rota de escrita auditada.** A tabela `regra_operacional`
   nasce na task de Rotinas só com os dois prazos lidos hoje (processo parado 10 d, cliente sem
   contato 7 d). A tela tem mais: lead sem contato (2 d), prazo de exigência (5 d), acesso após o
   fim (30 d), tamanho máximo (10 MB) e quatro chaves de distribuição. Hoje esses valores estão no
   código ou calculados na leitura.
3. **Varredura de documento `ENVIANDO` órfão.** A spec do documento deixou para quando houvesse
   `pg_cron` (item 10 do backlog de infra). É do domínio de documento.
4. **Configurar as rotinas em cada ambiente (ops).** `ROTINAS_TOKEN` no Render e
   `vault.create_secret` de `rotinas_url` e `rotinas_token` no Supabase de cada ambiente. Sem isso o
   job roda e não chama nada.

## Decisões para o time (sem task ainda)

- **`pg_cron` no Supabase remoto:** conferir que a migration consegue criar a extensão com o papel
  do deploy. Se não puder, alguém liga no painel antes — foge da regra "nada pelo Studio".
- **Avisar antes de o acesso ao documento expirar?** Não é um dos sete alertas da `G04`.
- **Lead sem contato (2 d) e prazo de exigência (5 d) viram alerta?** Estão na `G05`, não na `G04`.
- **Notificações (PR #40):** marcar como lida entra na A12 (volume); aviso sem responsável vai a
  todos os administradores; o e-mail não diz de quem é o assunto; envio que estoura 10 s pode
  duplicar no reenvio.
- **Rotinas:** "processo parado" vai para o correspondente, não para o corretor; qualquer ação da
  equipe conta como contato com o cliente; um aviso por parada (e não lembrete a cada N dias); a
  primeira execução pode gerar uma leva de avisos sobre dados antigos.

## Ambiente

- **Supabase local com catálogo inchado:** o slot de replicação do Realtime segura o vacuum do
  `pg_class` (em 22/09: 462 mil linhas mortas para 854 vivas, 112 MB; 500 MB de WAL retido; o slot
  foi recriado e travou de novo). O `TRUNCATE` de ~22 tabelas por teste é o que gera as linhas
  mortas. Opções para o time decidir: desligar Realtime (e Analytics) no `supabase/config.toml` se
  o projeto não usa; ou trocar `TRUNCATE` por `DELETE` nas tabelas pequenas do `reset()`. Paliativo
  local: `supabase stop && supabase start` + `VACUUM FULL pg_class` como `supabase_admin`.
- **`bun run lint` na raiz falha** por causa de um worktree antigo em `.claude/worktrees/` com um
  `biome.jsonc` próprio.

## Status no ClickUp

- [API · Notificações](https://app.clickup.com/t/86e3b2yj9): o usuário já moveu.
- [API · Rotinas periódicas](https://app.clickup.com/t/86e3b2ykg): atualizar a descrição (a
  "decisão pendente" foi respondida pela `G05`; visita e expiração saíram do escopo) e mover quando
  o PR entrar.
