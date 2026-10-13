# 50 · Testes · Cobertura que faltou — design

> Três lacunas de teste registradas em "Fora desta PR": devolução de documento e inconformidade
> seguida de correção fora do E2E do percurso (#136); escrita durante uma releitura automática só com
> teste unitário (#135); leitor da simulação com pergunta na página 2 testado só com PDF sintético
> (#131, item 37 do anexo B). Em `docs/BACKLOG.md:157,162,163`.
>
> **Proposta, não implementada.** Dono sugerido: quem pegar testes (Gabriel para o percurso, que
> conhece o ambiente de `scripts/percurso/`).
> Referências de linha da `origin/main` em `dd3dd749`.

## 1. Devolução e inconformidade no E2E do percurso

### Como é hoje

`site/e2e/percurso-da-reuniao.spec.ts` faz os 15 passos do caminho feliz contra a API real
(`README-percurso.md`): no passo 8 o correspondente **aprova** todo documento (`:196-226`); no passo
13 registra **conformidade** direto (`:326-342`). Nenhum passo devolve documento, e nenhum registra
inconformidade.

Os dois fluxos existem e têm teste em outras camadas:

- **Devolução:** C03 "Devolver" com motivo (`correspondente/conectadas/DocumentoConectada.tsx:97-117`,
  `POST /documentos/:id/devolver`); a B09 mostra a vaga para reanexar; o correspondente é avisado do
  documento novo (`api/src/shared/notificacao/regras.ts:119-160`). Testado por usecase na API e pelo
  e2e de `page.route` `documentos-do-corretor.spec.ts`.
- **Inconformidade → correção:** C05 "Não está em conformidade" com "A correção é do corretor (vira
  pendência dele)" (`correspondente/RegistrarRetorno.tsx:22-28,171-183`); a B08 mostra a pendência e
  o botão "Corrigido" (`corretor/Negociacao.tsx:265-270`, `PATCH …/retornos/:retornoId/resolucao`,
  `NegociacaoConectada.tsx:446-452`); a C02 oferece "Corrigido: reenviar para análise"
  (`correspondente/Processo.tsx:151`); conformidade com correção aberta é recusada
  (`CORRECAO_EM_ABERTO`, `api/src/financiamento/entities/ProcessoCaixa.ts:125`). Testado por
  entidade/usecase na API e por componente no site; nunca de ponta a ponta.

### O que muda

Dois passos entram no percurso, na ordem em que aconteceriam, **sem** criar um segundo cliente (o
percurso é serial e um cliente só):

- **8a · devolve um documento e o corretor reanexa (C03 → B09 → C03).** No passo 8, antes de aprovar
  tudo, o correspondente devolve o RG com um motivo. O corretor vê a linha do RG pedindo reanexo na B09,
  com o motivo, anexa `fixtures/documento.pdf` de novo pelo modal, e o aviso diz "O correspondente foi
  avisado". O correspondente vê o RG novo "Em revisão" na C02 e aprova. Confere na C02 que o devolvido
  não ocupa mais a vaga (a regra da #140).
- **12a · inconformidade com correção do corretor (C05 → B08 → C02 → C05).** Entre o 12 (em análise) e o
  13 (conformidade): o correspondente registra "Não está em conformidade" com "A correção é do
  corretor"; volta à C02 e vê que a conformidade espera o corretor (`CONFORMIDADE_ESPERA_O_CORRETOR`,
  `correspondente/Processo.tsx:141-143`), e na C05 a conformidade vem travada
  (`conformidadeBloqueada`, `RegistrarRetornoConectada.tsx:65-68`); o corretor clica "Corrigido" na B08 e vê o aviso "Correção registrada: o
  processo volta ao correspondente." (`lib/hub/avisosDeSucesso.ts:28`); o correspondente clica
  "Corrigido: reenviar para análise" na C02 (volta a `EM_ANALISE`), e o passo 13 segue como hoje.

Os números dos passos seguem a spec da supertask (seção 1); os passos novos ganham sufixo para não
renumerar o que o `README-percurso.md` e a spec citam. O tempo do percurso sobe (hoje 46–58 s,
#136); estimativa não medida.

## 2. Escrita durante uma releitura automática

### Como é hoje

A releitura sozinha marca o caminho (`relendoSozinhos`, `site/lib/hub/api.ts:299-331`) para a barra do
topo não acender; uma escrita esquece as marcas (`esquecerReleiturasSozinhas`, chamada em
`api.ts:148,156`) para que a releitura que vem do clique acenda a barra. Coberto por unitário
(`lib/hub/api.test.ts:349-365`: "uma escrita esquece a releitura sozinha em curso", "o fim de uma
releitura não apaga a marca da seguinte"). O e2e `releitura-entre-usuarios.spec.ts` cobre a releitura
pelo intervalo, pelo foco, com a aba oculta, sem desmontar o formulário e montada duas vezes
(`:103,131,149,165,274`), mas nenhum caso tem uma escrita no meio.

O que pode dar errado de ponta a ponta, e o unitário não vê: (a) a barra não acender no clique porque
a marca ainda estava lá; (b) a resposta **velha** da releitura sozinha, que chega depois da escrita,
sobrescrever na tela o dado novo que a releitura da escrita trouxe. O SWR descarta revalidação iniciada
antes de um `mutate` (é o que o `mutate(releAposEscrita)` de `api.ts:185` deveria garantir), mas isso
**não foi conferido** neste código.

### O que muda

Um caso novo em `e2e/releitura-entre-usuarios.spec.ts`, com `page.route` e o relógio do Playwright,
como os outros:

1. a C02 aberta; o intervalo dispara a releitura sozinha, e a rota do `GET` do processo **segura** a
   resposta (uma promessa que o teste solta depois), devolvendo o estado velho;
2. com ela pendurada, o correspondente clica "Avançar etapa" (`POST`), a API falsa passa a responder o
   estado novo, e a releitura da escrita chega;
3. confere: a barra do topo acendeu durante a releitura da escrita; a tela mostra a etapa nova;
4. solta a resposta velha: a tela **continua** na etapa nova, e a barra apaga.

Se o passo 4 falhar, é bug (não só teste), e a correção entra na mesma PR: descartar a resposta da
releitura sozinha iniciada antes da escrita.

## 3. Leitor da simulação com um PDF real de duas páginas

### Como é hoje

`UnpdfLeitorDeSimulacaoCaixa` lê todas as páginas, com a 2 abaixo da 1
(`api/src/financiamento/objects/leitor/UnpdfLeitorDeSimulacaoCaixa.ts:8-15`). Os testes
(`UnpdfLeitorDeSimulacaoCaixa.test.ts:6-45`) usam só o PDF **sintético**
(`tests/support/pdfDaSimulacao.ts`), inclusive para "as perguntas que passam para a página 2"
(`:24-30`). O sintético reproduz o layout que a spec levantou de **um** PDF real, o da reunião de 22/09,
que tem dado pessoal e não entra no repositório (spec da simulação por PDF, §11 e "Fixture de
extração"). O anexo B, item 37, anotou que a regra da página 2 foi deduzida desse PDF só.

### O que muda

Um segundo PDF **real** do simulador, sem dado pessoal, com as perguntas na página 2:

- gerado no simulador habitacional público da Caixa com dados inventados e **dois proponentes** (é o
  que empurra as perguntas para a página 2, pelo comentário do leitor) — **não confirmado** que o
  simulador público produz o mesmo PDF que o correspondente recebe, nem que ele não imprime nome ou
  CPF (pergunta 1);
- conferido à mão antes de entrar: `pdftotext` sem nome, CPF, data de nascimento nem e-mail de gente
  real;
- entra em `api/tests/support/fixtures/simulacao-duas-paginas.pdf`, com os valores esperados num
  `.ts` ao lado (os inventados, que podem estar no repositório);
- teste novo em `UnpdfLeitorDeSimulacaoCaixa.test.ts`: lê o real de duas páginas campo a campo, com
  `naoEncontrados` vazio.

## Fora do escopo

- Percurso num celular de verdade (é o teste do P.O. em 30/09, `BACKLOG.md:169`).
- Conferir o PDF renderizado no "Ver PDF" (o Chromium headless não renderiza PDF, #136).
- Outros ramos do percurso (cancelamento, troca de unidade, desistência): cabem depois, no mesmo molde.

## Perguntas em aberto

1. **De onde vem o PDF real de duas páginas?** Proposta: o correspondente (ou o Gabriel) gera um no
   simulador com dados inventados e dois proponentes; se o simulador só emite com CPF real, fica o
   sintético e a lacuna é registrada como aceita (o anexo B já diz "não verificado com outro PDF").
2. **Os passos novos entram no percurso ou num spec irmão** (`percurso-com-correcoes.spec.ts`), com o
   mesmo ambiente? Proposta: no mesmo spec, porque o ambiente é caro de subir e os passos novos dependem
   do estado dos anteriores; se o tempo passar de ~90 s, separar.
3. **Se o passo 4 do caso da releitura falhar**, a correção entra aqui ou vira task? Proposta: aqui,
   porque é o teste que prova o bug.

## Pronto quando

- `PERCURSO_DATABASE_URL=<banco local> bun x playwright test -c playwright.percurso.config.ts` passa
  com os passos 8a e 12a, duas rodadas seguidas, e o `README-percurso.md` lista os passos novos.
- Regressão provada no percurso: com o `correcaoComOCorretor` da C02/C05 sempre falso, o 12a falha
  (e se desfaz). A recusa da API (`CORRECAO_EM_ABERTO`) já tem teste de entidade; o percurso prova a
  tela.
- O caso novo de `releitura-entre-usuarios.spec.ts` passa; ele falha se o `esquecerReleiturasSozinhas`
  sair da escrita (voltar e ver falhar).
- O teste do leitor com o PDF real de duas páginas passa (ou a pergunta 1 registra por que não há PDF).

## Tamanho e dependências

**Média.** Três frentes independentes, que podem sair em PRs separadas. O item 1 muda se a task 45
(aceite com documento faltando) mudar a regra do aceite; o item 2 depende de nada.

## Como fechou o item 2 (12/10)

Dois casos novos em `e2e/releitura-entre-usuarios.spec.ts`, na C02, com a releitura sozinha pendurada
pela API falsa:

- **Sucesso:** "Avançar etapa" no meio da sozinha; a releitura da escrita traz "Em análise", e a resposta
  velha, solta depois, não volta a tela (o SWR descarta a revalidação mais antiga). Sem bug: nenhuma
  correção de código. Vermelho provado com uma sozinha que grava no cache o que chega por último.
- **Falha depois do commit** (`AUDITORIA_NAO_REGISTRADA`): a ação acaba na hora e a releitura segue; a
  barra do topo fica acesa por ela, porque a escrita esqueceu a marca da sozinha. Vermelho provado tirando
  o `esquecerReleiturasSozinhas` do caminho de erro do `chamarApi`.
- No sucesso a marca esquecida não aparece na tela: quem acende a barra é a ação (`useAcao`), que espera a
  releitura da escrita. Por isso o segundo caso.
- A sozinha sai pela volta à aba, e não pelo intervalo: o `fastForward` do relógio adianta o
  `performance.now` da página, e a saída animada da barra (motion, WAAPI) ficava ~30 s no DOM depois de
  a atividade acabar. Quem medir "a barra apagou" depois de um `fastForward` cai nisso.

Os itens 1 (percurso) e 3 (PDF real) seguem abertos.

## Como fechou o item 1 (13/10)

Pela decisão de 12/10, ficou num spec à parte, `e2e/percurso-com-correcoes.spec.ts`, na mesma config
(`playwright.percurso.config.ts`) e com outro cliente. Os passos estão no `README-percurso.md`.

- As constantes e a entrada dos dois percursos foram para `e2e/percurso/comum.ts`.
- A config padrão ignora o spec novo, como já ignora o da reunião. Conferido com `playwright test --list`.
- A semente (`scripts/seed-percurso.ts`) cria as contas em `auth.users` antes de inserir em `usuario`.
  Sem isso, ela falhava na 5437 de hoje, que é o Supabase local (FK da migration 0003).
- O passo 7 do percurso da reunião procura o link do cliente pelo nome exato. Com dois processos, a A07
  mostra a coluna de contato, e o link do WhatsApp também casava.
- Os dois specs passaram duas vezes seguidas (29/29, cerca de 1 min). Vermelho provado no 12a com
  `correcaoComOCorretor` sempre falso.

Com isso, a task 50 fecha: o item 2 entrou na #252, e o item 3 fica com o PDF sintético (decisão de 12/10).
