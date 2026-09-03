# Especificação — página de dúvidas frequentes da DW Imóveis JP

**Status:** pronta para design e implementação

**Rota:** `/duvidas`

**Formato:** FAQ simples, com respostas visíveis

**Objetivo primário:** responder as principais dúvidas de quem busca o primeiro imóvel

**Objetivo secundário:** encaminhar ao WhatsApp as perguntas que dependem da situação do cliente

## 1. Resultado esperado

A página deve dar respostas rápidas, claras e honestas sobre o processo de compra de um imóvel.
Ela não deve parecer uma central jurídica nem tentar explicar todas as regras de financiamento.

Ao terminar a leitura, a pessoa deve:

- entender os pontos básicos do atendimento;
- saber que entrada, benefício, aprovação e parcela dependem de análise;
- sentir segurança para falar com um corretor;
- conseguir iniciar essa conversa sem procurar o contato em outra página.

## 2. Princípios

1. **Perguntas reais.** Priorizar o que as pessoas perguntam antes do primeiro contato.
2. **Linguagem familiar.** Escrever como quem explica o processo a um parente pela primeira vez.
3. **Sem promessas.** Não garantir aprovação, ausência de entrada, valor de benefício ou prazo fixo.
4. **Resposta primeiro.** A primeira frase deve responder diretamente à pergunta.
5. **Contato contextual.** Quando a resposta depender de análise, explicar isso e oferecer ajuda.
6. **Leitura sem barreira.** As respostas ficam abertas; ninguém precisa clicar para descobrir informação básica.

## 3. Estrutura da página

```text
Barra de navegação clara
└── Introdução curta
    └── Lista de perguntas e respostas
        └── CTA: ainda ficou com dúvida?
            └── Rodapé ou encerramento institucional
```

Não usar busca, categorias, paginação ou filtros nesta primeira versão. Com até dez perguntas,
esses controles aumentam a complexidade sem melhorar a descoberta.

## 4. Cabeçalho da página

### Eyebrow

`DÚVIDAS FREQUENTES`

### Título

> Comprar seu imóvel pode ser mais simples.

### Texto de apoio

> Reunimos as respostas das perguntas que mais recebemos. Se a sua situação for diferente,
> fale com a nossa equipe — cada caso precisa ser avaliado com cuidado.

### Composição

- fundo bege quente;
- conteúdo alinhado à esquerda dentro da shell do site;
- título com largura máxima de 760px;
- um detalhe linear verde pode acompanhar o eyebrow;
- sem fotografia ou ilustração grande: o conteúdo deve começar acima da dobra;
- a navegação marca `Dúvidas` com `aria-current="page"`.

## 5. Lista de FAQ

### 5.1 Apresentação visual

Cada item ocupa uma linha ou bloco separado por divisória. A pergunta tem peso 700 e a resposta
aparece logo abaixo, com largura confortável de leitura.

No desktop:

- número à esquerda (`01`, `02`, `03`...);
- pergunta em uma coluna intermediária;
- resposta na coluna principal;
- divisor horizontal entre os itens.

No mobile:

- número acima da pergunta;
- resposta imediatamente abaixo;
- espaçamento de 24–32px entre itens;
- nenhuma informação depende de hover.

Não usar cards brancos repetidos, sombras fortes ou ícones de `+` e `−`. A lista editorial é mais
simples, mais leve e mantém todas as respostas visíveis, conforme as regras de público do projeto.

### 5.2 Perguntas e respostas — texto-base

As respostas abaixo são copy preliminar. A DW deve validar condições comerciais e operacionais
antes da publicação.

#### 01. Preciso dar entrada para comprar meu imóvel?

Depende da sua renda, do imóvel escolhido e das condições do financiamento. Benefícios e recursos
como o FGTS podem ajudar na composição, mas não é correto prometer compra sem entrada para todas
as pessoas. Um corretor pode avaliar o seu caso e explicar as possibilidades.

#### 02. Posso usar meu FGTS?

Em muitos casos, o FGTS pode ser usado na compra do imóvel, desde que o comprador e a operação
atendam às regras aplicáveis. A equipe verifica sua situação e orienta quais documentos serão
necessários.

#### 03. Quem está com o nome negativado pode financiar?

Restrições no CPF podem dificultar a aprovação do financiamento. Como cada situação é diferente,
o melhor caminho é conversar com um corretor para entender o que precisa ser regularizado antes de
seguir.

#### 04. Como sei se posso participar do Minha Casa Minha Vida?

O enquadramento depende de critérios como renda familiar, situação do comprador e características
do imóvel. A equipe faz uma avaliação inicial e explica quais possibilidades fazem sentido para o
seu perfil.

#### 05. Qual renda preciso ter?

Não existe um único valor que sirva para todos. A renda necessária varia conforme o imóvel, a
composição familiar, o financiamento e as condições disponíveis. É possível fazer uma análise
inicial antes de escolher o imóvel.

#### 06. Posso juntar minha renda com a de outra pessoa?

Dependendo das regras da operação, pode ser possível compor renda com outra pessoa. O corretor deve
confirmar quem pode participar e quais documentos serão exigidos no seu caso.

#### 07. Quais documentos preciso apresentar?

Normalmente são solicitados documentos de identificação, comprovantes de renda, residência e
informações sobre estado civil. A lista exata varia conforme o perfil do comprador e a etapa da
análise. A equipe envia a relação correta antes de você separar os documentos.

#### 08. Quanto tempo demora a análise?

O prazo varia conforme a documentação, a instituição responsável e a situação de cada cliente. A
equipe acompanha o processo e informa quando houver alguma pendência ou atualização.

#### 09. O atendimento da DW tem algum custo?

O atendimento e a orientação inicial da DW não têm custo para o cliente. Antes de avançar, a equipe
também deve explicar com clareza os custos que podem fazer parte da compra do imóvel.

#### 10. Já preciso escolher um imóvel para falar com vocês?

Não. Você pode começar entendendo sua situação e as possibilidades disponíveis. Depois da avaliação
inicial, a equipe ajuda a encontrar imóveis compatíveis com o seu momento e sua renda.

## 6. CTA final

### Título

> Ainda ficou com alguma dúvida?

### Texto

> Conte sua situação para a nossa equipe. A gente explica o próximo passo sem complicação.

### Ação primária

`Tirar dúvida no WhatsApp`

Mensagem sugerida:

```text
Olá! Vim pela página de dúvidas da DW Imóveis JP e gostaria de entender melhor como funciona a compra do meu imóvel.
```

O CTA usa o degradê verde oficial, tem altura mínima de 54px e deve indicar no nome acessível que
o destino é o WhatsApp.

## 7. Comportamento e movimento

A página é deliberadamente simples. O movimento não pode atrasar o acesso às respostas.

- cabeçalho entra com deslocamento vertical de até 16px e fade de 350–500ms;
- itens podem aparecer em pequenos grupos conforme entram na viewport;
- atraso máximo de 50ms entre pergunta e resposta;
- nenhuma resposta começa oculta;
- sem parallax, seção sticky, animação contínua ou captura de scroll;
- links e divisores têm transições discretas de até 180ms.

Com `prefers-reduced-motion: reduce`, remover deslocamentos e apresentar todo o conteúdo imediatamente.

## 8. Responsividade

### Desktop — 1024px ou mais

- largura total limitada pela shell existente;
- título e introdução ocupam no máximo oito colunas visuais;
- FAQ usa composição de três colunas: número, pergunta e resposta;
- resposta com largura máxima aproximada de 620px.

### Tablet — 768px a 1023px

- número permanece em coluna estreita;
- pergunta e resposta podem compartilhar uma única coluna;
- manter pelo menos 32px de espaço vertical por item.

### Mobile — até 767px

- uma coluna;
- título entre 36 e 44px, conforme o espaço;
- corpo mínimo de 17px;
- respostas sempre abertas;
- CTA em largura total;
- respeitar `env(safe-area-inset-*)`.

Viewports obrigatórios de teste: 360×800, 390×844, 768×1024, 1024×768 e 1440×900.

## 9. Acessibilidade

- Usar uma lista semântica de seções com títulos em ordem correta.
- Cada pergunta deve ser um `h2` ou `h3`, conforme a hierarquia final da página.
- Não usar acordeão se as respostas forem sempre visíveis; evitar semântica de botão desnecessária.
- Contraste mínimo de 4,5:1 para texto normal.
- Alvos interativos com pelo menos 48×48px.
- Foco visível usando o lime da identidade.
- Links precisam fazer sentido fora do contexto; preferir `Tirar dúvida pelo WhatsApp`.
- Termos técnicos inevitáveis, como FGTS e CPF, devem ser explicados no próprio texto.
- A leitura e a ordem do DOM devem coincidir com a ordem visual.

## 10. Conteúdo e regras editoriais

- Não prometer aprovação de financiamento.
- Não prometer compra sem entrada.
- Não publicar valor fixo de subsídio, faixa de renda ou taxa sem fonte e data de revisão.
- Não afirmar que toda pessoa pode usar FGTS ou compor renda.
- Não dar prazo garantido para análise ou entrega.
- Não pedir CPF, renda ou documentos dentro desta página.
- Não usar expressões como `aprovação garantida`, `benefício certo` ou `última chance`.
- Preferir frases curtas, voz ativa e palavras conhecidas.
- Toda resposta deve ser revisada pela DW antes da liberação da indexação.

## 11. Modelo de conteúdo

Manter o FAQ como dados fora do JSX visual para facilitar revisão e futura atualização:

```ts
type DuvidaFrequente = {
  id: string
  pergunta: string
  resposta: string
}
```

Não é necessário criar CMS, endpoint ou dependência externa nesta versão.

## 12. SEO e metadados

**Title:** `Dúvidas frequentes sobre seu imóvel — DW Imóveis JP`

**Description:** `Tire dúvidas sobre entrada, FGTS, renda, documentos e análise para comprar seu imóvel em João Pessoa.`

Se for usado dado estruturado `FAQPage`, o conteúdo estruturado deve ser idêntico ao texto visível e
só deve ser publicado depois da revisão final das respostas. A página segue a política atual de
`noindex` enquanto houver conteúdo não validado.

## 13. Performance

- A página deve funcionar majoritariamente como Server Component.
- Não adicionar biblioteca de acordeão ou animação.
- Evitar JavaScript no FAQ; o CTA é um link comum.
- LCP mobile abaixo de 2,5s.
- CLS abaixo de 0,1.
- Lighthouse mobile acima de 90 em performance e acessibilidade.

## 14. Critérios de aceite

- [ ] As dez perguntas aparecem em uma única página e na ordem definida.
- [ ] Todas as respostas estão visíveis sem clique.
- [ ] O conteúdo usa linguagem simples e não faz promessas de aprovação ou benefício.
- [ ] A primeira frase de cada resposta responde diretamente à pergunta.
- [ ] A página possui CTA funcional para o WhatsApp.
- [ ] O CTA abre com a mensagem contextual definida.
- [ ] O item `Dúvidas` aparece ativo na navegação.
- [ ] A página funciona de 360px a 1440px sem rolagem horizontal.
- [ ] A ordem semântica acompanha a ordem visual.
- [ ] Movimento reduzido é respeitado.
- [ ] Conteúdo financeiro e operacional foi validado pela DW.
- [ ] Metadados estão preenchidos.
- [ ] Build, TypeScript e Biome passam sem erros.
- [ ] Lighthouse mobile fica acima de 90 em performance e acessibilidade.

## 15. Pendências para a DW

| Item | Motivo | Estado |
|---|---|---|
| Confirmar se o atendimento inicial é gratuito | afirmação comercial | pendente |
| Validar as dez respostas | precisão operacional e financeira | pendente |
| Confirmar o número de WhatsApp | conversão | pendente |
| Confirmar distribuição ou atribuição de corretor | comissão e atendimento | pendente |
| Informar outras perguntas recorrentes | priorização do conteúdo | pendente |
| Aprovar a mensagem inicial do WhatsApp | operação | pendente |

## 16. Fora do escopo

- FAQ em acordeão;
- busca e filtros;
- chatbot;
- formulário de documentos;
- simulador de financiamento;
- valores ou condições personalizados;
- respostas jurídicas extensas;
- painel administrativo ou CMS;
- depoimentos e listagem de imóveis.
