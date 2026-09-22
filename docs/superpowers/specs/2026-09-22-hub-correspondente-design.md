# Hub · Visão do correspondente — telas C01–C07

> Task: Hub · Visão do correspondente (7 telas). Desenho: `design/dw-hub.pen`, y=6600, C01–C07.
> Irmã de `2026-09-21-hub-admin-leitura-design.md`: mesmas decisões (uma leitura por tela, na
> API; o back devolve dado, o front devolve texto; sem Mock do repositório de leitura). Aqui só
> o que muda.

## O que a task pede, e onde diverge do pen

- **Só os processos atribuídos.** Toda leitura do correspondente é recortada por
  `negociacao.correspondente_id = ctx.usuario.id`. Processo de outro correspondente responde
  **404**, não 403: dizer "existe, mas não é seu" já vaza que o cliente existe.
- **Navbar reduzida a Visão geral, Clientes e Financiamentos.** O pen desligava Clientes nas
  sete telas; a task manda ligar. O pen foi corrigido primeiro (item `i5izwY` ligado nas sete
  navbars) para a régua continuar medindo contra ele.
- **Ele não fala com o cliente.** Nenhum telefone, e-mail ou WhatsApp do cliente sai numa
  leitura do correspondente. O cabeçalho da C02 diz, em texto fixo: "contato com o cliente é
  sempre por ela" (a corretora da carteira).

## Rotas do site

| Rota | ADMIN_GERAL | CORRESPONDENTE |
|---|---|---|
| `/dwhub` | A01 | **C01** |
| `/dwhub/clientes` | A03 | A03 recortada (sem link para a A04, que é do admin) |
| `/dwhub/financiamentos` | A07 | A07 recortada ("Ver todos os 23" da C01 cai aqui) |
| `/dwhub/financiamentos/:id` | A08 | **C02** |
| `/dwhub/financiamentos/:id/simulacao` | — | **C04** |
| `/dwhub/financiamentos/:id/retorno` | — | **C05** |
| `/dwhub/documentos/:id` | — | **C03**, e o diálogo **C07** por cima |
| `/dwhub/disponibilidade` | — | **C06** (entra pelo botão de perfil da navbar) |

## Leituras — `GET /hub/correspondente/...`, papel `CORRESPONDENTE`

### C01 · Visão geral — `/hub/correspondente/visao-geral`
Processos abertos atribuídos a ele. Cada linha traz a **situação** e a **ação**, decididas aqui:

| Etapa do processo | Situação | Ação |
|---|---|---|
| `DOCUMENTOS_RECEBIDOS` | `SIMULAR` | `CADASTRAR_SIMULACAO` |
| `SIMULACAO` | `ENVIAR` | `REGISTRAR_ENVIO` |
| `DOCUMENTACAO_ENVIADA`, `EM_ANALISE` | `EM_ANALISE` | `REGISTRAR_RETORNO` |
| `PENDENCIA` | `PENDENCIA` | `ABRIR` |
| `APROVADO` | `APROVADO` | `ABRIR` |
| `CONTRATO_EMITIDO` | `CONTRATO_EMITIDO` | `ABRIR` |

Ordem ("priorizada por prazo da Caixa e tempo parado"): primeiro o que espera ele (`SIMULAR`,
`ENVIAR`), depois `PENDENCIA`, `EM_ANALISE`, e o resto; dentro de cada grupo, parado há mais
tempo primeiro. A tela mostra as 6 primeiras e o total.
Indicadores: esperam você (= simular + enviar, com as duas parcelas); em análise na Caixa (+ o
`naEtapaDesdeEm` mais antigo); pendências com o corretor (+ quantas estão paradas há mais de 3
dias).

### C02 · Processo — `/hub/correspondente/processos/:id`
Serve também a C04 e a C05, que são formulários sobre o mesmo processo.
- Cabeçalho: cliente, protocolo, etapa e desde quando, unidade, nome da corretora.
- Contagens das abas: documentos do cliente, simulações, retornos.
- As oito etapas (as mesmas da A08), cada uma com a data pela trilha e o dado do complemento:
  documentos (quantos, quem anexou por último), simulação (parcela vigente), envio (protocolo),
  análise (desde quando, dias sem retorno).
- `acoes`: o que o processo admite agora, decidido aqui a partir de `TRANSICOES` —
  `REGISTRAR_RETORNO` (em análise ou pendência), `CADASTRAR_SIMULACAO` (antes do envio),
  `CRIAR_PENDENCIA` (em análise: é um retorno do tipo exigência, abre a C05 já nele),
  `REGISTRAR_ENVIO` (em simulação), `AVANCAR_ETAPA` (só `DOCUMENTACAO_ENVIADA` → `EM_ANALISE`,
  a única transição manual que `AvancarEtapaBancaria` aceita).
- Simulações (todas, a mais recente vigente) e retornos (mais recente primeiro).
- Documentos do cliente (o mais recente de cada tipo), com id, para abrir a C03.

### C03 / C07 · Documento — `/hub/correspondente/documentos/:id`
Tipo, cliente, nome de quem anexou, origem, enviado em, tamanho, nome do arquivo, situação,
tentativa e — quando é 2ª tentativa em diante — a data em que a anterior foi devolvida. Só
documento de cliente com processo atribuído a ele.
A abertura auditada continua sendo `GET /documentos/:id` (`ObterDocumento`), que a página chama
junto: "toda abertura vai para a auditoria" é regra do módulo `documento`, não da leitura da tela.
Aprovar, devolver e baixar usam as rotas que já existem.

### C06 · Disponibilidade — `/hub/correspondente/disponibilidade`
`disponivel` do usuário; processos abertos dele e se é a maior carga entre os correspondentes
ativos; processos que chegaram a `CONTRATO_EMITIDO` no mês (trilha) e a média dos
correspondentes ativos; tempo médio de análise (dias entre chegar a `EM_ANALISE` e sair dela,
nos processos dele que já saíram); carga de cada correspondente ativo.

### A03 e A07 recortadas
`CarteiraDeClientes` e `FilaDeProcessos` passam a aceitar `CORRESPONDENTE`; para ele, o
recorte entra na consulta, e contagens e indicadores são sobre o recorte.

## Decisões tomadas na implementação

- **Recorte da A03**: o cliente entra quando a negociação que decide a etapa dele (a mais recente
  não cancelada — a mesma que a coluna "correspondente" mostra) é do correspondente. Negociação
  cancelada com ele tira o cliente da lista.
- **Recorte da C03**: o documento entra quando o cliente tem qualquer negociação com ele; documento
  ainda `ENVIANDO` é 404. `processoId` é o processo mais recente dele para aquele cliente.
- **Corretora da C02**: o nome vem de `negociacao.corretor_id`, como nas leituras de negociação do
  administrador — não de `cliente.corretor_id`.
- **Ações por etapa**: `DOCUMENTOS_RECEBIDOS` → simular; `SIMULACAO` → simular de novo ou
  registrar envio; `DOCUMENTACAO_ENVIADA` → avançar; `EM_ANALISE` → retorno ou pendência;
  `PENDENCIA` → retorno; o resto, nenhuma.
- **Tempo médio de análise (C06)**: do primeiro evento em `EM_ANALISE` ao primeiro evento seguinte
  de outra etapa, só nos processos que já saíram da análise, arredondado em dias.
- **Maior carga (C06)**: exige ao menos um processo ativo — equipe toda zerada não acusa ninguém.
- **Documentos na C02**: a aba conta o mais recente de cada tipo; o complemento da etapa
  "Documentos recebidos" conta todo arquivo do cliente. Os dois números podem diferir.

## Lacunas — o pen mostra, o domínio não tem

Nenhuma vira dado inventado: sai `null`, e a tela omite, mostra travessão ou desliga o controle.

1. **Prazo da Caixa** (C01, "priorizada por prazo"). Não há prazo; a ordem é por grupo e tempo parado.
2. **Pré-visualização do arquivo** (C03). Nenhuma rota devolve o arquivo sem baixar e carimbar;
   o visualizador mostra a página esquemática do pen, e o download é o caminho para o arquivo.
3. **Anexar o arquivo da Caixa** (C05). `RegistrarRetorno` não recebe arquivo. O campo aparece
   desabilitado.
4. **Protocolo no retorno** (C05). O protocolo é do envio, não do retorno: o campo é só leitura.
5. **Avisar por e-mail a cada novo processo** e **receber fora do horário** (C06). Não existe tipo
   de notificação de processo novo nem janela de horário na distribuição. Interruptores desligados.
6. **Meta de tempo de análise** (C06, "meta: 15 dias"). Não há meta cadastrada.
7. **CPF de quem baixa** (C07, exemplo da marca d'água). `usuario` não tem CPF; a marca real leva
   nome, papel, data e o id do registro — o exemplo mostra isso.
8. **Registrar envio externo** (C02). Não há formulário desenhado para protocolo e data do envio;
   pede os dois com `prompt`, como a recusa da A06.
