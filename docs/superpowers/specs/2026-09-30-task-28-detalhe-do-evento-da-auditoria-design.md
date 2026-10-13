# 28 · Hub · Detalhe de um evento da auditoria (A12) — design

> Linha 28 do `docs/BACKLOG.md` e a pendência `detalhe-do-evento-de-auditoria` de
> `site/lib/hub/pendencias.ts` ("tela 70 do mapa"). Spec escrita em 12/10 pelo pipeline; **as decisões de
> produto estão em "Perguntas".**

## Como é hoje

- **A12** (`s8Vq40`, `gerente/Auditoria.tsx`): a trilha paginada (task 42) com filtros de período,
  categoria, pessoa, perfil e busca. Cada linha é lida por `leituraDaAuditoria.ts` (título da ação, alvo,
  autor), a partir de `{ acao, entidade, entidadeId, autor, papel, cliente, dados, em }` que
  `TrilhaDeAuditoria` já devolve.
- **"Ver detalhe"** existe em dois lugares e leva à G06: a ação da navbar da A12 (achado contra o pen,
  comentado em `Auditoria.tsx`) e o `aoVerDetalhe` de cada evento (`AuditoriaConectada.tsx`).
- **API:** não há leitura de um evento só; a lista já traz o `dados` inteiro de cada evento (é o que o
  evento gravou, validado por `shared/auditoria/acoes.ts`).
- **Pen:** não há nó da tela 70.

## O que muda (proposta)

- **Painel lateral (ou diálogo) "Evento"** aberto pela linha, sem rota nova, com o que a linha já tem:
  quando (data e hora), quem (nome e papel da época), a ação por extenso, o cliente, o alvo, e os **dados** do evento em pares rótulo/valor
  (`motivo`, `de`/`para`, `protocolo`, `banco`, `finalidade`…), com rótulos por chave conhecida e o nome
  cru para chave nova. Sem nada além do que a trilha gravou.
- **Links só para tela que o Gerente abre** (review da #251): a negociação (`/dwhub/negociacoes/:id`, a
  A06) quando o alvo é uma negociação, e o cliente do evento (`/dwhub/clientes/:id`, a B16) quando há
  `cliente`. Processo e documento ficam sem link: a C02 e a C03 são só do correspondente
  (`ExigePapel papeis={['CORRESPONDENTE']}`), e o evento só traz o id deles, não a negociação. O cliente,
  que quase todo evento de processo e documento tem, é o caminho até eles. Link para o processo dentro da
  A06 pediria o id da negociação no evento, e fica fora desta versão.
- **Sem API nova:** os dados vêm da página da lista. Se o evento não estiver mais na página (link colado),
  não há detalhe por URL na primeira versão (pergunta 2).
- A ação "Ver detalhe" da navbar sai (ela não tem evento escolhido); a pendência sai.
- **Pen antes do código:** frame **A12.1 · Detalhe do evento** no grupo `admin` (onde a A12
  mora no `fidelity.config.json`).
- O que não é exibível (ids crus) aparece encurtado com cópia.
- **Quem lê:** a A12 é só do Gerente, e é isso que deixa os `dados` crus aparecerem inteiros, chave sem
  rótulo inclusive (pergunta 4). Se o painel for parar em outra tela ou papel, vale a seção 7 da
  `revisar-pr` ("Dado restrito que entra num evento lido por outro papel"): filtrar pelo papel de quem lê
  antes de mostrar.

## Fora do escopo

- Editar ou apagar evento (a trilha é imutável).
- Comparar antes/depois de entidade (a trilha guarda o que cada ação gravou, não o estado inteiro).

## Perguntas (para o Gerente)

1. **Painel lateral ou diálogo?** Proposta: painel lateral à direita, que deixa a lista visível.
2. **Detalhe por URL (`/dwhub/auditoria/:eventoId`)?** Proposta: não na primeira versão; pede leitura nova
   na API (um evento por id, com a mesma regra de quem lê).
3. **A ação "Ver detalhe" da navbar sai?** Proposta: sim.
4. **Mostrar os `dados` crus para chave sem rótulo?** Proposta: sim, com o nome da chave; esconder seria
   perder o que a trilha guardou.

## Pronto quando

- Story do A12.1 com `fidelity`, e `bun fidelity --group admin` com 0.
- Teste da função que monta os pares a partir de `dados` (chaves conhecidas, desconhecidas, valores
  vazios) e da que escolhe o link (negociação e cliente com link; processo e documento sem), teste de
  componente do painel e e2e com `page.route` (abre pela linha, mostra os dados, fecha
  com Esc).
- `/revisar-pr`.

## Tamanho

Pequena-média: tela e pen; sem API.

## Como fechou (12/10)

As quatro propostas foram decididas pelo Gabriel em 12/10.

- **Painel à direita** (A12.1, `Fl2H2`, `gerente/DetalheDoEvento.tsx`), aberto pelo "Ver detalhe" da linha.
  Mostra quem, o cliente, sobre o quê, um link para a tela do registro (cliente, negociação ou pedido do
  titular) e os dados gravados. Tem foco preso e Esc, e o foco volta à linha ao fechar.
  Não faz leitura nova: usa o evento que a lista já trouxe. Se a página ou o filtro tira o evento da
  lista, o painel fecha e a escolha some: voltar à lista não o reabre (review da #257).
- **Links:** processo e documento ficam sem link, porque a C02 e a C03 são só do correspondente (review da
  #257). O link para o cliente sai só quando o evento é do cliente (`entidade = 'cliente'`): a lista traz o
  nome do cliente do evento, mas não o id, e esta task não faz leitura nova.
- Os pares vêm de `paresDoEvento` (`leituraDaAuditoria.ts`):
  - a chave conhecida ganha rótulo, e a nova aparece com o nome cru;
  - código vira o rótulo da tela só nas chaves de lista fechada (`etapa`, `de`/`para`, `estado`, `papel`…),
    e o banco sai pelo nome; texto livre em maiúsculas (`protocolo`, `motivo`) sai como foi gravado (review
    da #257). Booleano vira sim/não e data sai com dia e hora;
  - id aparece encurtado, com o valor inteiro no `title`.
- O "Ver detalhe" da navbar da A12 saiu do código e do pen (`s8Vq40`).
- Não há URL própria. Fica para quando houver uma leitura de um evento por id.
