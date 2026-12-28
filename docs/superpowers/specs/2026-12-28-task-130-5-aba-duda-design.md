# Task 130.5 · Aba Duda e a coluna dela na esteira

Task: https://app.clickup.com/t/1dfutbf4c4g · Supertask 130: https://app.clickup.com/t/1dfutbf4c4a
Desenho: anexos `04-duda.png` e `01-esteira.png` da task. Continua as specs da 130.1, da 130.2 e do atendimento
(`2026-11-28-atendimento-instagram-design.md`), que valem no que este documento não muda.

## Por quê

A Duda responde o Direct desde 16/12 e a gerente não vê o que ela faz. Quem pede uma pessoa só aparece num e-mail, para um
endereço só. A gerente precisa ver quem está esperando, responder, e desligar a Duda sem depender de deploy.

## O que entra

- A aba **Duda** em `/dwhub/leads/duda`: números do mês, horas, como terminaram, quem espera e a chave.
- A coluna **Duda** na esteira, antes da Triagem, e "Duda responde em" no resumo.
- O aviso da passagem a todas as gerentes, no Hub e por e-mail.

## O que não entra

- Responder por dentro do Hub.
- O chat do site e do app: nem nos números, nem na chave.
- Escolher uma pessoa responsável pelo Direct.
- A coluna Tráfego (130.6).

**Seria um fracasso, mesmo funcionando:** a gerente achar que a Duda está ligada com ela desligada no servidor; ou a lista
de quem espera encher de gente já atendida e ninguém mais olhar para ela.

## Decisões do Gabriel

- 27/12: **as gerentes** recebem e respondem. Todas as ativas são avisadas no Hub e por e-mail; o e-mail de
  `ATENDIMENTO_AVISO_PARA` continua.
- 27/12: quem fica 24 h sem escrever sai da coluna e conta em **"Parou de responder"**, uma barra nova.
- 27/12: a pessoa sai da lista quando a equipe responde no Direct **ou** quando a gerente toca em **"Já resolvi"**.
- 28/12: **sem pen e sem régua** nesta task, como na 130.2. Ele aprova as telas prontas antes da PR.
- 28/12: aprovou este desenho, com o nome e o @ do Instagram guardados, e a página de privacidade e a cópia do titular
  atualizadas.

## Abordagens

1. **Gravar só o que falta e calcular o resto na leitura (escolhida).** Ficam no banco a chave, o chamado e o perfil; os
   números saem de `conversa` e `mensagem`. Custo: a leitura percorre as mensagens do Direct.
2. **Totais prontos numa tabela.** Leitura mais rápida, mas o total pode sair do certo e ninguém perceber.
3. **Tudo da auditoria.** Sem migration, mas ela não guarda o motivo nem deve guardar texto da pessoa.

## Quais conversas contam

As do Instagram em que a Duda **respondeu ao menos uma vez**. A gravada em silêncio não conta. Cada pessoa conta uma vez,
no mês (de Fortaleza, `Mes`) da primeira resposta da Duda.

- **Primeira resposta:** da mensagem da pessoa que abriu aquela rodada até a primeira mensagem da Duda. A que abriu é a mais
  antiga da sequência sem fala da DW, até 1 h antes da resposta (`JANELA_DE_RETOMADA_MS`): quem escreveu dias antes, com a
  Duda desligada, não estica o tempo. A tela mostra a mediana ("metade chega antes disso").
- **Hora em que chamou:** a hora dessa mensagem, em Fortaleza. **Fora do horário** é das 18h às 8h, todos os dias: 8h00 já
  está dentro, 18h00 já está fora.
- **Limite conhecido:** a guarda apaga mensagens de mais de 12 meses, então a conversa mais longa que isso passa a contar
  pela resposta mais antiga que sobrou.

## Como terminaram

Para no primeiro caso que servir, então a soma é sempre o total:

| # | Situação de agora | Barra |
|---|---|---|
| 1 | Tem lead | Virou lead |
| 2 | `BARRADA` | Só estava olhando |
| 3 | `ENCERRADA` | Sem interesse |
| 4 | `COM_PESSOA` | Passou para a equipe |
| 5 | `QUALIFICANDO`, a pessoa escreveu há menos de 24 h | Ainda conversando |
| 6 | `QUALIFICANDO`, há 24 h ou mais | Parou de responder |

## Esperando alguém da equipe

- `conversa` ganha `chamado_em` e `chamado_motivo`. `chamouPessoa` grava os dois; a resposta da equipe, o "Já resolvi" e a
  volta ao bot limpam. O eco que era do próprio bot devolve o chamado que havia antes.
- A lista não olha o mês: mostra todos os que esperam agora, do mais antigo ao mais novo.
- **Motivo:** a frase curta que a Duda dá em `chamar_pessoa`; nas falhas e no teto, um texto fixo. Fica só na conversa: a
  auditoria e o aviso não levam a frase, que pode ter dado da pessoa.
- **"Já resolvi"** não muda o estado: a Duda continua calada até a pessoa escrever 24 h depois do chamado (D-20). Só a
  gerente, com registro na auditoria. Se a conversa já saiu da lista, a ação não faz nada e não dá erro.
- "Responder no Direct" abre a caixa de entrada do Instagram: a Meta não documenta link para uma conversa. O @ na linha
  serve para achar a pessoa.
- **Nome:** o que a pessoa deu; senão o nome do perfil; senão o @; senão "Pessoa do Instagram". O perfil é lido depois da
  resposta da Duda, enquanto o @ não estiver guardado. Se a Meta falhar, a conversa segue sem ele.

## A chave

- Tabela nova, uma linha só. **Sem linha, ligada**: a Duda está no ar hoje, e o deploy não pode calá-la.
- A Duda fala no Direct com `ATENDIMENTO_LIGADO=true` **e** a chave ligada. O `ATENDIMENTO_SO_ANUNCIO` continua valendo.
- Conferida ao receber, ao começar a rodada e de novo ao gravar a resposta: desligar no meio da rodada também cala.
- Desligada, tudo continua sendo gravado. Ao religar, ela responde à próxima mensagem, e não ao que ficou para trás.
- Com a variável desligada, a tela mostra "Duda desligada no servidor" e a chave não se mexe.
- Desligar pede confirmação; ligar, não. A auditoria grava quem mudou e o valor novo.

## Na esteira

- **Quem está na coluna:** conversas do Instagram, sem lead, em que a Duda respondeu, com a pessoa conversando (linha 5 da
  tabela) ou esperando a equipe. Com lead, a pessoa já está na Triagem, e ninguém aparece duas vezes.
- **O cartão:** nome; "Pediu uma pessoa", "Falta o WhatsApp" (só falta ele) ou "Conversando"; a barra de 6 respostas (renda,
  FGTS, carteira, restrição, nome, WhatsApp); e "respondendo agora" (menos de 1 min) ou "há 4 min".
- Quem espera uma pessoa vem primeiro. A coluna nunca fica vermelha e não entra em "Parados além do prazo".
- **Total do mês:** o mesmo "Conversas" da aba. "Duda responde em" é a mesma mediana; sem resposta no mês, um traço.
- **Filtros:** o corretor esvazia a coluna; o canal só a mantém em Instagram.
- **Celular:** a etapa Duda entra na barra, com o link "Ver a aba Duda" na coluna, porque lá as abas ficam escondidas. A
  etapa que abre continua sendo a Triagem.

## Acesso e dados

- Leitura, chave e "Já resolvi": só `GERENTE`. Corretor, correspondente e gerente no modo corretor recebem 403.
- Renda, telefone e texto das mensagens não saem nestas leituras.
- O nome e o @ do perfil entram na página `/privacidade` e na cópia do titular. Saem do banco com a conversa.

## Migration

Tabela da chave, quatro colunas anuláveis em `conversa`, um tipo de notificação. Quem já espera hoje entra na lista pela
última passagem da auditoria, com motivo genérico: a frase não foi guardada. A PR só mescla **depois** do release manual.

## Como se prova

- Regras puras: cada linha da tabela, as 24 h exatas, 8h e 18h, a mediana com número par e sem nenhuma.
- Banco: soma das barras igual ao total; conversa sem resposta da Duda e chat fora da conta; quem pediu entra e sai pelas
  duas portas; 403 para os outros papéis.
- Chave: desligar cala a mensagem seguinte e a rodada em curso; sem linha, ligada; a variável vence.
- Site: textos, estados vazios, confirmação de desligar. E2e em 1440 e 390 px.
