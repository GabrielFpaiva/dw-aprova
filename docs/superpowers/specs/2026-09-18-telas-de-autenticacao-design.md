# Telas de autenticação — design

**Task:** Hub · Telas de acesso (5) — 01 Login, 02 Duas etapas, 03 Recuperar senha,
04 Convite, 05 Sem permissão · **Responsável:** Pablo Rocha · **Escrito em:** 2026-09-18 ·
**Branch:** `claude/stoic-tesla-u6tcug`

Pré-requisitos já prontos: Supabase Auth ligado, fluxo de convite (`AceitarConvite`) e,
desta sessão, o registro de auditoria de `NAO_AUTORIZADO`. O que falta está listado abaixo.

## O que já existe e o que falta

| Tela | Backend | Frontend |
|---|---|---|
| 01 Login | Nenhum — client-side contra o Supabase Auth | Não existe |
| 02 Duas etapas | Nenhum — challenge de MFA é client-side | Não existe |
| 03 Recuperar senha | Nenhum — reset é client-side | Não existe |
| 04 Convite | `AceitarConvite` pronto | Não existe |
| 05 Sem permissão | `acesso_negado` pronto (auditoria) | Não existe |

`packages/site/app/dwhub/` não existe. `HeroUI` e os ícones `Lucide` não estão instalados no
`packages/site`. `Nunito Sans` já está — `next/font/google` no `app/layout.tsx` raiz, variável
`--fonte`.

## A lacuna de backend que o card não menciona

Não há como o usuário logado saber o próprio papel. `ListarEquipe` — a única rota que devolve
papel — é `ADMIN_GERAL`. Sem isso, a tela 05 não tem como mostrar "o perfil que barrou", e o
Hub não tem como montar a barra lateral (nome, papel) depois do login.

**Decisão:** um usecase `MeuPerfil`, sem `papeis` declarado (== "basta estar autenticado"),
devolvendo o que já está em `ctx.usuario` mais o que só o banco sabe (`nome`, `ativo`). Rota
`GET /equipe/me`.

## Risco a verificar antes de instalar

HeroUI (`@heroui/react`) historicamente pede Tailwind 3 com o plugin deles no `tailwind.config`.
`packages/site` está em Tailwind 4 (`@tailwindcss/postcss`, sem arquivo de config). A primeira
task de frontend abaixo existe por causa disso — se a versão atual do HeroUI não suportar
Tailwind 4 de verdade, a spec muda antes de qualquer tela ser construída.

## Tasks

Ordem importa: 1–4 são pré-requisito de 5–14 (design, dependência e layout compartilhado antes
das telas), e 5–14 podem rodar em paralelo entre si depois disso. 15 fecha.

**Backend**

1. `MeuPerfil` — usecase + rota `GET /equipe/me`, teste antes da implementação (`Handler.test`-
   style, papel/nome/ativo do usuário autenticado). Sem isso, tasks 13 e 3 (layout com sidebar)
   ficam sem dado real.

**Frontend — pré-requisito**

2. Extrair do `design/dw-hub.pen` (bloco `y=1000`) as 5 telas: paleta exata, textos, medidas do
   layout navy/formulário. Sem isso as tasks 5–9 constroem sobre suposição, não sobre o design.
3. Instalar `@heroui/react` + `lucide-react` em `packages/site`; confirmar compatibilidade com
   Tailwind 4 (ou decidir o ajuste necessário) **antes** de escrever qualquer componente.
4. `AuthLayout` compartilhado — lateral navy com a marca, formulário à direita, responsivo —
   usado pelas 5 telas.

**Frontend — telas**

5. Cliente de auth: wrapper fino sobre o Supabase JS (sign-in, MFA challenge/verify, resend,
   reset password, enroll de MFA) — nenhuma chamada nossa à API.
6. Tela 01 — Login (e-mail, senha, link "esqueci minha senha", erros do Supabase em PT).
7. Tela 02 — Duas etapas (6 dígitos, reenvio com contagem regressiva, código inválido/expirado).
8. Tela 03 — Recuperar senha (pedir link, tela "link enviado", nova senha a partir do link,
   expiração em 30 min).
9. Tela 04a — Criar senha do convite (consome `AceitarConvite`; trata convite expirado, já
   utilizado, token inválido, e-mail já cadastrado).
10. Tela 04b — Ativar 2FA com QR (enroll de MFA do Supabase, client-side, depois do primeiro
    login — gera QR, confirma código).
11. Tela 05 — Sem permissão (consome `MeuPerfil` da task 1: papel atual x papel exigido, aviso
    de que a tentativa fica em auditoria).

**Frontend — integração**

12. Guards de rota em `/dwhub`: sem sessão → 01; sessão sem MFA confirmado → 02; papel sem
    permissão na rota → 05.
13. Sidebar pós-login (nome, papel, ações por papel) alimentada por `MeuPerfil`.
14. Testes (Playwright, já pré-instalado no ambiente) dos 5 fluxos e das bordas: código OTP
    errado, convite expirado/já usado, papel sem permissão, link de recuperação vencido.

**Fecho**

15. `biome check`, `tsc` e a suíte de testes (API + Playwright) verdes; screenshot de cada tela
    nos dois temas antes de considerar pronto.
