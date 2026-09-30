# Task 74 · API + Hub · Fotos do empreendimento no Storage

Da supertask da reunião de 29/09 (noite), frente H, decisão 16
(`2026-09-29-supertask-reuniao-gerente-design.md`): as fotos do empreendimento vão para um bucket
público `empreendimentos`; a `empreendimento.galeria` guarda os caminhos desse bucket; o cadastro e a
edição do Hub fazem o upload; a landing e o app leem dali. Migration 0047 (o bucket), sem mudança de
tabela.

## Como é hoje

- `empreendimento.galeria` (`schema/estoque.ts:32`) é `jsonb` com uma lista de chaves.
- O envio já existe: `POST /empreendimentos/galeria` (`IniciarEnvioDaGaleria`, em
  `estoque/usecases/index.ts`) gera `galeria/<uuid>.<ext>` e assina o envio no bucket **privado**
  `documentos` (`SupabaseDocumentoStorage`), o mesmo dos documentos do cliente. Confere o limite da G05
  antes de assinar.
- A leitura assina cada imagem por 1 h (`estoque/objects/galeria.ts`: `assinarGaleria`, `assinarCapa`):
  `GET /empreendimentos` (app, token de cliente, só o publicado), `/empreendimentos-admin` (Hub) e a
  capa da A09 (`EstoquePorEmpreendimento`).
- O formulário do Hub (`components/hub/dono/FormularioDeEmpreendimento.tsx` e a conectada) envia pelo
  `PUT` direto ao storage e salva as chaves.
- A landing não lê a galeria: o carrossel da home mostra `IMOVEIS`, conteúdo fixo com fotos em
  `public/empreendimentos` (`lib/conteudo.ts`), marcado DEMO.
- A leitura do app (`ListarEmpreendimentos`) exige conta ou token de cliente; a landing não tem nenhum.

## O que muda

1. **Bucket público `empreendimentos`** (migration 0047). Criado em `storage.buckets` com
   `public = true`, só `image/png` e `image/jpeg` (o que o `IniciarEnvioDaGaleria` aceita) e o
   `file_size_limit` do limite vigente da G05 (`regra_operacional.tamanho_maximo_mb`, 10 MB sem regra
   gravada). Guardada por `to_regclass('storage.buckets')`, como a 0011: no Postgres puro dos testes não
   faz nada. `ON CONFLICT DO UPDATE`: rodar de novo não duplica. Também no `supabase/config.toml`.
2. **O limite da G05 vale para os dois buckets.** O `DrizzleLimiteDoBucket` passa a gravar o
   `file_size_limit` do `documentos` e do `empreendimentos` na mesma transação da regra, e falha
   (`BUCKET_DE_FOTOS_NAO_ENCONTRADO`) se o schema `storage` existe e o bucket das fotos não. A rota
   `PUT /regras-operacionais` responde 503 com o código (e com o `BUCKET_DE_DOCUMENTOS_NAO_ENCONTRADO`,
   que antes também virava 500 `ERRO_INESPERADO`), e a G05 diz que é o armazenamento de arquivos, não
   "tente de novo" (`lib/hub/falhaAoSalvarRegras.ts`). Sem isso, a
   URL assinada de envio aceitaria foto acima do limite que o usecase acabou de conferir (`revisar-pr`,
   "Limite técnico no lugar do limite vigente").
3. **Porta `FotoStorage`** (`shared/storage`), com `MockFotoStorage` e `SupabaseFotoStorage` no
   `SHARED_REGISTRY` (mock / integration / real, como o `DocumentoStorage`): `signedUploadUrl` (envio
   assinado com a service role) e `urlPublica` (só monta
   `<SUPABASE_URL>/storage/v1/object/public/empreendimentos/<chave>`, sem rede). O bucket pode ser
   trocado por `SUPABASE_BUCKET_EMPREENDIMENTOS`. O Supabase é lido no uso, não no construtor, para a
   API nascer sem ele, como o `SupabaseCopiaStorage`.
4. **O envio vai para o bucket público.** O `IniciarEnvioDaGaleria` gera `fotos/<uuid>.<ext>` e assina
   pelo `FotoStorage`. A `galeriaKey` aceita `fotos/…` e `galeria/…`, e nada mais.
5. **Leitura dupla.** `urlsDaGaleria` e `capaDaGaleria` (no lugar de `assinarGaleria` e `assinarCapa`):
   a chave `fotos/…` vira a URL pública, sem ir ao storage; a `galeria/…` antiga segue assinada por 1 h
   no `documentos` e é pulada se sumiu. A ordem é a da galeria. O `ListarEmpreendimentos`, o
   `ObterEmpreendimento` e a capa da A09 usam as duas; a forma da resposta não muda, e o app não precisa
   de nada.
6. **Vitrine da landing: `GET /vitrine/empreendimentos`** (`VitrineDeEmpreendimentos`, `publico`,
   sem `exigirContaOuApp`), com `Cache-Control: public, max-age=60` na resposta de sucesso (a rota é
   anônima e sem limite de taxa). As faixas das unidades saem de uma leitura só, agrupada
   (`UnidadeRepository.faixasDasDisponiveis`, um `GROUP BY`), e não de uma consulta por empreendimento.
   Devolve sempre só o publicado, para qualquer um que chame (inclusive a
   equipe, que no catálogo vê tudo), com `nome`, `bairro`, `cidade`, `uf`, `fotos` (só as públicas, na
   ordem da galeria) e a faixa de `quartos` e `metragem` das unidades **disponíveis** (`null` sem
   nenhuma). Nunca o valor da unidade: a landing mostra parcela, nunca preço total.
7. **Landing lê a vitrine** (`lib/vitrine.ts`). A home (`app/(marketing)/page.tsx`) vira componente
   assíncrono: busca a vitrine no servidor do Next (`NEXT_PUBLIC_API_URL`, espera de 2,5 s, ISR de 5 min)
   e passa os cards ao `CarrosselImoveis`. Empreendimento sem foto pública não entra (a faixa é de
   fotos). **Cai no `IMOVEIS` fixo** quando a vitrine não tem card, a API responde erro, não responde,
   demora ou manda outra coisa: a landing nunca quebra. O card da vitrine tem bairro e cidade, nome,
   "2 a 3 quartos, 42,5 a 58 m²" e o "Conversar"; sem parcela e sem situação da obra, que a API não tem
   (o card os esconde, e o "Conversar" continua à direita). A URL da foto só entra se for http(s)
   absoluta, normalizada pelo `URL`, e vai entre aspas no `url("…")` do CSS.
8. **Hub.** O passo "Guarda a galeria no storage privado · As imagens só abrem por link que expira em 1
   hora" do formulário não é mais verdade: vira "Guarda as fotos para o app e o site · Aparecem para os
   clientes só depois de você publicar". A miniatura da edição já usa a URL que a leitura devolve
   (pública ou assinada), e o `PUT` volta com as chaves (`galeriaChaves`), como antes.

## Decisões

- **Leitura dupla, e não migrar as fotos antigas.** Migrar pediria copiar cada objeto de `documentos`
  para `empreendimentos` e reescrever a `galeria` de cada linha, em produção, com a service role — um
  script fora do drizzle, para uma base que hoje tem poucos empreendimentos (quase todos de teste). A
  leitura dupla custa um `if` por chave, e a foto antiga continua funcionando no app e no Hub. O preço:
  ela não aparece na vitrine da landing (que não assina nada) até o Gerente reenviar a foto pela edição
  (remover a antiga e adicionar de novo). Copiar em lote fica em "Fora".
- **A vitrine não assina.** Uma rota anônima que assina N objetos por visita é amplificação de custo e
  de carga no storage, e a URL assinada de 1 h num HTML guardado por ISR pode vencer antes da releitura.
  Só a foto pública entra.
- **Quem protege a foto do não publicado.** O bucket é público: quem tiver a URL baixa a foto. Três
  coisas seguram: o nome é `fotos/<uuid>` aleatório; o bucket nunca é listado (a migration não cria
  policy de `select` em `storage.objects`, e a listagem pela API exige uma); e só as leituras que
  filtram o publicado (`ListarEmpreendimentos` e `ObterEmpreendimento` para quem não é da equipe, e a
  vitrine) entregam a URL para fora do Hub. Ocultar um empreendimento tira as fotos da vitrine e do app,
  mas não revoga a URL que alguém já viu: aceitável para foto de divulgação, e dito aqui.
- **A foto pública não confere existência.** A leitura antiga pulava a imagem que sumira do storage
  porque assinava uma a uma; a pública é só um endereço. A chave só entra na galeria depois do `PUT` do
  navegador dar certo, e nada apaga objeto do bucket, então a foto que falta é caso de exceção (imagem
  quebrada), não de fluxo.
- **Faixa das disponíveis.** O card mostra o que a pessoa pode comprar hoje; unidade vendida ou em
  negociação não entra na faixa. Empreendimento publicado sem unidade disponível continua na vitrine,
  sem a linha de quartos.

## Ordem de deploy

- A migration 0047 está no lote da `integracao/supertask-gerente` (`docs/migrations-pendentes.md`),
  mas **pode ir à produção antes do merge do lote na `main`**, e é o recomendado: não depende de código
  nenhum (a API de hoje não lê o bucket) e é idempotente (`ON CONFLICT DO UPDATE`). Roda-se o SQL do
  arquivo à mão, pelo pooler, com o ok do Gabriel; o `migrate` do fim do lote o executa de novo sem
  efeito (só realinha o `file_size_limit` ao limite da G05 daquele momento) e o registra no journal.
- **A API nova depende do bucket**: sem ele, o envio de foto do Hub falha (o storage recusa bucket
  inexistente) e o Salvar do limite na G05 responde 503 `BUCKET_DE_FOTOS_NAO_ENCONTRADO` e não grava. A leitura não quebra: a `galeria/…` antiga segue
  assinada no `documentos`, e ainda não há `fotos/…` gravada.
- Site antes da API: a vitrine responde 404, e a landing cai no `IMOVEIS`. API antes do site: a
  resposta de envio e das leituras tem a mesma forma, e o formulário antigo funciona com a chave nova.

## Fora

- Copiar as fotos `galeria/…` antigas para o bucket público (script avulso com a service role, que
  reescreve a `galeria` de cada empreendimento). Até lá, reenviar pela edição.
- Apagar do bucket a foto removida da galeria ou enviada e nunca salva (órfã). Hoje o `documentos` tem o
  mesmo comportamento com a `galeria/…`.
- Parcela, situação da obra e selos no card da vitrine: a API não tem esses dados. O card fica sem eles,
  e o `IMOVEIS` DEMO continua sendo só a reserva.
- Otimização de imagem (transformação do Supabase é do plano Pro; `next/image` com domínio remoto).

## Pronto quando

- API: `FotoStorage.test.ts` (mock e URL pública do Supabase sem rede), `LimiteDoBucket.test.ts` (o
  limite chega aos dois buckets e falha sem o de fotos; a migration 0047 cria o bucket público com o
  limite da G05, idempotente, e passa sem o schema `storage`), `galeria.test.ts` (leitura dupla, ordem,
  capa sem assinar), `IniciarEnvioDaGaleria.test.ts` (chave `fotos/<uuid>`), `EstoqueUsecases.test.ts`
  (leitura dupla no app, vitrine só do publicado para anônimo, app e equipe, sem valor),
  `Estoque.http.test.ts` (vitrine anônima pelos middlewares de verdade), `hub/usecases/Estoque.test.ts`
  (capa pública na A09).
- Site: `lib/vitrine.test.ts` (card da vitrine, foto inválida fora, e o conteúdo fixo em todo caso de
  falha); `e2e/estoque.spec.ts` (envio grava `fotos/…`; a edição mostra a foto antiga assinada e a nova
  pública e devolve as duas chaves); `e2e/landing.spec.ts` segue verde com a API fora (conteúdo fixo).
