# DW Aprova — Supabase para banco, arquivos e autenticação

**Data:** 2026-09-03
**Status:** aprovado
**Autor:** Gabriel Paiva
**Revoga:** parte do `2026-09-02-dw-aprova-arquitetura-design.md`

## Contexto

O spec de arquitetura escolheu Neon para o banco e Cloudflare R2 para os arquivos, com
Better Auth cuidando da sessão. Ao levantar o que falta de infraestrutura para as 33 telas
do Hub, a conversa reabriu a escolha do banco e chegou ao Supabase.

## Decisões

| Área | Antes | Agora | Motivo |
|---|---|---|---|
| Banco | Neon Postgres | Supabase Postgres, região São Paulo | Um fornecedor a menos; Drizzle só troca de `DATABASE_URL` |
| Arquivos | Cloudflare R2 | Supabase Storage, bucket privado | Mesmo painel e mesma conta do banco |
| Auth | Better Auth | Supabase Auth | Ver a seção abaixo |

O que não muda: Drizzle como ORM e as migrations como fonte única do schema.

## Por que a autenticação também mudou

A escolha inicial foi manter o Better Auth, porque o cliente do app entra por CPF e o
Supabase Auth gira em torno de e-mail. Dois fatos derrubaram isso:

O escopo aprovado para agora é **só os perfis internos** do Hub, que entram por e-mail
corporativo. O login por CPF só volta a pesar quando o agregado `cliente` existir, e nessa
hora ele entra como um segundo caminho, qualquer que seja a decisão de hoje.

E o Better Auth se mostrou trabalhoso de manter: o runtime instalado é o 1.7.2, enquanto o
gerador de schema só publica até 1.4.22. O schema gerado saiu sem a coluna `issuer`, que o
1.7.2 exige para achar a conta no login — a conta existia, a senha conferia, e o login
respondia "usuário não encontrado". Manter aquilo significava editar o schema de auth na mão
a cada atualização da biblioteca.

O usuário da autenticação mora em `auth.users`, do Supabase. A nossa tabela `usuario` guarda
o que é do negócio: papel, código do corretor e se o acesso segue valendo. Desativar alguém
ali tira o acesso na requisição seguinte, sem esperar token expirar.

## Ambiente local

O `docker-compose` sai e entra o Supabase CLI: `supabase start` sobe Postgres, Auth, Storage
e Studio, iguais aos de produção. Custa mais memória na máquina, e em troca o caminho de
login é exercitado em desenvolvimento, não só depois do deploy.

## Regras que vêm junto

- **Nada de criar ou alterar tabela pelo painel do Supabase.** O schema é o que está nas
  migrations do Drizzle; editar pelos dois lados faz o ambiente divergir em uma semana.
- **RLS não é onde a permissão mora.** Quem autoriza é o usecase, via `papeis` no `Handler`.
  A RLS entra só como `deny all` para a role anônima, protegendo contra credencial vazada.
  Espalhar regra de negócio em policy SQL cria duas fontes da verdade que ninguém testa
  juntas — o problema que já apareceu nas rules do jogo diário.
- **Bucket privado, sempre com URL assinada.** É o mecanismo por trás do acesso que expira
  e do download registrado das telas B09, C03 e C07.

## Risco assumido

O R2 foi escolhido no spec anterior por não cobrar egress, com a anotação de que "o hub
relê documento o dia inteiro" — que é exatamente o visualizador de documentos. O Supabase
Storage cobra transferência, então o custo cresce com o uso do Hub, não só com o volume
guardado.

A conta a acompanhar: cerca de 20 MB de documento por cliente, com 342 leads/mês, passa de
60 GB no primeiro ano. O plano Pro inclui 100 GB de armazenamento; o egress é medido à
parte. Se a leitura repetida pesar, dá para colocar um CDN na frente ou voltar ao R2 sem
tocar no domínio — o acesso a arquivo vai atrás de uma porta, não espalhado nos usecases.

## Efeito no código

A base de HTTP escrita hoje não depende de nenhuma dessas escolhas. `Handler`, `Router`,
`ExecutionContext` e o middleware de autenticação funcionam com qualquer emissor de JWT.

O que mudou de nome: as variáveis passaram de `SUPABASE_JWT_*` para `AUTH_JWT_*`, e
`verifyToken` aceita o claim `papel` tanto no topo do payload quanto em `app_metadata`.
