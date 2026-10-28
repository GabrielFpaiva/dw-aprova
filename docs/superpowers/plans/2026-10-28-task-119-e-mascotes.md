# Plano · task 119 · entrega E (119.3 mascotes do estilo antigo pelo conjunto da DW)

Spec: `docs/superpowers/specs/2026-10-27-task-119-ajustes-do-gabriel-design.md` (D-11, "Entrega E"). A tabela de troca é a do
cartão da 119.3, aprovada pelo P.O. (`119-mascotes-tabela`, a). Os três desenhos que faltavam foram gerados pelo Pen
(pedido do Pablo, 27/10) e estão em `C:/Users/detup/Desktop/Trabalho/dw-aprova/.ferramentas/relatorios/task-119-e/mascotes/`:
`corretor_04.png` (429 × 1100, corpo inteiro), `correspondente_01.png` (684 × 604), `aperto.png` (680 × 454); o rascunho
vetorial é o `r.pen` ao lado. Nitidez: o P.O. aceitou os de 480 px (`119-mascotes-nitidez`, a); estes já são maiores.
Frente `dw-aprova-119-e`, branch `feat/task-119-e-mascotes`, **empilhada sobre `feat/task-119-d-contato`** (a D renomeou a
05K para `DadosDeContato` e mudou a 05H). Merge: A → C → D → E.

## Tabela (do cartão)

| Tela | Hoje | Fica |
|---|---|---|
| Intro da pré-aprovação (`PreAprovacaoIntro`) | `pre-aprovacao` | `corretor-pasta` |
| 05B Tipo de renda (`TipoDeRenda`) | `renda` (cortado no peito) | `corretor-prancheta` (novo, o corretor_04), **inteiro** |
| Analisando / Em análise (`Analisando`, `PreAprovacaoEmAnalise`) | `analise` | `corretor-notebook` |
| Pode continuar / Dados de contato (`ResultadoPodeContinuar`, `DadosDeContato`) | `pode-continuar` | `corretor-celular` |
| Aprovada (`PreAprovacaoAprovada`) | `pre-aprovacao-aprovada` | `aperto-de-mao` (novo) |
| Precisa avaliar / Recusada (`ResultadoPrecisaAvaliar`, `PreAprovacaoRecusada`) | `precisa-avaliar` | `correspondente-papeis` (novo) |
| Identidade (`Identidade`) | `identidade` | `corretor-pasta` |
| Identidade confirmada (`IdentidadeConfirmada`) | `identidade-confirmada` | `corretor-celular` |
| Documento devolvido (`DocumentoDevolvido`) | `documento-devolvido` | `correspondente-papeis` |
| Balão do assistente (`Detalhe.tsx`, `/assistente-dw.png`) | estilo antigo | o rosto do `corretor-celular`, recortado em círculo |

## E1 · Os arquivos e as telas

- **Agente:** ts-implementador + overlay tela. **Modelo:** sonnet (troca mecânica de imagem e classes).
- **Depende de:** nada.
- **Files:** `packages/app/public/mascote/` (entram `corretor-prancheta.png`, `correspondente-papeis.png`, `aperto-de-mao.png`,
  redimensionados a 2× da caixa em que aparecem — largura de 684 nas telas de 342; saem os 9 antigos: `analise`, `renda`,
  `pode-continuar`, `precisa-avaliar`, `identidade`, `identidade-confirmada`, `pre-aprovacao`, `pre-aprovacao-aprovada`,
  `documento-devolvido`); `packages/app/public/assistente-dw.png` (sai); as 13 telas da tabela; `Detalhe.tsx` e
  `Detalhe.test.tsx` (o balão com o `corretor-celular` recortado em círculo por `object-position`, sem arquivo novo);
  `Explorar.test.tsx`/outros testes que citam os nomes antigos (grep `mascote/` e `assistente-dw`).
- **Critérios:** (1) nenhum arquivo do app referencia um dos 10 antigos (teste: grep no `src` e um teste que lê
  `public/mascote` e confere a lista exata); (2) a 05B mostra o mascote inteiro (sai o `h-21 overflow-hidden`; caixa com
  `object-contain`, altura de token); (3) cada tela usa o da tabela (teste por tela ou um teste de tabela); (4) o balão do
  Detalhe é um círculo com o rosto (teste de classe/src).
- **Portão:** `cd packages/app && bun test src/telas src/rotas/montadas.test.tsx` + `bun x tsc --noEmit`.

## E2 · Pen e régua

- **Agente:** ts-implementador + overlay tela. **Modelo:** sonnet.
- **Depende de:** E1 (os PNG novos em `public/mascote/`).
- **Files:** `design/dw-aprova-e-hub.pen` (as imagens dos nós das telas da tabela passam a apontar para os PNG novos;
  `images/` do design com cópias se o pen referenciar por `images/…`), `design/telas-app/<nós>.png` reexportados (`FEnhe`,
  `t72xN7`, `BFXIr`, `oSDlw`, `A96eq`, `aQA7X`, `Wq5C9`, `LFONu`, `qRJer`, `qiImT`, `w6KKiH`, `CONNP`, `y8fQz`), o
  script `pen-119-e-mascotes.txt` no repositório do método (`C:/Users/detup/Desktop/Trabalho/metodo-tres-saberes/projetos/dw-aprova/ferramentas/pen/`,
  commitado lá) e copiado para a instalada.
- **Critérios:** (1) a régua `app-preaprovacao`, `app-explorar` e `app-identidade` sem reprovação nova (as conhecidas da
  main ficam); (2) a deriva de cada alvo medida fora da caixa do mascote e escrita no relatório.
- **Portão:** `bun fidelity --group app-preaprovacao`, `app-explorar`, `app-identidade` (de `packages/app`).
