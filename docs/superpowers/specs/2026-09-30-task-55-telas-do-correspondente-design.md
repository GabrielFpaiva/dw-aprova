# Task 55 · Hub · Telas do correspondente

Da supertask da reunião de 29/09 (noite), frente A, item 15 da ata
(`2026-09-29-supertask-reuniao-gerente-design.md`). Sem migration, sem API.

## Como é hoje

- A C06 (Minha disponibilidade) só se alcança pelo menu do avatar (`conectadas/navbar.ts`); o menu da
  navbar do correspondente é Visão geral · Clientes · Financiamentos (`Navbar.tsx`,
  `AREAS_DO_CORRESPONDENTE`).
- A C01 tem o verde "Nova simulação" na navbar (`VisaoGeral.tsx`), que abre o diálogo de escolher o
  processo (task 16, #134). A A07 tem o mesmo botão.
- A C02 (`Processo.tsx`) mostra "Registrar conformidade" duas vezes (navbar e "O que fazer agora"), e
  o da navbar sai **bloqueado** em toda etapa que não é "em análise". No cabeçalho, "Pedir correção ao
  corretor" e "Avançar etapa" também saem bloqueados quando o processo não os admite.
- A C05 (`RegistrarRetorno.tsx`) tem dois "Registrar conformidade": o da navbar e o do formulário.

## O que muda

1. **Disponibilidade na navbar.** `AreaHub` ganha `disponibilidade` (`/dwhub/disponibilidade`), no fim
   do menu do correspondente; a C06 destaca essa área. O atalho no menu do avatar continua (o menu
   ficaria só com o "Sair").
2. **Sem "Nova simulação" na visão geral.** A C01 fica sem verde. A simulação nasce do processo: a
   ação "Cadastrar simulação" da fila da C01, a C02 e o "Nova simulação" da A07, que fica.
3. **Sem botão bloqueado.** Na C02, a ação que o processo não admite some em vez de sair desabilitada
   (cabeçalho e navbar).
4. **Um "Registrar conformidade" só.** Sai o da navbar na C02 e na C05; fica o do "O que fazer agora"
   (C02) e o do formulário (C05).

Leitura (Claude): a ata diz "sem botão bloqueado" sem nomear a tela; a C02 é onde o correspondente
via botão bloqueado em quase toda etapa. O "Salvar" de formulário incompleto (C04, C05) e o interruptor
da C06 enquanto grava seguem desabilitados: são trava de formulário, não ação fora de hora.

## Fora

- O pen: C01 (P4p8F), C02 (D9JHcC), C05 (S8M8LB) e C06 (JD0Ua) ainda desenham o verde e o menu antigo.
  Vai para a lista da task 36; a régua (`bun fidelity`) não roda neste ambiente (sem o app Pen).

## Pronto quando

- `VisaoGeral.test.tsx` e `Processo.test.tsx` cobrem os quatro itens;
- `e2e/pendencias-do-percurso.spec.ts` leva o "Nova simulação" à A07 e confere o menu;
- `e2e/percurso-da-reuniao.spec.ts` (passos 12 e 13) espera o avançar sumir e um só "Registrar
  conformidade".
