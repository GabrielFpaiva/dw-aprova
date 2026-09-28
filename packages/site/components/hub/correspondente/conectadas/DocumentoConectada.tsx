'use client'

import { Check } from 'lucide-react'
import { useEffect, useState } from 'react'
import { abrirArquivo, baixarArquivo, chamarApi, ErroDaApi, useLeitura } from '@/lib/hub/api'
import { dataHora, diaMes, tamanhoDeArquivo } from '@/lib/hub/formatar'
import { comoVisualizar } from '@/lib/hub/visualizador'
import { NOME_DO_DOCUMENTO } from '../../dono/conectadas/documentos'
import { EstadoDaTela } from '../../EstadoDaTela'
import { type ArquivoNaTela, Documento, type Finalidade } from '../Documento'
import { NAVBAR_DO_CORRESPONDENTE } from './navbar'

/** O que `GET /hub/correspondente/documentos/:id` devolve (DocumentoEmRevisaoOutputSchema, na API). */
interface DocumentoLido {
	id: string
	tipo: string
	situacao: 'AGUARDANDO_REVISAO' | 'APROVADO' | 'DEVOLVIDO'
	cliente: string
	anexadoPor: string | null
	origem: 'APP' | 'WHATSAPP'
	enviadoEm: Date
	tamanhoBytes: number
	nomeArquivo: string
	tentativa: number
	anteriorDevolvidaEm: Date | null
	processoId: string | null
}

const ORIGEM = { APP: 'App', WHATSAPP: 'WhatsApp' } as const

function tentativa(d: DocumentoLido): string {
	if (d.tentativa <= 1 || !d.anteriorDevolvidaEm) return `${d.tentativa}ª`
	return `${d.tentativa}ª · a ${d.tentativa - 1}ª foi devolvida em ${diaMes(d.anteriorDevolvidaEm)}`
}

/** O carimbo sai sempre em PDF: `foto.jpg` baixa como `foto.pdf` (ver BaixarDocumento, na API). */
const comoPdf = (nome: string) => `${nome.replace(/\.[^./]+$/, '')}.pdf`

function salvarNoComputador(arquivo: Blob, nome: string) {
	const url = URL.createObjectURL(arquivo)
	const link = document.createElement('a')
	link.href = url
	link.download = nome
	link.click()
	URL.revokeObjectURL(url)
}

/** O que o visualizador diz quando o arquivo não vem, pelo código que a API devolveu. */
function mensagemDoArquivo(erro: unknown): string {
	const codigo = erro instanceof ErroDaApi ? erro.codigo : null
	if (codigo === 'ACESSO_AO_DOCUMENTO_EXPIRADO') return 'O seu acesso a este documento expirou.'
	if (codigo === 'ARQUIVO_DO_DOCUMENTO_NAO_ENCONTRADO') return 'O arquivo não está mais no armazenamento.'
	return 'Não foi possível abrir o arquivo. Recarregue a página.'
}

/**
 * O arquivo original, de `GET /documentos/:id/arquivo`, como `blob:` URL — liberada ao sair da
 * tela ou trocar de documento. É essa chamada que registra a abertura na auditoria.
 */
function useArquivo(id: string): ArquivoNaTela {
	const [arquivo, setArquivo] = useState<ArquivoNaTela>({ estado: 'carregando' })
	useEffect(() => {
		let url: string | null = null
		let vivo = true
		setArquivo({ estado: 'carregando' })
		abrirArquivo(`/documentos/${id}/arquivo`)
			.then(blob => {
				if (!vivo) return
				const como = comoVisualizar(blob.type)
				if (!como) {
					setArquivo({ estado: 'erro', mensagem: 'Este tipo de arquivo não abre aqui. Baixe para ver.' })
					return
				}
				url = URL.createObjectURL(blob)
				setArquivo({ estado: 'pronto', url, como })
			})
			.catch(erro => {
				if (vivo) setArquivo({ estado: 'erro', mensagem: mensagemDoArquivo(erro) })
			})
		return () => {
			vivo = false
			if (url) URL.revokeObjectURL(url)
		}
	}, [id])
	return arquivo
}

/**
 * C03 e C07 ligadas à API. A leitura da tela é `/hub/correspondente/documentos/:id`; o arquivo vem
 * de `GET /documentos/:id/arquivo`, que também registra a abertura na auditoria. Aprovar, devolver
 * e baixar são as rotas do módulo `documento`.
 */
export function DocumentoConectada({ id, iniciais, nome }: { id: string; iniciais: string; nome: string }) {
	const leitura = useLeitura<DocumentoLido>(`/hub/correspondente/documentos/${id}`)
	const [motivo, setMotivo] = useState('')
	const [ocupado, setOcupado] = useState(false)
	const [erro, setErro] = useState<string>()
	const [download, setDownload] = useState<{ finalidade: Finalidade; descricao: string } | null>(null)

	const arquivo = useArquivo(id)

	const navbar = {
		ativa: 'financiamentos' as const,
		iniciais,
		...NAVBAR_DO_CORRESPONDENTE,
		acao: { rotulo: 'Aprovar documento', icone: Check },
	}
	if (leitura.estado !== 'pronta')
		return <EstadoDaTela navbar={navbar} erro={leitura.estado === 'erro' ? leitura.erro : undefined} />

	const d = leitura.dados
	const tipo = NOME_DO_DOCUMENTO[d.tipo] ?? d.tipo
	const voltar = () => {
		window.location.href = d.processoId ? `/dwhub/financiamentos/${d.processoId}?aba=DOCUMENTOS` : '/dwhub'
	}

	async function decidir(acao: 'aprovar' | 'devolver') {
		setErro(undefined)
		setOcupado(true)
		try {
			await chamarApi(`/documentos/${id}/${acao}`, {
				metodo: 'POST',
				corpo: acao === 'aprovar' ? {} : { motivo: motivo.trim() },
			})
			voltar()
		} catch {
			setErro('Não foi possível registrar a decisão: o documento pode já ter sido revisado. Recarregue.')
			setOcupado(false)
		}
	}

	async function baixar() {
		if (!download) return
		setErro(undefined)
		setOcupado(true)
		try {
			const arquivo = await baixarArquivo(`/documentos/${id}/download`, {
				finalidade: download.finalidade,
				descricao: download.descricao.trim() || undefined,
			})
			salvarNoComputador(arquivo, comoPdf(d.nomeArquivo))
			setDownload(null)
		} catch {
			setErro('Não foi possível baixar o arquivo. Tente de novo.')
		} finally {
			setOcupado(false)
		}
	}

	return (
		<>
			<Documento
				iniciais={iniciais}
				perfilHref={NAVBAR_DO_CORRESPONDENTE.perfilHref}
				perfilRotulo={NAVBAR_DO_CORRESPONDENTE.perfilRotulo}
				titulo={tipo}
				subtitulo={[
					d.cliente,
					d.anexadoPor
						? `anexado por ${d.anexadoPor} em ${diaMes(d.enviadoEm)}`
						: `enviado em ${diaMes(d.enviadoEm)}`,
					tamanhoDeArquivo(d.tamanhoBytes),
				].join(' · ')}
				nomeArquivo={d.nomeArquivo}
				dados={[
					{ rotulo: 'Tipo', valor: tipo },
					{
						rotulo: 'Origem',
						valor: d.anexadoPor ? `${ORIGEM[d.origem]} · anexado por ${d.anexadoPor}` : ORIGEM[d.origem],
					},
					{ rotulo: 'Enviado em', valor: dataHora(d.enviadoEm) },
					{ rotulo: 'Tentativa', valor: tentativa(d) },
				]}
				podeDecidir={d.situacao === 'AGUARDANDO_REVISAO'}
				motivo={motivo}
				aoMudarMotivo={setMotivo}
				aoAprovar={() => decidir('aprovar')}
				aoSolicitarCorrecao={() => decidir('devolver')}
				aoBaixar={() => setDownload({ finalidade: 'ENVIAR_CAIXA', descricao: '' })}
				ocupado={ocupado}
				arquivo={arquivo}
				download={
					download
						? {
								arquivo: `${comoPdf(d.nomeArquivo)} · ${d.cliente}`,
								finalidade: download.finalidade,
								descricao: download.descricao,
								// A marca real leva nome, papel, data e o id do registro — não há CPF de quem baixa (lacuna 7).
								exemploDaMarca: `Baixado por ${nome} · Correspondente · ${dataHora(new Date()).replace(' · ', ' ')} · DW Hub`,
								baixando: ocupado,
								aoEscolher: finalidade => setDownload(atual => atual && { ...atual, finalidade }),
								aoDescrever: descricao => setDownload(atual => atual && { ...atual, descricao }),
								aoCancelar: () => setDownload(null),
								aoBaixar: baixar,
							}
						: undefined
				}
			/>
			{erro ? (
				<p className="dwhub-erro dwhub-erro-flutuante" role="alert">
					{erro}
				</p>
			) : null}
		</>
	)
}
