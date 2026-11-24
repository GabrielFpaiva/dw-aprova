'use client'

import { Building2, Plus } from 'lucide-react'
import { useRef, useState } from 'react'
import { aAcaoPodeTerAcontecido, chamarApi, useLeitura } from '@/lib/hub/api'
import { somenteDigitos } from '@/lib/hub/cadastroDeCliente'
import {
	type CampoDoEmpreendimento,
	corpoDoEmpreendimento,
	EMPREENDIMENTO_VAZIO,
	type EmpreendimentoLido,
	enderecoDoViaCep,
	galeriaDoEmpreendimento,
	type ImagemDaGaleria,
	mascararCep,
	mensagemDoEnvioDaImagem,
	type RespostaDoViaCep,
	TETO_DA_IMAGEM_BYTES,
	TIPOS_DE_IMAGEM,
	type ValoresDoEmpreendimento,
	validarEmpreendimento,
	valoresDoEmpreendimento,
} from '@/lib/hub/cadastroDoEstoque'
import { mensagemAoSalvarEmpreendimento } from '@/lib/hub/empreendimento'
import { ESQUELETO_DA_TELA } from '@/lib/hub/esqueleto'
import { navegar } from '@/lib/hub/navegacao'
import { reduzirUmaPorVez } from '@/lib/hub/reduzirImagem'
import { EstadoDaTela } from '../../EstadoDaTela'
import { type EstadoDoFormulario, FormularioDeEmpreendimento } from '../FormularioDeEmpreendimento'

/** O que `POST /empreendimentos/galeria` devolve (IniciarEnvioDaGaleriaOutputSchema). */
interface EnvioDaGaleria {
	chave: string
	uploadUrl: string
}

/**
 * O CEP completo busca o endereço no ViaCEP (gratuito, sem chave). Falhou ou não achou, nada muda:
 * os campos seguem digitáveis e a API só confere o formato.
 */
async function buscarCep(cep: string): Promise<Partial<ValoresDoEmpreendimento> | null> {
	try {
		const resposta = await fetch(`https://viacep.com.br/ws/${cep}/json/`)
		if (!resposta.ok) return null
		return enderecoDoViaCep((await resposta.json()) as RespostaDoViaCep)
	} catch {
		return null
	}
}

/**
 * Uma imagem nova da galeria, em dois passos como o anexo da B09: a API gera a chave e assina o
 * envio, o navegador manda o arquivo direto ao storage. Quem vai para o empreendimento é a chave.
 */
async function enviarImagem(arquivo: File): Promise<ImagemDaGaleria> {
	const { chave, uploadUrl } = await chamarApi<EnvioDaGaleria>('/empreendimentos/galeria', {
		metodo: 'POST',
		corpo: { contentType: arquivo.type, tamanhoBytes: arquivo.size },
	})
	const envio = await fetch(uploadUrl, {
		method: 'PUT',
		headers: { 'Content-Type': arquivo.type },
		body: arquivo,
	})
	if (!envio.ok) throw new Error('upload falhou')
	return { chave, url: URL.createObjectURL(arquivo) }
}

function Formulario({
	iniciais,
	lido,
}: {
	iniciais: string
	/** Na edição, o que está salvo; no cadastro, nada. */
	lido?: EmpreendimentoLido
}) {
	const [valores, setValores] = useState<ValoresDoEmpreendimento>(
		lido ? valoresDoEmpreendimento(lido) : EMPREENDIMENTO_VAZIO,
	)
	// A edição parte de `galeriaChaves`, nunca de `galeria`: aquela é URL que expira em 1 h.
	const [galeria, setGaleria] = useState<ImagemDaGaleria[]>(lido ? galeriaDoEmpreendimento(lido) : [])
	const [estado, setEstado] = useState<EstadoDoFormulario<CampoDoEmpreendimento>>({ tipo: 'formulario' })
	const [erro, setErro] = useState<string>()
	const [enviando, setEnviando] = useState(0)
	const [buscandoCep, setBuscandoCep] = useState(false)
	// Cadastro com falha depois do commit: um segundo POST criaria o empreendimento em dobro.
	// Só sair da tela (Cancelar ou Imóveis) destrava. O aviso fica fora do `erro` (A22): as falhas da
	// galeria e a validação limpam o `erro`, e o "Confira em Imóveis" não pode sumir com elas.
	const [avisoDaCriacao, setAvisoDaCriacao] = useState<string>()
	const criacaoIncerta = avisoDaCriacao !== undefined
	const ultimoCep = useRef(lido ? somenteDigitos(lido.endereco.cep) : '')

	const tirarPendencias = (campos: CampoDoEmpreendimento[]) =>
		setEstado(atual => {
			if (atual.tipo !== 'invalido') return atual
			const restantes = { ...atual.erros }
			for (const c of campos) delete restantes[c]
			return Object.keys(restantes).length ? { tipo: 'invalido', erros: restantes } : { tipo: 'formulario' }
		})

	const mudar = (campo: CampoDoEmpreendimento, valor: string) => {
		const novo = campo === 'cep' ? mascararCep(valor) : campo === 'uf' ? valor.toUpperCase() : valor
		setValores(v => ({ ...v, [campo]: novo }))
		tirarPendencias([campo])
		if (campo !== 'cep') return
		// Toda edição vale como o CEP atual, completo ou não: a resposta de um CEP que já saiu do campo
		// é descartada, e redigitar o mesmo CEP depois de apagar um dígito busca de novo.
		const cep = somenteDigitos(novo)
		const mudou = cep !== ultimoCep.current
		ultimoCep.current = cep
		if (cep.length !== 8 || !mudou) {
			setBuscandoCep(false)
			return
		}
		setBuscandoCep(true)
		buscarCep(cep).then(endereco => {
			// Chegou tarde, e a pessoa já mexeu no CEP: esta resposta não vale mais.
			if (ultimoCep.current !== cep) return
			setBuscandoCep(false)
			if (!endereco) return
			setValores(v => ({ ...v, ...endereco }))
			tirarPendencias(Object.keys(endereco) as CampoDoEmpreendimento[])
		})
	}

	const escolherImagens = async (arquivos: File[]) => {
		setErro(undefined)
		const aceitos = arquivos.filter(a => (TIPOS_DE_IMAGEM as readonly string[]).includes(a.type))
		const falhas: string[] = []
		if (aceitos.length < arquivos.length)
			falhas.push('A galeria aceita só PNG ou JPG. As outras imagens ficaram de fora.')
		setEnviando(n => n + aceitos.length)
		// reduzidas antes do teto, uma de cada vez (a memória do WebView do iPhone): a foto grande da câmera desce a
		// 1200 px em vez de ser recusada (24/11); os envios seguem em paralelo
		const reduzidas = await reduzirUmaPorVez(aceitos)
		const enviadas = await Promise.all(
			aceitos.map(async (arquivo, i) => {
				try {
					const reduzida = reduzidas[i] ?? arquivo
					if (reduzida.size > TETO_DA_IMAGEM_BYTES) throw 'acima-do-teto'
					return await enviarImagem(reduzida)
				} catch (e) {
					falhas.push(mensagemDoEnvioDaImagem(arquivo.name, e))
					return null
				} finally {
					setEnviando(n => n - 1)
				}
			}),
		)
		// Todas as falhas juntas: uma por vez, a última apagava as outras.
		setErro(falhas.length ? falhas.join(' ') : undefined)
		// Na ordem em que foram escolhidas, não na em que o envio terminou: a primeira é a capa.
		setGaleria(g => [...g, ...enviadas.filter((i): i is ImagemDaGaleria => i !== null)])
	}

	const salvar = async () => {
		if (criacaoIncerta) return
		setErro(undefined)
		const erros = validarEmpreendimento(valores)
		if (Object.keys(erros).length) {
			setEstado({ tipo: 'invalido', erros })
			return
		}
		setEstado({ tipo: 'salvando' })
		const corpo = corpoDoEmpreendimento(valores, galeria)
		try {
			if (lido) {
				await chamarApi(`/empreendimentos/${lido.id}`, { metodo: 'PUT', corpo })
			} else {
				await chamarApi<{ id: string }>('/empreendimentos', { metodo: 'POST', corpo })
			}
			// Task 93: a A10 (as unidades) saiu; volta à A09, que mostra o valor e a publicação. A escrita já
			// invalida as leituras, e a A09 relê ao abrir.
			navegar('/dwhub/imoveis')
		} catch (e) {
			setEstado({ tipo: 'formulario' })
			const mensagem = mensagemAoSalvarEmpreendimento(e, { novo: !lido })
			if (!lido && aAcaoPodeTerAcontecido(e)) setAvisoDaCriacao(mensagem)
			else setErro(mensagem)
		}
	}

	return (
		<FormularioDeEmpreendimento
			iniciais={iniciais}
			editando={lido ? { nome: lido.nome } : undefined}
			valores={valores}
			galeria={galeria}
			estado={estado}
			erro={[avisoDaCriacao, erro].filter(Boolean).join(' ') || undefined}
			buscandoCep={buscandoCep}
			enviandoImagens={enviando}
			aoMudar={mudar}
			aoEscolherImagens={escolherImagens}
			aoRemoverImagem={chave => setGaleria(g => g.filter(i => i.chave !== chave))}
			aoSalvar={salvar}
			salvarTravado={criacaoIncerta}
			aoCancelar={() => navegar('/dwhub/imoveis')}
			aoNovoEmpreendimento={lido ? () => navegar('/dwhub/imoveis/novo') : undefined}
		/>
	)
}

/** Tela 53 do mapa: cadastrar empreendimento. */
export function NovoEmpreendimentoConectada({ iniciais }: { iniciais: string }) {
	return <Formulario iniciais={iniciais} />
}

/** Tela 57 do mapa: editar empreendimento, a partir do que está salvo. */
export function EditarEmpreendimentoConectada({
	iniciais,
	empreendimentoId,
}: {
	iniciais: string
	empreendimentoId: string
}) {
	const leitura = useLeitura<{ empreendimento: EmpreendimentoLido }>(
		`/empreendimentos-admin/${empreendimentoId}`,
	)
	// O formulário nasce com o que foi lido; recarregar a leitura não apaga o que se está digitando.
	// Semeado na renderização, e não num efeito: com a leitura no cache, o efeito deixava um quadro de
	// esqueleto entre a tela lida e o formulário, que piscava (anexo B, P2 da frente A8).
	const [lido, setLido] = useState<EmpreendimentoLido>()
	if (leitura.estado === 'pronta' && !lido) setLido(leitura.dados.empreendimento)

	if (!lido) {
		const navbar = {
			ativa: 'imoveis' as const,
			iniciais,
			acao: { rotulo: 'Novo empreendimento', icone: Building2, iconeNoCelular: Plus },
		}
		return (
			<EstadoDaTela
				forma={ESQUELETO_DA_TELA.EMPREENDIMENTO}
				navbar={navbar}
				erro={leitura.estado === 'erro' ? leitura.erro : undefined}
			/>
		)
	}
	return <Formulario iniciais={iniciais} lido={lido} />
}
