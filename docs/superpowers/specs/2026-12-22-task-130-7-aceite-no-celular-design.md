# 130.7 · Aceite do lead no celular do corretor

Tarefa: [130.7 no ClickUp](https://app.clickup.com/t/90171414705/1dfutbf4c4j), filha da 130. Data: 22/12/2026.

## O que muda

No celular (até 900 px), o lead enviado ao corretor sobe numa folha sobre a B02 "Meus leads": o tempo que falta, o nome,
o que a pessoa procura, o anúncio, **Aceitar** e **Recusar**. O painel "Enviados pelo Gerente" continua embaixo, igual, e
no desktop é só ele. A regra dos 5 minutos, o aceite e a recusa não mudam.

## Decisões

| # | Decisão | Por quê |
|---|---|---|
| D-1 | `enviados` ganha `procura` e `anuncio`, da conversa mais recente da Duda com o lead; sem ela, o anúncio é o `lead.anuncio` sem o número | É a conversa que o lead aberto já mostra. O número do anúncio não diz nada ao corretor |
| D-2 | A renda, a restrição e a `observacao` do lead não entram na leitura | A `observacao` traz o resumo da Duda, com renda e restrição. Um teste prende as chaves da resposta |
| D-3 | O link do aviso `LEAD_ENVIADO` é `/dwhub/leads?lead=<id do lead>`, para o corretor e para a gerente, que recebe no modo corretor | O lead tem um envio vivo por vez, então o id do lead basta. O papel gravado não diz o modo, e a A02 ignora o `lead` |
| D-4 | O `?lead=` sai da URL assim que é atendido | O segundo toque no mesmo aviso reabre a folha, e recarregar não a traz de volta |
| D-5 | O envio que a leitura não traz pede uma releitura antes do "não está mais aberto" | O app volta do segundo plano com a leitura velha |
| D-6 | Aberta, a folha fica no mesmo envio até ele acabar | Trocar o lead debaixo do dedo faria aceitar o errado |
| D-7 | Fechar (✕, Esc, toque fora) não recusa e não reabre sozinha, nem indo a outra tela e voltando; o aviso reabre | Pedido da tarefa |
| D-8 | A folha existe ou não por JS (`useNoCelular`), e não por CSS | Um diálogo escondido prenderia o foco sem ninguém ver |
| D-9 | Com a folha aberta, os avisos flutuantes vão ao topo | No pé, cobririam o "Recusar" do lead seguinte |
| D-11 | Antes de dizer como o envio acabou, a tela pergunta à API se aquele lead está na fila do corretor (`GET /hub/corretor/leads?lead=<id>`) | Aceito no computador, ou com a resposta perdida na rede, o lead estava na fila e a folha dizia que ele tinha voltado ao Gerente |
| D-13 | No primeiro segundo a folha não responde ao toque (o Esc responde) | Com dois envios, o segundo toque no Aceitar do primeiro aceitava o seguinte, que o corretor não leu (review da #442) |
| D-12 | A folha espera qualquer camada aberta (menu ☰, busca, avatar, ⋯, outro diálogo) | Com o menu aberto o corpo da tela fica `inert`: a folha aparecia e não respondia |
| D-10 | O ✕ no canto, que o rascunho não tem | Sem ele, quem usa leitor de tela não tem como fechar sem responder. CONTESTÁVEL PELO P.O. |

## Estados da folha

| Situação | O que acontece |
|---|---|
| Chega um envio, nada aberto | Abre o que expira primeiro |
| Menu ou outro diálogo aberto | Espera ele fechar |
| Aceitar ou Recusar em voo | O botão gira, o outro e o fechar não respondem; nem o fim do prazo fecha |
| Deu certo | Fecha e avisa; vem o próximo, se houver |
| A API recusou de vez (expirou, já respondido, saiu da fila) | Fecha, com o texto da recusa |
| Rede ou 500 | Fica aberta com o erro dentro |
| O prazo acabou | Fecha e confere: "já está na sua fila" se o lead é dele, senão diz que voltou ao Gerente |
| O envio sumiu antes do prazo | Fecha: "já está na sua fila" se o lead é dele, senão "não está mais com você" |
| A conferência falhou | "Este envio não está mais aberto. Se você já aceitou, o lead está na sua fila." |

## Fora

O tempo do aceite, a distribuição automática (#439) e o app nativo (o Hub no celular é o site).
