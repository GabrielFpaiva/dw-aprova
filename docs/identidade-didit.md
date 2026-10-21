# Ligar a identidade pela Didit (task 29, frente 4)

Passo a passo para o Gabriel. O código já está na `main`: sem as três variáveis da Didit no Render, a API responde
`PROVA_DE_VIDA_NAO_CONFIGURADA`, o app fica no explorar com a faixa "Em breve você confirma sua identidade por aqui" e
a negociação do cliente do app não espera a pré-aprovação. Nada muda em produção até o passo 3.

Detalhe de cada chamada à Didit: spec `superpowers/specs/2026-10-19-task-29-frente-4-identidade-e-pre-aprovacao-design.md`,
"A identidade pela Didit".

## 1. A conta e o workflow (console da Didit)

1. Criar a conta em [business.didit.me](https://business.didit.me) (não pede cartão; 500 verificações grátis por mês
   por recurso). O preço muda em 01/11/2026: conferir a tabela antes de ligar.
2. Criar o **workflow** com três etapas e decisão automática (sem revisão manual), nos limiares padrão:
   - **ID Verification:** Brasil, RG e CNH;
   - **Passive Liveness;**
   - **Face Match 1:1.**
3. Nos atributos da resposta do workflow, deixar **`front_image` e `back_image` liberados**. Se ficarem restritos, a
   Didit os devolve nulos e todo cliente aprovado vira "documento não confirmado" (a API não tem de onde tirar a cópia
   do `RG_CPF`).
4. Anotar o **id do workflow** (vai para `DIDIT_WORKFLOW_ID`).

## 2. A configuração da conta

1. **Retenção da conta em 1 mês** (o mínimo; o padrão é ilimitado). É a rede de segurança: a API já apaga a sessão e o
   User do cliente na Didit logo depois da decisão, e a rotina diária tenta de novo o que falhar.
2. **Destino do webhook:** `https://dw-aprova-z2lo.onrender.com/webhooks/didit`. O console mostra o
   `secret_shared_key` **uma vez só**: copiar na hora (vai para `DIDIT_WEBHOOK_SECRET`).
3. **Chave da API** com as permissões de criar sessão, `read:sessions` e `delete:sessions` (vai para `DIDIT_API_KEY`).
   A exclusão do User (`POST /v3/users/delete/`) aceita qualquer chave ativa da aplicação.

## 3. As variáveis no Render

No serviço da API (Environment), as três juntas. Faltando uma, a identidade segue desligada.

| Variável | Valor |
|---|---|
| `DIDIT_API_KEY` | a chave do passo 2.3 |
| `DIDIT_WORKFLOW_ID` | o id do passo 1.4 |
| `DIDIT_WEBHOOK_SECRET` | o `secret_shared_key` do passo 2.2 |

`PROVA_DE_VIDA_MOCK` só existe no e2e (a Didit de mentira): não vai para o Render.

## 4. Abrir o app

1. **`APP_DO_CLIENTE_ABERTO=true`** no Render. Sem ele, todas as rotas do app, a identidade inclusive, respondem 404
   (`PortaDoApp`). O `CORS_ORIGINS` já tem `https://dw-aprova-app.vercel.app` e `https://localhost` (o Android).
2. **Gerar o APK** com a API de produção: `packages/app/README.md`, "APK de teste". O APK pede a câmera para o modal
   da Didit (a permissão `CAMERA` já está no manifesto).

## 5. Testar de ponta a ponta

Com um CPF de teste, no navegador (`https://dw-aprova-app.vercel.app`) e no APK:

1. A entrada com o código do e-mail, a análise e a 04A ("Autorizo a DW e a Didit a usar a foto do meu documento e do
   meu rosto só para confirmar que sou eu.").
2. O modal da Didit abre a câmera de trás no documento e a da frente no rosto; o fim leva à espera ("Estamos
   confirmando sua identidade") e, com a decisão, à 04G.
3. No Hub, a ficha do cliente tem o `RG_CPF` (origem app). No console da Didit, a sessão sumiu.
4. A renda, os documentos e "Mandar para a análise"; o corretor confere ou devolve no bloco "Pré-aprovação do app"; a
   conta sem senha no fim.

Se a câmera não abrir no APK, o plano B da spec é abrir o `url` da sessão no navegador do sistema (Custom Tabs).

## Desligar

Apagar uma das três variáveis `DIDIT_*` no Render. O app volta ao explorar com a faixa "Em breve" e a trava da
negociação desliga (R2). Quem estava na espera fica lá até a Didit voltar; a rotina diária consulta as sessões sem
decisão há mais de uma hora.

## Acompanhar

- **Saldo:** os créditos da Didit são pré-pagos e sem recarga automática. Sem crédito, a Didit recusa a sessão e o app
  mostra "Não foi possível abrir a verificação agora". Acima de 500 por mês, cada cliente custa cerca de US$ 0,30.
- **Limite por cliente:** 5 sessões em 24 horas (`PROVA_DE_VIDA_EM_EXCESSO`).
- **Log `ALERTA`:** a Didit aprovou, mas o storage recusou guardar o documento por configuração (credencial ou bucket).
  O cliente espera até a configuração voltar (ruling J6).
- **RG antigo sem CPF impresso** pode ser recusado (o CPF vai como número esperado do documento). A saída é a corretora,
  ou o ajuste da regra no workflow.
