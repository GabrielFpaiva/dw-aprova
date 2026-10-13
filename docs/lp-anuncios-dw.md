# LP de anúncios DW Imóveis

Implementação de 13/10/2026. Rota: `/seu-apartamento`.

## Entrega e ambiente

- Identidade existente: Nunito Sans, azul-marinho, verde e fundo claro; logotipo e foto reais do acervo do site.
- Nome e WhatsApp → `POST /leads/captura` → confirmação `{ recebido: true }` com HTTP 201 → WhatsApp `558393616031`.
- Seções de apresentação, três passos, DW Aprova, dúvidas e aviso sobre uso dos dados.
- Apresentação do app leva ao cadastro: não foi informado um endereço público verificado para download.
- A API existente deduplica por telefone e conserva a origem inicial. Um reenvio não cria outro lead, nem substitui a atribuição original. O evento Meta mede envio confirmado do formulário, não pessoas inéditas na base.
- Os dados pessoais não entram na URL de saída nem nos parâmetros do evento Meta.

Prévia visual, protegida pela autenticação Vercel:

https://dwimoveisjp-5fok8p2it-gabriels-projects-b8058245.vercel.app/seu-apartamento

Deployment: `dpl_HP19U7g7L8hbTuD7bQSMGKLyn8ET`, estado `READY`. Build Next e TypeScript passaram na Vercel.

O endereço definitivo recomendado é `https://dwimoveisjp.com.br/seu-apartamento`. Não precisa comprar outro domínio nem alterar DNS. A prévia é para revisão visual: o preflight da API não autoriza sua origem; o domínio oficial já é autorizado. Nenhum lead foi enviado ao banco real durante os testes.

## Meta

- Portfólio: DWImoveis, `1100122519653752`.
- Conta de anúncios: DWIMOVEIS, `1635450838219289`.
- Conjunto de dados existente: `pixel 1`, `1074334988760763`, já vinculado à conta.
- `META_PIXEL_ID=1074334988760763` cadastrado na Vercel, ambiente Production.
- Código de Pixel limitado à LP e a `VERCEL_ENV=production`; previews não emitem eventos.
- Consentimento opcional, persistido no navegador e alterável abaixo do formulário. Recusa ou bloqueio do Pixel não impede a captura.
- `PageView` após aceite; `Lead` somente após confirmação da API. Validação recusada, HTTP 429/500 e resposta 201 sem confirmação não geram conversão.
- Sem correspondência avançada automática; `autoConfig=false` antes da inicialização.
- Na interface da Meta, conferidos eventos automáticos e correspondência avançada desligados; desativada e verificada a opção “Incluir automaticamente informações mais detalhadas de páginas e produtos”.
- Não há CAPI nesta entrega. A pausa de 350 ms antes de abrir o WhatsApp dá uma janela ao Pixel, mas não garante entrega. Bloqueadores, consentimento recusado e saída da página podem reduzir eventos na Meta em relação ao CRM.
- Ainda falta comprovar o recebimento real de `PageView`/`Lead` em Eventos de teste, após publicação no domínio definitivo. Não declarar o rastreamento validado em produção antes disso.

## Link do anúncio

Destino: `https://dwimoveisjp.com.br/seu-apartamento`.

Parâmetros de URL no anúncio:

```text
utm_source={{site_source_name}}&utm_medium=paid_social&utm_campaign={{campaign.id}}&utm_content={{ad.id}}&utm_term={{adset.id}}
```

Usar IDs evita perder referência quando o nome de uma campanha muda. A origem reconhece `fb` e `ig`; campanha e anúncio ficam em campos próprios; conjunto/UTMs ficam no link de origem. Links de corretor podem acrescentar `corretor=CODIGO_REAL`.

Na campanha, selecionar destino Site, o conjunto de dados acima e o evento `Lead`, conforme as opções disponíveis na conta. Não configurar outra regra automática de Lead para clique no botão: o código já dispara após cadastro confirmado. Nenhuma campanha, orçamento ou anúncio foi criado ou publicado.

## Publicação e verificações finais

1. Razão social e CNPJ incluídos conforme comprovante fornecido em 13/10/2026: DW IMOVEIS LTDA, 63.428.505/0001-71. Falta o CRECI, que não consta nesse comprovante. Não reutilizar os exemplos da home antiga.
2. Confirmar o texto completo de privacidade e identificação do responsável. O aviso local descreve este formulário; não substitui a política de todos os serviços da DW.
3. Publicação autorizada pelo responsável em 13/10/2026 por merge na `main`. Configurar `CAPTURA_LIGADA=true` em Production antes do build; a flag é lida na compilação. CRECI e política completa seguem como pendências de conteúdo, sem inventar dados.
4. Conferir a captura com um contato autorizado e verificar o lead na fila do Hub e a saída para o WhatsApp.
5. Validar os eventos na Meta no domínio real, com consentimento; confirmar ausência de evento na falha ou recusa.

O endpoint da API respondeu ao OPTIONS com `Access-Control-Allow-Origin: https://dwimoveisjp.com.br` em 13/10/2026. O preflight da prévia não trouxe esse cabeçalho: não usar a URL de preview nos anúncios.

## Verificação

- `bun test lib components app`: 1.772 testes passaram.
- 7 cenários de `e2e/campanha.spec.ts` passaram com Chrome: atribuição, confirmação, duplo envio, consentimento, falhas, revogação e celular.
- 7 cenários existentes de `e2e/captura.spec.ts` passaram.
- TypeScript e Biome dos arquivos alterados passaram.
- Revisão visual no navegador: desktop e viewport 390×844; prévia publicada aberta e conferida.

Para repetir E2E no Mac sem baixar o Chromium do Playwright:

```sh
cd packages/site
PLAYWRIGHT_CHANNEL=chrome bun x playwright test e2e/campanha.spec.ts e2e/captura.spec.ts --workers=2
```

Os testes interceptam API, script da Meta e WhatsApp. Nunca executar testes de banco pela raiz: o `.env` da raiz aponta para o remoto, conforme `CLAUDE.md`.
