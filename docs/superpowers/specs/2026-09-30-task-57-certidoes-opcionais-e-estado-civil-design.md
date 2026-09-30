# 57 · API · Certidões e FGTS opcionais, estado civil declarado — design

> Decisão 14 da reunião da noite de 29/09 (`2026-09-29-supertask-reuniao-gerente-design.md`). Branch
> `feat/certidoes-opcionais-e-estado-civil`. O rótulo do `RG_CPF`, da mesma decisão, não entra aqui.

## Como é hoje

- A segunda leva pede `FGTS`, `CERTIDAO_NASCIMENTO` e `CERTIDAO_ESTADO_CIVIL` a todo cliente, mais o
  extrato de quem tem renda informal (`documento/objects/Exigencias.ts:20` e `:32`, e o mapa `LEVA`
  em `:43`). "As duas certidões são pedidas sempre (22/09)", e o cadastro não pergunta estado civil
  (decisão 5 da spec `2026-09-28-documentos-em-duas-levas-design.md`).
- `segundaLevaCompleta` (`Exigencias.ts:90`), a trava da task 03, nunca fica verdadeira sem os três.
- O anexo aceita o que alguma leva pede e a carteira de trabalho (`IniciarAnexo.ts:117`); o resto
  volta `TIPO_NAO_EXIGIDO`.
- O `cliente` guarda renda (`schema/cliente.ts:45`), não estado civil. A A14 manda nome, CPF,
  telefone, e-mail e consentimento (`CadastrarCliente.ts:40`, `NovoCliente.tsx:32`).
- O cabeçalho da A04/B16/D05 mostra CPF, telefone e "cliente desde" (`ClienteConectada.tsx:350`). A
  cópia LGPD traz a renda no cadastro (`PdfLibMontadorDaCopia.ts:101`).

## O que muda

- **Levas.** `FGTS` e as duas certidões saem de `exigencias()` e do `LEVA`: `levaDo()` devolve `null`,
  como a carteira de trabalho. Aparecem na B09 entre os documentos de fora das vagas (`foraDasVagas`)
  e não contam. A segunda leva pede só o `EXTRATO_BANCARIO` de `INFORMAL` e `FORMAL_E_INFORMAL`; para
  `FORMAL` e para renda não declarada ela é **vazia**, e `segundaLevaCompleta` é verdadeira sem
  documento nenhum.
- **Devolução do opcional.** O FGTS ou a certidão devolvidos, sem vaga desde esta task, ficam na B09
  entre os de fora das vagas enquanto a devolução estiver em aberto (`foraDasVagas` com `abertas`, só
  para os tipos que nenhuma leva pede). Sem isso a linha sumia, e a tarefa "documento devolvido" da
  fila do dia levava a uma B09 sem o que corrigir (review do Codex na #174).
- **Anexo.** `aceitaAnexo(tipo)` (`Exigencias.ts`) junta o que as levas pedem e os opcionais
  (carteira de trabalho, FGTS, certidões). `IniciarAnexo` usa ela: quem já tinha o FGTS em mãos
  continua anexando. `IMPOSTO_RENDA` e `COMPROVANTE_RENDA` seguem recusados.
- **Estado civil.** Enum `EstadoCivil` (`SOLTEIRO`, `CASADO`, `UNIAO_ESTAVEL`, `DIVORCIADO`,
  `VIUVO`) em `cliente/enums`. `Cliente` ganha `estadoCivil` anulável (opcional no `restore`, como a
  renda) e `declararEstadoCivil(estado)`, que devolve `{ de, para }`.
- **Banco.** `pgEnum estado_civil` e a coluna anulável `cliente.estado_civil`, migration
  `0046_estado_civil_do_cliente.sql`:

  ```sql
  CREATE TYPE "public"."estado_civil" AS ENUM('SOLTEIRO', 'CASADO', 'UNIAO_ESTAVEL', 'DIVORCIADO', 'VIUVO');
  ALTER TABLE "cliente" ADD COLUMN "estado_civil" "estado_civil";
  ```

- **Cadastro (A14).** `CadastrarCliente` aceita `estadoCivil` opcional (o site de antes da task
  segue cadastrando) e grava nos dois ramos, com e sem bureau. Não vai para a auditoria: a renda
  também não vai, e o `dados` do evento não leva dado pessoal.
- **Leitura.** `GET /clientes/:id` (`ObterCliente`) e `GET /hub/admin/clientes/:id`
  (`DetalheDoCliente`, A04/B16/D05) devolvem `estadoCivil` (nulo sem declaração). A lista
  (`ListarClientes`) não muda.
- **Cópia LGPD.** A leitura da cópia traz `estadoCivil`, e o `dados.pdf` escreve "Estado civil:
  Casado(a)" no Cadastro. A tabela da spec `2026-09-24-copia-dos-dados-do-titular-design.md` foi
  atualizada.
- **Site.** A A14 (B14 do corretor e do Dono) ganha o select "Estado civil" (`CampoDeEscolha`, com
  Solteiro(a), Casado(a), União estável, Divorciado(a), Viúvo(a)), obrigatório como os outros campos,
  e manda `estadoCivil` no `POST /clientes`. O cabeçalho do cliente mostra o estado civil depois do
  telefone, só para quem declarou (`dadosDoCabecalhoDoCliente`).

  **O site vai numa PR separada, depois da API no ar** (review do Codex na #174). Vercel e Render sobem
  independentes: com o site novo e a API de antes, o Zod da API antiga descarta o `estadoCivil`, o
  cadastro sai com sucesso e o campo obrigatório fica `NULL` sem aviso, sem endpoint para corrigir
  depois. A ordem: 0046 aplicada → #174 (API) mesclada e no ar → PR do site (branch
  `feat/estado-civil-na-a14`) mesclada.

## Efeito na task 03

A trava da segunda leva (o envio ao banco só sai com ela completa) passa a ser **vazia para a renda
formal**: `segundaLevaCompleta(FORMAL, [], …)` é `true`. Para renda informal ou mista, ela espera
só o extrato bancário. A task 03 não deve tratar "segunda leva vazia" como "nada chegou": para a
renda formal, não há o que esperar. Com a renda ainda não declarada, a segunda leva também sai vazia,
e quem chama decide (a primeira leva já cobra a renda).

## Produção: a migration vai à mão

O Render não roda o `preDeployCommand` (CLAUDE.md), e o merge na `main` sobe a API nova. A API lê e
grava `cliente.estado_civil` em todo `select`/`insert` do `DrizzleClienteRepository`: sem a coluna,
todo acesso a cliente cai. Por isso a 0046 vai **à mão**, pelo pooler do Supabase, com o ok do
Gabriel, **antes do merge** (como a 0045 na #169). A migration só cria um tipo e uma coluna anulável,
e a API de hoje segue funcionando com ela aplicada. Depois de aplicar, conferir
`select count(*) from drizzle.__drizzle_migrations` contra o `_journal.json` (47 entradas).

## Fora

- **Anexar FGTS e certidões pela B09.** A API aceita, mas o modal de anexo só oferece os tipos com
  vaga pendente (`tiposParaAnexar`, `lib/hub/anexo.ts:20`). Sem vaga, o FGTS e as certidões ficam
  como a carteira de trabalho: aparecem se chegarem, mas a tela não oferece o anexo. Oferecer os
  opcionais no modal é outra task.
- **Trocar o estado civil depois do cadastro.** A entidade já tem `declararEstadoCivil`; o endpoint
  (como o `PUT /clientes/:id/renda`) e a correção pelo titular (`CampoDoCadastro`) ficam para quando
  pedirem.
- **O pen.** A B14 do pen não tem o campo: as stories medidas (`dKog9`, `k4ziWm` e as outras da B14)
  ganham uma linha a mais até o desenho chegar. A story nova "B14 · Sem estado civil" não tem régua.
- O rótulo do `RG_CPF` (mesma decisão 14).

## Pronto quando

- `Exigencias.test.ts`: segunda leva vazia para formal e sem renda, só extrato para informal e
  mista; `levaDo` nulo para FGTS e certidões; `aceitaAnexo` com os opcionais.
- `Anexo.test.ts`: FGTS e as duas certidões ainda se anexam.
- `Leituras.test.ts` e `Checklist.test.ts`: renda formal com a segunda leva vazia; o FGTS anexado
  vai para `outros`.
- `Cliente.test.ts`, `ClienteRepository.test.ts`, `CadastrarCliente.test.ts` (com e sem bureau, e
  fora da auditoria), `ObterCliente.test.ts`, `DetalheDoCliente.test.ts`, `LeiturasDaCopia.test.ts`
  e `PdfLibMontadorDaCopia.test.ts` cobrem o estado civil.
- No site, `cadastroDeCliente.test.ts` (obrigatório, no corpo), `NovoCliente.test.tsx` (o select),
  `estadoCivil.test.ts` e `cabecalhoDoCliente.test.ts`.
- 0046 aplicada no Postgres local (5437).
