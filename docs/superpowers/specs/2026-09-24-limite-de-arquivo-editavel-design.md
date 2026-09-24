# Tamanho máximo por arquivo editável na G05 — design

> Desenhado em 2026-09-24. Task: *Documento · tornar editável o tamanho máximo por arquivo
> (10 MB)*, que saiu de `2026-09-23-regras-operacionais-design.md` ("Por que os 10 MB não destravam
> aqui"). Texto revisado pelo P.O. em 23/09 (abaixo, na íntegra). Branch
> `feat/limite-de-arquivo-editavel`, saindo de `integracao/2026-09-24` (G05 e prazo de acesso já
> dentro, PR #61).

## A task, como o P.O. revisou (23/09)

> **Situação atual.** O upload vai direto do navegador para o bucket, por URL assinada, sem passar
> pela API. O limite de 10 MB é conferido em quatro pontos: (1) o bucket (`file_size_limit`,
> migration 0011) — é o único que barra o arquivo no momento do upload; (2) a API ao iniciar o
> anexo — o tamanho que o navegador declara (Zod, `TAMANHO_MAXIMO_DOCUMENTO`); (3) a API ao confirmar
> o anexo — o tamanho real no storage (`verificarArquivoEnviado`); (4) a leitura no download
> (`baixar`) — interrompe acima de 10 MB. E o texto "até 10 MB" está fixo na B09.
>
> **O que fazer.**
> - `regra_operacional.tamanho_maximo_mb`, editável na G05, com auditoria.
> - Teto técnico, confirmado antes de começar: o limite global de upload do Storage no Supabase **de
>   produção** (depende do plano). Os 50 MB vieram só do config local.
> - O Salvar da G05 atualiza também o `file_size_limit` do bucket. Como o upload é direto, é o bucket
>   que barra; deixar o bucket fixo no teto deixaria passar arquivo grande, que só seria recusado na
>   confirmação, depois de ocupar o storage. Se a atualização do bucket falhar, o Salvar falha
>   inteiro e nada muda na tabela.
> - A verificação ao iniciar e ao confirmar o anexo passa a ler o valor configurado.
> - A leitura no download usa o teto, não o valor configurado: baixando o limite de 10 para 5 MB,
>   os arquivos de 8 MB que já existem continuam legíveis.
> - O texto da B09 vem do valor configurado.
>
> **Critérios de aceite.**
> 1. Upload direto por URL assinada acima do limite configurado é recusado pelo storage.
> 2. Nenhum arquivo acima do limite vira documento confirmado.
> 3. Não existe combinação em que a API aceita e o storage recusa; a G05 não aceita valor acima do
>    limite global de produção.
> 4. Depois de reduzir o limite, documentos antigos maiores que o novo limite continuam baixáveis.
> 5. Se a atualização do bucket falhar, o limite na tabela não muda e o admin vê o erro.

## Decisões

| Decisão | Escolha | Por quê |
|---|---|---|
| Unidade | **MB inteiros na tela e na tabela; bytes = MB × 1024 × 1024** | é a conta que o código já faz (`10 * 1024 * 1024`) e o que a tela sempre escreveu como "MB" |
| Intervalo | **1 a `TETO_DE_ARQUIVO_MB`** | abaixo de 1 MB nenhum documento escaneado cabe; acima do teto o storage recusa o que a API aceitaria (critério 3) |
| O teto | **parâmetro, `TETO_DE_ARQUIVO_MB` em `LimitesDocumento.ts`**, valor a confirmar (ver "Em aberto") | é config do projeto Supabase, não sai pela API do bucket; o código não descobre sozinho |
| Como o Salvar mexe no bucket | **`UPDATE storage.buckets` na mesma transação da regra** | é o que a migration 0011 já faz com a mesma conexão; uma transação só cumpre o critério 5 sem compensação — o `UPDATE` falhou, o `ROLLBACK` leva a regra junto. Chamar a API HTTP do Storage exigiria desfazer a tabela à mão |
| Postgres sem schema `storage` | **o `UPDATE` do bucket é pulado**, como na 0011 | o banco de teste compartilhado (Railway) não tem Supabase; em todo ambiente real o schema existe |
| Iniciar o anexo | **o Zod fica no teto; o usecase confere o limite vigente** e recusa com `ARQUIVO_ACIMA_DO_LIMITE` (422, com o limite) | o Zod não lê banco; um erro próprio deixa a tela dizer "até 15 MB" em vez de "entrada inválida" |
| Confirmar o anexo | **continua conferindo contra o teto e contra o tamanho declarado** | o declarado já passou pelo limite vigente ao iniciar, e a confirmação exige tamanho real = declarado. A garantia vale para quem **já terminou o upload** dentro do limite: baixar o limite depois não o reprova. Quem ainda não subiu o arquivo quando o limite baixa é barrado pelo bucket, atualizado na mesma transação |
| Download | **teto** | critério 4 |
| B09 | `ListarDocumentosDoCliente` devolve `limiteDeArquivoMb`; o texto "até N MB" sai dele | o corretor não lê `/regras-operacionais` (é de `QUEM_CONFIGURA`) |
| Onde vive a regra | **`RegraOperacional` ganha `limiteDeArquivoMb`**, validado à parte dos prazos (1 a teto, não 1 a 365) | é outra grandeza: não é prazo, não é dia |
| Auditoria | o mesmo evento `editar_regras_operacionais`, com antes/depois só do que mudou | nada novo a inventar; a A12 escreve "MB" para este campo e "dias" para os prazos |

## O que muda

- **Tabela `regra_operacional`**: coluna `tamanho_maximo_mb` (integer, default 10), `CHECK` próprio
  `regra_operacional_tamanho_de_arquivo` entre 1 e o teto. Migration gerada pelo drizzle-kit, com o
  número livre na hora do rebase.
- **`LimitesDocumento.ts`**: `TETO_DE_ARQUIVO_MB` e `TETO_DE_ARQUIVO_BYTES`; `ArquivoDocumentoSchema`
  passa a limitar pelo teto. `TAMANHO_MAXIMO_DOCUMENTO` deixa de ser regra e vira o padrão do pen
  (10) em `PRAZOS_PADRAO` / padrões da regra.
- **`regra/`**: `limiteDeArquivoMb` na entidade, no repositório (`limiteDeArquivoVigenteMb`), em
  `VerRegrasOperacionais` (sai de `fixos`, entra nos editáveis, com `tetoDeArquivoMb` para a tela) e em `EditarRegrasOperacionais`, que
  na mesma transação chama `LimiteDoBucket.aplicar(bytes, tx)`.
- **`LimiteDoBucket`** (porta em `shared/storage`): implementação SQL que faz o `UPDATE
  storage.buckets SET file_size_limit = $1 WHERE id = <bucket>` quando `storage.buckets` existe; o
  nome do bucket vem de `SUPABASE_BUCKET_DOCUMENTOS`, como no storage.
- **`IniciarAnexo` e `EnviarDocumentoDoOnboarding`**: leem o limite vigente na transação e recusam
  acima dele com `ARQUIVO_ACIMA_DO_LIMITE`.
- **`SupabaseDocumentoStorage.baixar`**: interrompe acima do teto, não do limite vigente.
- **Site**: G05 com o item editável (1 a teto, "MB"); B09 com "até N MB" vindo da leitura; A12
  escrevendo "MB" para este campo.
- **Papel**: nada novo — continua `QUEM_CONFIGURA` / `QUEM_CONFIGURA_AS_REGRAS`.

## Testes

1. Entidade: aceita 1 e o teto, recusa 0, teto + 1 e fração, com o campo no erro.
2. `EditarRegrasOperacionais` (porta `LimiteDoBucket` num mock): grava e audita; chama a porta com o
   limite em bytes e a mesma transação quando o limite muda, e não chama quando só um prazo muda; se a
   porta lança, a regra não muda e nada é auditado; acima do teto, `REGRA_FORA_DO_INTERVALO`.
3. `IniciarAnexo` e `EnviarDocumentoDoOnboarding`: com 5 MB salvos, 6 MB é recusado com
   `ARQUIVO_ACIMA_DO_LIMITE` e 4 MB passa; sem linha, vale 10.
4. Confirmar: upload terminado dentro do limite continua confirmável depois de o limite baixar.
5. Download pelo teto: é código do `SupabaseDocumentoStorage`, exercitado só com o Storage de verdade
   (CI com Supabase local).
6. Constraint: `CHECK` recusa 0 e teto + 1.
7. `ListarDocumentosDoCliente` devolve `limiteDeArquivoMb`.

Os testes que dependem do Storage de verdade (critério 1, upload direto recusado pelo bucket) só
rodam com o Supabase local (CI); no banco de teste compartilhado ficam de fora, como os outros de
Storage.

**Onde o limite vale em cada ambiente.** Em produção (e no Supabase local), o bucket e a regra andam
juntos: a mesma transação grava os dois, e o bucket barra o upload direto. No Postgres de teste sem
schema `storage` (Railway), o `UPDATE` do bucket é pulado e o limite só vale pela checagem do
usecase ao iniciar o anexo. Por isso o `UPDATE` fica atrás da porta `LimiteDoBucket.aplicar(bytes,
tx)`: os testes de `EditarRegrasOperacionais` usam um mock e provam (a) que o Salvar chama a porta
com o valor em bytes e a mesma transação, e (b) que, se a porta lança, a regra não muda. Nenhum
schema `storage` é criado no banco compartilhado.

## Em aberto (para o Pablo)

- **O teto.** Qual é o *Upload file size limit* global do projeto de **produção** (Supabase →
  Project Settings → Storage)? Até a resposta, `TETO_DE_ARQUIVO_MB = 50`, que é o padrão do Supabase
  e o do config local; se produção tiver outro valor, muda uma constante e o `CHECK`.
