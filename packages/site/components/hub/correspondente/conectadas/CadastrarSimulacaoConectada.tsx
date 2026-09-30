'use client'

import { Check } from 'lucide-react'
import { useState } from 'react'
import { chamarApi, ErroDaApi, useLeitura } from '@/lib/hub/api'
import { SIMULACAO_SALVA } from '@/lib/hub/avisosDeSucesso'
import { ESQUELETO_DA_TELA } from '@/lib/hub/esqueleto'
import { data } from '@/lib/hub/formatar'
import { navegar, relerLeituras } from '@/lib/hub/navegacao'
import {
	type CamposLidos,
	corpoDoFormulario,
	erroDoCampo,
	type FormularioDaSimulacao,
	formularioDaLeitura,
	formularioVazio,
	mensagemDoErroAoSalvar,
	mensagemDoErroDoPdf,
	obrigatoriosQueFaltaram,
	rotuloDoCampo,
	voltaDaSimulacaoDoCorretor,
} from '@/lib/hub/simulacao'
import { useAvisar } from '../../AvisoDoHub'
import { EstadoDaTela } from '../../EstadoDaTela'
import { AREAS_DO_CORRETOR } from '../../Navbar'
import { type AbaDaSimulacao, CadastrarSimulacao, type EstadoDoAnexo } from '../CadastrarSimulacao'
import { NAVBAR_DO_CORRESPONDENTE } from './navbar'
import { caminhoDoProcesso, type ProcessoLido, resumoDaSimulacao } from './processo'

const BYTES_POR_MB = 1024 * 1024
const NAO_ENCONTRADO = 'Não encontrado no PDF. Preencha.'

/**
 * O que a C04 lê, de quem simula. O correspondente lê a C02 inteira (`/hub/correspondente/processos/:id`);
 * o corretor, o recorte dela que a C04 usa, mais a negociação para voltar à B08
 * (`GET /hub/corretor/processos/:id/simulacao`, SimulacaoDoCorretorOutputSchema na API, task 66).
 */
type LeituraDaC04 = Pick<ProcessoLido, 'limiteDeArquivoMb' | 'simulacoes'> & {
	processo: Pick<ProcessoLido['processo'], 'cliente' | 'unidade' | 'protocolo'> & { negociacaoId?: string }
}

/** A chave da leitura do corretor; a do correspondente é `caminhoDoProcesso`. */
export const caminhoDaSimulacaoDoCorretor = (id: string) => `/hub/corretor/processos/${id}/simulacao`
/**
 * As leituras da tela à qual o corretor volta, relidas antes de ir: a B08 (também embutida na B16) e,
 * voltando à B16, o detalhe do cliente.
 */
function leiturasDaVolta(negociacaoId: string, volta: string): string[] {
	const cliente = volta.match(/^\/dwhub\/clientes\/([^/?]+)$/)?.[1]
	return [`/hub/corretor/negociacoes/${negociacaoId}`, ...(cliente ? [`/hub/admin/clientes/${cliente}`] : [])]
}

/**
 * C04 ligada à API, nos passos da spec da simulação por PDF (§3), pelo correspondente ou, desde a task
 * 66 (decisão 8 da reunião de 29/09), pelo corretor na carteira dele. As escritas são as mesmas; mudam
 * a leitura, o menu e a volta: o correspondente volta à C02, o corretor à B08 dele.
 *
 *
 * 1. `POST /processos-caixa/:id/simulacoes/pdf` devolve a chave e a URL assinada;
 * 2. o navegador envia o arquivo direto ao storage;
 * 3. `POST …/simulacoes/pdf/leitura` devolve os campos, e a aba de dados vem preenchida;
 * 4. quem simula confere e corrige;
 * 5. `POST …/simulacoes` salva o que ele conferiu, com a chave do PDF.
 *
 * O nome do arquivo aparece só aqui, na tela de quem subiu: ele é o nome do cliente, e não vai à
 * API (spec, "Em aberto" 2). O cliente da simulação é o do processo.
 */
export function CadastrarSimulacaoConectada({
	id,
	iniciais,
	pelo = 'CORRESPONDENTE',
	volta,
}: {
	id: string
	iniciais: string
	pelo?: 'CORRESPONDENTE' | 'CORRETOR'
	/** De onde o corretor veio (`?volta=`), conferido por `voltaDaSimulacaoDoCorretor`; sem ela, a B08. */
	volta?: string | null
}) {
	const doCorretor = pelo === 'CORRETOR'
	const leitura = useLeitura<LeituraDaC04>(
		doCorretor ? caminhoDaSimulacaoDoCorretor(id) : caminhoDoProcesso(id),
	)
	const [aba, setAba] = useState<AbaDaSimulacao>('ANEXO')
	const [anexo, setAnexo] = useState<EstadoDoAnexo>({ fase: 'vazio' })
	const [chave, setChave] = useState<string | null>(null)
	const [formulario, setFormulario] = useState<FormularioDaSimulacao>(formularioVazio)
	const [doPdf, setDoPdf] = useState<ReadonlySet<string>>(new Set())
	const [erros, setErros] = useState<Record<string, string>>({})
	const [salvando, setSalvando] = useState(false)
	const [erro, setErro] = useState<string>()
	const avisar = useAvisar()

	/** O corretor vê o menu dele, com Clientes ativo, como na B08 de onde veio. */
	const menu = doCorretor
		? { areas: AREAS_DO_CORRETOR, ativa: 'clientes' as const }
		: { areas: NAVBAR_DO_CORRESPONDENTE.areas, ativa: 'financiamentos' as const }
	const perfil = doCorretor
		? {}
		: { perfilHref: NAVBAR_DO_CORRESPONDENTE.perfilHref, perfilRotulo: NAVBAR_DO_CORRESPONDENTE.perfilRotulo }
	const navbar = {
		...menu,
		...perfil,
		iniciais,
		acao: { rotulo: 'Salvar simulação', icone: Check },
	}
	if (leitura.estado !== 'pronta')
		return (
			<EstadoDaTela
				forma={ESQUELETO_DA_TELA.C04}
				navbar={navbar}
				erro={leitura.estado === 'erro' ? leitura.erro : undefined}
			/>
		)

	const l = leitura.dados
	const negociacaoId = l.processo.negociacaoId
	/** A volta: a C02 do correspondente, ou a tela do corretor de onde ele veio (a B08, sem `volta`). */
	const destino =
		doCorretor && negociacaoId
			? voltaDaSimulacaoDoCorretor(volta, negociacaoId)
			: `/dwhub/financiamentos/${id}`
	/**
	 * Salvo, relê o destino antes de ir. A C02 é a mesma leitura desta tela; a B08 do corretor é outra,
	 * e sem reler abriria com o painel de antes da simulação.
	 */
	const irAoDestino = async () => {
		if (doCorretor && negociacaoId) await relerLeituras(leiturasDaVolta(negociacaoId, destino))
		else await leitura.recarregar()
		navegar(destino)
		avisar(SIMULACAO_SALVA)
	}
	const semErro = (chaveDoCampo: string) => setErros(({ [chaveDoCampo]: _removido, ...resto }) => resto)

	async function escolherArquivo(arquivo: File) {
		setChave(null)
		setErro(undefined)
		const ehPdf = arquivo.type === 'application/pdf' || arquivo.name.toLowerCase().endsWith('.pdf')
		if (!ehPdf) return setAnexo({ fase: 'erro', arquivo: arquivo.name, mensagem: 'O arquivo não é um PDF.' })
		// O limite da G05 recusa aqui, antes de subir: a API e o bucket recusariam do mesmo jeito.
		if (arquivo.size > l.limiteDeArquivoMb * BYTES_POR_MB)
			return setAnexo({
				fase: 'erro',
				arquivo: arquivo.name,
				mensagem: `O arquivo passa do limite de ${l.limiteDeArquivoMb} MB.`,
			})
		setAnexo({ fase: 'lendo', arquivo: arquivo.name })
		try {
			const envio = await chamarApi<{ chave: string; url: string }>(`/processos-caixa/${id}/simulacoes/pdf`, {
				metodo: 'POST',
				corpo: { contentType: 'application/pdf', tamanhoBytes: arquivo.size },
			})
			const subida = await fetch(envio.url, {
				method: 'PUT',
				headers: { 'Content-Type': 'application/pdf' },
				body: arquivo,
			})
			if (!subida.ok) throw new ErroDaApi(subida.status, 'PDF_NAO_ENVIADO')
			const lido = await chamarApi<{ campos: CamposLidos; naoEncontrados: string[]; total: number }>(
				`/processos-caixa/${id}/simulacoes/pdf/leitura`,
				{ metodo: 'POST', corpo: { chave: envio.chave } },
			)
			const { formulario: preenchido, doPdf: vieram } = formularioDaLeitura(lido.campos)
			setFormulario(preenchido)
			setDoPdf(vieram)
			const faltaram = obrigatoriosQueFaltaram(lido.naoEncontrados)
			setErros(Object.fromEntries(faltaram.map(k => [k, NAO_ENCONTRADO])))
			setChave(envio.chave)
			setAnexo({
				fase: 'lido',
				arquivo: arquivo.name,
				lidos: lido.total - lido.naoEncontrados.length,
				total: lido.total,
				faltaram: faltaram.map(rotuloDoCampo),
			})
			setAba('DADOS')
		} catch (falha) {
			setAnexo({ fase: 'erro', arquivo: arquivo.name, mensagem: mensagemDoErroDoPdf(falha, pelo) })
		}
	}

	async function salvar() {
		if (!chave) {
			setAba('ANEXO')
			return setErro('Anexe o PDF da simulação antes de salvar.')
		}
		const pronto = corpoDoFormulario(formulario, chave)
		if ('erros' in pronto) {
			setErros(pronto.erros)
			setAba('DADOS')
			return setErro('Confira os campos marcados.')
		}
		setErro(undefined)
		setSalvando(true)
		try {
			await chamarApi(`/processos-caixa/${id}/simulacoes`, { metodo: 'POST', corpo: pronto.corpo })
			// relido, o destino já abre com a simulação nova vigente
			await irAoDestino()
		} catch (falha) {
			setSalvando(false)
			const doCampo = erroDoCampo(falha)
			if (doCampo) {
				setErros(atuais => ({ ...atuais, [doCampo.campo]: doCampo.mensagem }))
				setAba('DADOS')
				return setErro('Confira os campos marcados.')
			}
			if (falha instanceof ErroDaApi && falha.codigo === 'PDF_JA_USADO') {
				// O primeiro "Salvar" já gravou: a simulação está no processo.
				await irAoDestino()
				return
			}
			setErro(mensagemDoErroAoSalvar(falha, pelo))
		}
	}

	return (
		<CadastrarSimulacao
			iniciais={iniciais}
			menu={menu}
			{...perfil}
			subtitulo={[
				l.processo.cliente,
				l.processo.unidade,
				l.processo.protocolo && `processo ${l.processo.protocolo}`,
			]
				.filter(Boolean)
				.join(' · ')}
			aba={aba}
			aoTrocarAba={setAba}
			anexo={anexo}
			limiteMb={l.limiteDeArquivoMb}
			aoEscolherArquivo={escolherArquivo}
			formulario={formulario}
			doPdf={doPdf}
			erros={erros}
			aoMudar={(campo, valor) => {
				setFormulario(f => ({ ...f, [campo]: valor }))
				semErro(campo)
			}}
			aoResponder={(pergunta, resposta) => {
				setFormulario(f => ({ ...f, perguntas: { ...f.perguntas, [pergunta]: resposta } }))
				semErro(`perguntas.${pergunta}`)
			}}
			anteriores={l.simulacoes.map(s => ({
				id: s.id,
				data: data(s.registradaEm),
				detalhe: resumoDaSimulacao(s),
				vigente: s.vigente,
			}))}
			salvando={salvando}
			erro={erro}
			aoSalvar={salvar}
			aoCancelar={() => navegar(destino)}
		/>
	)
}
