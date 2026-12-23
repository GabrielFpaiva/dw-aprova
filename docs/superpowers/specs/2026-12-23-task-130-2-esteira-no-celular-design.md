# Task 130.2 · Esteira de leads no celular

Task: https://app.clickup.com/t/1dfutbf4c4c · Supertask 130: https://app.clickup.com/t/1dfutbf4c4a
Desenho: anexo `06-celular-esteira.png` da task. Continua a spec
`2026-12-22-task-130-1-esteira-no-computador-design.md`, que segue valendo no que este documento não muda.

## Por quê

A gerente usa o Hub também pelo celular. Hoje, em 390 px, as colunas rolam de lado e o primeiro cartão só aparece no
meio da página. Ela precisa ver uma etapa inteira de cada vez e mandar o lead novo a um corretor dali mesmo.

## O que entra

- Até 900 px, uma etapa por vez, escolhida numa barra no alto que rola de lado.
- "Enviar ao corretor" nos cartões da Triagem e nos que estão com a distribuição automática, com o diálogo que já existe.
- A data da visita em todo cartão da coluna Visita, no celular e no computador.

## O que não entra

- O botão "Ver" e qualquer link no cartão (130.3).
- "Enviar ao corretor" no computador.
- A etapa Duda (130.5) e a Tráfego (130.6).
- Migration e rota nova.

**Seria um fracasso, mesmo funcionando:** a gerente ler números recortados por um filtro que ela não vê, ou o envio
pela esteira se comportar diferente do envio pela Lista.

## Decisões do Gabriel (23/12)

- **Sem "Ver" até a 130.3.** "Enviar ao corretor" ocupa a largura do cartão.
- **O topo é o do desenho:** título, etapas e cartões. No celular saem as abas Esteira/Lista, os filtros, o mês e o
  resumo. A gerente deixa de ter ali o caminho para a Lista; os avisos continuam abrindo a Lista, e as abas dela
  levam de volta à Esteira.
- **A mesma tela, adaptada por CSS.**
- **Sem pen e sem régua nesta task:** o limite do plano do pen.dev continua atingido. O desenho entra depois.
- **O lead que está com a distribuição automática também se envia dali.** O cartão dele, na coluna Corretor, ganha o
  "Enviar ao corretor" no celular, com o mesmo aviso da Lista. O envio feito por uma gerente segue sem botão até o prazo
  dele acabar.
- Pedido anterior dele: na coluna Visita, o cartão mostra a data da visita.

## Abordagens

1. **A mesma tela por CSS (escolhida).** As cinco colunas já vêm na leitura: trocar de etapa não espera a API, a tela
   não pisca ao abrir e virar o aparelho funciona sozinho. Custo: o celular carrega partes que ficam escondidas.
2. **Uma tela separada para o celular.** Isola o código, mas só sabe a largura depois de carregar, e pisca. Toda
   mudança na esteira seria feita duas vezes.

## A tela, até 900 px

- O título continua "Leads", o mesmo do computador.
- A barra tem Triagem, Corretor, Visita, Crédito e Contrato, cada uma com o seu número. A escolhida fica em navy. Ao
  abrir a tela, a barra rola até ela, sem rolar a página.
- A etapa mora na URL (`etapa=visita`). Sem ela, ou com um valor desconhecido, abre a Triagem. Trocar de etapa
  substitui a entrada do histórico, como os filtros.
- A coluna escolhida ocupa a largura toda. O trilho verde e o título dela somem, porque a barra já diz a etapa e o
  número. "148 leads no mês", os cartões e o "mais N" ficam.
- O vencido é vermelho, com a borda, como no computador. O laranja do desenho não vale.
- O "+" do novo lead continua no canto e não cobre o último cartão no fim da rolagem.
- Etapas, "Enviar ao corretor", "mais N" e "Limpar" têm pelo menos 44 px de altura.
- Acima de 900 px, a tela da 130.1 não muda, fora o texto da visita. A barra de etapas não aparece, nem para o leitor
  de tela.

**Filtro escondido (proposta minha).** Se a URL traz corretor, origem ou um mês que não é o corrente, aparece acima das
etapas a linha "Filtro ativo" com o botão "Limpar", que tira os três. Ela aparece também quando a leitura falha: o
filtro pode ser a causa. Sem filtro, não aparece.

## Enviar ao corretor

- O botão aparece em todo cartão da Triagem que pode ser enviado, e não só no primeiro, como no desenho.
- **Quem pode:** a pessoa que tem lead na fila da gerente (`ESTADOS_NA_FILA_DO_GERENTE`) e não tem negociação viva. É a
  régua que o `EnviarLead` confere. O cliente antigo sem lead fica sem botão.
- **Em que coluna:** na Triagem e, em Corretor, só no cartão do lead que está com a distribuição automática. Nas outras
  colunas, nunca.
- **Exceção conhecida:** o contrato assinado e ainda não entregue também segura o lead, e a leitura não olha isso. O
  botão pode aparecer; a API recusa, e a tela explica.
- A leitura da esteira ganha `podeEnviar` em cada cartão, `paraEnviar` (corretores ativos e outras gerentes ativas) e
  `voce` (a própria gerente). A consulta de quem recebe é a da Lista, extraída para as duas.
- A leitura ganha também `comADistribuicao`: todos os leads que estão com a distribuição automática, com o responsável e
  o envio no formato da Lista. O filtro, o mês e o corte dos cartões não mexem nela.
- **A distribuição leva o lead com o diálogo aberto:** ele continua aberto e mostra o aviso, também com a Triagem cortada
  ou filtrada. Com o diálogo aberto, a esteira relê a cada 5 s, como a Lista; fechado, volta aos 30 s.
- O diálogo, as mensagens, o aviso e as recusas são os da Lista. A lógica de um envio sai de `LeadsConectada` para um
  hook usado pelas duas telas. O envio em lote fica onde está.
- O envio manda `responsavelEsperadoId`: `null` na Triagem, onde ninguém é responsável, e o responsável de hoje no lead
  que está com a distribuição. Se alguém assumiu o lead nesse meio tempo, a API recusa, e a tela relê e
  explica. O aviso da recusa sai na próxima ação: outra etapa, filtro, mês, "mais N", "Novo lead" ou novo envio.
- Depois do envio, a tela relê, o diálogo fecha com o aviso e o cartão passa para Corretor, com "Espera o aceite". A
  etapa à vista continua a mesma. O foco vai para a coluna, porque o botão que abriu o diálogo sumiu.
- **A coluna vem cortada.** Um lead que saiu dos primeiros cartões na releitura não saiu da fila: o diálogo só se fecha
  sozinho se a coluna veio inteira e sem filtro. Fora disso, quem decide é a API, no envio.
- Com a API de antes, sem os campos novos, o botão não aparece.

## A data da visita

| Situação | No prazo | Vencido |
|---|---|---|
| Marcada | Sexta, 18/12, às 10h (como hoje) | não vence |
| Passou sem resultado | Sexta, 18/12, às 10h. Falta o resultado | Sexta, 18/12, às 10h. Sem retorno há 3 dias |
| Realizada | Visitou sexta, 18/12. Falta negociar | Visitou sexta, 18/12. Sem novidade há 8 dias |

A API já manda a data (`quando`) nos três casos: muda só o texto do site.

## Como se prova

- API: `podeEnviar` em cada borda (lead novo, recusado, expirado, cliente sem lead, com responsável, com a distribuição,
  enviado por uma gerente); `comADistribuicao` sem o envio da gerente, o expirado e o lead com negociação viva, e igual
  com qualquer filtro ou corte; `paraEnviar` e `voce` iguais aos da Lista; corretor continua sem acesso.
- Site: a etapa na URL, os textos da tabela, a linha do filtro, o hook do envio com a coluna cortada, e o que ele lê
  com e sem `comADistribuicao`.
- Os testes da Lista passam sem mudar o que conferem: a extração não altera o comportamento dela.
- E2e em 390 px: nada passa da largura; enviar sem sair da esteira; a etapa continua ao sair e voltar; altura mínima de
  44 px. O e2e da 130.1 que confere as colunas rolando de lado em 390 px dá lugar a estes.
- E2e em 390 px, com a distribuição: o botão em Corretor só no lead dela, o aviso no diálogo, e o diálogo que fica aberto
  quando ela leva o lead, com a Triagem inteira e com a cortada.
- E2e em 1440 px: a tela da 130.1 continua igual, sem botão em Corretor.
- Imagens do Storybook em 390 px, aprovadas pelo Gabriel.

## Fica com quem constrói

Nomes de classe, a marcação da barra (com nome acessível e a etapa atual anunciada) e a forma do esqueleto no celular.
