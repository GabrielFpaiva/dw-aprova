# Task 130.6 · Aba Tráfego e a coluna dela na esteira

Task: https://app.clickup.com/t/1dfutbf4c4h · Supertask 130: https://app.clickup.com/t/1dfutbf4c4a
Desenho: anexos `05-trafego.png` e `01-esteira.png` da task. Continua as specs da 130.1 e da 130.2.

## Por quê

A DW paga anúncio e não sabe o que ele traz. A gerente precisa ver, por campanha, quanto saiu e quantos contatos, leads,
visitas e contratos voltaram, sem abrir o Gerenciador de Anúncios.

**Seria um fracasso, mesmo funcionando:** um custo que parece certo e está errado, porque um lead sem ligação sumiu da
conta ou porque o gasto está velho e a tela não diz.

## O que entra

- A aba **Tráfego** em `/dwhub/leads/trafego`, no computador e no celular, só para a gerente.
- Na esteira, a coluna **Tráfego** e, no resumo, "Investido em anúncios" e "Custo por lead".
- O nome da campanha no cartão da pessoa. Na leitura do lead aberto, o nome e o custo por lead.
- As tabelas que guardam o que a Meta informa e a interface que a lê, com um mock.

## O que não entra

- Criar, pausar ou mudar campanha. O Hub só lê.
- As abas Duda (130.5) e Corretores (130.4).
- A tela do lead aberto (130.3). Aqui muda só a resposta da API.
- O pen e a régua, dispensados.

## Decisões do Gabriel (27 e 28/12)

- **O custo usa todo o gasto da conta, menos o das campanhas de WhatsApp** (mudou em 31/12), inclusive o da campanha de
  seguidores. O filtro de campanha mostra sem ela.
- **Nome limpo no Hub:** saem os colchetes do começo e a data do fim. "[IA] [DW] [DIRECT] Porto Resort - video -
  16/12/2026" vira "Porto Resort - video". O nome completo aparece ao passar o mouse.
- **A leitura da Meta roda de hora em hora.**
- **Sem pen e sem régua.** Ele aprova pelas imagens do Storybook, no computador e no celular.

## Abordagens

1. **Ligar na leitura (recomendada).** O banco guarda campanhas, anúncios e gasto por dia. A ligação entre o lead e a
   campanha é calculada a cada leitura, por uma função pura. O lead antigo se liga sozinho quando a Meta for lida pela
   primeira vez, e corrigir a regra corrige o passado. Custo: a conta é refeita a cada abertura.
2. **Gravar a campanha no lead.** Leitura mais simples, mas o lead que chega antes de a Meta ser lida nasce sem ligação e
   precisa de um acerto depois.
3. **Perguntar à Meta ao abrir a tela.** Não guarda nada, mas a tela cai junto com a Meta. A task proíbe.

## Duas entregas

1. **Esta PR, sem a chave:** tabelas, ligação, API, aba e coluna, com o mock nos testes e nas stories. A migration só
   cria tabelas. Nada lê a Meta em produção.
2. **Quando a chave `ads_read` chegar ao cofre:** a leitura de verdade e a rotina de hora em hora. A migration da rotina
   mexe no agendador e espera o ok do Gabriel. Aí se conferem o gasto com o Gerenciador, o fuso da conta e os links dos
   anúncios no ar.

**O que a conta mostrou na segunda entrega (28/12):**

- Conta em real, fuso de São Paulo. A soma por campanha é igual ao total da conta: R$ 3.240,22 desde novembro e
  R$ 2.010,26 em dezembro, até o dia 28.
- **"No ar"** é a campanha ativa com pelo menos um anúncio ativo num conjunto que não acabou. A Meta mantém a campanha
  ativa depois do fim dos conjuntos.
- A Meta esconde o que foi arquivado se a leitura não o pedir. A rotina pede, nas campanhas, nos anúncios e no gasto. No
  gasto pede também o das apagadas; nenhuma teve gasto até agora, então esse caso não foi visto na prática.
- A rotina roda no minuto 5 de cada hora (`POST /rotinas/leitura-da-meta`, migration `0090`), com `META_ADS_TOKEN` na API.
- **88% do gasto de dezembro (R$ 1.769,13) é de campanhas de WhatsApp**, e o contato que chega por elas não deixa sinal de
  anúncio no Hub. Por isso, em 31/12, o Gabriel as tirou do custo por lead. Os custos por visita e por contrato seguem a
  mesma conta. São as que têm `[WPP]` ou `[WHATSAPP]` no nome: sem a marca, a campanha entra no custo.

A task só fecha com as duas. Até a segunda, a aba mostra contatos, leads, visitas e contratos; no lugar do dinheiro, um
traço e o aviso "Ainda sem os dados da Meta". Todo lead de anúncio aparece em "Campanha não identificada".

## O que é um lead de anúncio

Lead com pelo menos um destes sinais:

- **Duda:** `lead.anuncio` começa com o id do anúncio (`id · título`) e o lead não tem `link`.
- **Página:** o lead tem `link`, e `campanha` ou `anuncio` é um id (só números, 6 dígitos ou mais), ou o link traz
  `utm_medium=paid_social`.

O link da bio ou de um corretor, com UTM em palavras, não é anúncio.

**A campanha dele:** primeiro o anúncio, pelo id; se a Meta não o conhece, a campanha, pelo id. Sem nenhum dos dois,
"Campanha não identificada", que entra nos totais e tem linha própria na tabela.

**Limites conhecidos:**

- Quando a Meta não manda o id do anúncio à Duda (já aconteceu com o reel do Porto Resort), nada no lead diz que veio de
  anúncio. Ele fica fora da conta, e o custo por lead sai maior do que o real.
- Quem já era lead e clica num anúncio não vira lead novo: vale a primeira origem.
- Lead e conversa apagados pela guarda de 12 meses saem dos números antigos.

## Os números

O período é um mês civil de Fortaleza, com o seletor da esteira. No mês corrente a tela diz "1 a 28 de dezembro".

| Número | Conta |
|---|---|
| Investido | o gasto dos dias do mês, de todas as campanhas |
| Contatos | conversas do Instagram com anúncio, começadas no mês, mais os leads da página no mês |
| Leads | leads de anúncio que chegaram no mês |
| Visitas | desses leads, quantas pessoas já fizeram ao menos uma visita, depois de chegar |
| Contratos | desses leads, quantas pessoas já assinaram, depois de chegar, com o contrato não cancelado |
| Custos | o investido dividido por cada um. No total, sem as campanhas de WhatsApp: nem o gasto, nem quem se ligue a elas. A tela diz quanto ficou de fora. Com o filtro numa delas, o custo é o dela |

- Visitas e contratos contam até hoje, mesmo fora do mês: um lead de dezembro que assina em janeiro conta em dezembro. A
  tela diz: "Visitas e contratos de quem chegou em dezembro, contados até hoje". Por isso eles não batem com "Contratos no
  mês" da esteira.
- Visita marcada que não aconteceu não conta.
- Divisão por zero vira texto: "sem lead", "sem visita", "sem contrato". Gasto sem leitura vira traço, nunca R$ 0.

## A aba

- Filtro de campanha e seletor de mês, na URL. O filtro vale para a tela toda.
- Quatro números no alto, a tabela de campanhas, "Leads por dia" (Duda e página do anúncio) e "Do contato ao contrato".
- A tabela traz as campanhas com gasto, contato ou lead no mês e as que estão no ar, por gasto, da maior para a menor. A
  não identificada fica por último, com traço no gasto e nos custos.
- A hora da última leitura aparece sempre. Com mais de 3 horas, vira aviso: "Dados da Meta de 27/12, às 14h".
- Imagem da campanha: a miniatura da Meta. Sem ela, ou se falhar, um ícone.
- "Leads por dia" tem os mesmos números em texto para o leitor de tela. A cor não é o único sinal: a legenda diz os totais.
- Celular: os números em duas colunas, cada campanha vira um cartão e os gráficos ocupam a largura.
- Estados: esqueleto, erro com "Tentar de novo", mês sem nada e filtro sem ninguém.

## A esteira

- A coluna Tráfego é a primeira, com as campanhas no ar: nome, gasto e leads do mês, e o custo por lead. O número grande
  é quantas estão no ar. Elas não entram em "Parados" nem abrem nada.
- Com filtro de corretor ou de origem, a coluna e os dois números do resumo somem: o gasto não se divide por corretor. É o
  que a meta já faz com o filtro de origem.
- Sem nenhuma leitura da Meta, também não aparecem.
- No celular, Tráfego é a primeira etapa da barra, e a tela continua abrindo na Triagem.
- No cartão da pessoa, o nome da campanha entra no lugar do título do anúncio quando há ligação. Sem ela, fica como hoje.

## API

- `GET /hub/gerente/trafego`, com `mes` e `campanha`, só `GERENTE`. Mês futuro ou malformado é 400. Nenhum dado de pessoa
  sai nela.
- A leitura da esteira ganha `trafego` (ou nulo) e, na origem do cartão, o nome da campanha.
- `GET /leads/:id/aberto` ganha a campanha: o nome para quem já lê o lead, e o custo por lead **só para a gerente**. O
  custo é o da campanha no mês em que o lead chegou.
- Agregado novo `trafego`, no padrão da `jornada`. A função que liga, conta e soma é pura, com o relógio como argumento.

**Tabelas novas**, com RLS e sem mexer em nenhuma existente: `campanha_de_anuncio` (id, nome, situação, imagem),
`anuncio_da_meta` (id, campanha), `gasto_diario` (campanha, dia, centavos) e `leitura_da_meta` (uma linha, com a hora da
última leitura completa).

**A interface `LeitorDeAnuncios`** devolve campanhas, anúncios e gasto por dia desde uma data. A gravação é uma transação
só: se a leitura falha no meio, fica tudo como estava, com a hora antiga. Cada leitura refaz os últimos 35 dias, porque a
Meta corrige o gasto depois. A primeira busca 13 meses, o alcance do seletor.

## Como se prova

- A função: cada sinal de anúncio e cada falso positivo (bio, corretor); a ligação pelo anúncio, pela campanha e sem
  nenhuma; o mês em Fortaleza na virada; visita e contrato antes da chegada, cancelados e no mês seguinte; divisão por
  zero.
- Com banco: um lead do FGTS cai na linha da campanha; a soma das linhas bate com o total; a gravação que falha não muda
  nada; o corretor recebe 403 e não vê custo no lead aberto.
- Site: nome limpo, textos sem dado, aviso de dado velho, filtros na URL, esteira com e sem filtro.
- E2e em 1440 e 390 px, com `PLAYWRIGHT_PORT=3172`.
- Imagens do Storybook nas duas larguras, aprovadas pelo Gabriel.

## Fica com quem constrói

Nomes de arquivos e classes, formato das consultas e medidas dentro da escala do Hub. A 130.5 mexe nas mesmas abas e na
esteira: quem mesclar depois ajusta o conflito.
