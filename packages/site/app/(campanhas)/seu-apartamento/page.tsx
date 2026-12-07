import { ArrowDown, ArrowUpRight, Check, Home, MapPin, ShieldCheck, Smartphone } from 'lucide-react'
import type { Metadata } from 'next'
import Image from 'next/image'
import { notFound } from 'next/navigation'
import { AcessoDoApp } from '@/components/campanha/AcessoDoApp'
import { CapturaDaCampanha } from '@/components/captura/CapturaDaCampanha'
import { IconeZap } from '@/components/hero/icones'
import { VideoDeLancamento } from '@/components/landing/VideoDeLancamento'
import { capturaLigada } from '@/lib/captura'
import { WHATSAPP } from '@/lib/conteudo'
import '@/styles/campanha.css'

export const metadata: Metadata = {
	title: 'Seu apartamento começa com uma conversa | DW Imóveis JP',
	description:
		'Encontre seu apartamento em João Pessoa e região com a DW Imóveis. Deixe seu nome e WhatsApp e converse com nossa equipe.',
	alternates: { canonical: '/seu-apartamento' },
	robots: { index: false, follow: false },
	openGraph: {
		title: 'Seu apartamento começa com uma conversa.',
		description: 'DW Imóveis · João Pessoa e região. Vamos encontrar seu apê?',
		url: '/seu-apartamento',
		images: [{ url: '/empreendimentos/capa-piscina-e-blocos.jpg' }],
	},
}

const passos = [
	['Deixe seu contato', 'Só nome e WhatsApp. Sem CPF, documentos ou cadastro de senha.'],
	['Converse com a DW', 'Conte o que procura e tire suas dúvidas sobre imóveis, entrada e financiamento.'],
	['Encontre seu próximo endereço', 'Com a ajuda da equipe, conheça as opções e combine os próximos passos.'],
]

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
				<a href="#cadastro" className="campanha-link-topo">
					Encontre seu apê <ArrowUpRight size={18} aria-hidden="true" />
				</a>
			</header>
			<section className="campanha-hero campanha-shell" aria-labelledby="captura-titulo">
				<div className="campanha-copy">
					<p className="campanha-etiqueta">
						<span /> UM NOVO ENDEREÇO. UMA NOVA FASE.
					</p>
					<h1 id="captura-titulo">
						Seu apartamento começa com <em>uma conversa.</em>
					</h1>
					<p className="campanha-subtitulo">
						O próximo passo para ter seu apê em João Pessoa pode ser mais simples do que você imagina. A DW
						ajuda você a entender por onde começar.
					</p>
					<a className="campanha-cta-mobile" href="#cadastro">
						Quero encontrar meu apê <ArrowDown size={18} aria-hidden="true" />
					</a>
					<div className="campanha-pontos">
						<span>
							<Check size={17} aria-hidden="true" /> Atendimento pelo WhatsApp
						</span>
						<span>
							<Check size={17} aria-hidden="true" /> Sem compromisso
						</span>
					</div>
					<figure className="campanha-foto">
						<Image
							src="/empreendimentos/capa-piscina-e-blocos.jpg"
							alt="Vista da piscina e dos blocos de um empreendimento apresentado pela DW"
							fill
							sizes="(max-width: 820px) 100vw, 55vw"
							priority
						/>
						<figcaption>
							<MapPin size={16} aria-hidden="true" /> Um novo lugar para chamar de seu.
						</figcaption>
					</figure>
				</div>
				<div className="campanha-formulario" id="cadastro">
					<CapturaDaCampanha pixelId={pixelId} />
					<p className="campanha-seguranca">
						<ShieldCheck size={17} aria-hidden="true" /> Sem CPF ou documentos nesta etapa.
					</p>
				</div>
			</section>
			<div className="campanha-faixa">
				<div className="campanha-shell">
					<span>SEU APÊ, COM A DW.</span>
					<p>
						Menos dúvida no caminho. <strong>Mais clareza para decidir.</strong>
					</p>
					<Home size={28} aria-hidden="true" />
				</div>
			</div>
			<section className="campanha-passos campanha-shell" aria-labelledby="passos-titulo">
				<div>
					<p className="campanha-etiqueta">DO PRIMEIRO OI AO PRÓXIMO PASSO</p>
					<h2 id="passos-titulo">Você não precisa descobrir tudo sozinho.</h2>
				</div>
				<ol>
					{passos.map(([titulo, texto], i) => (
						<li key={titulo}>
							<span className="campanha-numero">0{i + 1}</span>
							<h3>{titulo}</h3>
							<p>{texto}</p>
						</li>
					))}
				</ol>
			</section>
			<section className="campanha-app campanha-shell" aria-labelledby="app-titulo">
				<div className="campanha-app-texto">
					<p className="campanha-etiqueta">
						<Smartphone size={18} aria-hidden="true" /> CONHEÇA O DW APROVA
					</p>
					<h2 id="app-titulo">
						A DW também cabe
						<br />
						no seu celular.
					</h2>
					<p>
						Conheça o aplicativo da DW, pensado para facilitar o caminho até o seu imóvel. Nossa equipe
						explica como funciona e orienta você sobre os próximos passos.
					</p>
					<AcessoDoApp />
					<span>
						Deixe seu contato no formulário para liberar o acesso. A gente também apresenta o app a você.
					</span>
				</div>
				<div className="campanha-app-visual" aria-hidden="true">
					<div className="campanha-app-orbita" />
					<div className="campanha-app-simbolo">
						<Image
							className="campanha-app-logo"
							src="/brand/dw-aprova-vertical-branco.png"
							alt=""
							width={200}
							height={190}
						/>
						<p>
							Seu próximo endereço.
							<br />
							Um passo de cada vez.
						</p>
						<span className="campanha-app-selo">
							<Check size={16} /> Mais perto de casa
						</span>
					</div>
				</div>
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
						<summary>Ainda estou pesquisando. Posso conversar?</summary>
						<p>
							Sim. Você pode tirar dúvidas e entender os próximos passos sem assumir compromisso de compra.
						</p>
					</details>
				</div>
			</section>
			<section className="campanha-fecho">
				<div className="campanha-shell">
					<p>Seu próximo endereço pode começar aqui.</p>
					<a href="#cadastro">
						Vamos conversar? <IconeZap tamanho={22} />
					</a>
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
						informações, correção ou exclusão do seu cadastro, <a href={WHATSAPP}>fale com a DW</a>. Quando o
						pedido de exclusão é atendido e você ainda não é cliente da DW, o cadastro é apagado, com as
						conversas ligadas a ele.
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
