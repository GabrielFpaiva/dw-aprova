'use client'

import { Check } from 'lucide-react'
import { useState } from 'react'
import { chamarApi, ErroDaApi } from '@/lib/hub/api'
import { data } from '@/lib/hub/formatar'
import {
	type CamposLidos,
	corpoDoFormulario,
	erroDoCampo,
	type FormularioDaSimulacao,
	formularioDaLeitura,
	formularioVazio,
	mensagemDoErroDoPdf,
	rotuloDoCampo,
} from '@/lib/hub/simulacao'
import { EstadoDaTela } from '../../EstadoDaTela'
import { type AbaDaSimulacao, CadastrarSimulacao, type EstadoDoAnexo } from '../CadastrarSimulacao'
import { NAVBAR_DO_CORRESPONDENTE } from './navbar'
import { resumoDaSimulacao, useProcessoDoCorrespondente } from './processo'

const BYTES_POR_MB = 1024 * 1024
const NAO_ENCONTRADO = 'Não encontrado no PDF. Preencha.'

/**
 * C04 ligada à API, nos passos da spec da simulação por PDF (§3):
 *
 * 1. `POST /processos-caixa/:id/simulacoes/pdf` devolve a chave e a URL assinada;
 * 2. o navegador envia o arquivo direto ao storage;
 * 3. `POST …/simulacoes/pdf/leitura` devolve os campos, e a aba de dados vem preenchida;
 * 4. o correspondente confere e corrige;
 * 5. `POST …/simulacoes` salva o que ele conferiu, com a chave do PDF.
 *
 * O nome do arquivo aparece só aqui, na tela de quem subiu: ele é o nome do cliente, e não vai à
 * API (spec, "Em aberto" 2). O cliente da simulação é o do processo.
 */
export function CadastrarSimulacaoConectada({ id, iniciais }: { id: string; iniciais: string }) {
	const leitura = useProcessoDoCorrespondente(id)
	const [aba, setAba] = useState<AbaDaSimulacao>('ANEXO')
	const [anexo, setAnexo] = useState<EstadoDoAnexo>({ fase: 'vazio' })
	const [chave, setChave] = useState<string | null>(null)
	const [formulario, setFormulario] = useState<FormularioDaSimulacao>(formularioVazio)
	const [doPdf, setDoPdf] = useState<ReadonlySet<string>>(new Set())
	const [erros, setErros] = useState<Record<string, string>>({})
	const [salvando, setSalvando] = useState(false)
	const [erro, setErro] = useState<string>()
	const processo = `/dwhub/financiamentos/${id}`

	const navbar = {
		ativa: 'financiamentos' as const,
		iniciais,
		...NAVBAR_DO_CORRESPONDENTE,
		acao: { rotulo: 'Salvar simulação', icone: Check },
	}
	if (leitura.estado !== 'pronta')
		return <EstadoDaTela navbar={navbar} erro={leitura.estado === 'erro' ? leitura.erro : undefined} />

	const l = leitura.dados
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
			setErros(Object.fromEntries(lido.naoEncontrados.map(k => [k, NAO_ENCONTRADO])))
			setChave(envio.chave)
			setAnexo({
				fase: 'lido',
				arquivo: arquivo.name,
				lidos: lido.total - lido.naoEncontrados.length,
				total: lido.total,
				faltaram: lido.naoEncontrados.map(rotuloDoCampo),
			})
			setAba('DADOS')
		} catch (falha) {
			setAnexo({ fase: 'erro', arquivo: arquivo.name, mensagem: mensagemDoErroDoPdf(falha) })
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
			window.location.href = processo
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
				window.location.href = processo
				return
			}
			setErro('Não foi possível salvar. Confira os valores e tente de novo.')
		}
	}

	return (
		<CadastrarSimulacao
			iniciais={iniciais}
			perfilHref={NAVBAR_DO_CORRESPONDENTE.perfilHref}
			perfilRotulo={NAVBAR_DO_CORRESPONDENTE.perfilRotulo}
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
			aoMudarProponente={(i, campo, valor) => {
				setFormulario(f => ({
					...f,
					proponentes: f.proponentes.map((p, j) => (j === i ? { ...p, [campo]: valor } : p)),
				}))
				semErro(`proponentes.${i}.${campo === 'participacao' ? 'participacaoPct' : campo}`)
			}}
			aoAdicionarProponente={() => {
				setFormulario(f => ({
					...f,
					proponentes: [...f.proponentes, { nascimento: '', renda: '', participacao: '' }],
				}))
				semErro('proponentes')
			}}
			aoRemoverProponente={i =>
				setFormulario(f => ({ ...f, proponentes: f.proponentes.filter((_, j) => j !== i) }))
			}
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
			aoCancelar={() => {
				window.location.href = processo
			}}
		/>
	)
}
