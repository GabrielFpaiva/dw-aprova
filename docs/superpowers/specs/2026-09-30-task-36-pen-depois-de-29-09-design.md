# 36 · Pen atualizado para o Hub atual

**Estado em 11/10/2026:** implementação na branch `design/task-36-pen-atualizado`, aguardando revisão e integração. Task: [86e3g4um1](https://app.clickup.com/t/86e3g4um1). Base: `origin/main` em `0cf690a6`.

A proposta de 30/09 precisava ser reconciliada com as mudanças já integradas. Esta entrega atualiza o desenho pelo estado atual do código, preserva os controles que voltaram e identifica os fluxos retirados. O arquivo foi lido e editado pelo MCP do Pen; os PNGs foram exportados do próprio desenho. `design/_backup/` permanece intacto.

## O que foi atualizado

- Primário `fsoOG`: fundo `$green-dark` (#157A45), rótulo e ícone brancos, incluindo os overrides que mantinham a cor antiga. O “Iniciar negociação” da B16 também está em verde cheio.
- `text-muted` #667085 e `warn-dark` #995c00; texto dos selos de alerta usa o segundo, enquanto o ponto conserva `warn`.
- Navbar: Gerente no lugar de Dono, Leads e Financiamentos no menu dele, Equipe na posição atual e menu de perfil completo (Financeiro, Metas e desempenho, Meu perfil). Correspondente com Disponibilidade e sem as ações contextuais retiradas pela task 55.
- Busca e sino preservados como camadas desligadas no componente base; a gaveta mobile desenha os dois ligados como no código. A ação Novo lead permanece na B01, pois voltou na task 18.
- Filtros e buscas que voltaram na task 20 preservados. Só “Todos os correspondentes” (`nCRt7`, A07) saiu. A aba Histórico da C02 permanece, pois voltou na task 19.
- “Última atividade” e regra de atribuição por documentação sinalizada na Equipe, B07/B12 e C06. C02 usa “quem cuida do cliente é Marina Souza”; C06 mede da análise à primeira resposta. G06 não promete notificação no app ao bloquear uma unidade.
- B01 usa “5 entraram nos últimos 30 dias”. Retiradas as exceções antigas de tiles para esse texto e para Leads do Gerente. Nenhuma exceção nova nem redução de limiar.
- B09 com renda na lateral e anexo em modal; B09.2 mostra o comprovante em revisão e o aviso de envio.
- LigPx: Documentos embutidos na negociação, acesso e renda, com contagens de Documentos/Visitas. FZBr5: tabela de Interesses em somente leitura, substituindo o aviso de construção. Retirada a pendência “abas-do-cliente” (task 24) do site.
- Rótulo completo “Documento de identidade (RG, CPF ou carteira de motorista)”.
- Estado civil e primeiro imóvel no cadastro e no cabeçalho do cliente. Campos travados acompanham os estados de envio/criado. Consentimento da consulta removido dos estados atuais.
- A09 e B10 redesenhadas para listar empreendimentos, sem unidades, conforme a task 93; voltaram à régua.

As stories usam dados fixos compatíveis com esses desenhos. O botão de fechar o visualizador ganhou `data-slot` para a auditoria do catálogo.

## Novos alvos

| Nó | Desenho / grupo |
|---|---|
| qzOpN | Navbar com gaveta aberta, 390 × 844 / corretor |
| Emr9e | B09 PDF no celular, 390 × 844 / corretor |
| CrnpO | C03 PDF em revisão no celular, 390 × 844 / correspondente |
| A9mrx | B09.1 anexo em modal / corretor |
| QaeNe | B09.2 documento anexado / corretor |

Os cinco têm `parameters.fidelity`, PNG e entrada no `fidelity.config.json`. No PDF mobile do correspondente, o aviso continua encaminhando para o download com marca d’água.

Na revisão da PR #239, a barra do C03 em 390 × 844 foi corrigida antes de gravar novamente os alvos: nome do arquivo em linha própria, download na linha seguinte e zoom/rotação desativados ocultos. Controles ativos de imagem têm 48 × 48 px. A B09 usa a mesma regra. `CrnpO` e `Emr9e` foram ajustados no Pen e exportados novamente, sem exceção na régua. Seis testes de regressão medem corte, sobreposição e ponto de toque em 390 e 768 px, para PDF e imagem; falham com o CSS anterior.

## Decisões superadas na proposta de 30/09

- A10 (`E7L41C`) foi identificada como arquivo, pois unidades foram retiradas na task 93. Seus botões “Bloquear” de linhas não disponíveis também foram removidos. Ela não representa uma tela atual e saiu do grupo ativo.
- `TpWaq`, `nWxbY` e `L4JZLu` são arquivos dos resultados do bureau, retirado do fluxo pela task 58. Stories legadas conservadas sem associação à régua. `WWQvn` mede “Cliente criado”, sem consulta.
- CRECI, WhatsApp e CPF não voltaram ao formulário de convite do Gerente: desde a mudança de 06/10, quem aceita o convite preenche esses dados. Os dois convites medidos usam o formulário atual.
- Os três desenhos mobile entraram. Os controles que voltaram permanecem. “Última atividade” cabe na coluna atual. O texto de G06 registra o bloqueio sem prometer aviso no app.

## Validação

- Storybook estático construído com sucesso.
- TypeScript do site sem erros. Biome nos arquivos alterados sem erros; aviso preexistente de `noImgElement` no visualizador.
- 1.697 testes do site passaram, em 166 arquivos executados em processos separados. A execução conjunta sofre interferência entre mocks globais de `next/navigation`; não foi usada como evidência de aprovação. Os 11 testes de pendências/controles também passaram juntos.
- `bun fidelity --group admin --skip-build`: **7/7**, zero tiles reprovados.
- `bun fidelity --group gerente --skip-build`: **14/14**, zero tiles reprovados.
- `bun fidelity --group titular --skip-build`: **14/14**, zero tiles reprovados.
- Novos alvos: qzOpN 0,9942; Emr9e 0,9872; CrnpO 0,9879; A9mrx 0,9853; QaeNe 0,9817. Todos passaram sem tiles reprovados. Emr9e/CrnpO medidos novamente após a correção da barra mobile.
- Correção da barra: 13 testes E2E selecionados de C03/B09 e oito testes unitários do visualizador passaram; TypeScript e Biome sem erros. Storybook reconstruído para conferir o CSS novo.
- LigPx 0,9924; FZBr5 0,989; B10 wcGVg 0,9976; A09 P3K8d 0,9942.
- Busca no documento pelo MCP não encontrou os textos antigos “ÚLTIMO ACESSO”, “corretora Marina Souza”, “Um correspondente é atribuído” ou “Só entra depois da negociação”.

O relatório local é `design/fidelity/report.html` e é substituído a cada execução. A task 37 continua aberta: fechar os grupos completos `corretor` e `correspondente` é seu critério próprio, não o desta entrega. A medição exploratória do corretor e suas divergências estão registradas abaixo antes da integração.

Medição final do corretor: **24/32 passaram**. Os cinco estados atuais da B14 e a B16 passaram. Para a 37 restam AUSgi (12 tiles), rvS1t (19), KEwwl (9), jPMvw (9), ywYcV (9), sM7kR (9), n4Lt8X (4) e nHnV7 (4). O limiar global foi atendido nos oito; as divergências locais de layout/conteúdo continuam reprovando, sem exceção adicionada.

Medição exploratória do correspondente: **4/10 passaram**. Restam EZdkb (9 tiles), YjEGi (121), JD0Ua (17), P4p8F (19), RB0YL (9) e D9JHcC (9), também sem exceção adicionada. C05, as duas leituras do anexo C04 e o novo PDF mobile passaram. A 37 deve conferir esses desenhos contra as stories antes de corrigir o que procede.

A base foi atualizada para `origin/main` em `213e843f` antes da PR; o commit acrescenta apenas atualizações de backlog. O conflito nas linhas adjacentes das tasks 23/24 foi resolvido preservando a 23 entregue e o novo estado da 24.

## Fora desta entrega

Novos fluxos das tasks 33–35, desenhos próprios de G01/G02 e troca dos hex das telas de acesso por token continuam nas tarefas correspondentes. Não houve mudança de API, migration ou deploy.
