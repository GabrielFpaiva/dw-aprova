# 47 · Hub · Navbar a 1024 px — design

> Veio do "Fora desta PR" da #138 (N2): "A navbar do administrador ainda vaza a 1024 px",
> registrado em `docs/BACKLOG.md:167` como "a navbar do Dono ainda vaza a 1024 px". O teste da #138
> deixou a A07 a 1024 de fora pelo mesmo motivo (`e2e/storybook/celular.spec.ts:75-82`).
>
> **Proposta, não implementada.** Dono sugerido: quem pegar a próxima PR de Hub (Pablo).
> Referências de linha da `origin/main` em `dd3dd749`.

## Como é hoje

### Qual navbar tem cinco áreas

A task foi registrada como "a navbar do Dono, 5 áreas", mas no código **o Dono tem quatro**:

- `AREAS_DO_DONO = ['visao-geral', 'clientes', 'equipe', 'imoveis']` (`components/hub/Navbar.tsx:31`),
  posta pelo `ExigePapel` em toda tela que o Dono abre (`dono/conectadas/ExigePapel.tsx:44`).
- As cinco áreas são as do **administrador**, o desenho original do C · Navbar no pen:
  `AREAS_DO_ADMIN = ['visao-geral', 'leads', 'clientes', 'financiamentos', 'imoveis']`
  (`Navbar.tsx:24-25`). É o que a navbar desenha quando a tela não passa `areas` e não há
  `AreasDoPapel` (`Navbar.tsx:91`).
- No produto, o papel admin não existe mais (spec do Hub sem admin). Conferido: as telas que não
  passam `areas` são todas do Dono (formulários do estoque, A08/A09, G05, auditoria), e ali o contexto
  põe as quatro dele. **Nenhum usuário real vê as cinco áreas** — não achei caminho, mas isso não foi
  provado por teste.
- Quem vê as cinco é **o Storybook**: as stories das telas A (`Hub/Admin/…`) seguem o pen e montam a
  navbar sem `areas`. A A07 `Padrao` (`dono/Financiamentos.stories.tsx:15-20`) junta as cinco áreas com
  o verde "Nova simulação", e é essa a combinação que vaza a 1024. No produto, a A07 é do
  correspondente (`app/dwhub/(protegido)/financiamentos/page.tsx:6-10`), com três áreas.

### Como a navbar se ajusta à largura

`catalogo.css:55-126`: a navbar é uma linha de 68 px; marca, itens do menu, ação e avatar têm
`flex-shrink: 0`, e só a busca aperta (`:103-117`, com reticências no placeholder). Abaixo de 900 px
ela vira gaveta (`catalogo.css:3849-3882`, item 13 do anexo B). Entre 901 e ~1200 px não há nada além da
busca apertando.

### O que o teste cobre

`e2e/storybook/celular.spec.ts` mede `scrollWidth <= innerWidth` a 390 e 768 px nas telas do
percurso (`:12,17`) e, a 1024, só B02 e D04, por causa das abas (`:74-88`). Nenhum teste mede a
navbar a 1024 com as combinações reais de cada papel. **Não medi nesta spec** (não rodei o Storybook):
se alguma combinação real vaza a 1024, é o primeiro passo da task.

As combinações reais mais largas, pelo código:

| Papel | Áreas | Verde na navbar | Exemplo |
|---|---|---|---|
| Corretor | 4 (`Navbar.tsx:43`) | "Novo cliente", "Anexar documento"… | B04, B09 |
| Dono | 4 | "Novo empreendimento" (`dono/Imoveis.tsx:75-76`) | A08 do Dono |
| Correspondente | 3 (`Navbar.tsx:34`) | "Nova simulação" | A07/C01 |

## O que muda

### 1. Medir primeiro, com a navbar de cada papel

Entra em `e2e/storybook/celular.spec.ts` um teste da navbar a **1024 e 1280 px**: para cada papel,
uma story com a navbar real dele e o verde mais longo que ele tem, e a medida é a da própria navbar
(`.dwhub-navbar`: `scrollWidth <= clientWidth`, e o último filho dentro do padding direito), não só a
da página. Para isso, uma story por papel num `Navbar.stories.tsx` novo (hoje não existe; ou reaproveitando B04, A08 do Dono e
C01, se já tiverem a navbar do papel; a A08 do Dono não passa `areas` e depende do contexto, então
a story embrulha no `AreasDoPapel.Provider`).

### 2. Se alguma vaza: a navbar vira gaveta quando não cabe, e não só abaixo de 900 px

Proposta: a `Navbar` observa a própria largura (`ResizeObserver` na `<nav>`) e, quando o conteúdo
passa do espaço (`scrollWidth > clientWidth` com a busca já no mínimo), liga `data-apertada`; o CSS da
gaveta passa a valer para `@media (max-width: 900px)` **ou** `.dwhub-navbar[data-apertada]`. A media
query fica como piso (primeira pintura, sem JS). Vantagem: vale para qualquer combinação de papel,
ação e texto, e ninguém precisa escolher um número mágico entre 900 e 1280.

Alternativa mais simples (pergunta 1): subir o limite da gaveta de 900 para 1100 px só na navbar. É
uma linha de CSS, mas põe em gaveta telas de 1024 em que tudo cabia (o Dono sem verde).

Não entra item de menu com padding menor nem fonte menor: divergência do pen se resolve com token, e
a régua de fidelidade roda a 1440 × 900, onde nada muda.

### 3. A story do administrador

As stories `Hub/Admin/…` desenham a navbar do pen (cinco áreas), e a régua compara com o pen. Proposta:
ficam como estão, e o teste de 1024 não as mede (é o desenho de um papel que não existe). O comentário
de `celular.spec.ts:75-76` passa a dizer isso. O `AREAS_DO_ADMIN` fica só como fallback de story (ver
pergunta 2).

### Tela, API, banco

Sem API, sem banco, sem texto novo. A régua de fidelidade não muda (roda a 1440 × 900). Se a gaveta
passar a abrir acima de 900 px, ela entra no pen junto com a gaveta de hoje, que a #138 anotou como
ainda fora dele.

## Fora do escopo

- A navbar a 390 e 768 px (feita na #138).
- Abas com busca (item 69, feito na #138).
- Redesenhar o C · Navbar do pen para o Dono.

## Perguntas em aberto

1. **Gaveta por medida ou por largura fixa?** Proposta: por medida (`data-apertada`), porque o que
   vaza depende do papel e do verde, não só da largura.
2. **O fallback `AREAS_DO_ADMIN` fica?** Proposta: no produto, a navbar sem `areas` e sem contexto é um
   erro de quem montou a tela; trocar o fallback por lista vazia faria a tela esquecida aparecer sem
   menu, o que é pior para o usuário. Manter o fallback e acrescentar um teste de lib que monta cada
   `*Conectada` de corretor e correspondente e confere que ela passa `areas` (ou deixar como está e só
   documentar). Decisão do Gabriel.
3. **Mudar a task para "navbar a 1024 px"**, tirando o "do Dono / 5 áreas"? Proposta: sim, o título
   de hoje manda procurar um problema que o Dono não tem.

## Pronto quando

- O teste novo da navbar a 1024 e 1280 px passa para corretor, Dono e correspondente, com o verde mais
  longo de cada um; com o CSS da main, ele falha nas combinações que vazavam (ou, se nenhuma vazar,
  a task fecha só com o teste e o comentário corrigido).
- Se entrar a gaveta por medida: teste de componente da `Navbar` com a largura simulada (o
  `ResizeObserver` mockado) liga e desliga `data-apertada`; o teste de gaveta a 390 px
  (`celular.spec.ts:114`) segue verde; a 1440 × 900 as capturas da régua não mudam
  (`bun fidelity --group` do Hub sai com 0).
- `celular.spec.ts:75-76` diz por que as stories do administrador ficam de fora.

## Tamanho e dependências

**Pequena.** Um teste, um ajuste de CSS e, se a pergunta 1 for "por medida", um `ResizeObserver` na
`Navbar`. Sem dependência de outra task.
