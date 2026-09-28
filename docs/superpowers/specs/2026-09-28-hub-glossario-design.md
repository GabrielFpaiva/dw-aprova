# Hub · Glossário: cada palavra com um sentido só (entrega 2 da task 05)

**Data:** 28/09/2026 · **Task:** [05 · Hub · Ligar os botões que já têm destino, e tirar "Caixa" dos textos](https://app.clickup.com/t/86e3dbpx7)
**Status:** **aprovado.** É a revisão 2 da proposta, feita pelo Gabriel e aprovada pelo Cauet em 28/09 ("pode aplicar direto").
**Base:** `main` em `ee15bab`, depois dos PRs #91, #93 e #94.

**As perguntas da seção 9 foram respondidas com o que a revisão propôs:**
1. A seção 6.2 (pen das telas do financiamento) entra nesta entrega.
2. A25 fica "Solicitação ao Dono".
3. A20 fica "Sua conta foi criada pelo Dono."
4. Os exemplos do pen com papéis extintos, A27 e A28 da primeira versão, são trocados por Dono, Corretor ou Correspondente.

## O que mudou desde a primeira versão

Os PRs #93 e #94 mexeram no mesmo vocabulário:

- **"Caixa" já saiu de todo texto visível do código do site.** As notificações da API também foram trocadas. O pen continua com todas as ocorrências.
- **A etapa "Pendência" do financiamento deixou de existir.** O fim do processo agora é a **conformidade**: "Em conformidade" (etapa final) ou "Não está em conformidade" (volta para correção). O correspondente registra isso em "Registrar conformidade". Não se usa "retorno" nem "exigência" em texto de tela.
- **Os enums mudaram:** `PENDENCIA` virou `INCONFORME`, e os tipos de retorno viraram `CONFORMIDADE` e `INCONFORMIDADE`. A D8 continua valendo: esta entrega é só rótulo.

O que sobrou para esta entrega:
- "administrador" no código;
- "liberar";
- "pendência";
- botões só com o verbo;
- o pen inteiro.

## 1. Decisões

| # | Decisão | Situação |
|---|---|---|
| D1 | "Caixa" → "banco" em todo texto visível. | feito no código (#93). Falta o pen (seção 6). |
| D2 | "administrador", "admin" e "administração" → "Dono", inclusive login, convite e verificação em duas etapas. | aprovado |
| D3 | O vocabulário do fim do processo é o da conformidade (lista abaixo). | decidido pelo Gabriel em 28/09 |
| D4 | "liberar" fica com um sentido só: o corretor deixa o cliente seguir o cadastro depois da consulta de crédito. | aprovado |
| D5 | "pendência" fica com um sentido só: o pedido do correspondente ao corretor. "Pendente" continua como adjetivo. | aprovado |
| D6 | Botão diz verbo e objeto. Ficam de fora "Cancelar" e "Voltar" dos diálogos e o link da linha de tabela, quando a linha é o objeto. | aprovado |
| D7 | Código e pen mudam juntos, no mesmo PR. O pen é alterado por script, com o Pen fechado. | aprovado |
| D8 | Nada muda em id, enum, tabela, tipo de evento da auditoria ou caminho de API. | vale |

**Vocabulário da conformidade (D3), como já está no código:**

| Conceito | Texto de tela |
|---|---|
| Etapas do processo | Documentos · Simulação · Aguardando assinatura · Enviado · Em análise · Não está em conformidade · Em conformidade · Cancelado |
| Linha do tempo da C02 | Documentos recebidos · Simulação · Aguardando assinatura · Documentação enviada · Em análise · Conformidade |
| Ação do correspondente | Registrar conformidade · Pedir correção ao corretor · Reenviar para análise · Corrigido: reenviar para análise |
| Ação do corretor (B08) | Cliente aceitou a simulação · Corrigido · Registrar contrato assinado |
| Painel do corretor (B08) | Não está em conformidade (com o texto do correspondente) |
| Formulário da C05 | "Os documentos estão em conformidade?" · Em conformidade / Não está em conformidade · "A correção é do corretor (vira pendência dele)" |
| Aba e painel da C02 | Conformidade |
| Indicadores | EM ANÁLISE · NÃO ESTÃO EM CONFORMIDADE · EM CONFORMIDADE NO MÊS |

**Regras que o código usou na troca de "Caixa":**
- "processo na Caixa" → "processo de financiamento";
- "PDF da Caixa" → "PDF da simulação";
- "simulador da Caixa" → "simulador do banco";
- nos demais casos, "Caixa" → "banco" com a concordância certa.

## 2. "administrador" → "Dono" (D2)

| # | Onde | De | Para |
|---|---|---|---|
| A1 | `dono/Equipe.tsx:22` · A11 | Administradores (aba) | Donos |
| A2 | `dono/Imoveis.tsx:144` · A09 | Fora do estoque por decisão administrativa | Fora do estoque por decisão do Dono |
| A3 | `dono/RegrasOperacionais.tsx:49` · G05 | Só o administrador geral edita, e cada mudança vai para a auditoria. | Só o Dono edita, e cada mudança vai para a auditoria. |
| A4 | `dono/RegrasOperacionais.tsx:155` · G05 | Só o administrador redistribui | Só o Dono redistribui |
| A5 | `dono/conectadas/PedidoDoTitularConectada.tsx:196` | A administração será avisada: há negociação ativa… | O Dono será avisado: há negociação ativa… |
| A6 | `dono/conectadas/PedidoDoTitularConectada.tsx:310` e `:321` | administração · Administração avisada | Dono · Dono avisado |
| A7 | `dono/conectadas/RegrasOperacionaisConectada.tsx:137` | Outro administrador | Outro Dono |
| A8 | `dono/conectadas/ClienteConectada.tsx:53` | Bloqueada pela administração | Bloqueada pelo Dono |
| A9 | `corretor/Leads.tsx:205` · B03 | … visível ao administrador geral. | … visível ao Dono. |
| A10 | `corretor/conectadas/LeadsConectada.tsx:92` | … Avise o administrador antes de liberar. | … Avise o Dono antes de liberar. |
| A11 | `corretor/conectadas/DocumentosConectada.tsx:106`, `:148`, `:166` · B09 | Pedir ao admin | Pedir acesso ao Dono |
| A12 | `corretor/Documentos.tsx:107` · B09 | … depois disso, só o administrador libera. | … depois disso, só o Dono autoriza. |
| A13 | `corretor/NovaNegociacao.tsx:96` · B07 | … Desfazer depois depende do administrador. | … Desfazer depois depende do Dono. |
| A14 | `corretor/conectadas/ImoveisConectada.tsx:110` · B10 | … consulta apenas, o estoque é do administrador | … consulta apenas, o estoque é do Dono |
| A15 | `correspondente/Processo.tsx:224` | A trilha completa fica na auditoria, com o administrador | A trilha completa fica na auditoria, com o Dono |
| A16 | `correspondente/RegistrarRetorno.tsx:61` · C05 | Visível ao corretor e ao administrador | Visível ao corretor e ao Dono |
| A17 | `correspondente/Disponibilidade.tsx:24` · C06 | Corretor ou administrador pode trocar | Corretor ou Dono pode trocar |
| A18 | `correspondente/Disponibilidade.tsx:136` · C06 | … O administrador pode redistribuir parte dos processos. | … O Dono pode redistribuir parte dos processos. |
| A19 | `app/dwhub/convite/[token]/page.tsx:46` e `:48` | … peça um novo convite ao administrador · Peça ao administrador da sua imobiliária… | … ao Dono · Peça ao Dono da sua imobiliária… |
| A20 | `app/dwhub/convite/[token]/page.tsx:243` | Seu acesso foi liberado pela administração. | Sua conta foi criada pelo Dono. |
| A21 | `app/dwhub/duas-etapas/page.tsx:28` e `:187` | Fale com o administrador. | Fale com o Dono. |
| A22 | `app/dwhub/login/page.tsx:28`, `:75`, `:137` | … ao administrador · cadastrado pela administração · … ao administrador da sua imobiliária | … ao Dono · cadastrado pelo Dono · … ao Dono da sua imobiliária |
| A23 | `app/dwhub/sem-permissao/page.tsx:133` e `:162` | … ficam visíveis ao administrador · Pedir acesso ao administrador | … ao Dono · Pedir acesso ao Dono |
| A24 | `lib/hub/errosDaNegociacao.ts:22` | … ou avise o administrador. | … ou avise o Dono. |
| A25 | `lib/hub/alertas.ts:34` · G02, G04 | Solicitação administrativa | Solicitação ao Dono |

Fica para outra task o `mailto:administracao@dwaprova.com.br` da `sem-permissao`: é endereço, não rótulo, e precisa de um e-mail real da DW.

## 3. "liberar": um sentido só (D4)

**Fica "liberar":** o corretor deixa o cliente seguir o cadastro depois da consulta de crédito.

| # | Onde | Sentido hoje | De | Para |
|---|---|---|---|---|
| L1 | `dono/VisaoGeral.tsx:137` · D01, D02 | Dono autoriza acesso a documento | Liberações de acesso · Documentos pedidos depois do prazo · só você libera | Pedidos de acesso · … só você autoriza |
| L2 | `dono/VisaoGeral.tsx:145` e `:148` · D01, D02 | idem | Recusar / Liberar | Recusar acesso / Autorizar acesso |
| L3 | `lib/hub/alertas.ts:35` · G04 | idem | Liberação de acesso esperando decisão | Pedido de acesso esperando decisão |
| L4 | `dono/Imoveis.tsx:156`, `dono/Unidades.tsx:146` · A09, A10, A13 | desbloquear unidade | Liberar | Desbloquear |
| L5 | `dono/conectadas/AuditoriaConectada.tsx:60` | idem | Unidade liberada | Unidade desbloqueada |
| L6 | `corretor/Visita.tsx:48` e `:153` · B11, B13 | horário da visita | O horário é liberado… | O horário fica livre… |
| L7 | `corretor/Leads.tsx:112, 153, 195, 202, 221`, `corretor/conectadas/LeadsConectada.tsx:93, 123`, `dono/NovoCliente.tsx:285`, `dono/RegrasOperacionais.tsx:164`, `AuditoriaConectada.tsx:45` | cliente segue o cadastro | Liberar continuação, Motivo da liberação, Liberado, Corretor libera lead bloqueado, Lead liberado manualmente | **ficam** |

A A12 e a A20 da seção 2 também resolvem "liberar".

## 4. "pendência": um sentido só (D5)

**Fica "pendência":** o pedido do correspondente ao corretor.

| # | Onde | Sentido hoje | De | Para |
|---|---|---|---|---|
| E1 | `correspondente/VisaoGeral.tsx:92` · C01 | etapa do financiamento (texto antigo) | O que espera você, depois pendência, depois análise… | O que espera você, depois o que não está em conformidade, depois análise… |
| E2 | `dono/NovoCliente.tsx:270` · B14.2 | campos do formulário | Pendências | Corrija antes de salvar |
| E3 | `perfil/EmConstrucao.tsx:72` · G06.1 | funções não construídas | Pendências | Funções ainda não construídas |
| E4 | `perfil/EmConstrucao.tsx:50` | idem | Pendência desconhecida: {id} | Função desconhecida: {id} |
| E5 | `corretor/Negociacao.tsx:251`, `correspondente/RegistrarRetorno.tsx:171`, `lib/hub/alertas.ts:29` · B08, C05, G04 | pedido do correspondente ao corretor | Pendência com você · (vira pendência dele) · Pendência do correspondente | **ficam** |
| E6 | "Convite pendente", documento "Pendente", "Envio pendente" etc. | ainda não aconteceu | — | **ficam** (adjetivo) |

## 5. Botões com objeto (D6)

| # | Onde | De | Para |
|---|---|---|---|
| V1 | `dono/VisaoGeral.tsx:145` e `:148` | Recusar / Liberar | Recusar acesso / Autorizar acesso (= L2) |
| V2 | `dono/RegrasOperacionais.tsx:135` · G05 | Salvar | Salvar regras |
| V3 | `perfil/Alertas.tsx:58` · G04 | Salvar | Salvar alertas |
| V4 | `dono/ColunaDoPedido.tsx:214` · A16.10 | Copiar | Copiar link |
| V5 | `dono/conectadas/PedidoDoTitularConectada.tsx:235`, `:268`, `:269` · A16.x | Pausar / Retomar | Pausar prazo / Retomar prazo |
| V6 | `dono/Equipe.tsx:115` · A11 | Convidar | Convidar pessoa |
| V7 | `correspondente/CadastrarSimulacao.tsx:295` | Remover | Remover comprador |
| V8 | `corretor/Leads.tsx:153` · B02 | Liberar | **fica** (é o link da linha do lead, e "liberar" é o sentido único) |
| V9 | links de linha e "Cancelar"/"Voltar" de diálogo | — | **ficam** |

## 6. Pen (`dw-hub.pen`)

### 6.1 "Caixa" → "banco"

A lista da primeira versão continua valendo, com as correções abaixo, que seguem a D3:

| # | De | Para |
|---|---|---|
| P1 | 12/09 · aprovado pela Caixa | 12/09 · em conformidade |
| P2, P4, P9 | em análise na Caixa | em análise |
| P8 | EM ANÁLISE NA CAIXA | EM ANÁLISE |
| P13, P14 | Processo (em análise) na Caixa | Processo de financiamento (em análise) |
| P15 | Retorno da Caixa com exigência | Não está em conformidade |
| P17 | Este PDF não é a simulação do simulador da Caixa. | Este PDF não é a simulação do simulador do banco. |
| demais | seguem as regras da seção 1 | — |

Ficam de fora, porque não são o banco: "CAIXA SEGURADORA" (nome de seguradora, na C04) e "O que chega na sua caixa" (caixa de entrada, na G02).

### 6.2 O pen está atrás do código nas telas do financiamento

Os PRs #93 e #94 mudaram telas que o pen ainda desenha no modelo antigo. Esta entrega atualiza o pen dessas telas:

| Tela | O que o código mostra hoje e o pen não |
|---|---|
| C01 | selos "Aguardando assinatura" e "Não está em conformidade"; indicadores EM ANÁLISE e NÃO ESTÃO EM CONFORMIDADE |
| C02 | linha do tempo com "Aguardando assinatura" e "Conformidade"; botões "Pedir correção ao corretor" e "Reenviar para análise"; aba e painel "Conformidade" |
| C05 | título "Registrar conformidade"; duas opções (Em conformidade / Não está em conformidade) e a caixa "A correção é do corretor" |
| B08 | botão "Cliente aceitou a simulação"; painel "Não está em conformidade" com "Corrigido"; "Registrar contrato assinado" só depois da conformidade |
| A07 | abas Aguardando assinatura e Não está em conformidade (saíram Pendência, Aprovado e Contrato); indicador EM CONFORMIDADE NO MÊS |
| A03, A04, B04 | selos de etapa "Não está em conformidade" e "Em conformidade" |
| B14 do Dono | "Próximos passos" sem "Abrir um lead" e com "O corretor segue daqui" |

## 7. O que não entra

- Id, enum, tabela, tipo de evento da auditoria, caminho de API e nome de arquivo (D8).
- Títulos das stories do Storybook e comentários de código.
- Textos da API: o que chega ao usuário já foi trocado no #93.
- A landing pública (`lib/conteudo.ts`), onde a DW se apresenta como correspondente da Caixa. É fato comercial, não etapa do processo.

## 8. Como vai ser verificado

- **Um teste que falha** se "Caixa", "administrador", "admin" ou "administração" voltarem em texto visível do Hub. Ele olha só texto de JSX e props de texto, sem comentário nem identificador.
- **Régua de fidelidade completa.** Reprovação por layout causada por texto volta para decisão no pen.
- `tsc`, testes do site e lint.
