'use client'

import { useRef, useState } from 'react'
import { baixarArquivo, chamarApi, useLeitura } from '@/lib/hub/api'
import { avisoDaDecisao } from '@/lib/hub/avisosDeSucesso'
import { mensagemDaDecisao, mensagemDoDownload } from '@/lib/hub/decisaoDoDocumento'
import { ESQUELETO_DA_TELA } from '@/lib/hub/esqueleto'
import { dataHora, diaMes, tamanhoDeArquivo } from '@/lib/hub/formatar'
import { navegar, relerLeituras } from '@/lib/hub/navegacao'
import { useAvisar } from '../../AvisoDoHub'
import { EstadoDaTela } from '../../EstadoDaTela'
import { NOME_DO_DOCUMENTO } from '../../gerente/conectadas/documentos'
import { NAVBAR_DO_GERENTE } from '../../gerente/navbar'
import { useArquivo } from '../../Visualizador'
import { Documento, type Finalidade } from '../Documento'
import { NAVBAR_DO_CORRESPONDENTE } from './navbar'
import { caminhoDoProcesso } from './processo'
import { CAMINHO_DA_VISAO_GERAL } from './VisaoGeralConectada'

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
	/** O nome e a descrição do documento personalizado (task 89); a API de antes não manda. */
	nome?: string | null
	descricao?: string | null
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
	// O Safari começa o download depois do clique: revogar na hora cancela o arquivo. O mesmo prazo
	// do PDF da simulação na B08.
	setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

/**
 * C03 e C07 ligadas à API. A leitura da tela é `/hub/correspondente/documentos/:id`; o arquivo vem
 * de `GET /documentos/:id/arquivo`, que também registra a abertura na auditoria. Aprovar, devolver
 * e baixar são as rotas do módulo `documento`.
 */
export function DocumentoConectada({
	id,
	iniciais,
	nome,
	daGerente = false,
}: {
	id: string
	iniciais: string
	nome: string
	/** A gerente abre a C03 desde a revisão da #441: o processo sem correspondente fica com ela. */
	daGerente?: boolean
}) {
	const leitura = useLeitura<DocumentoLido>(`/hub/correspondente/documentos/${id}`)
	const [motivo, setMotivo] = useState('')
	const [ocupado, setOcupado] = useState(false)
	/** A decisão em curso (o anel no botão dela); a ref trava o segundo clique no mesmo tick. */
	const [decidindo, setDecidindo] = useState<'aprovar' | 'devolver' | null>(null)
	const emVoo = useRef(false)
	const [erro, setErro] = useState<string>()
	const [download, setDownload] = useState<{ finalidade: Finalidade; descricao: string } | null>(null)

	const arquivo = useArquivo(id)
	const avisar = useAvisar()

	const navbar = daGerente
		? { ...NAVBAR_DO_GERENTE, ativa: 'clientes' as const, iniciais }
		: { ativa: 'financiamentos' as const, iniciais, ...NAVBAR_DO_CORRESPONDENTE }
	if (leitura.estado !== 'pronta')
		return (
			<EstadoDaTela
				forma={ESQUELETO_DA_TELA.C03}
				navbar={navbar}
				erro={leitura.estado === 'erro' ? leitura.erro : undefined}
			/>
		)

	const d = leitura.dados
	// o personalizado (task 89) vai pelo nome que alguém deu a ele
	const tipo = d.nome ?? NOME_DO_DOCUMENTO[d.tipo] ?? d.tipo
	/**
	 * Depois da decisão: a C02 abre com o documento já na situação nova, não com a de antes. Sem processo (o
	 * documento da pré-análise, task 106.5), a volta é a C01, que relê a visão geral antes: sem isso o primeiro quadro
	 * dela ainda traria o documento decidido como "aguardando".
	 */
	const voltar = async () => {
		if (!d.processoId) {
			await relerLeituras([CAMINHO_DA_VISAO_GERAL])
			return navegar('/dwhub')
		}
		await relerLeituras([caminhoDoProcesso(d.processoId)])
		navegar(`/dwhub/financiamentos/${d.processoId}?aba=DOCUMENTOS`)
	}

	async function decidir(acao: 'aprovar' | 'devolver') {
		if (emVoo.current) return
		emVoo.current = true
		setErro(undefined)
		setOcupado(true)
		setDecidindo(acao)
		try {
			await chamarApi(`/documentos/${id}/${acao}`, {
				metodo: 'POST',
				corpo: acao === 'aprovar' ? {} : { motivo: motivo.trim() },
			})
			await voltar()
			// o aviso vai junto para a C02, com o documento já na situação nova
			avisar(avisoDaDecisao(acao, tipo))
		} catch (e) {
			// task 48: o 403 e a sessão com o texto deles; o "pode já ter sido revisado" só no 409 que diz isso
			setErro(mensagemDaDecisao(e))
			setOcupado(false)
			setDecidindo(null)
			emVoo.current = false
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
		} catch (e) {
			setErro(mensagemDoDownload(e))
		} finally {
			setOcupado(false)
		}
	}

	return (
		<>
			<Documento
				iniciais={iniciais}
				daGerente={daGerente}
				perfilHref={daGerente ? undefined : NAVBAR_DO_CORRESPONDENTE.perfilHref}
				perfilRotulo={daGerente ? undefined : NAVBAR_DO_CORRESPONDENTE.perfilRotulo}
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
					d.descricao ? { rotulo: 'Pedido', valor: d.descricao } : { rotulo: 'Tipo', valor: tipo },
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
				decidindo={decidindo}
				arquivo={arquivo}
				download={
					download
						? {
								arquivo: `${comoPdf(d.nomeArquivo)} · ${d.cliente}`,
								finalidade: download.finalidade,
								descricao: download.descricao,
								// A marca real leva nome, papel, data e o id do registro — não há CPF de quem baixa (lacuna 7).
								exemploDaMarca: `Baixado por ${nome} · ${daGerente ? 'Gerente' : 'Correspondente'} · ${dataHora(new Date()).replace(' · ', ' ')} · DW Hub`,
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
