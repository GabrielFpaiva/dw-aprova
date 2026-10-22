> ⚠️ **Este arquivo quase foi apagado em 23/09, e volta porque os itens continuam abertos.**
>
> A premissa do apagamento era que as pendências já tinham sido resolvidas com a DW. O código
> diz o contrário. O CRECI já foi resolvido (21/10, decisão do Gabriel: `CRECI-PB 2067-J`, em
> `packages/site/lib/conteudo.ts`, §1 abaixo). Ainda há a linha 132 com `https://wa.me/5583900000000`,
> número inventado, e os depoimentos e imóveis de demonstração. O projeto `dwimoveisjp` está
> deployado na Vercel.
>
> Enquanto esses valores estiverem no código, esta lista fica.

# Landing dwimoveisjp — o que precisamos da DW

**Data:** 2026-09-02
**Responsável técnico:** Pablo · **Revisor:** Gabriel
**Spec:** `docs/superpowers/specs/2026-09-02-landing-dwimoveisjp-design.md`

O protótipo da dobra está pronto e navegável. Tudo abaixo é **conteúdo que só a DW tem** —
nenhuma linha de código resolve. Enquanto não chegar, a página roda com dado de
demonstração inventado por nós, e **nada disso pode ir ao ar**.

Marcamos com 🔴 o que é risco jurídico ou de conformidade, e 🟡 o que trava qualidade.

---

## ✅ 1. Registro do CRECI — resolvido em 21/10/2026

**Hoje na página:** `CRECI-PB 2067-J`, número real da DW Imóveis JP no CRECI-PB. Decisão do Gabriel
em 21/10 (`lib/conteudo.ts`, teste em `components/landing/Fecho.test.tsx`).

Anúncio de imóvel no Brasil exige o registro do CRECI visível. O número inventado que estava na página saiu.

---

## 🔴 2. Depoimentos de clientes

**Hoje na página:** três depoimentos escritos por nós, atribuídos a "Maria de Souza",
"José e Ana" e "Luciana Alves", com bairros e valores inventados.

Colocar palavra na boca de cliente em material de venda é problema jurídico, não licença
criativa. Os textos atuais servem só para dimensionar o layout.

**Precisamos:**

- Depoimentos reais, com nome e bairro de quem falou
- Autorização de uso de imagem e depoimento **assinada** por cada pessoa
- Se a autorização de alguém não sair, a pessoa não entra — montamos com menos depoimentos

---

## 🔴 3. Fotos

**Hoje na página:** fotos de banco de imagem genérico.

Um alerta prático: buscar "apartamento" em banco de imagem devolve majoritariamente
padrão alto — casa com piscina, sala de luxo. É o sinal **oposto** do Minha Casa Minha
Vida e desqualifica a página para quem estamos falando.

**Precisamos:**

- Fachadas de empreendimentos entregues em João Pessoa
- Interiores de unidades reais, não decorados de alto padrão
- Fotos de clientes, com a mesma autorização assinada do item 2

---

## 🔴 4. Empreendimentos e valores

**Hoje na página:** três empreendimentos girando no card. Apenas o primeiro veio do
arquivo de design; os outros dois foram inventados para dar movimento.

| Nome exibido | Origem |
|---|---|
| Residencial Jardim Sul — Mangabeira — R$ 620/mês | do arquivo de design, ainda a confirmar |
| Residencial Parque Valentina — R$ 580/mês | **inventado** |
| Residencial Alto do Cristo — R$ 640/mês | **inventado** |

**Precisamos**, para cada empreendimento que aparecer: nome, bairro, número de quartos,
metragem, situação da obra, previsão de entrega, se aceita FGTS, e a **parcela mensal
estimada**.

Regra que o texto respeita e precisa continuar respeitando: só parcela mensal estimada,
nunca preço total, e nunca "sem entrada" como promessa geral.

---

## 🔴 5. Construtoras parceiras

**Hoje na página:** a **BSN Construções** com a logo real que vocês enviaram, alternando
com uma "Construtora Aurora" — que **não existe**, foi criada só para demonstrar a
animação de troca.

**Precisamos:**

- Confirmação de que a DW pode exibir a marca da BSN no site
- Logos das demais parceiras, em PNG ou SVG com fundo transparente
- A lista fechada de quem entra

Enquanto houver só uma parceira, a animação fica parada — ela liga sozinha a partir da
segunda.

---

## 🔴 6. Vídeo da dobra

**Hoje na página:** um vídeo do YouTube usado como teste.

**Precisamos:**

- Confirmação de quem é o dono do vídeo. Se for de terceiro, não pode ser fundo do site
- Preferencialmente o **arquivo original** (mp4 e webm), para hospedar junto com o site em
  vez de depender do YouTube

Três coisas que a filmagem precisa respeitar, e que valem para quem for gravar:

1. O vídeo aparece com **78% do brilho**, para o texto branco por cima manter contraste
   legível. Material escuro vira borrão — céu aberto e fachada clara funcionam melhor.
2. Movimento **lento**, plano único. Corte rápido atrás de texto atrapalha a leitura, e o
   público inclui pessoas mais velhas.
3. Precisa funcionar cortado em formatos diferentes, de tela larga a celular em pé.

---

## 🟡 7. Dados institucionais do rodapé

**Hoje na página:** todos placeholder.

**Precisamos:** CNPJ, endereço completo, telefone de atendimento e horário de funcionamento.

---

## 🟡 8. WhatsApp e corretores

O botão principal da dobra abre o WhatsApp.

**Precisamos:** o número que recebe esses contatos, e se é fixo ou se distribui entre
corretores.

Há uma regra no design do aplicativo que vale para a landing: link com código de corretor
prende o cliente àquele corretor. A página já repassa esse código adiante — se ela for
divulgada com código e ele se perder, o corretor perde a comissão. Precisamos saber quais
códigos existem para testar.

---

## 🟡 9. Política de privacidade

O rodapé aponta para uma página que ainda não existe. Ela é obrigatória, e no caso do
aplicativo envolve coleta de documento com foto e imagem facial — o que exige texto
jurídico de verdade, não modelo genérico.

**Precisamos:** o texto, redigido por quem responde juridicamente pela DW.

---

## 🟡 10. Uma dúvida de nomenclatura

A faixa de logos está rotulada como **"Construtoras parceiras"**, porque a BSN é
construtora. Se a lista vai misturar construtoras e corretoras, o rótulo correto é
**"Parceiras"**.

**Precisamos:** confirmar o que entra.

---

## 🔴 11. Liberar a indexação no lançamento

A landing está com **indexação desligada por padrão**: `robots.txt` bloqueia todos os
buscadores e cada página envia `noindex`. Isso é proposital — enquanto os itens acima não
chegarem, indexar significa publicar empreendimentos inventados e depoimentos de
demonstração em nome da DW, com o Google guardando cópia.

**No lançamento**, com as pendências resolvidas, ligar em produção:

```
NEXT_PUBLIC_INDEXAR=true
NEXT_PUBLIC_SITE_URL=https://dwimoveisjp.com.br
```

A variável fica **apenas em produção**. Preview de pull request tem URL pública e não pode
ser indexado, ou o Google passa a mostrar a versão de teste no lugar do site.

---

## 🔴 12. Comprovação do correspondente Caixa

**Hoje na página:** `/como-funciona` afirma que a DW é correspondente da Caixa.

Correspondente bancário é credenciamento formal sob a Resolução CMN 4.935, não jeito de
falar. A afirmação é o que sustenta o argumento de que a DW instrui o financiamento sem
terceirizar o cliente, e é do mesmo peso do CRECI: dita sem contrato, é afirmação falsa de
credenciamento.

**Precisamos:** o contrato de correspondente com a Caixa, e sob qual CNPJ ele está.

Se o contrato for de um parceiro e não da DW, o texto muda de "somos correspondente" para
"trabalhamos com um correspondente", e o primeiro dos três passos muda junto.

---

## 🟡 13. Dados das quatro formas de atendimento

**Hoje na página:** `/como-funciona` diz que há corretor que vai até o cliente, plantão nos
empreendimentos, escritório e WhatsApp. Nenhum dos quatro tem número.

**Precisamos:**

- Até onde o corretor se desloca
- Em quais empreendimentos há plantão, e em que dias
- Endereço e horário do escritório, que é o mesmo dado do item 7
- A janela real de atendimento do WhatsApp, incluindo fim de semana
- Confirmação de que as quatro formas existem mesmo. Se não houver plantão, a página está
  afirmando uma coisa que não acontece, e a frase sai
- Onde o endereço vai aparecer: o site ainda não tem rodapé, então hoje não há lugar para
  exibi-lo. Enquanto não houver, a página diz que o corretor passa o endereço por mensagem

---

## Resumo

| # | Item | Bloqueia |
|---|---|---|
| 1 | Número do CRECI | 🔴 conformidade |
| 2 | Depoimentos + autorizações assinadas | 🔴 jurídico |
| 3 | Fotos reais | 🔴 jurídico e qualidade |
| 4 | Empreendimentos e parcelas | 🔴 informação ao consumidor |
| 5 | Parceiras e autorização de marca | 🔴 comercial |
| 6 | Vídeo e sua titularidade | 🔴 direito autoral |
| 7 | CNPJ, endereço, telefone, horário | 🟡 |
| 8 | WhatsApp e códigos de corretor | 🟡 |
| 9 | Política de privacidade | 🟡 obrigatória para publicar |
| 10 | "Construtoras" ou "Parceiras" | 🟡 |
| 11 | Ligar a indexação no lançamento | 🔴 depende dos itens acima |
| 12 | Contrato de correspondente Caixa | 🔴 conformidade |
| 13 | Dados das quatro formas de atendimento | 🟡 |

**Nada aqui impede o desenvolvimento continuar** — a página funciona com os placeholders.
Mas os sete itens em 🔴 impedem publicar.
