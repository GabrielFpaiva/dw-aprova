import { ArrowDown, MapPin, ShieldCheck } from 'lucide-react'
import type { Metadata } from 'next'
import Image from 'next/image'
import { notFound } from 'next/navigation'
import { BotaoDoApp } from '@/components/app/BotaoDoApp'
import { BotoesDasLojas } from '@/components/app/BotoesDasLojas'
import { Celular } from '@/components/app/Celular'
import { VitrineDoApp } from '@/components/app/VitrineDoApp'
import { AcessoDoApp } from '@/components/campanha/AcessoDoApp'
import { CapturaDaCampanha } from '@/components/captura/CapturaDaCampanha'
import { IconeZap } from '@/components/hero/icones'
import { VideoDeLancamento } from '@/components/landing/VideoDeLancamento'
import { APP, TELAS } from '@/lib/app'
import { capturaLigada } from '@/lib/captura'
import { WHATSAPP } from '@/lib/conteudo'
import { MESES_DE_GUARDA } from '../../../../api/src/atendimento/objects/guarda'
import '@/styles/campanha.css'

export const metadata: Metadata = {
	title: 'Seu apartamento começa no seu celular | DW Imóveis JP',
	description:
		'Baixe grátis o app da DW: veja apartamentos em João Pessoa, mande os documentos pela câmera e acompanhe cada etapa da compra. Ou deixe seu WhatsApp e converse com a equipe.',
	alternates: { canonical: '/seu-apartamento' },
	robots: { index: false, follow: false },
	openGraph: {
		title: 'Seu apartamento começa no seu celular.',
		description: 'O app da DW Imóveis é grátis. João Pessoa e região.',
		url: '/seu-apartamento',
		images: [{ url: '/empreendimentos/capa-piscina-e-blocos.jpg' }],
	},
}

/**
 * LP de anúncio. Desde a task da LP (14/12) ela leva a baixar o app: o título fala do app, as lojas vêm logo abaixo
 * dele e o app aparece em dois celulares. O formulário continua na primeira tela (à direita no computador, logo depois
 * do texto no celular): o aviso de cookies do Pixel mora nele, e sem o "Aceitar" não há `PageView` nem `Lead`.
 * Os links do app não esperam mais o contato (eram travados pelo formulário desde 23/10; a home abriu em 04/12).
 */
export default function SeuApartamento() {
	if (!capturaLigada()) notFound()
	// Previews não enviam eventos reais. O ID vem do conjunto de dados da conta DWIMOVEIS.
	const pixelId =
		process.env.VERCEL_ENV === 'production' || process.env.META_PIXEL_TESTE === 'true'
			? (process.env.META_PIXEL_ID ?? '')
			: ''

	return (
		<main className="campanha">
			<header className="campanha-topo campanha-shell">
				<Image
					src="/brand/dw-imoveis-horizontal-cores.png"
					alt="DW Imóveis"
					width={218}
					height={55}
					priority
				/>
				<span>
					<MapPin size={16} aria-hidden="true" /> João Pessoa e região
				</span>
				<BotaoDoApp className="campanha-topo-app">{APP.botaoCurto}</BotaoDoApp>
			</header>
			<section className="campanha-hero campanha-shell" aria-labelledby="captura-titulo">
				<div className="campanha-copy">
					<h1 id="captura-titulo">
						Seu apartamento começa <em>no seu celular.</em>
					</h1>
					<p className="campanha-subtitulo">
						Com o app da DW você vê os apartamentos, manda os documentos e acompanha cada etapa da compra. É
						grátis.
					</p>
					<BotoesDasLojas />
					<a className="campanha-cta-mobile" href="#cadastro">
						Prefere conversar? Deixe seu WhatsApp <ArrowDown size={18} aria-hidden="true" />
					</a>
					<div className="campanha-celulares">
						{/* sem `logo` (lazy): no celular o bloco some, e a imagem eager seria baixada mesmo escondida */}
						<Celular tela={TELAS.minhaCompra} className="campanha-celular-atras" sizes="220px" />
						<Celular tela={TELAS.explorar} className="campanha-celular-frente" sizes="240px" />
					</div>
				</div>
				<div className="campanha-formulario" id="cadastro">
					<CapturaDaCampanha pixelId={pixelId} />
					<p className="campanha-seguranca">
						<ShieldCheck size={17} aria-hidden="true" /> Sem CPF ou documentos nesta etapa.
					</p>
				</div>
			</section>
			<section className="campanha-app campanha-shell" id="baixar" aria-labelledby="app-titulo">
				<div className="campanha-app-cabeca">
					<Image
						className="campanha-app-logo"
						src="/brand/dw-aprova-horizontal-branco.png"
						alt="DW Aprova"
						width={200}
						height={50}
					/>
					<h2 id="app-titulo">O que o app faz por você</h2>
					<p>{APP.frase}</p>
				</div>
				{/* as lojas no alto da seção: no computador o "Baixar o app" do topo desce até aqui */}
				<AcessoDoApp />
				<VitrineDoApp />
			</section>
			<section className="campanha-duvidas campanha-shell" aria-labelledby="duvidas-titulo">
				<div>
					<p className="campanha-etiqueta">ANTES DO PRIMEIRO OI</p>
					<h2 id="duvidas-titulo">Ficou alguma dúvida?</h2>
					<p>A equipe da DW conversa com você, no seu tempo.</p>
				</div>
				<div>
					<details>
						<summary>Preciso enviar documentos agora?</summary>
						<p>
							Não. Nesta página pedimos apenas seu nome e WhatsApp. Se forem necessários documentos depois, a
							equipe explica quais são e como enviar.
						</p>
					</details>
					<details>
						<summary>O cadastro já aprova meu financiamento?</summary>
						<p>
							Não. O cadastro inicia o atendimento com a DW. Condições de entrada, financiamento e eventual
							subsídio dependem do seu perfil, do imóvel e da análise da instituição financeira.
						</p>
					</details>
					<details>
						<summary>O que acontece depois do cadastro?</summary>
						<p>
							Seu contato fica registrado com a DW e abrimos o WhatsApp com uma mensagem pronta. Toque em
							enviar no WhatsApp para começar a conversa.
						</p>
					</details>
					<details>
						<summary>O app é pago?</summary>
						<p>
							Não. O app da DW é grátis na App Store e na Google Play, e também funciona pelo navegador, na
							versão web.
						</p>
					</details>
				</div>
			</section>
			<section className="campanha-fecho">
				<div className="campanha-shell">
					<p>Seu próximo endereço pode começar aqui.</p>
					<div className="campanha-fecho-acoes">
						<BotaoDoApp className="campanha-fecho-app">{APP.botao}</BotaoDoApp>
						<a href="#cadastro">
							Vamos conversar? <IconeZap tamanho={22} />
						</a>
					</div>
				</div>
			</section>
			<footer className="campanha-rodape campanha-shell">
				<Image src="/brand/dw-imoveis-horizontal-cores.png" alt="DW Imóveis" width={175} height={44} />
				<p>
					DW IMOVEIS LTDA · CNPJ 63.428.505/0001-71
					<br />
					João Pessoa e região · Pensamos em sua casa, sua vida.
				</p>
				<a href="#privacidade">Privacidade</a>
			</footer>
			<section
				id="privacidade"
				className="campanha-privacidade campanha-shell"
				aria-label="Uso dos dados do cadastro"
			>
				<details>
					<summary>Como usamos seus dados neste cadastro</summary>
					<p>Responsável pelo cadastro: DW IMOVEIS LTDA, CNPJ 63.428.505/0001-71.</p>
					<p>
						A DW Imóveis recebe seu nome, WhatsApp e informações sobre a origem do contato (como campanha,
						anúncio e link de entrada) para organizar o atendimento sobre imóveis. O cadastro não consulta
						crédito nem solicita CPF ou documentos.
					</p>
					<p>
						Ao continuar, você solicita esse atendimento e será encaminhado ao WhatsApp. Para pedir
						informações, correção ou exclusão do seu cadastro, <a href={WHATSAPP}>fale com a DW</a>. Se você
						ainda não é cliente da DW, o cadastro é apagado, com as conversas ligadas a ele, quando o pedido
						de exclusão é atendido ou depois de {MESES_DE_GUARDA} meses sem contato.
					</p>
					<p>
						Com sua permissão, o Pixel da Meta mede visitas e cadastros nesta página por meio de cookies e
						informações do navegador. Nome e telefone do formulário não são enviados pelo nosso código de
						medição. Você pode recusar ou alterar sua escolha em “Preferências de cookies”, abaixo do
						formulário. Ao abrir o WhatsApp, aplicam-se também as políticas desse serviço.
					</p>
				</details>
			</section>
			<VideoDeLancamento />
		</main>
	)
}
