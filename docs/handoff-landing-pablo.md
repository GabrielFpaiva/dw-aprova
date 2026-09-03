# Landing do DW Imóveis JP — handoff para o Pablo

**Responsável:** Pablo
**Revisor do PR:** Gabriel
**Repositório:** `github.com/GabrielFpaiva/dw-aprova` (privado)

## O que é

Uma landing page para `dwimoveisjp.com.br`, o site da imobiliária. Ela mora no mesmo
repositório do aplicativo DW Aprova, mas é um app separado dentro dele.

O mesmo app Next também vai hospedar o DW Hub em `/dwhub`, o painel onde o corretor
trabalha. **O `/dwhub` não é seu** — é do Gabriel. Você não precisa criar nem tocar nessa
pasta. Elas convivem no mesmo projeto só para que `dwimoveisjp.com.br/dwhub` funcione sem
proxy reverso.

## Onde trabalhar

```
packages/site/
  app/
    (marketing)/        ← SEU TRABALHO É AQUI DENTRO
      layout.tsx
      page.tsx
      ...
    dwhub/              ← do Gabriel, não mexer
  components/
  public/
```

Nada fora de `packages/site/app/(marketing)/`, `packages/site/components/` e
`packages/site/public/`. Se precisar mudar algo em `packages/api/` ou `packages/app/`, fale
com o Gabriel antes.

O `(marketing)` entre parênteses é um route group do Next: ele agrupa as rotas sem aparecer
na URL. `app/(marketing)/page.tsx` responde em `/`, não em `/marketing`.

## Como começar

O monorepo usa Bun, não npm nem pnpm.

```bash
git clone git@github.com:GabrielFpaiva/dw-aprova.git
cd dw-aprova
bun install
```

O `packages/site` ainda não existe — você cria. Da raiz do repositório:

```bash
cd packages
bun create next-app site --typescript --tailwind --app --src-dir=false --import-alias="@/*"
```

Depois, três ajustes obrigatórios para o app entrar no monorepo:

**1.** Em `packages/site/package.json`, trocar o nome:

```json
{
	"name": "@dw-aprova/site",
	"private": true
}
```

**2.** Criar `packages/site/project.json` para o Nx enxergar o app:

```json
{
	"$schema": "../../node_modules/nx/schemas/project-schema.json",
	"name": "site",
	"sourceRoot": "packages/site/app",
	"projectType": "application",
	"targets": {
		"dev": {
			"executor": "nx:run-commands",
			"cache": false,
			"options": { "command": "bun x next dev --port 3000", "cwd": "packages/site" }
		},
		"build": {
			"executor": "nx:run-commands",
			"cache": true,
			"options": { "command": "bun x next build", "cwd": "packages/site" }
		},
		"tsc": {
			"executor": "nx:run-commands",
			"cache": true,
			"options": { "command": "bun x tsc --noEmit", "cwd": "packages/site" }
		}
	}
}
```

**3.** Apagar o `packages/site/.gitignore`, o `README.md` e o `eslint.config.mjs` que o
`create-next-app` gera. O monorepo já tem os dele, e o Biome da raiz cuida do lint.

Para rodar:

```bash
bun x nx run site:dev
```

## Identidade visual

A paleta abaixo é a da casa e já está desenhada no Pencil. Use estes valores, não escolha
outros — mesmo a landing não falando do aplicativo, as duas coisas são da mesma empresa e
precisam parecer da mesma família.

### Cores

| Token | Hex | Uso |
|---|---|---|
| `navy` | `#12284C` | cor estrutural: cabeçalho, rodapé, blocos escuros |
| `ink` | `#14213A` | texto principal |
| `ink-soft` | `#5E6577` | texto de apoio |
| `ink-mute` | `#8B909E` | legendas, nunca informação importante |
| `bg-warm` | `#F4F1EC` | fundo bege da página |
| `surface` | `#FFFFFF` | cards e superfícies |
| `surface-warm` | `#EDE9E1` | campos de formulário |
| `divider` | `#E0DBD1` | linhas divisórias |
| `green` | `#1E9E5A` | estados positivos |
| `green-dark` | `#157A45` | texto e ícone sobre verde claro |
| `green-soft` | `#E4F4EC` | fundo de destaque positivo |

Botões principais usam o degradê verde da logo, 120°: `#97D700` → `#2E9D45`.
Em CSS: `linear-gradient(120deg, #97D700 0%, #2E9D45 100%)`.

### Tipografia

Nunito Sans, e só ela. Títulos em 700, corpo em 400 e 600.

Tamanhos que o app usa e que a landing deve acompanhar: título grande 32px, título de
seção 30px, corpo 17px, apoio 15px, legenda 14px. **Nada abaixo de 14px.**

### Regras que não são negociáveis

O público são pessoas de baixa renda comprando o primeiro imóvel, e boa parte tem mais
idade. Isso manda no design:

- Letra grande e contraste alto. Cinza claro sobre bege não passa.
- Área de toque generosa: botão com no mínimo 48px de altura.
- Texto simples, sem jargão financeiro.
- Ícones só do Lucide (`lucide-react`). Sem emoji, sem Unicode decorativo, sem ícone de
  outra biblioteca.
- Cantos bem arredondados (14 a 18px em botões e cards) e sombra suave.
- Fotos de apartamento em largura cheia do card, cantos arredondados.

A logo oficial está versionada em `assets/brand/dw-aprova-logo.png` (1254×1254, PNG).
Copie para `packages/site/public/` e gere as variações que precisar (favicon, og-image).
Não redesenhe a marca nem mude as cores dela.

## Conteúdo

Uma página só, e o trabalho dela é fazer a pessoa falar com um corretor. Cinco seções:

1. **Dobra** — a promessa ("Saia do aluguel") e o botão que abre o WhatsApp
2. **Como funciona** — três passos, linguagem simples
3. **Prova social** — famílias que já compraram, com foto real de cliente
4. **Dúvidas frequentes**
5. **Rodapé** — contato, CNPJ, política de privacidade

**A landing é da imobiliária e só dela.** O DW Aprova não aparece em lugar nenhum: nem
logo, nem menção, nem link. O aplicativo ainda não foi lançado, e anunciar o que não existe
gera expectativa que a página não cumpre. Todo caminho de conversão termina no WhatsApp dos
corretores.

Quando o app for lançado isso muda, e a mudança será pedida por escrito. Até lá, se algum
texto seu mencionar aplicativo, está errado.

**A landing também não lista imóveis.** Sem back-end, sem API, sem depender de nada que
ainda esteja sendo construído — você pode começar hoje.

Regras de negócio que o texto precisa respeitar:

- A imobiliária vende apartamentos do Minha Casa Minha Vida em João Pessoa.
- Se citar valor em algum lugar, é sempre a **parcela mensal estimada**, nunca o preço
  total do imóvel.
- Não prometer "sem entrada" para todo mundo. As condições variam por cliente e por
  empreendimento, e prometer o que não se cumpre é problema jurídico, não só de copy.
- Sem jargão financeiro. Quem lê está saindo do aluguel pela primeira vez.

**Você escreve os textos e o Gabriel revisa antes de subir.** Escreve como se estivesse
explicando para alguém da sua família que nunca financiou nada.

### Fotos da prova social

As fotos são de clientes reais, fornecidas pela DW. **Nenhuma foto de pessoa sobe sem
autorização de uso de imagem assinada por quem aparece nela.** Isso não é formalidade: é
material de venda com rosto identificável, e sem o termo assinado a exposição é da empresa
e sua. Se a autorização de alguma foto não chegar a tempo, monte a seção com placeholder e
avise o Gabriel — não improvise com banco de imagens fingindo ser cliente.

## Deploy

Fica para depois. Trabalhe local com `bun x nx run site:dev`. Quando a landing estiver
pronta, o Gabriel resolve a hospedagem — não perca tempo configurando isso agora.

## Definição de pronto

- [ ] `bun x nx run site:build` passa
- [ ] `bun x nx run site:tsc` passa
- [ ] `bun x biome check --diagnostic-level=error .` passa da raiz
- [ ] Responsivo de 360px até desktop, testado no celular de verdade e não só no DevTools
- [ ] Lighthouse: performance e acessibilidade acima de 90 no mobile
- [ ] Todo texto com contraste mínimo 4.5:1
- [ ] `<title>`, `<meta description>` e Open Graph preenchidos em cada página
- [ ] Nenhum arquivo alterado fora de `packages/site/`

## Como entregar

Branch a partir de `main`, nome começando com `feat/landing-`:

```bash
git checkout main && git pull
git checkout -b feat/landing-home
```

Commits em inglês, no formato `feat(site): add hero section`. **Não use o trailer
`Co-Authored-By`** — há um hook no repositório que bloqueia o commit se ele aparecer.

Abra o PR para `main` e marque o Gabriel. O CI roda tipo, lint e testes sozinho; PR com CI
vermelho não é revisado.

## Já respondido pelo Gabriel

- Uma página, cinco seções, sem back-end.
- A landing não lista imóveis.
- Você escreve os textos, ele revisa.
- Deploy fica para depois.

Nada disso bloqueia você. Se aparecer dúvida nova, fale com ele antes de decidir sozinho.
