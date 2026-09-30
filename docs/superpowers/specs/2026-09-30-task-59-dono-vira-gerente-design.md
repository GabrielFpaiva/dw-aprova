# Task 59 · API + Hub · Dono vira Gerente

Da supertask da reunião de 29/09 (noite), frente C, decisão 1
(`2026-09-29-supertask-reuniao-gerente-design.md`). Migration de dados `0047`, API e Hub. Só o nome
muda: o Gerente faz exatamente o que o Dono faz hoje (os poderes de operação vêm nas tasks 60 em diante).

## Como é hoje

- O papel é `DONO` no enum `Papel` (`shared/auth/Papel.ts`), em `usuario.papel` e `convite.papel`
  (`varchar(24)`, sem `CHECK`) e no `app_metadata.papel` do Supabase Auth, que o trigger da `0037`
  mantém igual ao `usuario`.
- Os apelidos `PAPEL_DO_DONO` (`conducao/papeis.ts`), `QUEM_CONFIGURA` (`regra/papeis.ts`) e
  `QUEM_ATENDE_O_TITULAR` (`titular/papeis.ts`) apontam para `Papel.DONO`. SQL com `'DONO'` literal em
  `DrizzleLeiturasDoHub.ts` (aba de administradores da A11) e no filtro de perfil da A12
  (`TrilhaDeAuditoria.ts`).
- As leituras da raiz e da A02 do Dono são `GET /hub/dono/visao-geral` e `GET /hub/dono/leads`
  (`VisaoGeralDono`, `LeadsDoDono`, `DrizzleLeiturasDoDono`).
- No site: `components/hub/dono/`, `lib/hub/dono.ts`, `lib/hub/leadsDoDono.ts`, `AREAS_DO_DONO`,
  `NAVBAR_DO_DONO`, `ITENS_DO_DONO`, o rótulo `DONO: 'Dono'` em `lib/papeis.ts` (e na cópia de
  `sem-permissao/mapaPapeis.ts`) e "Dono" em tela, e-mail e notificação. As rotas `/dwhub/*` não têm
  segmento `/dono` (a decisão 1 cita `/dwhub/dono`, que não existe).
- A trilha (`evento_auditoria.autor_papel`) e o `acesso_negado.papel` guardam o papel da época.

## O que muda

1. **O papel.** `Papel.GERENTE = 'GERENTE'` no lugar de `DONO`, em `PAPEIS_INTERNOS` e nos apelidos,
   que viram `PAPEL_DO_GERENTE` etc. O SQL literal passa a `'GERENTE'`. O código de erro
   `ULTIMO_DONO` vira `ULTIMO_GERENTE`; o motivo de acesso `DONO` da B09 vira `GERENTE`.
2. **As leituras.** `GET /hub/gerente/visao-geral` e `GET /hub/gerente/leads` (`VisaoGeralGerente`,
   `LeadsDoGerente`, `DrizzleLeiturasDoGerente`).
3. **O site.** `git mv` de `components/hub/dono` → `components/hub/gerente`, `lib/hub/dono.ts` →
   `gerente.ts`, `leadsDoDono.ts` → `leadsDoGerente.ts`, `e2e/leads-do-dono.spec.ts` →
   `leads-do-gerente.spec.ts`; identificadores `*_DO_DONO`/`*DoDono` → `*_DO_GERENTE`/`*DoGerente`;
   stories `Hub/Dono/…` → `Hub/Gerente/…`; o grupo `dono` do `fidelity.config.json` → `gerente`.
4. **O texto.** Todo "Dono" que é o papel vira "Gerente" (telas, e-mail, notificação, mensagens de
   erro). "dono" minúsculo que quer dizer quem responde por algo ("dono da carteira", "sem dono", "dono
   da tabela") fica. O `glossario.test.ts` passa a proibir `\bDonos?\b` no texto visível.
5. **O papel antigo na trilha.** A `0047` não toca `evento_auditoria` nem `acesso_negado`. O `DONO`
   gravado neles **sai como "Gerente"** (não "Dono (antes)"): é a mesma pessoa no mesmo cargo, e o
   glossário proíbe "Dono". `papelLegivel` traduz o nome antigo sem pô-lo em `PAPEL_LEGIVEL`, que é a
   lista de opções do convite. O filtro "Gerente" da A12 inclui `DONO` (além de `ADMIN_GERAL` e
   `ADMIN_IMOVEIS`, da 0036).

## Transição de tokens e rotas

A Vercel e o Render sobem em momentos diferentes, e a migration vai à mão
(`docs/migrations-pendentes.md`). O que cobre cada combinação:

- **Token com `DONO`.** A sessão aberta antes da 0047 diz `DONO` no `app_metadata` até renovar.
  `papelVigente` (`Papel.ts`) lê `DONO` e `ADMIN_GERAL` como `GERENTE`; o `verifyToken` usa ele, e não
  mais `isPapel`. Sem isso, o Gerente ficaria trancado fora do Hub depois do deploy.
- **Linha de `usuario` com `DONO`.** `buscarPerfilNoBanco` usa o mesmo `papelVigente`: a API nova
  entra com o banco de antes da 0047. As consultas que filtram `papel = 'GERENTE'` (aviso aos
  Gerentes, contagem da A11) não acham o `DONO` até a migration — por isso ela vai junto do deploy.
- **API de antes com o banco novo.** Ela não conhece `GERENTE`: da 0047 até o Render subir, o
  Gerente fica fora do Hub (corretor e correspondente seguem). Aceito: o lote aplica as migrations e
  mescla a integração na mesma sentada, e o `drizzle-kit migrate` não deixa a 0047 para depois das
  seguintes.
- **Site novo com a API de antes.** `GET /equipe/me` ainda diz `DONO`: `comPapelVigente`
  (`lib/hub/perfil.ts`) o lê como `GERENTE` no layout e no menu do avatar; `ULTIMO_DONO` tem a mesma
  mensagem de `ULTIMO_GERENTE`.
- **Site de antes com a API nova.** `GET /hub/dono/visao-geral` e `GET /hub/dono/leads` seguem como
  apelido das rotas novas, e o filtro da A12 aceita `papel=DONO`, por **um deploy**. O site de antes
  não conhece `GERENTE` em `/equipe/me`, então a janela ainda incomoda o Gerente; os apelidos evitam
  o 404 em quem já estava com a tela aberta.
- **Saem na PR seguinte:** os apelidos `/hub/dono/*`, o `DONO` do filtro da A12, `comPapelVigente` e
  o `ULTIMO_DONO` do site. `papelVigente` fica enquanto houver token que possa dizer `DONO` (a sessão
  do Supabase renova em 1 h; pode sair junto). O `DONO` de `papelLegivel` e do filtro "Gerente" da A12
  fica: é história gravada.

## Migration 0047 (`0047_dono_vira_gerente.sql`)

```sql
UPDATE usuario SET papel = 'GERENTE' WHERE papel = 'DONO';
--> statement-breakpoint
UPDATE convite SET papel = 'GERENTE' WHERE papel = 'DONO';
--> statement-breakpoint
DO $$
BEGIN
	IF to_regclass('auth.users') IS NOT NULL THEN
		EXECUTE 'UPDATE auth.users
			SET raw_app_meta_data = jsonb_set(raw_app_meta_data, ''{papel}'', ''"GERENTE"'')
			WHERE raw_app_meta_data->>''papel'' = ''DONO''';
	END IF;
END
$$;
```

- Sem `CHECK` a trocar: `papel` é `varchar(24)` livre desde a 0036.
- Em `usuario`, o trigger da 0037 já leva o papel ao Auth; o `UPDATE` em `auth.users` cobre a conta do
  Auth sem linha em `usuario`. Guardado com `to_regclass`, como a 0037: roda num Postgres puro.
- Convite aceito também troca (a 0036 só trocava o pendente): ninguém lê o papel dele, e assim não
  sobra `DONO` solto. Sem trava: `DONO` e `GERENTE` são o mesmo papel, nada fica pela metade.
- Idempotente. Contagem em `drizzle.__drizzle_migrations` depois: 48.

## Fora

- Poderes novos do Gerente (triar, distribuir, analisar crédito): tasks 60, 65 e seguintes.
- O pen (`design/dw-hub.pen`) ainda escreve "Dono" nas telas D01–D06; vai para a lista da task 36.
  Os rótulos do `fidelity.config.json` e as stories já dizem "Gerente".
- Docs históricos (`docs/superpowers/specs/` e os casos do `revisar-pr`) seguem dizendo "Dono": são
  o registro da época. O `0036_dono.sql` e o `migracaoDono.test.ts` ficam com o nome (a 0036 ainda
  produz `DONO`; o teste parte de `ADMIN_GERAL` porque a semente agora nasce `GERENTE`).

## Pronto quando

- `Papel.test.ts`, `verifyToken.test.ts` e `buscarPerfilNoBanco.test.ts` cobrem `DONO` (token e
  banco) lido como `GERENTE`;
- `migracaoGerente.test.ts` cobre `usuario`, `convite`, a trilha intocada, a reexecução e o Auth (num
  banco descartável com e sem `auth.users`);
- `TrilhaDeAuditoria.test.ts` cobre o filtro "Gerente" com o `DONO` antigo e o `papel=DONO` do site
  de antes; `hub/handlers/rotas.test.ts`, os apelidos `/hub/dono/*`;
- no site, `papeis.test.ts`, `leituraDaAuditoria.test.ts`, `perfil.test.ts` e `gerente.test.ts`
  cobrem o nome antigo; o `glossario.test.ts` recusa "Dono";
- a bateria da API, `tsc` dos dois pacotes e os e2e mockados que citavam o Dono passam.
