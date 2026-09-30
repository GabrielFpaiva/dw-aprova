# 64 · Hub · Convite de corretor com CRECI, WhatsApp e CPF — design

> Decisão 15 da reunião da noite de 29/09 (`2026-09-29-supertask-reuniao-gerente-design.md`), frente E.
> Branches `feat/convite-com-creci` (API, migration `0051`) e `feat/convite-com-creci-no-hub` (site,
> por cima da primeira). O ClickUp estava sem cota de leitura no dia; a spec parte da decisão 15.

## Como é hoje

- O convite (`POST /equipe/convites`, `ConvidarUsuario`) leva nome, e-mail e papel. O `convite` guarda
  esses três até o aceite, e o `AceitarConvite` faz nascer a linha de `usuario` com eles
  (`equipe/entities/Convite.ts`, `Usuario.ts`).
- O corretor ganha só o `codigo_corretor` do link do lead. Não há CRECI, WhatsApp nem CPF em lugar
  nenhum da equipe.
- A D03.3 (`ConvidarUsuario` em `components/hub/gerente/ConviteDaEquipe.tsx`) pede nome, e-mail e
  perfil.

## O que muda

### API

- **Value object `DadosDoCorretor`** (`equipe/objects/DadosDoCorretor.ts`): CRECI, WhatsApp e CPF,
  juntos. Reusa o `CPFSchema` (dígito verificador) e o `TelefoneSchema` (DDD, 10 ou 11 dígitos, só
  dígitos) de `shared/objects`. O `CreciSchema` é novo: apara, junta espaços, caixa alta; até 20
  caracteres depois disso; só letra, número, espaço, ponto, hífen e barra; ao menos um número. Não há
  dígito verificador de CRECI, e cada regional escreve de um jeito ("12345-F", "CRECI/PB 12.345-J").
  A caixa alta é para a busca por CRECI da task 63 achar o mesmo número escrito de dois jeitos.
- **`Convite.create`** exige os dados quando o papel é `CORRETOR` (`DADOS_DO_CORRETOR_OBRIGATORIOS`) e
  os descarta nos outros papéis. `restore` aceita convite sem eles. O reenvio não mexe neles.
- **`Usuario`** ganha `dadosDoCorretor`, anulável. `AceitarConvite` copia do convite. Nos outros
  papéis, `create` descarta.
- **`ConvidarUsuario`**: `creci`, `whatsapp` e `cpf` opcionais no schema (com as regras acima: formato
  errado é `ENTRADA_INVALIDA`); a falta de um deles no convite de corretor é
  `DADOS_DO_CORRETOR_OBRIGATORIOS`, 422 na rota. Os três não entram no `dados` da auditoria (o `dados`
  não leva dado pessoal; segue `{ papel }`).
- **`GET /equipe`** (`ListarEquipe`) devolve `creci` e `whatsapp`, nulos sem os dados e para quem não é
  corretor: o corretor promovido guarda os dados no banco, mas a lista não os mostra no papel novo. O
  CPF não sai na lista: ninguém o lê por aqui.

### Banco (migration `0051_dados_do_corretor_no_convite`)

```sql
ALTER TABLE "convite" ADD COLUMN "creci" varchar(20);
ALTER TABLE "convite" ADD COLUMN "whatsapp" varchar(11);
ALTER TABLE "convite" ADD COLUMN "cpf" char(11);
-- idem em "usuario"
-- convite e usuario: <tabela>_dados_do_corretor_juntos (os três nulos ou os três preenchidos),
--   <tabela>_whatsapp_so_digitos (^[0-9]{10,11}$), <tabela>_cpf_so_digitos (^[0-9]{11}$)
-- só convite: convite_dados_so_do_corretor (creci is null or papel = 'CORRETOR')
```

**O `CHECK` "obrigatório para `CORRETOR`" da decisão 15 não entrou, de propósito (reabro com o motivo):**

- Em `usuario`, todo corretor de antes da 0051 está sem os dados, e quem vira corretor pela troca de
  papel (`EditarPermissoes`) também. Um `CHECK` falharia no `ALTER TABLE`; com `NOT VALID`, recusaria
  todo `UPDATE` da linha deles, até o de desativar.
- Em `convite`, o convite de corretor pendente de antes da 0051 também está sem os dados. Com
  `NOT VALID`, o reenvio dele (`UPDATE` do hash) cairia no `CHECK` e daria 500.

Quem exige os dados no convite novo é o `Convite.create`. O banco garante o que vale para toda linha:
os três andam juntos, só dígitos onde a API grava só dígitos, e convite de outro papel sem os dados.

Aplicada no Postgres local (`wt64`). A API do lote lê e grava as colunas novas em todo `select` e
`insert` de `convite` e `usuario` pelos repositórios (a equipe, o convite, a carteira, o rodízio; o
login não, que lê só papel e ativo): sem a 0051, essas telas e ações dão 500.
Vai com o lote, na ordem, antes de a API do lote subir (`docs/migrations-pendentes.md`); contagem
depois: 52. A 0050 é de outra task.

### Site (branch `feat/convite-com-creci-no-hub`)

- A D03.3 mostra CRECI, WhatsApp e CPF quando o perfil é Corretor, com a máscara da B14
  (`mascararCpf`, de `lib/hub/cadastroDeCliente.ts`; no WhatsApp, `mascararWhatsapp`, de
  `lib/hub/conviteDeCorretor.ts`: a máscara da B14 que também tira o +55 colado). O CRECI não tem
  `maxLength`: o limite da API conta depois de aparar.
- `lib/hub/conviteDeCorretor.ts`: a regra do `CreciSchema` copiada (`normalizarCreci`,
  `dadosDoCorretorCompletos`), os erros que já são erro enquanto se digita (`errosDoCorretor`: caractere
  que o CRECI não aceita, CRECI longo, CPF de 11 dígitos que não confere; o que está pela metade não
  pinta o campo, e a ajuda diz o que cada um espera) e o corpo do envio (`corpoDoConvite`: os três só
  no convite de corretor, sem máscara).
- `conviteCompleto` exige os três no corretor; `mensagemDoErroDoConvite` traduz
  `DADOS_DO_CORRETOR_OBRIGATORIOS`.

**O site vai numa PR separada, depois da API do lote no ar**, como a #175 da task 57
(`docs/migrations-pendentes.md`, "Depois do lote"): com o site novo e a API de antes, o Zod dela
descartaria os três calado e o corretor nasceria sem eles. O contrário também tem janela, e é por isso
que a PR do site deve entrar logo depois do Render: com a API nova e o site de antes, convidar
**corretor** falha com 422 e a D03 diz a mensagem genérica ("Não foi possível concluir"). Convidar
correspondente e Gerente segue igual (task 59: o convite como Gerente na janela da Vercel continua
como estava).

## Fora (fica para depois)

- **Completar os dados de quem já é corretor** (os de antes da 0051 e quem vira corretor pela troca
  de papel): endpoint e tela para o Gerente preencher. Sem isso a busca por CRECI da task 63 não acha
  esses corretores.
- **Unicidade de CPF e CRECI** entre as pessoas da equipe. Não foi pedido; entra com índice parcial
  quando alguém pedir.
- **Mostrar CRECI e WhatsApp na A11** (`/hub/admin/equipe`): a leitura da tela é outra, e o pen não
  desenha as colunas.
- **O pen.** A D03.3 (`bMO7v`) e a D03.4 (`bQnOe`) do `dw-hub.pen` não têm os três campos, e as
  stories medidas mostram o convite de corretor: o diálogo cresce três campos e a régua dessas duas
  diverge até o desenho chegar (lista da task 36). Não entrou no `ITEM_TILE_ALLOWLIST`: sem o Chromium
  da régua não dá para medir os tiles, e o diálogo inteiro abaixo do Perfil muda. A story nova
  "Convite de corretor com CPF inválido" não tem régua.

## Pronto quando

- `DadosDoCorretor.test.ts`, `Convite.test.ts` e `Usuario.test.ts` cobrem a regra, o descarte nos outros
  papéis e o convite e o corretor de antes sem os dados.
- `ConviteRepository.test.ts` e `UsuarioRepository.test.ts` (mock e Postgres) guardam e devolvem os três;
  `equipe.constraints.test.ts` cobre os `CHECK`s da 0051.
- `ConvidarUsuario.test.ts` (sem máscara, obrigatório, CPF errado, outros papéis, fora da auditoria),
  `AceitarConvite.test.ts` (copia; convite de antes ainda se aceita), `ListarEquipe.test.ts` e
  `equipe/handlers/rotas.test.ts` (422 com o código).
- No site, `conviteDeCorretor.test.ts`, `gerente.test.ts`, `ConviteDaEquipe.test.tsx` e o e2e mockado
  "o convite de corretor pede CRECI, WhatsApp e CPF e os manda à API" (`navegacao-do-hub.spec.ts`).
