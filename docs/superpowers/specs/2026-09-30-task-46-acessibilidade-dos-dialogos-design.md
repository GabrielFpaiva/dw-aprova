# 46 · Hub · Acessibilidade dos diálogos feitos à mão e do Seletor — design

> Veio do "Fora desta PR" da #138 (N2: "o `Seletor` não fecha com Esc"; "seis diálogos feitos à mão
> ainda usam o id fixo do título") e da #142 ("diálogos que não usam o `Dialogo` seguem sem gestão de
> foco"), registrados em `docs/BACKLOG.md:168,173`. A frente A8 (#145) animou esses diálogos
> (`FundoDoDialogo`/`CartaoDoDialogo`), mas não mexeu em foco nem em id.
>
> **Proposta, não implementada.** Dono sugerido: quem pegar a próxima PR de Hub (Pablo).
> Referências de linha da `origin/main` em `dd3dd749` (depois da #146).

## Como é hoje

### O `Dialogo` já cumpre o que o `aria-modal` promete

`components/hub/Dialogo.tsx:57-155` (o `Dialogo` compartilhado):

- id próprio por instância (`useId`, `:62`), `aria-labelledby` e `aria-describedby` apontando para o
  título e o subtítulo (`:115-116,125-126`);
- o foco entra no cartão (`tabIndex={-1}`) ao abrir e volta a quem abriu ao fechar (`:75-80`), e
  espera a splash sair (`useCoberto`, `:72`);
- Tab e Shift+Tab presos dentro, Esc cancela, e `bloqueado` desliga o Esc enquanto a ação roda
  (`:82-106`);
- saindo (animação de saída, `useIsPresent`), devolve o foco na hora (`:74`).

O `DialogoDoVisualizador` (`components/hub/Visualizador.tsx:343-392`) tem uma cópia própria da mesma
lógica (foco no X, Tab preso, Esc fecha), com outro seletor de focáveis (inclui `iframe`).

### Seis diálogos feitos à mão não usam o `Dialogo`

Conferido na main atual: todos já usam `FundoDoDialogo` + `CartaoDoDialogo` (A8, #145), e **nenhum**
tem foco, Tab preso nem Esc. Todos usam o id fixo `dwhub-dialogo-titulo` e nenhum tem
`aria-describedby`.

| Diálogo | Onde | Por que é à mão |
|---|---|---|
| Baixar documento (C07) | `correspondente/Documento.tsx:136-216`, id fixo em `:144,151` | corpo com resumo do arquivo e carimbo |
| Casca da troca de unidade, cancelamento e aviso de desistência (B08, A06) | `DialogosDaNegociacao.tsx:44-100`, id fixo em `:53,60`; usada em `:133,185,216` | rodapé "Voltar" em vez de "Cancelar", "Enviando…" no rótulo; comentário `:20-22` diz que o pen copia a casca do `Visita` |
| Visita (B13/B05) | `corretor/Visita.tsx:57-193`, id fixo em `:69,76` | três modos (agendar, reagendar, registrar) e rodapé próprio |
| Liberar continuação (B02) | `corretor/Leads.tsx:190-235`, id fixo em `:198,205` | corpo próprio |
| Unidade tomada (B07) | `corretor/UnidadeTomada.tsx:32-95`, `role="alertdialog"`, id fixo em `:40,47` | layout largo, sem "Cancelar" |
| Desativar corretor com destino (A11/D03) | `dono/DesativarCorretor.tsx:49-103`, id fixo em `:57,64` | o `ConfirmarDesativacao` do mesmo arquivo (`:121-147`) já usa o `Dialogo` |

**Consequências para quem usa teclado ou leitor de tela:** ao abrir, o foco fica no botão que abriu,
atrás do fundo; o Tab anda pela tela de trás (que o `html:has(.dwhub-fundo-escurecido)` só impede de
rolar, `catalogo.css:3832`); Esc não fecha; ao fechar, o foco cai no `body` se o botão que abriu
sumiu. Com dois diálogos na árvore (um saindo pela animação, outro entrando), dois elementos têm o
mesmo `id`, e o `aria-labelledby` pega o primeiro. Nenhum teste referencia o id fixo (conferido com
`grep` em `e2e/` e nos `.test.tsx`).

### O `Seletor` com opções

`components/hub/Seletor.tsx:21-83`. Com `opcoes`, o gatilho abre um `role="listbox"` de botões
`role="option"` (`:63-79`). Fecha só com clique fora (`mousedown`, `:33-40`) ou ao escolher. Não há Esc,
não há setas, e escolher desmonta o botão que tinha o foco: o foco cai no `body`. Hoje só a B10 usa o
Seletor com opções (`corretor/Imoveis.tsx:85-90`, trocar empreendimento); os outros usos são gatilho
simples (`dono/PedidosDoTitular.tsx:84`).

O mesmo problema já foi resolvido no menu do perfil (`MenuDePerfil.tsx:98-120`: Esc fecha e devolve o
foco ao gatilho, `pointerdown` fora fecha) e na gaveta da navbar (`Navbar.tsx:105-113`). A lista do
`revisar-pr` tem os dois achados (seção 6: "Modal sem foco", #107; "Gaveta ou menu que some com o foco
dentro").

## O que muda

### 1. Um hook só para o que o `aria-modal` promete

Extrair de `Dialogo.tsx:72-106` um hook `useFocoDoDialogo(ref, { aoCancelar, bloqueado, focaveis? })`,
em `components/hub/Dialogo.tsx` (junto da casca, que é quem o usa), com o comportamento de hoje:

- foco no cartão ao abrir, espera a cobertura (`useCoberto`) e para ao sair (`useIsPresent`);
- devolve o foco a quem abriu;
- Tab/Shift+Tab presos; Esc chama `aoCancelar`, a não ser com `bloqueado`;
- `focaveis` opcional, para o visualizador manter o seletor dele (`iframe`, `[tabindex]`).

O `Dialogo` e o `DialogoDoVisualizador` passam a usá-lo (o visualizador perde a cópia de
`Visualizador.tsx:355-392`). É refatoração sem mudança de comportamento, e os testes de hoje do
`Dialogo` (`Dialogo.test.tsx`) e do visualizador seguram isso.

### 2. Os seis diálogos à mão usam o hook e um id próprio

Nenhum vira `Dialogo`: cada um tem o desenho do pen que o `Dialogo` não reproduz (rodapé "Voltar",
três botões, cabeçalho largo). Cada um ganha:

- `ref` no `CartaoDoDialogo`, `tabIndex={-1}` e `useFocoDoDialogo`;
- `useId()` para o título e o subtítulo, com `aria-labelledby` e `aria-describedby`;
- `bloqueado` ligado ao estado de envio que já existe (`enviando` da `Casca`, o download da C07, o
  envio da visita, da liberação e da desativação), como o `Dialogo` faz: Esc não fecha no meio da
  ação;
- Esc = o botão secundário de cada um ("Voltar", "Cancelar", ou o "Escolher outra" da unidade tomada;
  ver pergunta 2).

O `id="dwhub-dialogo-titulo"` sai do código inteiro. Um teste de lib/componente garante que ele não
volta (ver "Pronto quando").

### 3. O `Seletor` fecha com Esc e devolve o foco

Em `Seletor.tsx`, no molde do `MenuDePerfil`:

- ref no gatilho; Esc com a lista aberta fecha e foca o gatilho;
- escolher uma opção fecha e foca o gatilho (hoje o foco vai ao `body`);
- `pointerdown` em vez de `mousedown` para o clique fora, como no menu do perfil (cobre toque);
- ao abrir, o foco vai à opção selecionada (`aria-selected`), ou à primeira;
- **setas:** ↑/↓ andam entre as opções, Home/End vão às pontas (padrão ARIA de listbox, o mesmo que a
  #138 deu às abas, `Abas.tsx`). Enter/Espaço escolhem (já funciona, são botões).

Sem mudança visual: as capturas da régua não mudam, porque nenhuma story abre o Seletor.

### Tela, pen, API, banco

Nada muda no pen, na API nem no banco. Nenhum texto novo.

## Fora do escopo

- Trocar os seis diálogos pelo `Dialogo` (unificar a casca). Pede o pen redesenhar os rodapés.
- O `DialogoDeEscolha` e o `DialogoDeMotivo` já usam o `Dialogo` (conferido nos imports), não entram.
- Busca, filtros e o `Seletor` sem opções (task 20 do backlog).
- Leitor de tela real (NVDA/VoiceOver): o teste é por DOM e Playwright; ouvir fica para o teste do P.O.

## Perguntas em aberto

1. **O foco inicial vai ao cartão ou ao primeiro campo?** Proposta: ao cartão, como o `Dialogo`
   (`Dialogo.tsx:64-68`): um campo focado acende o `:focus-visible` e mudaria a captura da régua em
   toda story de diálogo aberto.
2. **Esc na "Unidade tomada" (B07).** É `alertdialog` sem "Cancelar": o corretor precisa escolher
   outra unidade. Proposta: Esc faz o mesmo que o botão secundário dele (voltar à escolha), porque um
   `alertdialog` que não fecha com Esc prende quem usa teclado.
3. **Setas no Seletor entram agora?** Proposta: sim; é pouco código e a #138 já fez o mesmo nas abas.
   Se o Gabriel preferir o mínimo, fica só Esc + foco devolvido (o que o backlog pede).

## Pronto quando

- Nenhum `dwhub-dialogo-titulo` nem `dwhub-visualizador-titulo` no código (`grep` vazio), e cada um
  dos seis diálogos tem `aria-labelledby` e `aria-describedby` com ids gerados.
- **Teste de componente** (`bun test components`, com o DOM que o `Dialogo.test.tsx` já usa), um por
  diálogo à mão, ou um parametrizado pelos seis:
  - abrir põe o foco dentro do diálogo;
  - Tab no último focável volta ao primeiro, Shift+Tab no primeiro vai ao último;
  - Esc chama o secundário; com envio em curso, Esc não faz nada;
  - ao fechar, o foco volta ao botão que abriu;
  - dois diálogos montados juntos não repetem id (como `Dialogo.test.tsx:35`).
- **Teste do `useFocoDoDialogo`** com os casos de hoje do `Dialogo`, e o do visualizador continua
  verde sem mudança.
- **Teste do `Seletor`** (novo `Seletor.test.tsx`): Esc fecha e foca o gatilho; escolher fecha e foca
  o gatilho; setas e Home/End movem o foco; clique fora fecha.
- **E2E com `page.route`** (junto de `e2e/imoveis-do-corretor.spec.ts`): na B10, abrir o seletor de
  empreendimento pelo teclado, trocar com as setas e Enter, e o foco termina no gatilho; um diálogo da
  B08 (cancelar negociação) aberto pelo teclado fecha com Esc e devolve o foco ao botão.
- Regressão provada: voltar o hook num dos diálogos e ver o teste falhar.
- `revisar-pr`: o item "Modal sem foco" (seção 6) ganha a nota de que vale também para diálogo feito
  à mão, com esta PR.

## Tamanho e dependências

**Média.** Sete arquivos de componente, um hook, testes. Nenhuma dependência de outra task; conflita
em arquivo com a 48 (`DocumentoConectada`/`Documento.tsx`) e com a 44 (Leads), então convém entrar
antes delas ou combinar a ordem.
