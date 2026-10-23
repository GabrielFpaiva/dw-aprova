# Vídeo de lançamento e "Libere seu acesso ao app" na landing

Data: 2026-10-23. Escopo: duas entregas ligadas, o vídeo e a seção da home que o usa.

## Intenção

Quem chega na landing do DW Aprova precisa entender em 60 segundos como o app funciona e sair com o app no celular. A página também precisa captar o lead de quem ainda não instalou. O vídeo mostra o app; o formulário rápido é a porta para baixá-lo ou abri-lo.

## Objetivos

- Vídeo de lançamento de cerca de 60s, animação cuidada (movimento de verdade, não slideshow), narrado em português, tom acolhedor.
- O vídeo abre sozinho na primeira visita à home, mudo e com legenda, em tela cheia. Dá para fechar; não reabre.
- Botão "Libere seu acesso ao app" na home. Abre formulário rápido (nome e WhatsApp) que grava o lead. Depois do envio, libera Android (APK) e versão web (com opção de instalar no celular).
- Home responsiva de verdade, primeiro celular, depois desktop.
- Logo correta na página e no vídeo.

## Não objetivos

- Não criar outro formulário nem outro endpoint de lead.
- Não é segurança: o APK é de teste, o link atrás do formulário é só convite. Quem copiar o endereço baixa direto.
- Sem loja (Play Store/App Store) nem build iOS (task 107).
- Não mexer nas páginas internas (`/contato`, `/seu-apartamento`).

## Anti-objetivos (seria fracasso mesmo funcionando)

- Vídeo que toca com som sozinho, ou que reabre a cada visita.
- Formulário comprido que afasta o lead.
- Peso do vídeo que atrasa o carregamento da home no celular.
- APK de 8 MB dentro do histórico do git sem decisão.

## Decisões do Gabriel

- Tom da narração acolhedor; voz da ElevenLabs (id `TOXnXBKJSHqTwwqoWW0D`); animação "foda", mais produzida que gravação de tela.
- Cenas: primeiro acesso, demonstrar interesse, chatbot (assistente flutuante), todas as telas principais, envio de documentos, meu perfil, animações.
- Vídeo abre sozinho, mudo, na primeira visita, na landing que já existe (`packages/site`).
- Acesso ao app é liberado pelo formulário (não livre). A opção da web inclui instalar no celular.

## Escolhas minhas (corrija se discordar)

- **Remotion** para animar e renderizar (React, mp4 determinístico). Projeto em pasta própria fora do repo do app (`~/Desktop/job/tools/dw-aprova-video`); `ffmpeg` só junta o áudio e gera as duas proporções (16:9 e 9:16).
- Telas do vídeo vêm dos exports do `.pen` (`exports/*.png`) ou do app em Storybook, dentro de moldura de celular. Roteiro de 8 cenas do storyboard aprovado na conversa (abertura, primeiro acesso, cadastro/login, explorar e interesse, assistente, minha compra com documentos, notificações e perfil, fecho com download).
- Roteiro da narração escrito por mim, Gabriel aprova antes de gerar a voz.
- Chave da ElevenLabs só em `.env` local gitignored. Gabriel deve revogar a chave que passou pelo chat.
- Formulário: reaproveitar `components/captura/FormularioDeCaptura.tsx` e `enviarCaptura` de `lib/captura.ts`, com uma origem nova (ex.: `home-acesso-app`) para separar esses leads dos de `/contato`. Depois do 201, uma flag em `localStorage` guarda "liberado" para não pedir de novo.
- Instalar no celular: Android usa `beforeinstallprompt`; iPhone mostra passo a passo "Compartilhar > Adicionar à tela de início". Se o app web já for PWA (há `manifest.webmanifest` em `packages/app/public`), reaproveitar; senão, só o passo a passo.
- Vídeo da home: arquivo `.mp4` leve (poster + `preload="none"`, versão menor para celular), autoplay mudo `playsInline`, legenda em `.vtt`, botão "ligar som" que troca para a faixa com narração.
- Primeira visita detectada por `localStorage`; falha no armazenamento (aba anônima) não pode quebrar a página.
- Respeitar `prefers-reduced-motion`: não abre sozinho nesse caso.

## Em aberto para o construtor

- Onde hospedar o APK (ver pergunta ao Gabriel abaixo).
- Qual arquivo de logo usar (padrão: `assets/brand/dw-aprova-logo.png`).
- Referência de estilo de animação não foi dada: construtor propõe 2 direções curtas (um teaser de 5s cada) antes de renderizar o vídeo todo.

## Verificação

- Teste e2e (Playwright, já no `packages/site`) cobrindo: abre na primeira visita e não na segunda; formulário envia lead e libera os botões; sem JS não envia (regra já existente do formulário).
- Conferência manual em 360px, 390px, 768px e 1280px, mais iPhone e Android reais.
- Peso do vídeo e Lighthouse da home antes e depois.

## Fora do repo

Gerar o APK novo (o de 21/10 é debug) é decisão e ação do Gabriel; este documento não liga `APP_DO_CLIENTE_ABERTO`.
