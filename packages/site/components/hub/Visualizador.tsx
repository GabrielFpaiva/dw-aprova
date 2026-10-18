'use client'

import {
	Download,
	ExternalLink,
	FileText,
	LoaderCircle,
	RotateCw,
	ShieldCheck,
	X,
	ZoomIn,
	ZoomOut,
} from 'lucide-react'
import { motion } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import { abrirArquivo, ErroDaApi } from '@/lib/hub/api'
import { type Perfil, usePerfil } from '@/lib/hub/perfil'
import {
	afastar,
	aproximar,
	caixaDaImagem,
	comoVisualizar,
	girar,
	type Visualizacao,
} from '@/lib/hub/visualizador'
import { CartaoDoDialogo, FundoDoDialogo, useFocoDoDialogo, useIdsDoDialogo } from './Dialogo'

/**
 * O arquivo no visualizador. Sem ele (stories, régua de fidelidade), a página é o esquema do pen —
 * o mesmo desenho que aparece enquanto o arquivo carrega.
 */
export type ArquivoNaTela =
	| { estado: 'carregando' }
	/** `baixavel`: o arquivo existe mas o navegador não o mostra — baixar resolve. Erro da API, não. */
	| { estado: 'erro'; mensagem: string; baixavel?: boolean }
	| { estado: 'pronto'; url: string; como: Visualizacao }

/**
 * A imagem é nossa: zoom e giro por CSS. O PDF vai num `iframe`, e o leitor do navegador já tem
 * os dois — por isso os botões desligam nele, em vez de fingir que mexem.
 */
export function Visualizador(props: {
	nomeArquivo: string
	arquivo?: ArquivoNaTela
	/**
	 * Sem ele, o botão de baixar não aparece: o download carimbado (C07) é só do correspondente.
	 * A presença decide, não o callback — as stories da régua da C03 mostram o botão sem ação.
	 */
	baixar?: { aoBaixar?: () => void; ocupado?: boolean }
}) {
	const [zoom, setZoom] = useState(1)
	const [graus, setGraus] = useState(0)
	const arquivo = props.arquivo
	// Sem `arquivo` é a story da régua: os botões ficam com a cara do pen. Com arquivo, só a imagem gira.
	const semControle = arquivo !== undefined && !(arquivo.estado === 'pronto' && arquivo.como === 'imagem')
	const dicaDoPdf =
		arquivo?.estado === 'pronto' && arquivo.como === 'pdf' ? 'Use os controles do leitor de PDF' : undefined

	return (
		<section className="dwhub-visualizador" aria-label="Visualizador">
			<div className="dwhub-visualizador-barra">
				<FileText size={18} />
				<strong>{props.nomeArquivo}</strong>
				<button
					type="button"
					className="dwhub-visualizador-icone"
					data-slot="visualizador-diminuir-zoom"
					aria-label="Diminuir zoom"
					title={dicaDoPdf}
					disabled={semControle}
					onClick={() => setZoom(afastar)}
				>
					<ZoomOut size={17} aria-hidden />
				</button>
				<button
					type="button"
					className="dwhub-visualizador-icone"
					data-slot="visualizador-aumentar-zoom"
					aria-label="Aumentar zoom"
					title={dicaDoPdf}
					disabled={semControle}
					onClick={() => setZoom(aproximar)}
				>
					<ZoomIn size={17} aria-hidden />
				</button>
				<button
					type="button"
					className="dwhub-visualizador-icone"
					data-slot="visualizador-girar"
					aria-label="Girar"
					title={dicaDoPdf}
					disabled={semControle}
					onClick={() => setGraus(girar)}
				>
					<RotateCw size={17} aria-hidden />
				</button>
				{props.baixar ? (
					<button
						type="button"
						className="dwhub-visualizador-baixar"
						data-slot="visualizador-baixar"
						onClick={props.baixar.aoBaixar}
						disabled={props.baixar.ocupado}
					>
						<Download size={15} />
						Baixar para enviar ao banco
					</button>
				) : null}
			</div>
			<ConteudoDoVisualizador
				nomeArquivo={props.nomeArquivo}
				arquivo={arquivo}
				zoom={zoom}
				graus={graus}
				podeBaixar={props.baixar !== undefined}
			/>
			<p className="dwhub-visualizador-marca">
				<ShieldCheck size={15} />
				{props.baixar
					? "Marca d'água com seu nome no arquivo · toda abertura e download vão para a auditoria"
					: arquivo?.estado === 'pronto' && arquivo.como === 'pdf'
						? // task 34: o PDF chega da API com a marca da abertura
							'O PDF abre com o seu nome no rodapé · toda abertura vai para a auditoria'
						: 'Toda abertura vai para a auditoria'}
			</p>
		</section>
	)
}

function ConteudoDoVisualizador(props: {
	nomeArquivo: string
	arquivo?: ArquivoNaTela
	zoom: number
	graus: number
	podeBaixar: boolean
}) {
	const { arquivo } = props
	if (arquivo?.estado === 'pronto' && arquivo.como === 'pdf') {
		// O PDF chega da API já carimbado com a marca da abertura, que aponta para o evento `ABERTURA`
		// desta leitura (task 34, decisão 7 da supertask): o que o leitor do navegador salvar ou imprimir
		// sai com o nome de quem abriu. O `toolbar=0` fica só por limpeza visual (o Chrome e o Edge tiram a
		// barra; o Firefox e o Safari ignoram).
		//
		// No celular o `iframe` não serve: o Chrome do Android não mostra o PDF e o Safari do iOS mostra só a
		// primeira página. Abaixo de 900 px o CSS troca o `iframe` pelo link, que abre o arquivo no leitor
		// do aparelho (bloco "Celular e telas estreitas" do `catalogo.css`; anexo B de 29/09, item 65). Com
		// o arquivo carimbado, o link vale para todos; o correspondente tem também o "Baixar para enviar ao
		// banco", que pede a finalidade e registra o download.
		return (
			<>
				<iframe
					className="dwhub-visualizador-pdf"
					src={`${arquivo.url}#toolbar=0`}
					title={props.nomeArquivo}
				/>
				<div className="dwhub-visualizador-pagina dwhub-visualizador-pdf-celular">
					<p className="dwhub-visualizador-aviso">O celular não mostra o PDF dentro da página.</p>
					<a className="dwhub-visualizador-baixar" href={arquivo.url} target="_blank" rel="noopener">
						<ExternalLink size={15} aria-hidden />
						Abrir o PDF em outra aba
					</a>
				</div>
			</>
		)
	}
	if (arquivo?.estado === 'pronto') {
		return <ImagemNoVisualizador key={arquivo.url} url={arquivo.url} {...props} />
	}
	if (arquivo?.estado === 'erro')
		return (
			<AvisoNoVisualizador
				mensagem={arquivo.mensagem}
				podeBaixar={props.podeBaixar && arquivo.baixavel === true}
			/>
		)
	// Sem arquivo ou carregando: a folha esquemática do pen. Carregando, ela brilha como o esqueleto —
	// antes era idêntica a "sem arquivo", e a espera parecia uma tela quebrada.
	const carregando = arquivo?.estado === 'carregando'
	return (
		<div className="dwhub-visualizador-pagina" aria-busy={carregando || undefined}>
			{carregando ? <AbrindoODocumento nomeArquivo={props.nomeArquivo} /> : null}
			<div className="dwhub-visualizador-folha" aria-hidden data-carregando={carregando || undefined}>
				<span data-forma="cabecalho" />
				<span />
				<span />
				<span data-forma="borrao" />
				<span style={{ width: 240 }} />
				<span style={{ width: 300 }} />
			</div>
		</div>
	)
}

/**
 * A tela de carregamento ao abrir um documento (pedido de 29/09): o anel girando, "Abrindo o
 * documento…" e o nome do arquivo, por cima da folha que brilha. Entra com 150 ms de atraso, para
 * um arquivo que abre na hora não piscar a tela.
 */
function AbrindoODocumento({ nomeArquivo }: { nomeArquivo: string }) {
	return (
		<motion.div
			className="dwhub-visualizador-carregando"
			role="status"
			initial={{ opacity: 0 }}
			animate={{ opacity: 1 }}
			transition={{ delay: 0.15, duration: 0.2 }}
		>
			<LoaderCircle className="dwhub-girando" size={36} aria-hidden />
			<strong>Abrindo o documento…</strong>
			<span>{nomeArquivo}</span>
		</motion.div>
	)
}

/**
 * O tipo que a API diz pode mentir: a confirmação do anexo só olha os metadados do storage. Se o
 * navegador não decodificar os bytes, a tela diz isso em vez de mostrar uma imagem quebrada.
 */
function ImagemNoVisualizador(props: {
	url: string
	nomeArquivo: string
	zoom: number
	graus: number
	podeBaixar: boolean
}) {
	const [falhou, setFalhou] = useState(false)
	const [proporcao, setProporcao] = useState<number | null>(null)
	const [larguraUtil, setLarguraUtil] = useState(0)
	const rolagem = useRef<HTMLDivElement>(null)

	/** A largura útil do visualizador (sem o padding), refeita quando a janela muda. */
	useEffect(() => {
		const el = rolagem.current
		if (!el) return
		const medir = () => {
			const estilo = getComputedStyle(el)
			setLarguraUtil(
				el.clientWidth - Number.parseFloat(estilo.paddingLeft) - Number.parseFloat(estilo.paddingRight),
			)
		}
		medir()
		const observador = new ResizeObserver(medir)
		observador.observe(el)
		return () => observador.disconnect()
	}, [])

	if (falhou)
		return (
			<AvisoNoVisualizador mensagem="Não foi possível mostrar este arquivo." podeBaixar={props.podeBaixar} />
		)
	const medidas =
		proporcao && larguraUtil > 0
			? caixaDaImagem({ largura: larguraUtil, proporcao, zoom: props.zoom, graus: props.graus })
			: null
	return (
		<div ref={rolagem} className="dwhub-visualizador-pagina dwhub-visualizador-rolagem">
			<div
				className="dwhub-visualizador-caixa"
				style={medidas ? { width: medidas.caixa.largura, height: medidas.caixa.altura } : undefined}
			>
				<img
					className="dwhub-visualizador-imagem"
					src={props.url}
					alt={props.nomeArquivo}
					onLoad={e => setProporcao(e.currentTarget.naturalHeight / e.currentTarget.naturalWidth)}
					onError={() => setFalhou(true)}
					style={
						medidas
							? {
									width: medidas.imagem.largura,
									height: medidas.imagem.altura,
									transform: `translate(-50%, -50%) rotate(${props.graus}deg)`,
								}
							: { visibility: 'hidden' }
					}
				/>
			</div>
		</div>
	)
}

/** O aviso só manda baixar onde há botão de baixar: o corretor (B09) não tem. */
function AvisoNoVisualizador({ mensagem, podeBaixar }: { mensagem: string; podeBaixar: boolean }) {
	return (
		<div className="dwhub-visualizador-pagina">
			<p className="dwhub-visualizador-aviso" role="alert">
				{podeBaixar ? `${mensagem} Baixe para ver.` : mensagem}
			</p>
		</div>
	)
}

/**
 * O que o visualizador diz quando o arquivo não vem, pelo código que a API devolveu. `papel`: quem lê. O
 * PDF que não aceita a marca se resolve com um arquivo novo, e quem anexa é o corretor: ele pede ao
 * cliente; os outros, a ele (review da #249).
 */
export function mensagemDoArquivo(erro: unknown, papel?: Perfil['papel']): string {
	const codigo = erro instanceof ErroDaApi ? erro.codigo : null
	if (codigo === 'ACESSO_AO_DOCUMENTO_EXPIRADO') return 'O seu acesso a este documento expirou.'
	if (codigo === 'ARQUIVO_DO_DOCUMENTO_NAO_ENCONTRADO') return 'O arquivo não está mais no armazenamento.'
	// task 101, A28: o documento saiu do alcance de quem lê (404); abrir de novo repete o 404
	if (codigo === 'DOCUMENTO_NAO_ENCONTRADO')
		return 'Este documento não está mais disponível para você. Recarregue a página.'
	// task 34: nada sai sem marca, e o PDF protegido ou corrompido não aceita a da abertura
	if (codigo === 'DOCUMENTO_NAO_CARIMBAVEL')
		return `Não foi possível abrir este PDF com a marca d'água. ${
			papel === 'CORRETOR'
				? 'Peça ao cliente um novo arquivo, sem senha, e anexe de novo.'
				: 'Peça ao corretor um novo arquivo, sem senha.'
		}`
	return 'Não foi possível abrir o arquivo. Recarregue a página.'
}

/**
 * O arquivo de `GET /documentos/:id/arquivo` (o PDF já com a marca da abertura, a imagem como veio, task
 * 34), como `blob:` URL — liberada ao sair da tela ou trocar de documento. É essa chamada que registra a
 * abertura na auditoria.
 */
export function useArquivo(id: string): ArquivoNaTela {
	const [arquivo, setArquivo] = useState<ArquivoNaTela>({ estado: 'carregando' })
	const papel = usePerfil().perfil?.papel
	/** O papel só muda o texto do erro: lido na hora do erro, sem reabrir (e registrar) o arquivo de novo. */
	const papelAgora = useRef(papel)
	papelAgora.current = papel
	useEffect(() => {
		let url: string | null = null
		let vivo = true
		setArquivo({ estado: 'carregando' })
		abrirArquivo(`/documentos/${id}/arquivo`)
			.then(blob => {
				if (!vivo) return
				const como = comoVisualizar(blob.type)
				if (!como) {
					setArquivo({ estado: 'erro', mensagem: 'Este tipo de arquivo não abre aqui.', baixavel: true })
					return
				}
				url = URL.createObjectURL(blob)
				setArquivo({ estado: 'pronto', url, como })
			})
			.catch(erro => {
				if (vivo) setArquivo({ estado: 'erro', mensagem: mensagemDoArquivo(erro, papelAgora.current) })
			})
		return () => {
			vivo = false
			if (url) URL.revokeObjectURL(url)
		}
	}, [id])
	return arquivo
}

/**
 * O visualizador por cima de outra tela, no molde da C07 sobre a C03: é como o corretor abre um
 * documento da B09. Não há decisão nem download aqui — só ler. Fecha pelo X ou pelo Esc.
 */
export function DialogoDoVisualizador(props: {
	titulo: string
	nomeArquivo: string
	arquivo: ArquivoNaTela
	aoFechar: () => void
}) {
	const { aoFechar } = props
	const dialogo = useRef<HTMLDivElement>(null)
	const fechar = useRef<HTMLButtonElement>(null)
	const ids = useIdsDoDialogo()

	/**
	 * O foco entra no X ao abrir e volta ao "Abrir" da linha ao fechar; Esc fecha; Tab fica dentro do
	 * diálogo, em vez de andar pela B09 por trás do fundo. O `iframe` do PDF entra no Tab.
	 */
	useFocoDoDialogo(dialogo, {
		aoCancelar: aoFechar,
		focaveis: 'button:not(:disabled), iframe, [tabindex]:not([tabindex="-1"])',
		focoInicial: fechar,
	})

	return (
		<FundoDoDialogo className="dwhub-fundo-do-visualizador">
			<CartaoDoDialogo
				ref={dialogo}
				className="dwhub-dialogo dwhub-dialogo-visualizador"
				role="dialog"
				aria-modal="true"
				aria-labelledby={ids.titulo}
				aria-describedby={ids.subtitulo}
			>
				<header className="dwhub-dialogo-cabecalho">
					<span className="dwhub-dialogo-icone">
						<FileText size={21} />
					</span>
					<div className="dwhub-dialogo-copy">
						<h2 id={ids.titulo}>{props.titulo}</h2>
						<p id={ids.subtitulo}>{props.nomeArquivo}</p>
					</div>
					<button
						ref={fechar}
						type="button"
						className="dwhub-dialogo-fechar"
						data-slot="visualizador-fechar"
						aria-label="Fechar"
						onClick={aoFechar}
					>
						<X size={20} aria-hidden />
					</button>
				</header>
				<Visualizador nomeArquivo={props.nomeArquivo} arquivo={props.arquivo} />
			</CartaoDoDialogo>
		</FundoDoDialogo>
	)
}

/** O diálogo ligado à API: busca o arquivo (e registra a abertura) enquanto está aberto. */
export function DialogoDoDocumento(props: {
	id: string
	titulo: string
	nomeArquivo: string
	aoFechar: () => void
}) {
	const arquivo = useArquivo(props.id)
	return (
		<DialogoDoVisualizador
			titulo={props.titulo}
			nomeArquivo={props.nomeArquivo}
			arquivo={arquivo}
			aoFechar={props.aoFechar}
		/>
	)
}
