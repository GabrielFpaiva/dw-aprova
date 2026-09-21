# Telas de autenticação — especificação visual (extraída do design)

**Fonte:** `design/dw-hub.pen` · frames de topo, índices 13–17, todos em `y=1000`, lado a
lado em `x = 0, 1560, 3120, 4680, 6240` (cada frame `1440×900`). Os cinco estão exatamente
onde o card indicava, sem ambiguidade — não foi preciso procurar em outro bloco.

Ordem dos frames no arquivo:

| Índice | Nome no design | Tela da spec |
|---|---|---|
| 13 | `01 · Login` | 01 Login |
| 14 | `02 · Verificação em duas etapas` | 02 Duas etapas |
| 15 | `03 · Recuperar senha` | 03 Recuperar senha |
| 16 | `04 · Convite — criar senha e 2FA` | 04 Convite |
| 17 | `05 · Acesso sem permissão` | 05 Sem permissão |

As 5 telas compartilham dois componentes reutilizáveis (`reusable: true` no `.pen`):
`C · Lateral de acesso` (painel navy, id `a6ICm`) e `C · Campo` (input com label/ícone/ajuda,
id `TVu4U`), além do botão primário `C · Botão` (gradiente, id `fsoOG`) e, só na tela 05, o
botão secundário `C · Botão secundário` (contorno, id `D17x6v`).

## 1. Paleta de cores (valores exatos de `variables` no `.pen`)

| Token | Hex | Uso nas 5 telas |
|---|---|---|
| `$navy` | `#12284C` | fundo da lateral; stroke do dígito ativo (tela 02); ícone do QR (tela 04) |
| `$navy-soft` | `#EAEFF7` | não aparece nas 5 telas (usado em outras telas do Hub) |
| `$bg` | `#F6F7F9` | fundo do bloco "Duas etapas" na tela 04 (cartão informativo) |
| `$surface` | `#FFFFFF` | fundo da área de formulário (todas as 5 telas); fundo dos campos e dos dígitos |
| `$text-primary` | `#16203A` | títulos; valor digitado nos campos; texto sobre o botão CTA (gradiente) |
| `$text-secondary` | `#5C6679` | subtítulos; texto de ajuda/rodapé dos campos; rodapés das telas |
| `$text-muted` | `#8A93A5` | ícones dentro dos campos (envelope, cadeado) |
| `$border` | `#D7DCE5` | stroke padrão dos campos e dos dígitos do código |
| `$border-soft` | `#E8ECF2` | stroke do cartão "Duas etapas" (tela 04) |
| `$green` | `#1E9E5A` | não usado diretamente nas 5 telas (ponta do gradiente é outro verde) |
| `$green-dark` | `#157A45` | cor dos links de texto ("Esqueci minha senha", "Voltar para o login", etc.) |
| `$warn` | `#C77700` | texto e ícone do aviso "Tentativa registrada na auditoria" (tela 05) |
| `$warn-soft` | `#FDF1DF` | fundo do cartão de aviso (tela 05) |
| `$danger` | `#C0392B` | não aparece dentro dos 5 frames — é o padrão de erro do design system geral (ver seção 6) |
| `$danger-soft` | `#FBEAE7` | idem — padrão geral, não instanciado nas 5 telas |

**Lateral navy:** fundo sólido `$navy` (`#12284C`), sem gradiente. Textos sobre ela usam
branco puro ou branco com alfa: título e nome da marca em `#FFFFFF`; subtítulo em
`#FFFFFFB8` (~72% de opacidade); rodapé em `#FFFFFF80` (50% de opacidade); o quadrado atrás
do ícone da marca é `#FFFFFF1F` (~12% de opacidade).

**Botão CTA primário (`fsoOG`, usado em todas as 5 telas):** gradiente linear, rotação 240°,
de `#97D700` (posição 0) a `#2E9D45` (posição 1) — um lima para um verde escuro. O texto e o
ícone do botão ficam em `$text-primary` (`#16203A`, navy escuro), **não em branco** — ponto
de atenção para a implementação.

**Botão secundário (`D17x6v`, só na tela 05, "Pedir acesso ao administrador"):** fundo
`$surface`, contorno `$border`, texto `$text-primary`, ícone `$text-secondary`.

Não estimei nenhuma dessas cores — todas vêm literalmente de `data['variables']` ou dos
campos `fill`/`stroke` dos nós.

## 2. Tipografia

Confirmado: a família é **`$font` = "Nunito Sans"** (declarada em `variables`, tipo
`string`). Todo texto das 5 telas referencia `$font`, sem exceção.

| Papel | Tamanho | Peso | Onde |
|---|---|---|---|
| Título de tela | 30px | 700 (bold) | "Entrar no DW Hub", "Confirme que é você", etc. |
| Título da lateral (marketing) | 34px | 700 | frase de efeito na lateral navy, `lineHeight: 1.25` |
| Subtítulo de tela | 16px | normal (400) | linha de apoio abaixo do título, `lineHeight: 1.5` |
| Subtítulo da lateral | 16px | normal | `lineHeight: 1.5` |
| Nome da marca ("DW HUB") | 19px (lateral) / 16px (navbar) | 700 | `letterSpacing: 0.8` na lateral, `0.6` na navbar |
| Label de campo | 14px | 700 | "E-mail", "Senha", "Nova senha", "Confirmar senha" |
| Valor digitado / placeholder | 15px | normal | dentro do campo |
| Texto de ajuda/rodapé de campo | 14px | normal | ex.: "Mínimo de 10 caracteres, com letra e número." |
| Link de texto | 15px | 700 | "Esqueci minha senha", "Voltar para o login" |
| Rótulo de botão | 15px | 700 | "Entrar", "Confirmar e entrar", "Criar acesso" |
| Dígito do código (tela 02) | 24px | 700 | cada uma das 6 caixas |
| Título de bloco secundário (cartão) | 15px | 700 | "Verificação em duas etapas" (tela 04), "Tentativa registrada na auditoria" (tela 05) |
| Detalhe de bloco secundário | 14px | normal | `lineHeight: 1.5` |
| Rodapé da lateral | 14px | normal | "DW Aprova · uso restrito à equipe autorizada" |

## 3. Layout

- **Frame de cada tela:** `1440 × 900`, fundo `$surface` (branco).
- **Lateral navy:** largura fixa `560px` → **560/1440 ≈ 38,9%** do frame; altura `900px`
  (ocupa 100% da altura). Padding interno `56px` em todos os lados, `justifyContent:
  space_between` (marca no topo, mensagem no meio, rodapé embaixo) — é um layout vertical
  com blocos ancorados nas extremidades, não centralizado.
- **Área do formulário:** o restante do frame (`fill_container`, ~`880px`), com padding
  `[0, 120]` (0 vertical, 120px nas laterais) → largura útil do conteúdo ≈ `640px`.
- **Formulário interno:** layout vertical, `gap: 26` entre blocos (Copy, campos, botão,
  rodapé); dentro do bloco "Copy" (título+subtítulo), `gap: 8`.
- **Campos de texto:** altura `52px`, `cornerRadius: $radius-ctrl` (**14px**, token de
  variável), `gap: 7` entre label/campo/ajuda, ícone + valor com `gap: 10` e padding
  horizontal `16px`.
- **Botões (CTA e secundário):** altura `52px` nas 5 telas (o componente base é `48px`, mas
  todas as instâncias nas telas de auth sobrescrevem para `52px`), `cornerRadius:
  $radius-ctrl` (14px).
- **Cartões secundários** (bloco "Duas etapas" na tela 04, aviso na tela 05):
  `cornerRadius: $radius-card` (**16px**, outro token), padding `18px`.
- **Dígitos do código (tela 02):** 6 caixas em linha, `gap: 12`, cada uma `height: 64`,
  `cornerRadius: $radius-ctrl` (14px), largura `fill_container` (dividem o espaço
  igualmente).
- **Responsividade:** não há nenhuma marca de breakpoint, variante "mobile" ou constraint
  responsiva nos nós — os frames são todos do tamanho fixo de desktop `1440×900`. O design
  não define comportamento responsivo explícito; isso fica como decisão de implementação.

## 4. Textos exatos por tela

### 01 · Login
- Título: **"Entrar no DW Hub"**
- Subtítulo: **"Use o e-mail corporativo cadastrado pela administração."**
- Campo "E-mail" (ícone `mail`), valor de exemplo no design: `marina.souza@dwaprova.com.br`
- Campo "Senha" (ícone `lock`), valor de exemplo: `••••••••••` (10 pontos)
- Link: **"Esqueci minha senha"**
- Botão (ícone `log-in`): **"Entrar"**
- Rodapé: **"Não tem acesso? Peça um convite ao administrador da sua imobiliária."**
- Lateral: título **"O painel de quem toca a venda do começo ao fim."**, subtítulo **"Leads,
  clientes, negociações, financiamento e estoque no mesmo lugar."** (textos padrão da
  lateral, usados quando a tela não sobrescreve — ver seção "Lateral" abaixo)

### 02 · Verificação em duas etapas
- Título: **"Confirme que é você"**
- Subtítulo: **"Abra o aplicativo autenticador do seu celular e informe o código de 6
  dígitos que aparece lá."**
- 6 caixas de dígito (sem label individual); no mock, as 3 primeiras já têm valores de
  exemplo `4`, `8`, `1` e as 3 últimas estão vazias — a 4ª caixa tem stroke `$navy` em vez de
  `$border`, o que sugere o estado "em foco / próxima a preencher".
- Texto abaixo do código: **"O código muda a cada 30 segundos. Perdeu o acesso ao aplicativo?
  Fale com o administrador."**
- Botão (ícone `check`): **"Confirmar e entrar"**
- Link: **"Usar um código de recuperação"**
- Lateral (sobrescrita nesta tela): título **"Uma camada a mais antes de abrir a operação."**,
  subtítulo **"O segundo fator vale para todos os perfis, sem exceção."**

### 03 · Recuperar senha
- Título: **"Recuperar senha"**
- Subtítulo: **"Informe o e-mail cadastrado. Enviamos um link válido por 30 minutos."**
- Campo "E-mail" (ícone `mail`)
- Botão (ícone `send`): **"Enviar link de recuperação"**
- Link: **"Voltar para o login"**
- Lateral (sobrescrita): título **"Perder a senha não pode travar a venda."**, subtítulo
  **"O link chega no e-mail corporativo e expira em 30 minutos."**

Nota: o design tem apenas esta tela de "pedir o link". Não há um frame separado para "link
enviado" nem para "nova senha a partir do link" dentro do bloco das 5 telas — essas duas
sub-telas da task 8 da spec (link enviado / definir nova senha) **não estão desenhadas**;
terão que ser compostas a partir dos mesmos componentes (Campo, Botão, Lateral) por quem
implementar.

### 04 · Convite — criar senha e 2FA
- Título: **"Bem-vinda, Marina"** (nome fixo no mock — na implementação vem do convite)
- Subtítulo: **"Crie sua senha e ative a verificação em duas etapas para entrar."**
- Campo "Nova senha" (ícone `lock`), texto de ajuda: **"Mínimo de 10 caracteres, com letra e
  número."** (aqui a ajuda está visível, diferente do padrão oculto)
- Campo "Confirmar senha" (ícone `lock`), sem texto de ajuda visível
- Bloco "Duas etapas" (cartão com QR, ícone `qr-code`):
  - Título: **"Verificação em duas etapas"**
  - Detalhe: **"Leia o código no aplicativo autenticador do seu celular e informe os 6
    dígitos no próximo passo."**
- Botão (ícone `check`): **"Criar acesso"**
- Lateral (sobrescrita): título **"Seu acesso foi liberado pela administração."**, subtítulo
  **"Cada pessoa tem o próprio login. Nada de conta compartilhada."**

Nota: esta é uma única tela que junta criar senha **e** mostrar o QR do 2FA — a spec (task 9
+ task 10) trata como duas telas (04a criar senha, 04b ativar 2FA com QR). No design elas
estão fundidas num só frame; vale decidir na implementação se desmembra em duas etapas de
fluxo ou mantém como uma tela só.

### 05 · Acesso sem permissão
- Título: **"Esta área não faz parte do seu acesso"**
- Subtítulo: **"Seu perfil é Administrador de imóveis, que não abre dados de clientes,
  documentos ou financiamento."** (perfil e escopo são exemplo do mock — dinâmicos via
  `MeuPerfil` na implementação)
- Cartão de aviso (fundo `$warn-soft`, ícone `shield-alert` em círculo branco):
  - Título: **"Tentativa registrada na auditoria"**
  - Detalhe: **"3 de setembro, 09:42 · página Clientes · registro visível ao administrador
    geral."** (data/hora/página são exemplo)
- Botão primário (ícone `arrow-left`): **"Voltar para a visão geral"**
- Botão secundário (ícone `mail`): **"Pedir acesso ao administrador"**
- Lateral (sobrescrita): título **"Cada perfil enxerga só o que precisa."**, subtítulo
  **"Quem cuida do estoque não vê CPF, documento nem financiamento."**

### Lateral — textos padrão vs. sobrescritos
O componente `C · Lateral de acesso` tem texto padrão fixo ("O painel de quem toca a venda
do começo ao fim." / "Leads, clientes, negociações..."), usado tal qual na tela 01. As telas
02–05 sobrescrevem esses dois textos via `descendants` (mecanismo de instância do
Penpot/`.pen`) com uma frase específica ao contexto de cada tela, listada acima. O rodapé
("DW Aprova · uso restrito à equipe autorizada") e a marca ("DW HUB" + ícone `building-2`)
são idênticos nas 5 telas, sem sobrescrita.

## 5. Ícones (biblioteca `lucide`, para conferir contra o set instalado)

Todos os nós de ícone no `.pen` já declaram `"library": "lucide"`, então os nomes abaixo
devem bater exatamente com `lucide-react`:

| Ícone | Onde |
|---|---|
| `building-2` | símbolo da marca "DW HUB" na lateral (todas as 5 telas) |
| `mail` | campo E-mail (telas 01, 03); botão "Pedir acesso ao administrador" (tela 05) |
| `lock` | campo Senha (tela 01); campos Nova/Confirmar senha (tela 04) |
| `log-in` | botão "Entrar" (tela 01) |
| `check` | botão "Confirmar e entrar" (tela 02); botão "Criar acesso" (tela 04) |
| `send` | botão "Enviar link de recuperação" (tela 03) |
| `qr-code` | símbolo do QR Code (tela 04) |
| `shield-alert` | ícone do aviso de auditoria (tela 05) |
| `arrow-left` | botão "Voltar para a visão geral" (tela 05) |

Nenhum ícone de "olho" (mostrar/ocultar senha) aparece nos campos de senha — o design não
prevê esse toggle explicitamente.

## 6. Estados alternativos — o que existe e o que não existe no design

Dentro dos 5 frames das telas de auth **não há variantes desenhadas** de erro, loading ou
expiração — cada tela é um único frame estático, sem frames irmãos tipo "Login — erro" ou
"02 — código expirado". Os únicos indícios de estado dentro dessas telas são:

- **Foco de input:** no código de 2 etapas, a 4ª caixa de dígito tem `stroke: $navy`
  enquanto as demais vazias usam `stroke: $border` — sugere o estilo visual do campo
  "em foco/próximo a preencher".
- **Texto de ajuda oculto por padrão:** nos campos E-mail/Senha (`C · Campo`), o texto de
  ajuda (`aXD8O`) vem com `enabled: false` nas telas 01, 03 e no campo "Confirmar senha" da
  04 — só fica visível quando o campo tem algo a dizer (ex.: regra de senha, no campo "Nova
  senha" da tela 04, onde `aXD8O` está preenchido). Isso indica que a mesma área serve tanto
  para ajuda estática quanto, presumivelmente, para mensagem de erro — mas o design não
  mostra a variante vermelha desse texto dentro das 5 telas.

Fora das 5 telas, existe um frame `G03 · Estados transversais (catálogo)` (x=3120, y=7700)
que documenta o **padrão geral do design system** para estados — não específico de auth, mas
é a referência a seguir para as variantes que a spec pede (código inválido/expirado, convite
expirado, etc.), porque usa exatamente os mesmos tokens de cor:

| Estado no catálogo | Cor de destaque | Padrão |
|---|---|---|
| Carregando | esqueleto em `$border-soft` sobre `$bg` | "nunca troca a tela inteira: só o corpo vira esqueleto" |
| Lista vazia | ícone `$navy` sobre `$navy-soft` | título + texto + ação |
| Sem resultado | ícone `$text-muted` | título + texto, sem ação |
| **Erro recuperável** | ícone `$danger` sobre `$danger-soft` | título + texto + botão "Tentar de novo" — **nunca descarta o que a pessoa digitou** |
| **Sem permissão** | ícone `$warn` sobre `$warn-soft` | mesmíssimo padrão da tela 05 |
| Sucesso | ícone `$green` sobre `$green-soft` | título + texto + ação |

A regra explícita anotada no próprio catálogo (nó "Regras", texto sobre fundo `$navy-soft`):
*"Erro recuperável sempre oferece a ação de repetir e nunca descarta o que a pessoa
digitou."* — vale diretamente para 02 (código inválido) e para 03/04 (falha ao enviar/criar).
Meu uso de `$danger`/`$danger-soft` para erro de senha, código inválido etc. na
implementação está apoiado neste catálogo, não em um frame de auth com erro já desenhado —
porque esse frame não existe.

## Resumo para quem for construir os componentes

- Cores, tipografia (Nunito Sans confirmada) e as duas medidas de raio (`14px` controles,
  `16px` cartões) vêm de `variables`, não são estimativas.
- O botão gradiente usa texto escuro (`$text-primary`), não branco — fácil de errar.
- Faltam telas desenhadas para: "link enviado" (03), "nova senha a partir do link" (03), e
  qualquer estado de erro dentro das 5 telas de auth — usar o padrão do catálogo `G03` para
  esses casos.
- A tela 04 do design é uma tela só (senha + QR juntos); a spec trata como 04a/04b — decisão
  de desmembrar fica para a implementação.
