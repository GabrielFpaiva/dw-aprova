# Task 56 · Hub · Botão de negociação verde e rótulo do documento de identidade

Da supertask da reunião de 29/09 (noite), frente A, item 16 da ata
(`2026-09-29-supertask-reuniao-gerente-design.md`, decisão 14). Sem migration.

## Como é hoje

- O "Abrir negociação" da ata é o **"Iniciar negociação"** da aba Interesses da B16
  (`corretor/Interesses.tsx`). O glossário proíbe "Abrir negociação" desde o anexo B
  (`lib/hub/glossario.test.ts`). Ele sai na variante `aprovar`: fundo `$green-soft` com texto
  `$green-dark`, como o pen desenha.
- O tipo `RG_CPF` se lê "RG e CPF" em três fontes: `api/src/shared/notificacao/textos.ts` (e-mail,
  pendência da B08, cópia do titular), `corretor/conectadas/DocumentosConectada.tsx` (B09) e
  `dono/conectadas/documentos.ts` (telas do Dono e trilha da A12).

## O que muda

1. Variante nova `verde` no `Botao`: fundo `$green-dark` e texto `$surface` (branco). O hover escurece
   pelo filtro comum e o foco usa o anel comum, então o texto fica branco nos dois estados. O fundo é
   `$green-dark` e não `$green`, porque `$green` com branco dá 3,45:1, abaixo do 4,5:1 do texto pequeno.
   Só o "Iniciar negociação" da B16 usa essa variante. O `aprovar` fica como está: é o "Escolher" do
   diálogo de unidade tomada.
2. O `RG_CPF` passa a se ler **"Documento de identidade (RG, CPF ou carteira de motorista)"** nas três
   fontes. Na trilha da A12, o nome do documento deixa de ir inteiro para minúsculas: só a inicial desce,
   e "RG, CPF" e "FGTS" ficam em maiúsculas.

## Fora

- O pen desenha o botão em `$green-soft` e o rótulo antigo. A mudança vai para a lista da task 36.
- O enum `RG_CPF` não muda: só muda o rótulo.

## Pronto quando

- `contraste.test.ts` mede o botão verde em 4,5:1 ou mais, e `Interesses.test.tsx` confere a variante;
- `NegociacaoDoCorretor.test.ts` (API) e `leituraDaAuditoria.test.ts` leem o rótulo novo;
- os e2e de documentos, do histórico e de movimento reduzido passam com o rótulo novo, e a suíte do
  celular cabe a 390 px.
