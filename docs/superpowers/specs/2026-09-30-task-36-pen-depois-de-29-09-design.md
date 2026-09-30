# 36 · Pen · Atualizar o `dw-hub.pen` com o que mudou em 29/09 — design

> Vem da lista "O que a 36 leva ao pen" do `docs/BACKLOG.md` (linhas 124-134) e das PRs #131, #134,
> #138, #140, #141, #143 e #144. Nenhuma PR de 29/09 rodou a régua: o app Pen não estava no
> ambiente. Linha 36 do `docs/BACKLOG.md`.
>
> **Estado:** proposta, não implementada. **Dono sugerido:** Gabriel (tem o app Pen).
>
> **Como os nós foram achados.** O `.pen` é JSON; li `design/dw-hub.pen` direto (a mesma leitura que
> `bun fidelity:pen node` faz offline, `scripts/fidelity/pen.ts:8-10`), sem o app. Os ids abaixo são
> os da `main` em `dd3dd749`. Onde a mudança está numa instância (`ref`), o id é o da instância e a
> chave em `descendants` é o nó do componente.

## Como é hoje

O pen desenha o Hub como era antes de 29/09. As telas mudaram no código, e as stories que medem
contra o pen (`parameters.fidelity`) ou já mudaram junto com o código (e reprovariam a régua), ou
ainda reproduzem o texto velho do pen para passar. Os dois casos estão marcados em cada item.

O que a régua mede: `fidelity.config.json`, grupos `admin`, `corretor`, `correspondente`, `titular`,
`perfil`, `dono`, `acesso`. Os alvos em `design/telas/<id>.png` são de 25 a 28/09.

## O que muda

Cada item: **o quê**, **onde (nós)**, **o que o código faz hoje (arquivo:linha)**, e **a story** que
muda junto.

### 1. Tokens (N2, #138, commit `8ea4d1f8`)

| Variável | Pen hoje | Código hoje | Mudança no pen |
|---|---|---|---|
| `text-muted` | `#8A93A5` (3,09:1 no branco) | `#667085` (`site/app/dwhub/tokens.css:17-18`) | trocar o valor para `#667085` |
| `warn-dark` | não existe | `#995c00` (`tokens.css:23-24`), usado no texto do selo `warn` (`components/hub/catalogo.css:593-597`) | criar a variável |

- `text-muted` é usado em 311 `fill` do pen; trocar a variável basta, nenhum nó muda.
- `warn-dark`: o texto do selo em tom `warn` passa de `$warn` para `$warn-dark`. No pen o selo é o
  componente `C · Selo` (`uOouB`), com o texto no nó `WKzlG`; cada instância em tom warn sobrescreve
  `descendants.WKzlG.fill = "$warn"`. São **37 instâncias em 26 frames**. As dos grupos medidos:
  - admin: `pfG6f` (`GCHkI`), `s1u8HC` (`ico5x`, `RAQce`), `E7L41C` (`UTbmU`, `Ed7BD`), `JK41B` (`qdy7B`);
  - corretor: `K18Emj` (`JrXYl`, `mfaUC`), `ZcQjY` (`UPl2d`, `RAwQh`), `nHnV7` (`v7g8bQ`, `p4XXW`),
    `n4Lt8X` (`dJUWh`, `B3lpK`), `ywYcV` (`BqNTz`, `bmx4h`), `sM7kR` (`ghTFy`, `VmaTc`), `KEwwl`
    (`fHOXL`, `DkLM1`), `jPMvw` (`tjjqw`, `IXi9N`), `wcGVg` (`eVVF9`), `TpWaq` (`GPqN4`);
  - correspondente: `P4p8F` (`WrsWS`, `Vt7WV`);
  - titular: `LlKRv` (`TeViZ`), `j7t56h` (`syDFH`), `cjkut` (`W41Xd`);
  - dono: `Hznv4` (`Ty32w`), `xjBPH` (`idvCx`), `MPaej` (`X4RAKD`), `bMO7v` (`wKWAe`), `bQnOe`
    (`Bgomm`), `NqphL` (`M7ppn`), `yr68K` (`a49Gy2`);
  - fora dos grupos: `ysrnR` G01 (`P8Jm4`).
  O ponto do selo (`qdCQD`) continua `$warn`, como no CSS (`--selo-ponto: var(--warn)`).
- **Não mexer** nos 13 textos com `fill: $warn` fora do selo (avisos em `GHKRH`, `rvS1t`, `JD0Ua`,
  `EZdkb`, `AUSgi`, `RbIGx`, `prOQ7`, `TpWaq`, `YnG4w`, `iYymZ`): o CSS só trocou o selo.
- Achado ao conferir: as telas de acesso (`site/app/dwhub/login/login.css:70,86`,
  `recuperar-senha/recuperar-senha.css:66,82`, `duas-etapas/duas-etapas.css:134,145`,
  `convite/[token]/convite.css:73`) ainda escrevem `#8a93a5` em hex, com o comentário `$text-muted`.
  Com o pen em `#667085`, o grupo `acesso` passa a divergir delas. Não é pen: é código, e fica
  anotado para quem rodar `--group acesso` (fora desta task).

### 2. Navbar sem sino e sem busca global (A6, #134, commit `a9e679c9`)

- Componente `C · Navbar` (`b001Qn`), grupo `Ações` (`AsqIv`): **apagar** a instância `g7l2Vp`
  ("Busca global", ref `GJprx`) e o frame `D6DlQD` ("Notificações", com `zfcl9` e o marcador
  `m4tWXR`). Ficam `bvIel` (ação contextual) e `IZKCa` (perfil).
- Código: `components/hub/Navbar.tsx:72-79` (o comentário diz que o pen ainda desenha os dois).
- Todas as telas usam o componente e nenhuma instância sobrescreve esses nós; muda tudo de uma vez.
- O frame `ysrnR` (G01, busca global) e o `C · Busca` (`GJprx`) ficam: G01 e as buscas de lista
  voltam com as tasks 20 e 22.

### 3. Filtros e buscas de lista escondidos (A6, #134, commits `c5370fba`, `df5efe57`)

O código tirou os seletores e buscas sem função. O pen segue com eles. **Apagar** do pen só os que
saíram do código; os que continuam no código (com função) ficam.

| Tela | Nó do frame | Apagar (filtro · busca) | Continua no código |
|---|---|---|---|
| A03 · Clientes (admin) | `pfG6f` | `Rvxzj` ("Todos os corretores") · `fcSZb` | — |
| D04 · Clientes (dono) | `yr68K` | `W3b5rq` · `D9NwP` | — |
| A07 · Financiamentos | `s1u8HC` | `nCRt7` ("Todos os correspondentes") · `OmfME` | — |
| A09 · Imóveis | `P3K8d` | `ybp9R` ("Todas as situações") | — |
| A10 · Unidades | `E7L41C` | busca `T5Qw0` | — |
| A11 · Equipe | `JK41B` | `cCsQJ` ("Todos os perfis") · `jkNoO` | — |
| D03 · Equipe e D03.1–D03.5 | `Hznv4`, `xjBPH`, `MPaej`, `bMO7v`, `bQnOe`, `NqphL` | filtros `JFflC`, `Xsk4S`, `AHCcW`, `PCrTP`, `VNqJN`, `skPow` · buscas `k2eVY`, `kDTtm`, `YQD8x`, `ac3EO`, `dnAbj`, `w8wqE` | — |
| A12 · Auditoria | `s8Vq40` | `FlkSu` ("Últimos 7 dias"), `Htc13`, `ji0iT`, `UzptT`, `TUDRW` | — |
| B01 · Visão geral | `xaHtp` | `TP69k` ("Últimos 30 dias") | — |
| B02 · Meus leads | `K18Emj` | `QeOlN` ("Todos os status") | busca "Buscar lead" (`Leads.tsx:109`) fica |
| B03 · Liberar continuação | `ZcQjY` | `ZQw8d` | busca `H7Mmy` fica (mesma tela de leads) |
| B04 · Meus clientes (e simulação pronta) | `nHnV7`, `n4Lt8X` | `n09I0`, `UWgNJ` ("Todas as etapas") | busca (`corretor/Clientes.tsx:93-97`) fica |
| B05 · Interesses; B06; B11 | `ywYcV`, `sM7kR`, `KEwwl` | `kfEuk`, `CNHrG`, `cHYcz` ("Todos os empreendimentos") | — |
| C01 · Visão geral | `P4p8F` | `y6tDg` ("Todos os empreendimentos") | — |

Continuam no código e no pen: o seletor e a busca da B10 (`corretor/Imoveis.tsx:85,100`) e os da
A15 (`dono/PedidosDoTitular.tsx:84,112`). Antes de apagar cada um, conferir o componente da tela: a
tabela vem dos diffs de `c5370fba` e `df5efe57` e da busca por `<Busca`/`<Seletor` na `main`.

Também saíram da navbar na #134 (`c3f1aad3`): "Novo lead" da B01 e as "Nova ação" sem definição
(A04/B16, G04, G05). Cada frame dá o rótulo da ação contextual pela instância da navbar
(`descendants["bvIel/JHnmN"]`); os do Dono já vêm com `bvIel: { enabled: false }`. Desligar
(`"bvIel": { "enabled": false }`) na instância da navbar de:

- `xaHtp` B01 ("Novo lead", instância `M8sWBf`);
- `M6Ly8` A04 e `RAxNU` B16 ("Nova ação");
- `ANxCt` G04 e `RbIGx` G05 ("Nova ação").

Antes, conferir no componente da tela que a ação não voltou com outra função
(`corretor/VisaoGeral.tsx`, `dono/Cliente.tsx`, `perfil/Alertas.tsx`, `dono/RegrasOperacionais.tsx`).

#### Texto da B01: últimos 30 dias (task 20, #153)

- `xaHtp` (B01), indicador "SEUS CLIENTES": o detalhe "5 entraram este mês" vira "5 entraram nos
  últimos 30 dias". O seletor de período do cabeçalho (`TP69k`, "Últimos 30 dias") voltou com a task 20
  e troca a janela; o padrão de 30 dias é decisão do Gabriel. Até o pen mudar, os tiles do detalhe estão
  em `ITEM_TILE_ALLOWLIST.xaHtp` (`scripts/fidelity/allowlists.ts`); saem de lá junto com esta troca.
- Os seletores e buscas da tabela acima voltaram ao código com a task 20 (#153): **não apagar**, salvo
  `nCRt7` ("Todos os correspondentes", A07), que continua fora.

### 4. Aba Histórico da C02 escondida (A6, #134, `c1f417aa`)

- `D9JHcC` (C02): apagar a aba `PcHO8` ("Histórico"). Código: `correspondente/Processo.tsx:43-47`.
- As abas "Histórico" da B08 (`bExQz`, `Y0OPb3`, `vJHdj`, `F10w2M`, `J5YyP`, `G5qFF`, `PiSUQ`,
  `xnsVu`, `BfiQM`), da B16 (`xf5Tg`) e da A04/D05 (`GmYry`, `vNFgg`, `D8qMhy`) **ficam**: o código
  ainda as tem (`corretor/Negociacao.tsx:124`, `dono/Cliente.tsx:34`).

### 5. Celular e telas estreitas (N2, #138)

O pen só tem frames de 1440 px. Três frames novos, de **390 px** de largura (a régua mede tela na
dimensão do PNG alvo, `scripts/fidelity/run.ts:239-242`, então um frame de 390 é medido a 390):

- **N · Navbar com a gaveta aberta** (390): a barra com a marca, o botão de gaveta (`Menu`/`X` do
  lucide, 48×48, `$bg`, raio `$radius-ctrl`, cor `$text-secondary`) e a gaveta aberta abaixo com o
  menu em coluna e a ação. Código: `components/hub/Navbar.tsx:92-145` e `catalogo.css:3768-3850`
  (`.dwhub-navbar-gaveta`).
- **B09 · Documento aberto no celular** (390): o diálogo do visualizador com "O celular não mostra o
  PDF dentro da página." e o link "Abrir o PDF em outra aba" (ícone `ExternalLink`)
  (`components/hub/Visualizador.tsx:153-166`).
- **C03 · Documento em revisão no celular** (390): o mesmo aviso com "Use 'Baixar para enviar ao
  banco': o arquivo sai com a sua marca d'água." (`Visualizador.tsx:153-158`). Se a task 34 mudar o
  texto, desenhar o dela.

Cada frame novo ganha story com dado fixo e `parameters.fidelity = { pen }` e entra no grupo do
`fidelity.config.json` (a navbar em `corretor`, B09 em `corretor`, C03 em `correspondente`).

### 6. "Última atividade" na Equipe (decisão 8, #143, `138cb7ee`)

Trocar "ÚLTIMO ACESSO" por **"ÚLTIMA ATIVIDADE"** em `AzD7V` (A11 `JK41B`), `Cqb6S` (`Hznv4`),
`fQnxo` (`xjBPH`), `UaNln` (`MPaej`), `saPtf` (`bMO7v`), `ew3Xg` (`bQnOe`), `UXPIY` (`NqphL`).
Código: `dono/Equipe.tsx:127`. A largura da coluna no código é 140; conferir se o texto novo cabe no
nó (é mais longo).

### 7. Textos neutros da C02 e da C05 (#140, `b42e7b1b`)

- `eYcHu` (C02 `D9JHcC`, dados do cabeçalho): de "Reserva do Vale · T2 · 704 · corretora Marina
  Souza · contato com o cliente é sempre por ela" para **"Reserva do Vale · T2 · 704 · quem cuida do
  cliente é Marina Souza"** (dois espaços em volta do ·, como o código:
  `correspondente/conectadas/processo.ts:75-79`).
- **Story junto:** `correspondente/Processo.stories.tsx:22-23` ainda tem o texto velho, para bater
  com o pen. Muda na mesma PR.
- C05 (`S8M8LB`): o código diz "`<corretor>` recebe o aviso por e-mail" / "O corretor não é avisado"
  (`correspondente/RegistrarRetorno.tsx:74-81`). No pen achei `lwCDJ` "O corretor não é avisado"; não
  achei o texto com e-mail no frame (a story mede `INCONFORMIDADE`). Conferir no app se há outro
  estado desenhado.

### 8. Regra de atribuição da fase 1D (N4, #144, `f6e8c713`) e tempo médio da C06 (#131)

- **C06 `JD0Ua`**, painel "Como a distribuição funciona" (código: `correspondente/Disponibilidade.tsx:10-27`):
  - `tWD45` "Só entra depois da negociação" → **"Só entra com a documentação"**;
  - `F5N2z0` "O correspondente é atribuído quando a unidade é bloqueada" → **"O processo é atribuído
    quando o corretor sinaliza a documentação anexada"**;
  - `SdDrA` "Corretor ou Dono pode trocar" → **"Só o Dono redistribui"** (`sQE1j` fica);
  - `H38mlD`/`Z1dtS` ficam.
- **C06, indicador "TEMPO MÉDIO DE ANÁLISE"** (instância `p3tR3f` do `C · Indicador`): o detalhe
  `descendants.kGQFN` "meta: 15 dias" → **"da análise à primeira resposta"**
  (`correspondente/conectadas/DisponibilidadeConectada.tsx:120-127`: a conta vai até a primeira
  resposta, conforme ou não). **Story junto:** `Disponibilidade.stories.tsx:20` diz "da análise à
  conformidade"; muda para o mesmo texto.
- **B07 `rvS1t`** e **B12 `AUSgi`** (mesmo bloco de passos; código `corretor/NovaNegociacao.tsx:28-49`):
  - `oUNAx`/`M5UoW` "Um correspondente é atribuído" → **"O correspondente entra depois"**, e o
    detalhe `SDciL` (e o par na B12) "O sistema escolhe quem tem menos processos ativos" → **"É
    atribuído quando você sinalizar a documentação anexada"**;
  - `EFJly`/`vWQSo` "O cliente é avisado no app" → **"O cliente vê a etapa no app"**, e `C5oi0` (e o
    par na B12) "Notificação com a etapa Negociação iniciada" → **"Negociação iniciada aparece quando
    ele abrir o app"**;
  - `irNCI`/`qSlHF` e "Os outros interesses são encerrados" (`k7unL9`/`y6IFWf`) ficam. No código o
    segundo passo não tem detalhe (`detalhe: null`, `NovaNegociacao.tsx:37`), e o pen tem `JAgbC`
    "Quem tinha interesse na 411 recebe Não selecionado" (B07; o par na B12 é o irmão de `y6IFWf`).
    Esta diferença é anterior a 29/09; conferir no git se foi de propósito antes de apagar.
- **A11/D03**, subtítulo "14 pessoas · correspondente entra só quando o imóvel vai para negociação"
  → **"14 pessoas · correspondente entra quando o corretor sinaliza a documentação anexada"**
  (`dono/Equipe.tsx:84`): `isk0J` (`JK41B`), `HfR7b` (`Hznv4`), `zFIIX` (`xjBPH`), `lXjhU`
  (`MPaej`), `erXBg` (`bMO7v`), `MO3FI` (`bQnOe`), `NZQhC` (`NqphL`).
- **G06 `Z2Wlf9`** (catálogo de estados `RytHd`, fora dos grupos): "…e o cliente já foi avisado no
  app." contradiz a 1D; trocar por "A unidade T2 · 411 foi bloqueada." (proposta).
- **G05 `A2ZQy`** "Corretor pode trocar correspondente": o código ainda tem o interruptor com esse
  título (`dono/RegrasOperacionais.tsx:150`); **não muda** aqui.

### 9. "Bloquear" só em unidade disponível (N6, #141)

A10 `E7L41C`, coluna de ações da tabela de unidades (código: `dono/Unidades.tsx:170-192`):

- linha `PNwOn` (T2 · 704, "Em negociação"): apagar `ns9Uy` "Bloquear";
- linha `hCZBb` (T2 · 411, "Em negociação"): apagar `HO3L2` "Bloquear";
- linha `w7d9O2` (T1 · 806, "Reservada"): apagar `EU9Fo` "Bloquear";
- linha `UCQWt` (T1 · 205, "Disponível"): `Xwv06` fica;
- `LQe2Q` (Bloqueada) mantém "Desbloquear"; `HEPD7` (Vendida) já só tem "Histórico".

### 10. Pendente de antes de 29/09: B09 em modal (#114)

A spec `2026-09-28-b09-anexar-em-modal-design.md` pediu dois frames e a `UpAcZ` sem a coluna lateral;
o pen **ainda tem** o painel "Anexar novo documento" (`iIbpi`, na "Coluna direita" `MZNlM`) com a
nota `POvMI` "O correspondente é avisado assim que você anexar.". Entra aqui porque a task 37 mede o
grupo `corretor`:

- `UpAcZ`: a coluna direita fica só com a renda do cliente (#98), sem `iIbpi`;
- **B09.1 · Anexar documento** e **B09.2 · Documento anexado**, clonados da B09, e o texto do aviso
  do #140 (`07e283cc`: só diz que o correspondente foi avisado quando a negociação tem um);
- as stories `AnexarNoModal` e `Anexado` (`corretor/Documentos.stories.tsx:96,131`) ganham
  `parameters.fidelity` e os nós entram no grupo `corretor`.

### 11. Ligar Leads no menu do Dono (task 53, #157)

O Dono ganhou a aba Leads (`AREAS_DO_DONO`, `components/hub/Navbar.tsx`). No pen, o item Leads da
navbar `b001Qn` (`VbuHa`) está com `enabled: false` nas telas do Dono e na G06. Ligar Leads no menu do
Dono nos 11 nós que a régua mede (`GdHgq`, `zJlsH`, `Vnnm7`, `Hznv4`, `xjBPH`, `MPaej`, `yr68K`,
`m4HQL`, `FZBr5`, `xU4S6`, `R3Y4K`) e nos 3 da G06 (`DzIRS`, `E5xGb`, `wJTBY`): tirar o
`enabled: false` do `VbuHa`. Os sem alvo (`bMO7v`, `bQnOe`, `NqphL`, `bYhNi`) vão junto. Reexportados
os alvos, sai a entrada da task 53 do `ITEM_TILE_ALLOWLIST` (`scripts/fidelity/allowlists.ts`).

### 12. CRECI, WhatsApp e CPF no convite de corretor (task 64, #181/#182)

- **D03.3 (`bMO7v`) / D03.4 (`bQnOe`)**: desenhar CRECI, WhatsApp e CPF no convite de corretor. O
  código mostra os três quando o perfil é Corretor, com a máscara da B14 (no WhatsApp,
  `mascararWhatsapp`, que também tira o +55 colado; `components/hub/gerente/ConviteDaEquipe.tsx`;
  spec `2026-09-30-task-64-convite-com-creci-design.md`).

### Depois de editar

- `bun fidelity:pen export <id…>` de cada frame mudado (com o app Pen aberto no `.pen`), para os
  PNGs em `design/telas/`;
- `design/_backup/` não se toca.

## Fora do escopo

- Rodar e fechar a régua (`--group corretor`/`correspondente`): é a task 37.
- Desenhar a G01 e a G02 de verdade (tasks 22 e 23) e os filtros que voltarem (task 20).
- Telas novas das tasks 33, 34 e 35 (cada uma leva o seu frame).
- Trocar o hex das telas de acesso por token (achado do item 1; é código).

## Perguntas em aberto

1. **Frames de celular:** entram no pen (proposta, itens 5) ou o celular fica sem desenho e medido só
   pelo `e2e/storybook/celular.spec.ts`? Proposta: entram só os três acima; o resto do celular segue
   pelo teste de `scrollWidth`.
2. **Filtros escondidos:** apagar do pen (proposta) ou esconder com `enabled: false` para voltarem
   fácil com a task 20? Proposta: `enabled: false`, que a régua não desenha e que a task 20 liga de
   volta sem redesenhar.
3. **"ÚLTIMA ATIVIDADE" não cabe em 140 px?** Proposta: alargar a coluna no pen e no código juntos,
   com token de largura se houver.
4. **G06 `Z2Wlf9`:** o texto proposto serve?

## Pronto quando

- Cada item acima feito no `design/dw-hub.pen`, com os PNGs re-exportados dos frames mudados.
- As stories citadas nos itens 7, 8 e 10 com o texto novo, e as dos frames novos com
  `parameters.fidelity`.
- `bun fidelity --pen <id>` passando em cada frame mudado dos grupos `admin`, `dono` e `titular`
  (os de `corretor` e `correspondente` fecham na 37).
- `fidelity.config.json` com os nós novos (B09.1, B09.2, os três de celular).
- Um `grep` no `.pen` por "ÚLTIMO ACESSO", "corretora Marina Souza", "depois da negociação",
  "Um correspondente é atribuído" não acha nada.

## Tamanho e dependências

Média (muita edição manual, nenhuma lógica). Depende do app Pen, que só roda no Mac do Gabriel
(`scripts/fidelity/pen.ts:26-28`). Vem antes da 37. As tasks 33, 34 e 35 acrescentam frames depois.
