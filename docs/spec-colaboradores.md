# Especificação — página de colaboradores da DW Imóveis JP

**Status:** pronta para design e implementação

**Rota:** `/colaboradores`

**Conceito:** **Dois caminhos. Um mesmo propósito.**

**Colaboradores:** Diego Sitonio e William Honorio

**Objetivo primário:** apresentar as pessoas por trás da DW e iniciar uma conversa no WhatsApp

**Objetivo secundário:** gerar confiança por meio de uma história curta, humana e memorável

## 1. Resultado esperado

A página deve parecer uma narrativa editorial, não um diretório de funcionários. Diego e
William começam visualmente separados, têm suas trajetórias apresentadas e terminam juntos
em torno do propósito da DW: acompanhar o cliente até a conquista do imóvel.

A experiência deve entregar um momento visual marcante no nível de sites reconhecidos pelo
Awwwards, sem sacrificar leitura, velocidade, acessibilidade ou conversão. O impacto virá de
fotografia, tipografia, composição e animação dirigida pelo scroll — não de efeitos gratuitos.

Ao final da página, a pessoa deve saber:

- quem são Diego Sitonio e William Honorio;
- como cada um contribui para o atendimento;
- qual compromisso os dois compartilham;
- como falar diretamente com o corretor escolhido.

## 2. Princípios da experiência

1. **Humana antes de institucional.** Os corretores são os protagonistas; a marca organiza a história.
2. **Cinematográfica, mas legível.** Cada cena tem uma mensagem principal e movimento previsível.
3. **Movimento com significado.** A linha verde representa o caminho até o imóvel e une as duas histórias.
4. **Conversão sem pressão.** O WhatsApp aparece no momento certo e oferece escolha clara.
5. **Progressive enhancement.** Todo conteúdo permanece disponível sem JavaScript, sem animação e com movimento reduzido.

## 3. Direção de arte

### 3.1 Identidade

Usar exclusivamente a identidade já definida para o site:

| Papel | Token | Valor |
|---|---|---|
| Fundo cinematográfico | `navy-deep` | `#0B1B33` |
| Estrutura | `navy` | `#12284C` |
| Texto principal claro | branco | `#FFFFFF` |
| Texto principal escuro | `ink` | `#14213A` |
| Fundo de leitura | `bg-warm` | `#F4F1EC` |
| Linha narrativa | `lime` → `green` | `#97D700` → `#2E9D45` |
| Texto de apoio | `ink-soft` | `#5E6577` |

O verde deve aparecer principalmente na linha narrativa, em pequenos marcadores e nos CTAs.
Ele não deve ocupar grandes fundos decorativos.

### 3.2 Tipografia

- Família: Nunito Sans.
- Nomes na abertura: `clamp(3.5rem, 10vw, 9rem)`, peso 700, entrelinha entre 0,82 e 0,9.
- Manifesto: `clamp(2.2rem, 6vw, 5.8rem)`, peso 700.
- Títulos de capítulo: `clamp(2rem, 4vw, 4rem)`, peso 700.
- Corpo: entre 17 e 20px, máximo de 60 caracteres por linha.
- Nenhum texto abaixo de 14px.

### 3.3 Fotografia

Necessárias três fotografias principais:

1. retrato vertical de Diego;
2. retrato vertical de William;
3. fotografia horizontal dos dois juntos.

Direção recomendada:

- luz natural lateral;
- expressão confiante e acolhedora, sem pose corporativa rígida;
- fundo ligado a João Pessoa ou a um empreendimento real;
- roupas em tons neutros, sem estampas concorrendo com a interface;
- espaço negativo ao redor do rosto para permitir recortes responsivos;
- arquivos com pelo menos 2400px no maior lado;
- autorização de uso de imagem assinada por todos que aparecerem.

Os retratos individuais começam com saturação reduzida. A cor retorna conforme a linha verde
atravessa a cena. Não usar fotos de banco fingindo representar os corretores.

## 4. Arquitetura da página

```text
Barra de navegação clara ou transparente
└── Cena 1 — abertura dividida
    └── Cena 2 — trajetória de Diego
        └── Cena 3 — trajetória de William
            └── Cena 4 — encontro / propósito comum
                └── Cena 5 — perfis e contatos
                    └── Cena 6 — CTA final
```

A barra existente continua disponível. Na abertura escura, usar o tema visual escuro; depois
da transição para o fundo bege, ela pode permanecer fora da área visível sem precisar ser
fixa. O item `Colaboradores` deve estar marcado com `aria-current="page"`.

## 5. Storyboard e comportamento

### Cena 1 — abertura dividida

**Altura:** 100svh; mínimo de 680px no desktop.

**Fundo:** navy profundo.

**Composição:** duas metades verticais, Diego à esquerda e William à direita.

Estado inicial:

- retratos ampliados entre 104% e 108%, com saturação reduzida;
- nome `DIEGO SITONIO` ancorado à esquerda e `WILLIAM HONORIO` à direita;
- os nomes podem extrapolar as bordas, mas rosto e informação essencial não;
- uma linha verde de 2px nasce no centro inferior;
- texto central: `Por trás de cada conquista, existem pessoas que escutam.`;
- indicação discreta: `Role para conhecer`.

Entrada, após carregamento:

1. fundo e imagens aparecem imediatamente;
2. nomes são revelados por máscara vertical em 700–900ms;
3. frase entra em 500–700ms;
4. linha cresce 15% da tela e repousa aguardando o scroll.

Não iniciar uma sequência longa automaticamente. Depois da entrada, o usuário controla o ritmo.

### Cena 2 — trajetória de Diego

**Modelo:** seção sticky dentro de um trilho de aproximadamente 180vh no desktop.

Durante o primeiro trecho do scroll:

- a divisória central desloca-se para cerca de 68% da largura;
- Diego passa a ocupar a maior parte da composição;
- seu retrato recebe cor gradualmente;
- William permanece visível, escurecido e silencioso, preservando a ideia de dupla;
- o capítulo `01 — Diego Sitonio` entra por máscara;
- a história aparece em no máximo três blocos curtos;
- uma frase pessoal ganha destaque editorial.

Estrutura de conteúdo:

```text
01 — DIEGO SITONIO
[cargo ou especialidade]

[frase pessoal de até 12 palavras]

[história em 45–70 palavras]
[CRECI]
```

### Cena 3 — trajetória de William

**Modelo:** continuação da mesma seção sticky.

A linha central atravessa a tela e muda o peso da composição:

- Diego recua e perde saturação parcialmente;
- William passa a ocupar cerca de 68% da largura;
- seu retrato recebe cor;
- entra `02 — William Honorio`;
- frase e história seguem exatamente a mesma hierarquia de Diego.

O tempo visual e a quantidade de conteúdo dos dois devem ser equivalentes. Nenhum perfil pode
parecer principal ou subordinado.

### Cena 4 — quando os caminhos se encontram

**Altura do trilho:** aproximadamente 160vh no desktop.

**Esta é a assinatura visual da página.**

Sequência:

1. Os retratos individuais deslizam para fora usando máscaras horizontais.
2. A foto dos dois juntos é revelada do centro para as extremidades.
3. A linha verde desenha uma forma abstrata de casa — duas diagonais e uma base, sem virar um ícone infantil.
4. Ao concluir o contorno, a linha desacelera e o manifesto aparece.

Manifesto:

> Histórias diferentes.
>
> O mesmo compromisso: ajudar você a conquistar seu imóvel.

Texto de apoio:

> Diego entende o seu momento. William encontra as possibilidades. Juntos, eles acompanham você até a chave.

O desenho da casa deve ser SVG inline com `pathLength="1"` e animação de
`stroke-dashoffset` ligada ao progresso do scroll. A foto continua sendo o elemento dominante.

### Cena 5 — escolha com quem conversar

**Fundo:** bege quente.

**Layout desktop:** dois perfis lado a lado.

**Layout mobile:** perfis empilhados.

Título:

> Quem vai acompanhar você?

Cada perfil contém:

- retrato;
- nome completo;
- cargo ou especialidade;
- CRECI;
- frase pessoal curta;
- botão `Falar com Diego` ou `Falar com William`;
- Instagram somente se for um canal profissional confirmado.

Interação de desktop:

- leve aproximação da imagem, limitada a 3%;
- luz radial verde muito sutil acompanhando o ponteiro dentro do perfil;
- nome desloca no máximo 8px;
- CTA ganha contraste e sombra;
- cursor customizado é opcional e só deve existir com ponteiro preciso (`pointer: fine`).

No toque, nenhuma informação pode depender de hover. O primeiro toque no CTA já deve abrir o
destino, sem uma etapa intermediária escondida.

### Cena 6 — fechamento

Bloco amplo, navy profundo, sem ruído visual.

Título:

> Seu imóvel começa com uma boa conversa.

Ações:

- `Falar com Diego`;
- `Falar com William`.

Os dois botões têm igual peso. Cada link abre o WhatsApp do respectivo corretor com a mensagem:

```text
Olá, [nome]. Vim pelo site da DW Imóveis JP e gostaria de saber mais sobre os imóveis.
```

Se a empresa decidir usar um único número, os botões continuam identificando o corretor na
mensagem. Se houver código de atribuição, ele deve ser preservado no link.

## 6. Modelo de conteúdo

O conteúdo deve ficar centralizado em uma estrutura de dados, fora do JSX visual:

```ts
type Corretor = {
  slug: 'diego-sitonio' | 'william-honorio'
  nome: string
  primeiroNome: string
  cargo: string
  creci: string
  frase: string
  historia: string
  fotoRetrato: string
  fotoAlt: string
  whatsapp: string
  instagram?: string
}
```

Não inventar biografias, especialidades, CRECI, frases pessoais ou números de contato. Até os
dados reais chegarem, usar placeholders explicitamente marcados como `DEMO` no código e impedir
indexação em produção.

## 7. Especificação técnica da animação

### 7.1 Estratégia

Preferir APIs nativas e CSS:

- `position: sticky` para as cenas fixadas;
- `IntersectionObserver` para ativar seções e telemetria;
- `requestAnimationFrame` para converter scroll em uma variável CSS `--progresso`;
- `transform`, `opacity`, `clip-path` e `filter` como propriedades animadas;
- SVG inline para o traço da casa;
- `next/image` para os retratos.

Não adicionar biblioteca de animação na primeira implementação. GSAP só deve entrar se a versão
nativa não alcançar sincronização estável após teste em Safari iOS. Evitar WebGL e canvas: não são
necessários para este conceito e aumentariam custo, bateria e risco de acessibilidade.

### 7.2 Curvas e limites

- Entrada de elementos: `cubic-bezier(0.22, 0.68, 0.28, 1)`.
- Mudanças dirigidas pelo scroll não usam duração; interpolam com o progresso.
- Parallax máximo: 5% da dimensão do elemento.
- Escala de imagens: entre `1` e `1.08`.
- Blur animado: máximo de 6px e nunca aplicado ao texto.
- Usar `will-change` somente durante a seção ativa.
- O scroll nunca deve ser capturado ou bloqueado.

### 7.3 Faixas de progresso da narrativa desktop

| Progresso | Estado principal |
|---:|---|
| 0–12% | abertura e crescimento inicial da linha |
| 12–36% | foco em Diego |
| 36–44% | transição entre histórias |
| 44–68% | foco em William |
| 68–82% | revelação da fotografia conjunta |
| 82–100% | desenho da casa e manifesto final |

As faixas servem como ponto de partida e podem ser calibradas visualmente sem alterar a ordem narrativa.

## 8. Responsividade

### Desktop — 1024px ou mais

- composição dividida horizontalmente;
- nomes grandes nas laterais;
- cenas sticky completas;
- perfis lado a lado;
- efeito de ponteiro habilitado somente quando suportado.

### Tablet — 768px a 1023px

- divisão ainda horizontal se houver espaço útil;
- reduzir nomes para evitar sobreposição dos rostos;
- conteúdo textual ocupa no máximo 46% da tela;
- manter sticky, mas reduzir os trilhos em cerca de 20%.

### Mobile — até 767px

- abertura dividida verticalmente: Diego acima, William abaixo;
- linha narrativa percorre a lateral esquerda e depois converge ao centro;
- histórias viram capítulos sequenciais, sem tela bipartida apertada;
- sticky limitado a cenas curtas para não prender a pessoa por muitos gestos;
- foto dos dois em proporção aproximada de 4:5;
- perfis empilhados e CTAs em largura total;
- respeitar áreas seguras com `env(safe-area-inset-*)`.

### Viewports de teste obrigatórios

- 360 × 800;
- 390 × 844;
- 768 × 1024;
- 1024 × 768;
- 1440 × 900.

## 9. Acessibilidade

- Contraste mínimo WCAG AA: 4,5:1 para textos normais.
- A ordem do DOM segue Diego, William, encontro e contatos, independentemente da composição visual.
- Fotografias têm texto alternativo objetivo; elementos decorativos usam `alt=""`.
- A linha e a casa são decorativas e usam `aria-hidden="true"`.
- Links identificam claramente o destino: `Falar com Diego pelo WhatsApp`.
- Foco visível com o lime já adotado no site.
- Alvos de toque com mínimo de 48 × 48px.
- Não depender apenas de cor para indicar foco ou perfil ativo.
- Não reproduzir áudio nem vídeo automaticamente.

Com `prefers-reduced-motion: reduce`:

- remover pinagem prolongada;
- mostrar as seções no fluxo normal;
- remover parallax, máscaras em movimento e desenho progressivo;
- manter transições de opacidade opcionais abaixo de 150ms;
- apresentar a foto dos dois e o manifesto diretamente.

## 10. Performance

- LCP mobile abaixo de 2,5s em conexão 4G simulada.
- CLS abaixo de 0,1; reservar dimensões de todas as fotos.
- Imagem inicial responsiva, em AVIF/WebP, com preload apenas do recorte realmente visível.
- Fotos posteriores carregadas de forma preguiçosa.
- JavaScript específico da página com meta inicial inferior a 35KB gzip.
- Evitar listeners de scroll que leiam e escrevam layout no mesmo frame.
- A animação deve manter percepção de 60fps em aparelhos intermediários.
- Lighthouse mobile: Performance e Acessibilidade acima de 90.

## 11. SEO e metadados

**Title:** `Diego Sitonio e William Honorio — DW Imóveis JP`

**Description:** `Conheça os corretores da DW Imóveis JP e fale com quem vai acompanhar você na conquista do seu imóvel em João Pessoa.`

Criar uma imagem Open Graph com os dois corretores somente depois de receber a foto conjunta e
a autorização de uso. A página herda a política atual de `noindex` enquanto o conteúdo for DEMO.

## 12. Eventos de mensuração

Se houver analytics aprovado, registrar sem dados pessoais:

| Evento | Momento |
|---|---|
| `collaborators_story_complete` | manifesto final fica visível pela primeira vez |
| `broker_whatsapp_click` | clique em CTA individual |
| `broker_instagram_click` | clique em Instagram profissional |

Propriedades permitidas: `broker_slug`, `section` e `viewport_group`. Não enviar nome, telefone,
mensagem ou qualquer dado digitado pelo usuário.

## 13. Critérios de aceite

- [ ] Diego Sitonio e William Honorio recebem o mesmo peso visual e narrativo.
- [ ] A abertura comunica o conceito sem exigir scroll para ser compreendida.
- [ ] O scroll conduz as histórias na ordem Diego → William → encontro.
- [ ] A linha verde conecta as cenas e termina em uma forma abstrata de casa.
- [ ] A animação responde ao scroll sem bloquear, inverter ou acelerar artificialmente a página.
- [ ] Todo o conteúdo continua legível com JavaScript desabilitado.
- [ ] `prefers-reduced-motion` oferece uma versão estática completa.
- [ ] Mobile não usa hover e não exige mais de um toque para abrir o WhatsApp.
- [ ] Cada CTA identifica e contata o corretor correto.
- [ ] Nenhum dado biográfico ou profissional foi inventado.
- [ ] Fotos publicadas possuem autorização de uso de imagem.
- [ ] Contraste, foco e alvos de toque atendem às regras do handoff.
- [ ] A página passa em build, TypeScript e Biome.
- [ ] Lighthouse mobile fica acima de 90 em performance e acessibilidade.

## 14. Conteúdo pendente da DW

| Prioridade | Item | Diego | William |
|---|---|---|---|
| Bloqueia publicação | CRECI real | pendente | pendente |
| Bloqueia publicação | WhatsApp ou código de atribuição | pendente | pendente |
| Bloqueia publicação | Retrato autorizado | pendente | pendente |
| Bloqueia publicação | Autorização de uso de imagem | pendente | pendente |
| Bloqueia conteúdo | História em 3–5 fatos | pendente | pendente |
| Bloqueia conteúdo | Frase pessoal | pendente | pendente |
| Necessário | Cargo/especialidade | pendente | pendente |
| Recomendado | Instagram profissional | pendente | pendente |
| Bloqueia cena final | Foto dos dois juntos + autorização | pendente | pendente |

## 15. Fora do escopo

- cadastro, login ou área interna;
- agenda integrada;
- formulário de captação;
- chat próprio;
- listagem de imóveis;
- biografia longa;
- ranking ou comparação entre corretores;
- WebGL, vídeo de fundo ou trilha sonora;
- publicação enquanto houver conteúdo profissional fictício.

## 16. Ordem recomendada de implementação

1. receber e validar conteúdo e direitos das imagens;
2. montar a versão sem animação com semântica e responsividade completas;
3. implementar a abertura dividida;
4. ligar a progressão Diego → William ao scroll;
5. criar a transição para a foto conjunta e o traço da casa;
6. adicionar microinterações dos perfis;
7. implementar movimento reduzido;
8. testar em Safari iOS e Chrome Android reais;
9. medir performance e ajustar imagens/animações;
10. revisar texto, contatos, CRECI e atribuição antes de liberar indexação.


### Configuração do Vercel Analytics

A instalação foi autorizada por Gabriel. A coleta fica desativada por padrão e só é
renderizada quando `VERCEL_ENV=production` e `ANALYTICS_APROVADO=true` no build.
Ativar essa configuração após concluir a divulgação de privacidade e definir a
política de consentimento aplicável. Previews não iniciam coleta.
