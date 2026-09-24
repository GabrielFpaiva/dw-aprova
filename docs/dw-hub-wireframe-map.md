# DW Hub — mapa de wireframes do MVP

**Status:** desenhado — 48 telas em `design/dw-hub.pen`  
**Atualizado:** 2026-09-23, com o que a entrevista de fluxo mudou (`fluxo-do-correspondente-2026-09-23.md`)  
**Plataforma:** desktop-first, responsiva  
**UI:** HeroUI, Nunito Sans, tokens do DW Aprova, acabamento inspirado no design Apple

## Estrutura global

Navbar superior flutuante e arredondada:

`Visão geral · Leads · Clientes · Negociações · Financiamentos · Imóveis`

À direita: busca global, notificações, ação contextual e perfil. `Equipe`, `Auditoria` e
`Configurações` ficam no menu administrativo do perfil.

Nem todo perfil vê todos os itens. O corretor não tem `Financiamentos` — vê o resumo do
financiamento dentro da negociação, com situação e parcela. O correspondente vê apenas
`Visão geral` e `Financiamentos`, porque alcança o cliente só dentro do processo atribuído.
O administrador de imóveis fica com `Visão geral` e `Imóveis`.

No celular, a navbar vira cabeçalho compacto com menu. Tabelas viram cards; nenhuma ação
do desktop desaparece.

## Perfis

| Perfil | Escopo |
|---|---|
| Corretor | Somente seus leads, clientes, interesses e negociações. Atualiza etapas comerciais e envia documentos recebidos por WhatsApp. |
| Correspondente bancário | Somente processos atribuídos. Atualiza etapas da Caixa, simulações, pendências e documentos bancários. Não fala diretamente com o cliente. |
| Administrador geral | Acesso total, inclusive ações de corretor e correspondente, equipe, redistribuição e auditoria. |
| Administrador de imóveis | Empreendimentos, unidades e histórico do estoque. Sem acesso a clientes, CPF, documentos ou financiamento. |

## Mapa de telas

### 01. Acesso

1. Login
2. Verificação em duas etapas
3. Recuperar senha
4. Convite — criar senha e configurar 2FA
5. Acesso sem permissão

### 02. Visão geral

6. Dashboard do corretor
7. Dashboard do correspondente
8. Dashboard do administrador geral
9. Dashboard do administrador de imóveis
10. Busca global — resultados agrupados
11. Central de notificações

**Densidade:** três indicadores e um painel por tela. A regra veio depois do primeiro
desenho, que ficou denso demais para ler, e vale para todos os dashboards.

Cada dashboard mostra os três números que mudam a ação de quem está olhando, e um painel
com o que espera decisão. O resto das métricas — qualificação, conversão por etapa,
interesses, cancelamentos, tempo médio, desempenho dos corretores, carga dos
correspondentes — sai nas telas da própria área, não empilhada na visão geral.

Comissões e exportações ficam fora do MVP. Nenhuma tela do Hub tem ação de exportar.

### 03. Leads para recuperar

12. Fila de leads bloqueados
13. Detalhe do lead
14. Registrar contato/status
15. Liberar continuação manualmente — confirmação e motivo obrigatório

Fluxo: `Novo → Contato pendente → Contato realizado → Em avaliação → Recuperado`, com
saída `Sem possibilidade no momento`. A liberação manual feita pelo corretor não exige
aprovação, mas gera auditoria imutável.

### 04. Clientes

16. Lista de clientes
17. Criar novo cliente
18. Detalhe — resumo e jornada única
19. Detalhe — interesses
20. Detalhe — documentos
21. Detalhe — negociação ativa
22. Detalhe — financiamento
23. Detalhe — visitas
24. Detalhe — histórico/auditoria

O cadastro manual abre pelo botão `Novo cliente` nas telas de clientes. O formulário coleta
nome completo, CPF, telefone, e-mail e corretor responsável. O Hub valida CPF duplicado antes
de salvar e, após a criação, permite abrir um lead para acompanhamento comercial. O fluxo tem
estados desenhados para CPF já cadastrado, erro de validação, criação em andamento e cliente
criado.

O corretor vê somente sua carteira. O correspondente vê o cliente somente dentro dos
processos atribuídos. O administrador geral vê todos.

### 05. Interesses e visitas

24. Fila de interesses novos
25. Interesse — atendimento e mudança de status
26. Agendar visita
27. Reagendar/cancelar visita

`Tenho interesse` não bloqueia unidade. Depois da confirmação do cliente, o corretor usa
`Iniciar negociação`; só então a unidade fica indisponível e os demais interesses são
encerrados como `Não selecionados`.

A visita abre o Google Agenda com evento preenchido. O cliente recebe confirmação, push
24 horas antes e push 2 horas antes, além de aviso de alteração/cancelamento.

### 06. Negociações

28. Lista de negociações
29. Iniciar negociação — escolher unidade e confirmar bloqueio
30. Detalhe da negociação — visão integrada
31. Atualizar etapa comercial
32. Solicitar troca de unidade
33. Solicitar cancelamento
34. Fila administrativa de solicitações
35. Aprovar/recusar troca
36. Aprovar/recusar cancelamento

Fluxo comercial: `Interesse recebido → Contato realizado → Visita agendada → Cliente
escolheu a unidade → Negociação iniciada → Financiamento em andamento → Contrato assinado
→ Imóvel entregue`.

A unidade permanece bloqueada até liberação explícita. Troca e cancelamento após o início
dependem do administrador. A troca libera a unidade anterior e bloqueia a nova de forma
atômica. O cliente recebe notificação no app após a decisão.

### 07. Financiamentos Caixa

37. Fila do correspondente
38. Detalhe do processo Caixa
39. Checklist de documentos
40. Criar pendência para o corretor
41. Registrar envio externo à Caixa
42. Cadastrar simulação
43. Histórico de simulações
44. Registrar retorno da Caixa — conformidade ou inconformidade
45. Atualizar etapa bancária

Fluxo bancário, **revisto em 23/09**: `Documentos recebidos → Simulação → Aguardando
assinatura → Documentação enviada → Em análise → Conformidade`, com `Inconformidade`
voltando para correção quantas vezes for preciso.

O que mudou, e por quê:

- **Nasce `Aguardando assinatura`**, entre a simulação e o envio. Antes era um pulo
  direto, e no meio acontecem quatro coisas: o cliente aceita a simulação (marcado pelo
  corretor), o correspondente libera o formulário e avisa o corretor, há entrevista se a
  renda for informal (o corretor avisa que foi feita), e o formulário assinado volta em
  papel. Só o assinado destrava o envio. É a única dessas esperas que trava de verdade,
  por isso virou etapa e as outras três ficaram como eventos dentro dela.
- **A Caixa devolve duas coisas, não quatro.** Conformidade quer dizer que está aprovado
  e o cliente pode assinar; inconformidade volta para correção. **Não existe recusa
  vinda da Caixa** — ou conserta, ou o processo morre por desistência do cliente, e aí o
  caminho é a solicitação de cancelamento do corretor com aprovação do administrador,
  como em qualquer cancelamento depois do início.
- **Inconformidade não vira pendência do corretor sozinha.** Quem decide é o
  correspondente: se é erro que o corretor resolve, ele avisa; se é coisa dele, resolve e
  registra a conformidade. A tela 40 existe para esse julgamento, não para um automatismo.
- **A assinatura é marcada dos dois lados.** O correspondente registra que a Caixa
  liberou; o corretor registra que o cliente assinou. A unidade só é reservada no segundo.

O correspondente troca arquivos com a Caixa fora do Hub e registra protocolo, datas e
arquivos no processo. A simulação é montada no simulador da Caixa e sobe como PDF, de
onde saem valor da unidade, renda considerada, entrada, subsídio, valor financiado, prazo
e parcela estimada — o PDF não traz o FGTS nem identifica o cliente, que vem sempre do
processo em que foi subido. **O corretor alcança o PDF inteiro**, para abrir ou baixar, e
esse download **não** segue o ritual da C07: sem carimbo e sem finalidade declarada, só
registro na auditoria. No app, o cliente vê somente status, valor da unidade, entrada
quando houver, parcela estimada e última atualização.

O formulário do passo da assinatura é **outro documento, não a simulação**. O
correspondente sobe o arquivo no Hub e o corretor pega de lá; imprimir, colher a
assinatura e devolver o papel acontecem fora do Hub, e o Hub só registra que o assinado
chegou — sem digitalização.

**Nomenclatura na tela:** o texto que o usuário lê diz "Banco", não "Caixa". Os nomes
internos (`ProcessoCaixa`, `RetornoCaixa`, os tipos de evento da auditoria) ficam como
estão.

### 08. Documentos

46. Fila global de documentos para revisão
47. Visualizador seguro do documento
48. Aprovar documento
49. Solicitar correção — motivo e tarefa para o corretor
50. Anexar documento recebido pelo WhatsApp
51. ~~Anexar retorno/arquivo da Caixa~~ — **cortada em 23/09.** O correspondente guarda o
    arquivo que a Caixa devolveu fora do Hub e registra o retorno em texto. O campo
    desabilitado que a C05 mostra sai da tela em vez de prometer o que não existe.

Documentos do onboarding são enviados pelo app. Após o início da negociação, o cliente
envia documentos pelo WhatsApp ao corretor, que os anexa ao Hub. O correspondente baixa,
envia à Caixa externamente e registra os retornos.

**Os documentos chegam em duas levas** (reunião de 22/09, detalhada em 23/09):

- **Primeira leva, antes da simulação:** identidade (RG, CPF ou CNH), comprovante de
  residência do mês atual ou de um dos dois anteriores, os dois últimos contracheques se
  a renda for formal, e o valor da renda declarado com o tipo — formal, informal ou as
  duas. Quem tem renda informal **não manda documento de renda aqui**: só declara o valor.
  Quem tem as duas manda os contracheques nesta leva, e o extrato fica para a segunda.
- **Segunda leva, depois da simulação, junto com os formulários:** extrato do FGTS,
  certidão de nascimento **e** certidão de casamento (as duas, sempre), e extrato de
  conta para quem tem renda informal.

A segunda leva chega **pelos dois caminhos**: pelo corretor, como a primeira, e pelo
cliente no app. O Hub aceita os dois e mostra de onde veio.

Carteira de trabalho entra **só quando aplicável** — quem é PJ não tem. Imposto de renda
saiu da lista: não é pedido. **O Hub confere a validade do comprovante de residência**,
o que exige guardar a data de emissão do documento.

#### Regras de LGPD, decididas em 03/09/2026

O correspondente precisa baixar o arquivo para mandar à Caixa, então o documento sai do
ambiente controlado por desenho. O que se pode fazer é registrar essa saída:

- **Baixar exige finalidade declarada** e o PDF sai carimbado com o nome de quem baixou,
  o CPF mascarado e a data. O evento vai para a auditoria com a finalidade visível ao
  administrador. Tela `C07`.
- **O acesso do corretor encerra 30 dias depois** que a negociação é concluída ou
  cancelada. Enquanto ela estiver aberta, o acesso vale — a data só existe depois do
  encerramento. Depois disso, só o administrador libera. Tela `B09`.
- **Toda abertura e todo download vão para a auditoria**, que é append-only.
- **Nada é apagado automaticamente.** Guarda por tempo indeterminado, decisão consciente
  até a DW definir política de retenção com quem responde pelo tratamento. Apagar cedo
  quebra o processo: análise da Caixa passa de dez dias e exigência exige reenviar arquivo.
- **O arquivo que passou pelo WhatsApp continua no celular do corretor** e o Hub não tem
  como apagar. Dá para orientar e registrar a origem, não mais que isso.

Fora do escopo por ora, e registrado no backlog: eliminação por prazo de guarda. O canal de
pedidos do titular virou as telas `A15`/`A16` (ver "Telas que nasceram depois deste mapa").

### 09. Empreendimentos e unidades

52. Lista de empreendimentos
53. Criar/editar empreendimento
54. Detalhe do empreendimento
55. Galeria e características
56. Lista de unidades
57. Criar/editar unidade
58. Detalhe e histórico da unidade
59. Publicar/ocultar empreendimento ou unidade
60. Bloquear/liberar unidade administrativamente

Estados: `Disponível → Em negociação → Reservada → Vendida`, além de `Bloqueada`.
O estoque é individual por unidade: bloco, número, andar, planta, quartos, metragem,
valores e situação. Somente administradores gerenciam o estoque.

### 10. Equipe e distribuição

61. Lista da equipe
62. Convidar usuário
63. Perfil/permissões do usuário
64. Disponibilidade do correspondente
65. Carteira e carga atual
66. Redistribuição individual
67. Redistribuição em lote
68. Desativar usuário

Correspondente é atribuído **quando o corretor sinaliza que a leva de documentos está
completa** (revisto em 23/09; antes era no instante em que a negociação abria). Nesse
momento o cliente já escolheu a unidade e ela já está bloqueada, então o processo continua
pendurado na negociação — o que muda é só o gatilho, e passa a existir um intervalo entre
abrir a negociação e o correspondente entrar. O sistema escolhe o correspondente ativo com
menos processos; empate é aleatório.

Corretor ou administrador pode trocá-lo — **mas essa ação não existe no código**:
`Negociacao.atribuirCorrespondente` nunca é chamada em produção, e o que existe é
redistribuição em lote, só do administrador. Trocar um correspondente precisa de caso de
uso novo. Redistribuição de carteira de corretor é exclusiva do administrador.

Cada corretor possui um código permanente. Link com código atribui diretamente; sem
código, aplica-se a distribuição padrão de corretores.

### 11. Administração

69. Auditoria global
70. Detalhe de evento da auditoria
71. Configurações de notificações por e-mail
72. Configurações gerais e regras operacionais

Alertas por e-mail: documento para revisar, pendência do correspondente, interesse novo,
solicitação administrativa, processo parado, retorno da Caixa, cliente sem contato e
**processo novo atribuído ao correspondente** (acrescentado em 23/09; é o único dos três
interruptores da C06 que foi mantido). Nenhum alerta operacional automático será enviado
por WhatsApp.

Marcar notificação como lida mora na **`G02`**, não na A12: a auditoria é trilha
append-only de evento do sistema, não caixa de entrada.

## Telas desenhadas

O mapa acima descreve o MVP por assunto. O arquivo `design/dw-hub.pen` organiza as mesmas
telas por perfil, que é o que muda entre elas — permissão. São 48, sobre 13 componentes
reutilizáveis e 21 tokens.

| Bloco | Telas |
|---|---|
| Acesso | `01` Login · `02` Duas etapas · `03` Recuperar senha · `04` Convite · `05` Sem permissão |
| Administrador geral | `A01` a `A12` · `A14` criar cliente, com `A14.1` a `A14.4` |
| Administrador de imóveis | `A13` |
| Corretor | `B01` a `B13` |
| Correspondente | `C01` a `C07` |
| Comuns | `G01` Busca · `G02` Notificações · `G03` Estados · `G04` Alertas por e-mail · `G05` Regras operacionais |

### Telas que nasceram depois deste mapa

Vieram de revisão do desenho, não do brainstorm original:

- **`B12` unidade tomada por outro corretor** — o conflito de concorrência que o mapa exige
  não tinha tela. Mostra quem bloqueou e quando, diz que nada foi registrado para o cliente
  e oferece unidades parecidas.
- **`B13` cancelar visita** — a tela de reagendar oferecia cancelar sem estado próprio, com
  campos de data que não fazem sentido no cancelamento.
- **`C07` baixar documento** — o download saía sem controle. Agora exige finalidade
  declarada, carimba o PDF com o nome de quem baixou e registra na auditoria.
- **`G03` estados transversais** e **`G05` regras operacionais** — a segunda reúne prazos
  que estavam espalhados como texto corrido em várias telas, sem lugar para editar. A
  **meta de tempo de análise** que a C06 mostrava caberia aqui, mas foi cortada em 23/09
  junto com "receber processo fora do horário comercial".
- **`A14` criar novo cliente** — o item 17 do mapa não tinha tela. Junto vieram os quatro
  estados do fluxo: `A14.1` CPF já cadastrado, `A14.2` erro de validação, `A14.3` cliente
  criado e `A14.4` criando cliente.
- **`A15` pedidos do titular** e **`A16` pedido do titular** — o canal LGPD de cópia,
  correção, eliminação e "com quem compartilhamos", com prazo de 15 dias corridos. O P.O.
  desenhou a fila e o detalhe de uma eliminação; os estados e diálogos vieram na entrega 1
  (23/09): `A15.1` registrar, `A16.1` confirmar identidade, `A16.2` pausar, `A16.3` correção,
  `A16.4` responder, `A16.5` recusar, `A16.6` recebido, `A16.7` envio falhou, `A16.8`
  comentar, o bloco "Situação do titular" e **`G · Menu do perfil`** (`cjkut`), por onde se
  chega à A15. Spec: `2026-09-23-pedidos-do-titular-design.md`. A entrega 2 (24/09) trouxe o
  painel **"Cópia dos dados"** na coluna esquerda: `A16.9` não gerada (`jdUei`), `A16.10`
  gerada com os links para o titular sem e-mail (`oJTDe`) e `A16.11` expirada, com "Reenviar
  link" no cabeçalho (`C73IXm`). Spec: `2026-09-24-copia-dos-dados-do-titular-design.md`.

## Estados transversais a desenhar

Carregando, vazio, sem resultado, erro recuperável, sem permissão, confirmação de ação
sensível, sucesso e conflito de concorrência.

Os seis primeiros ficam numa tela-catálogo (`G03`), não repetidos em cada área: o padrão é
o mesmo para qualquer lista, tabela ou formulário, e carregando substitui só o corpo do
painel, mantendo navegação e abas clicáveis. Erro recuperável sempre oferece repetir e
nunca descarta o que foi digitado.

Os dois que dependem do contexto têm tela própria: confirmação de ação sensível em `B03`,
`B07` e `B12`, e o conflito de concorrência em `B12` — obrigatório ao bloquear uma unidade
que outro corretor acabou de selecionar.

## Tokens visuais

- `navy`: `#12284C`
- `navy-soft`: `#EAEFF7`
- `green`: `#1E9E5A`
- `green-dark`: `#157A45`
- `green-soft`: `#E4F4EC`
- `bg`: `#F6F7F9`
- `surface`: `#FFFFFF`
- `text-primary`: `#16203A`
- `text-secondary`: `#5C6679`
- `border`: `#D7DCE5`
- CTA: degradê `120deg`, `#97D700 → #2E9D45`

**O texto sobre o degradê é escuro, não branco.** Branco sobre o verde-limão do início dá
1,74:1, contra os 4,5:1 que a WCAG pede — e o rótulo do botão tem 15 a 17 px, que não conta
como texto grande. Com `text-primary` o pior ponto do degradê fica em 4,63:1 e a cor da
marca fica intacta. Escurecer o verde resolveria o contraste e custaria a identidade.

A exceção é a ação destrutiva: nenhum tom de texto passa sobre o vermelho claro, então o
degradê dela é mais escuro (`#C0392B → #96271C`) e o texto é branco, a 5,44:1.

O `120deg` acima é notação CSS. No Pencil o ângulo é medido no sentido anti-horário, então o
mesmo degradê é gravado como `rotation: 240` — os dois descrevem a mesma direção, do canto
superior esquerdo para o inferior direito. Converter é `360 − ângulo CSS`.

Nunito Sans exclusivamente: títulos 700, corpo 400/600; nada abaixo de 14 px. Áreas de
toque com pelo menos 48 px. Ícones somente Lucide. Cards e controles entre 14 e 18 px de
raio; navbar superior com raio maior, sombra suave e transparência discreta.
