import { ErroDaApi, mensagemDoErro } from '../api/erros'

export type TipoDoArquivo = 'application/pdf' | 'image/jpeg' | 'image/png'

/** O primeiro passo da API: a URL assinada do storage e o documento que a confirmação fecha. */
export type IniciarEnvio = (arquivo: {
	nomeArquivo: string
	contentType: TipoDoArquivo
	tamanhoBytes: number
}) => Promise<{ documentoId: string; uploadUrl: string }>

/** As duas rotas de quem usa o envio: a primeira leva da 29 e a segunda leva da 31 passam as suas. */
export type FuncoesDeEnvio = { iniciar: IniciarEnvio; confirmar: (documentoId: string) => Promise<unknown> }

/** O PUT do arquivo. Recusa ou falha de rede é `false`, não exceção: quem decide se o arquivo chegou é a confirmação. */
export type SubirArquivo = (url: string, corpo: Blob, contentType: TipoDoArquivo) => Promise<boolean>
export type ReduzirImagem = (arquivo: File) => Promise<Blob>

/** Foto de documento lida a olho: 1600 px no lado maior bastam, e o arquivo cai para poucas centenas de KB. */
export const LADO_MAXIMO_DA_IMAGEM = 1600
export const QUALIDADE_DO_JPEG = 0.85
const BYTES_POR_MB = 1024 * 1024

export type CodigoDoEnvio = 'TIPO_DE_ARQUIVO' | 'ARQUIVO_GRANDE' | 'ARQUIVO_VAZIO' | 'IMAGEM_ILEGIVEL'

/** O que a tela recusa antes de ir à API. */
export class ErroDoEnvio extends Error {
	constructor(readonly codigo: CodigoDoEnvio) {
		super(codigo)
		this.name = 'ErroDoEnvio'
	}
}

/** O PUT na URL assinada do storage (o mesmo caminho do anexo do Hub): o arquivo não passa pela API. */
export const subirNoStorage: SubirArquivo = async (url, corpo, contentType) => {
	try {
		const r = await fetch(url, { method: 'PUT', headers: { 'content-type': contentType }, body: corpo })
		return r.ok
	} catch {
		return false
	}
}

/**
 * Decodifica a foto num `<img>`, que aplica a orientação gravada no EXIF (`image-orientation: from-image`, o padrão):
 * o `createImageBitmap` de Safari antigo ignora essa orientação (WebKit 237895), e a foto do iPhone chegava deitada
 * ao revisor (review do Codex na #293).
 */
async function carregarImagem(arquivo: Blob): Promise<HTMLImageElement> {
	const url = URL.createObjectURL(arquivo)
	try {
		const imagem = new Image()
		imagem.src = url
		await imagem.decode()
		return imagem
	} catch {
		throw new ErroDoEnvio('IMAGEM_ILEGIVEL')
	} finally {
		URL.revokeObjectURL(url)
	}
}

/** A foto vira JPEG de até 1600 px no navegador (inclusive a HEIC do iPhone, que o Safari decodifica), em pé. */
export const reduzirNoCanvas: ReduzirImagem = async arquivo => {
	const imagem = await carregarImagem(arquivo)
	const largura = imagem.naturalWidth
	const altura = imagem.naturalHeight
	if (!largura || !altura) throw new ErroDoEnvio('IMAGEM_ILEGIVEL')
	const escala = Math.min(1, LADO_MAXIMO_DA_IMAGEM / Math.max(largura, altura))
	const canvas = document.createElement('canvas')
	canvas.width = Math.round(largura * escala)
	canvas.height = Math.round(altura * escala)
	canvas.getContext('2d')?.drawImage(imagem, 0, 0, canvas.width, canvas.height)
	return new Promise<Blob>((ok, falha) =>
		canvas.toBlob(
			b => (b ? ok(b) : falha(new ErroDoEnvio('IMAGEM_ILEGIVEL'))),
			'image/jpeg',
			QUALIDADE_DO_JPEG,
		),
	)
}

const EXTENSOES_DE_FOTO = /\.(jpe?g|png|heic|heif|webp)$/i

/**
 * PDF, foto ou nenhum dos dois. O `type` vem vazio (ou genérico) quando o navegador ou o provedor de documentos do
 * Android não sabe o tipo (review do Codex na #293): aí decide a extensão, ou a assinatura `%PDF-` do começo do arquivo.
 */
async function tipoDoArquivo(arquivo: File): Promise<'PDF' | 'FOTO' | null> {
	if (arquivo.type === 'application/pdf') return 'PDF'
	if (arquivo.type.startsWith('image/')) return 'FOTO'
	if (arquivo.type !== '' && arquivo.type !== 'application/octet-stream') return null
	if (/\.pdf$/i.test(arquivo.name)) return 'PDF'
	if (EXTENSOES_DE_FOTO.test(arquivo.name)) return 'FOTO'
	return (await arquivo.slice(0, 5).text()) === '%PDF-' ? 'PDF' : null
}

/** A chave do storage não aceita acento (`DocumentoStorage`); o nome guardado também fica simples. */
function nomeSeguro(original: string, tipo: TipoDoArquivo): string {
	const base = original
		.replace(/\.[^.]+$/, '')
		.normalize('NFD')
		.replace(/[̀-ͯ]/g, '')
	const limpo = base.replace(/[^A-Za-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '') || 'documento'
	return `${limpo}.${tipo === 'application/pdf' ? 'pdf' : tipo === 'image/png' ? 'png' : 'jpg'}`
}

/**
 * O envio de um documento do app (task 29, frente 4; a task 31 reusa para a segunda leva): pede a URL à API, sobe o
 * arquivo direto ao storage e confirma. PDF vai como veio; foto vira JPEG reduzido. O formato e o limite vigente
 * (`limiteMb`, o da G05 que a API informa) se conferem antes da API: o arraste e a galeria passam por cima do
 * `accept` (revisar-pr §2).
 *
 * **O PUT recusado não é o fim** (revisão do plano, J4; anexo B, item 26 do Hub): quando a confirmação de antes caiu,
 * o reenvio do mesmo arquivo retoma o mesmo documento, e a URL assinada nova não sobrescreve o objeto que já subiu.
 * Por isso confirma assim mesmo, e quem decide é a API, que olha o storage (`DOCUMENTO_NAO_ENVIADO` quando não há
 * nada lá).
 */
export async function enviarArquivo(
	arquivo: File,
	{
		iniciar,
		confirmar,
		subir = subirNoStorage,
		reduzir = reduzirNoCanvas,
		limiteMb,
	}: FuncoesDeEnvio & { subir?: SubirArquivo; reduzir?: ReduzirImagem; limiteMb?: number },
): Promise<{ documentoId: string }> {
	// vazio, a API recusaria com "confira os dados", e repetir nunca resolve (review do Codex na #293)
	if (arquivo.size === 0) throw new ErroDoEnvio('ARQUIVO_VAZIO')
	const tipo = await tipoDoArquivo(arquivo)
	if (!tipo) throw new ErroDoEnvio('TIPO_DE_ARQUIVO')
	const ehPdf = tipo === 'PDF'
	const contentType: TipoDoArquivo = ehPdf ? 'application/pdf' : 'image/jpeg'
	const corpo = ehPdf ? arquivo : await reduzir(arquivo)
	if (limiteMb !== undefined && corpo.size > limiteMb * BYTES_POR_MB) throw new ErroDoEnvio('ARQUIVO_GRANDE')
	const { documentoId, uploadUrl } = await iniciar({
		nomeArquivo: nomeSeguro(arquivo.name, contentType),
		contentType,
		tamanhoBytes: corpo.size,
	})
	await subir(uploadUrl, corpo, contentType)
	await confirmar(documentoId)
	return { documentoId }
}

const FORMATO = 'Envie uma foto ou um PDF.'

const MENSAGEM_DO_ENVIO: Record<string, string> = {
	TIPO_DE_ARQUIVO: FORMATO,
	ARQUIVO_VAZIO: 'Esse arquivo está vazio. Envie outro.',
	IMAGEM_ILEGIVEL: 'Não conseguimos abrir essa foto. Tire outra ou envie um PDF.',
	ARQUIVO_DO_DOCUMENTO_INVALIDO: FORMATO,
	DOCUMENTO_NAO_ENVIADO: 'O arquivo não chegou. Confira a internet e tente de novo.',
}

const textoDoLimite = (limite: unknown) => {
	const mb = Number(limite)
	return limite !== undefined && limite !== null && limite !== '' && Number.isFinite(mb) && mb > 0
		? `O arquivo passa do limite de ${mb} MB. Envie um menor.`
		: 'O arquivo passa do limite de tamanho. Envie um menor.'
}

/**
 * O texto do erro do envio, por código (I4 da revisão da 31): o que tentar de novo não resolve tem texto próprio. O
 * limite é o que a recusa da API diz (`limiteMb`, I3); sem ele, o que a tela sabia; sem nenhum, sem número. O resto
 * (sessão, rede, genérica) é o mapa do app.
 */
export function mensagemDoEnvio(erro: unknown, limiteMb?: number): string {
	if (erro instanceof ErroDoEnvio) {
		if (erro.codigo === 'ARQUIVO_GRANDE') return textoDoLimite(limiteMb)
		return MENSAGEM_DO_ENVIO[erro.codigo] ?? FORMATO
	}
	if (erro instanceof ErroDaApi) {
		if (erro.codigo === 'ARQUIVO_ACIMA_DO_LIMITE') return textoDoLimite(erro.extras.limiteMb ?? limiteMb)
		const texto = MENSAGEM_DO_ENVIO[erro.codigo]
		if (texto) return texto
	}
	return mensagemDoErro(erro)
}
