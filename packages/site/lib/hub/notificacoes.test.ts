import { describe, expect, it } from 'bun:test'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { QUEM_ATENDE_O_TITULAR } from '@/components/hub/gerente/rotulosDoPedido'
import { INTERVALO_DA_RELEITURA_MS, INTERVALO_DAS_LISTAS_DE_CHEGADA_MS } from './api'
import {
	ASSUNTOS_DA_CENTRAL,
	abasDaCentral,
	caminhoDaCentral,
	contagemDasAbas,
	destinoDaNotificacao,
	type FiltrosDaCentral,
	intervaloDoSino,
	LIMITE_DA_CENTRAL,
	lerFiltrosDaCentral,
	MAXIMO_DA_CENTRAL,
	marcadorDoSino,
	type NotificacaoDaCentral,
	naoLidasDoFiltro,
	proximoLimite,
	quantosNaAba,
	quemAge,
	rotuloDoTipo,
	SEM_FILTRO,
	seletoresDaCentral,
	TIPOS_DA_CENTRAL,
	tiposDoFiltro,
	vazioDoFiltro,
} from './notificacoes'
import type { Perfil } from './perfil'

const ID = '11111111-1111-4111-8111-111111111111'
const CLIENTE = '22222222-2222-4222-8222-222222222222'

function item(
	entidade: string,
	extra: Partial<NotificacaoDaCentral> = {},
): Pick<NotificacaoDaCentral, 'tipo' | 'entidade' | 'entidadeId' | 'clienteId'> {
	return { tipo: 'INTERESSE_NOVO', entidade, entidadeId: ID, clienteId: CLIENTE, ...extra }
}

describe('destinoDaNotificacao · cada aviso leva à tela de onde veio', () => {
	it('a negociação abre para o corretor e o Gerente', () => {
		expect(destinoDaNotificacao(item('negociacao'), 'CORRETOR')).toBe(`/dwhub/negociacoes/${ID}`)
		expect(destinoDaNotificacao(item('negociacao'), 'GERENTE')).toBe(`/dwhub/negociacoes/${ID}`)
		expect(destinoDaNotificacao(item('negociacao'), 'CORRESPONDENTE')).toBeNull()
	})

	it('o lead enviado leva o corretor à B02, onde está o "Aceitar"', () => {
		// com o lead do aviso: no celular, a folha dele sobe (task 130.7)
		expect(destinoDaNotificacao(item('lead', { tipo: 'LEAD_ENVIADO' }), 'CORRETOR')).toBe(
			`/dwhub/leads?lead=${ID}`,
		)
		expect(destinoDaNotificacao(item('lead', { tipo: 'LEAD_ENVIADO' }), 'GERENTE')).toBe('/dwhub/leads/lista')
		expect(destinoDaNotificacao(item('lead'), 'CORRETOR')).toBe('/dwhub/leads')
	})

	it('o aviso de lead leva a gerente à Lista', () => {
		expect(destinoDaNotificacao(item('lead'), 'GERENTE')).toBe('/dwhub/leads/lista')
	})

	it('a pendência do correspondente leva o corretor aos documentos do cliente', () => {
		expect(
			destinoDaNotificacao(
				item('cliente', { tipo: 'PENDENCIA_DO_CORRESPONDENTE', entidadeId: CLIENTE }),
				'CORRETOR',
			),
		).toBe(`/dwhub/clientes/${CLIENTE}/documentos`)
		// a do Gerente (corretor inativo) vai ao cliente: a B09 é só do corretor
		expect(
			destinoDaNotificacao(
				item('cliente', { tipo: 'PENDENCIA_DO_CORRESPONDENTE', entidadeId: CLIENTE }),
				'GERENTE',
			),
		).toBe(`/dwhub/clientes/${CLIENTE}`)
	})

	it('o processo abre para o correspondente; o corretor e o Gerente vão ao cliente', () => {
		expect(destinoDaNotificacao(item('processo_caixa'), 'CORRESPONDENTE')).toBe(`/dwhub/financiamentos/${ID}`)
		expect(destinoDaNotificacao(item('processo_caixa'), 'CORRETOR')).toBe(`/dwhub/clientes/${CLIENTE}`)
		expect(destinoDaNotificacao(item('processo_caixa', { clienteId: null }), 'CORRETOR')).toBeNull()
	})

	it('o documento abre para o correspondente; o corretor vai aos documentos do cliente', () => {
		expect(destinoDaNotificacao(item('documento'), 'CORRESPONDENTE')).toBe(`/dwhub/documentos/${ID}`)
		expect(destinoDaNotificacao(item('documento'), 'CORRETOR')).toBe(`/dwhub/clientes/${CLIENTE}/documentos`)
	})

	/** Task 118: a Gerente dona da carteira vai à ficha, o mesmo destino do e-mail (`caminhoNoHub`, na API). */
	it('o documento leva a Gerente à ficha do cliente, como o e-mail; sem cliente, só se marca como lido', () => {
		expect(destinoDaNotificacao(item('documento'), 'GERENTE')).toBe(`/dwhub/clientes/${CLIENTE}`)
		expect(destinoDaNotificacao(item('documento', { clienteId: null }), 'GERENTE')).toBeNull()
	})

	/** Task 98: quem recebeu a carteira ou os processos vai à lista dele; o Gerente que passou não recebe. */
	it('a carteira ou os processos recebidos levam à lista de quem recebeu', () => {
		expect(destinoDaNotificacao(item('usuario', { tipo: 'CARTEIRA_RECEBIDA' }), 'CORRETOR')).toBe(
			'/dwhub/clientes',
		)
		expect(destinoDaNotificacao(item('usuario', { tipo: 'PROCESSO_ATRIBUIDO' }), 'CORRESPONDENTE')).toBe(
			'/dwhub/financiamentos',
		)
		expect(destinoDaNotificacao(item('usuario'), 'GERENTE')).toBeNull()
	})

	it('a solicitação leva o Gerente à visão geral, onde ele decide', () => {
		expect(destinoDaNotificacao(item('solicitacao'), 'GERENTE')).toBe('/dwhub')
	})

	it('a venda pronta leva à fila do financeiro', () => {
		expect(destinoDaNotificacao(item('financeiro'), 'FINANCEIRO')).toBe('/dwhub/financeiro')
		expect(destinoDaNotificacao(item('financeiro'), 'GERENTE')).toBe('/dwhub/financeiro')
	})

	it('o aviso LGPD do correspondente fica sem destino: ele não abre cliente', () => {
		expect(destinoDaNotificacao(item('cliente', { tipo: 'AVISO_LGPD' }), 'CORRESPONDENTE')).toBeNull()
	})

	it('entidade que o site não conhece cai no cliente, se houver, e senão fica sem destino', () => {
		expect(destinoDaNotificacao(item('entidade_nova'), 'CORRETOR')).toBe(`/dwhub/clientes/${CLIENTE}`)
		expect(destinoDaNotificacao(item('entidade_nova', { clienteId: null }), 'CORRETOR')).toBeNull()
		expect(destinoDaNotificacao(item('entidade_nova'), 'FINANCEIRO')).toBeNull()
	})
})

/**
 * Como o `email.test.ts` da API faz com o `caminhoNoHub`: cada destino é cruzado com `app/dwhub` e com
 * o `ExigePapel` da página. Destino que não existe, ou que manda quem recebe para o "sem permissão",
 * reprova.
 */
describe('destinoDaNotificacao · todo destino existe e abre para o papel', () => {
	const APP = join(import.meta.dir, '..', '..', 'app', 'dwhub')

	function paginas(pasta: string): string[] {
		return readdirSync(pasta).flatMap(nome => {
			const caminho = join(pasta, nome)
			if (statSync(caminho).isDirectory()) return paginas(caminho)
			return nome === 'page.tsx' ? [caminho] : []
		})
	}

	const ROTAS = paginas(APP).map(arquivo => ({
		arquivo,
		segmentos: relative(APP, arquivo)
			.split(sep)
			.slice(0, -1)
			.filter(segmento => !/^\(.*\)$/.test(segmento)),
	}))

	function paginaDe(caminho: string): string | undefined {
		const segmentos = caminho.split('/').filter(Boolean).slice(1)
		return ROTAS.find(
			rota =>
				rota.segmentos.length === segmentos.length &&
				rota.segmentos.every((parte, i) =>
					/^\[.*\]$/.test(parte) ? segmentos[i] === ID || segmentos[i] === CLIENTE : parte === segmentos[i],
				),
		)?.arquivo
	}

	/** Os papéis do `ExigePapel` da página: a lista literal ou a constante que ela importa. */
	function papeisDa(arquivo: string): string[] | undefined {
		const texto = readFileSync(arquivo, 'utf8')
		const literal = /<ExigePapel\s+papeis=\{\[([^\]]*)\]\}/.exec(texto)
		if (literal)
			return [...(literal[1] as string).matchAll(/'([A-Z_]+)'/g)].map(([, papel]) => papel as string)
		if (/<ExigePapel\s+papeis=\{QUEM_ATENDE_O_TITULAR\}/.test(texto)) return [...QUEM_ATENDE_O_TITULAR]
		return undefined
	}

	const PAPEIS: Perfil['papel'][] = ['CORRETOR', 'CORRESPONDENTE', 'GERENTE', 'FINANCEIRO']
	const ENTIDADES = [
		// quem recebeu a carteira ou os processos (task 98)
		'usuario',
		'negociacao',
		'cliente',
		'processo_caixa',
		'documento',
		'interesse',
		'solicitacao',
		'jornada',
		'lead',
		'financeiro',
		'follow_up',
		'pedido_titular',
		'entidade_nova',
	]
	const TIPOS = ['INTERESSE_NOVO', 'PENDENCIA_DO_CORRESPONDENTE']

	it('a árvore do site foi lida', () => {
		expect(paginaDe('/dwhub')).toBeDefined()
		expect(paginaDe(`/dwhub/negociacoes/${ID}`)).toBeDefined()
		expect(paginaDe('/dwhub/rota-que-nao-existe')).toBeUndefined()
	})

	for (const papel of PAPEIS)
		for (const entidade of ENTIDADES)
			for (const tipo of TIPOS)
				for (const clienteId of [CLIENTE, null])
					it(`${entidade} (${tipo}) para ${papel}${clienteId ? '' : ', sem cliente'}`, () => {
						const destino = destinoDaNotificacao(item(entidade, { tipo, clienteId }), papel)
						if (destino === null) return
						const pagina = paginaDe(destino)
						expect(pagina, destino).toBeDefined()
						if (destino === '/dwhub') return
						expect(papeisDa(pagina as string), `${destino} sem ExigePapel`).toContain(papel)
					})
})

describe('a central · abas, leitura e "Ver mais"', () => {
	it('as abas contam as não lidas e o total, que a API conta sem o filtro', () => {
		expect(abasDaCentral({ total: 12, naoLidas: 3 })).toEqual([
			{ id: 'nao-lidas', rotulo: 'Não lidas', contagem: 3 },
			{ id: 'todas', rotulo: 'Todas', contagem: 12 },
		])
	})

	it('a aba e o limite viram o caminho da leitura', () => {
		expect(caminhoDaCentral('nao-lidas', LIMITE_DA_CENTRAL)).toBe('/notificacoes?naoLidas=true&limite=50')
		expect(caminhoDaCentral('todas', 100)).toBe('/notificacoes?limite=100')
	})

	it('"Ver mais" soma 50 enquanto há mais na aba, até o máximo da API', () => {
		expect(proximoLimite({ limite: 50, naAba: 120 })).toBe(100)
		expect(proximoLimite({ limite: 100, naAba: 120 })).toBe(150)
		expect(proximoLimite({ limite: 50, naAba: 50 })).toBeNull()
		expect(proximoLimite({ limite: 200, naAba: 500 })).toBeNull()
		expect(proximoLimite({ limite: 150, naAba: 500 })).toBe(MAXIMO_DA_CENTRAL)
	})
})

describe('o sino · de quanto em quanto tempo relê', () => {
	/** O lead enviado pelo Gerente tem 5 minutos para o aceite: 30 s comeriam 10% do prazo. */
	it('o corretor na volta da B02', () => {
		expect(intervaloDoSino('CORRETOR')).toBe(INTERVALO_DAS_LISTAS_DE_CHEGADA_MS)
	})

	it('os outros papéis na volta padrão das leituras vivas', () => {
		for (const papel of ['GERENTE', 'CORRESPONDENTE', 'FINANCEIRO'] as const)
			expect({ papel, ms: intervaloDoSino(papel) }).toEqual({ papel, ms: INTERVALO_DA_RELEITURA_MS })
	})
})

describe('o sino · marcador e texto para leitor de tela', () => {
	it('acende com não lidas e diz quantas', () => {
		expect(marcadorDoSino(3)).toEqual({ aceso: true, rotulo: 'Notificações, 3 não lidas' })
		expect(marcadorDoSino(1)).toEqual({ aceso: true, rotulo: 'Notificações, 1 não lida' })
	})

	it('apagado sem não lidas, ou antes de a contagem chegar', () => {
		expect(marcadorDoSino(0)).toEqual({ aceso: false, rotulo: 'Notificações' })
		expect(marcadorDoSino(undefined)).toEqual({ aceso: false, rotulo: 'Notificações' })
	})
})

/** Filtros de 20/10: o tipo vira assunto e "quem age" no site, e a tabela cobre o enum inteiro da API. */
describe('G02 · assunto e quem age de cada tipo', () => {
	it('todo tipo da API está na central, em exatamente um assunto', () => {
		const fonte = readFileSync(
			join(
				import.meta.dir,
				'..',
				'..',
				'..',
				'api',
				'src',
				'shared',
				'db',
				'drizzle',
				'schema',
				'notificacao.ts',
			),
			'utf-8',
		)
		const enumDaApi = fonte.slice(fonte.indexOf("pgEnum('tipo_notificacao'"), fonte.indexOf('])'))
		const daApi = [...enumDaApi.matchAll(/^\t'([A-Z_]+)',/gm)].map(m => m[1] as string)
		expect(daApi).toContain('AVISO_LGPD')
		expect([...TIPOS_DA_CENTRAL].sort() as string[]).toEqual(daApi.sort())

		const nosAssuntos = Object.values(ASSUNTOS_DA_CENTRAL).flatMap(assunto => assunto.tipos)
		expect([...nosAssuntos].sort()).toEqual([...TIPOS_DA_CENTRAL].sort())
	})

	it('para o Gerente, vale o dono do tipo', () => {
		expect(quemAge('DOCUMENTO_PARA_REVISAR', 'GERENTE')).toBe('CORRESPONDENTE')
		expect(quemAge('PROCESSO_PARADO', 'GERENTE')).toBe('CORRESPONDENTE')
		expect(quemAge('PENDENCIA_DO_CORRESPONDENTE', 'GERENTE')).toBe('CORRETOR')
		expect(quemAge('RETORNO_DA_CAIXA', 'GERENTE')).toBe('CORRETOR')
		expect(quemAge('SOLICITACAO_ADMINISTRATIVA', 'GERENTE')).toBe('GERENTE')
		expect(quemAge('LEAD_ENVIADO', 'GERENTE')).toBe('GERENTE')
		expect(quemAge('NEGOCIACAO_CANCELADA', 'GERENTE')).toBe('AVISO')
		expect(quemAge('AVISO_LGPD', 'GERENTE')).toBe('AVISO')
	})

	it('para os outros papéis, o aviso é de quem lê, menos o que só informa', () => {
		expect(quemAge('PENDENCIA_DO_CORRESPONDENTE', 'CORRETOR')).toBe('CORRETOR')
		expect(quemAge('CONSULTA_DE_CREDITO', 'CORRESPONDENTE')).toBe('CORRESPONDENTE')
		expect(quemAge('RETORNO_DA_CAIXA', 'FINANCEIRO')).toBe('FINANCEIRO')
		// o "Venda mantida" (task 35) chega ao corretor com o tipo da desistência
		expect(quemAge('DESISTENCIA_AVISADA', 'CORRETOR')).toBe('AVISO')
		expect(quemAge('NEGOCIACAO_CANCELADA', 'CORRETOR')).toBe('AVISO')
	})

	it('o rótulo do tipo é o da G04, com o "Venda mantida" do corretor e o aviso da LGPD', () => {
		expect(rotuloDoTipo('DOCUMENTO_PARA_REVISAR', 'GERENTE')).toBe('Documento para revisar')
		expect(rotuloDoTipo('RETORNO_DA_CAIXA', 'CORRETOR')).toBe('Conformidade')
		expect(rotuloDoTipo('DESISTENCIA_AVISADA', 'CORRETOR')).toBe('Venda mantida')
		expect(rotuloDoTipo('DESISTENCIA_AVISADA', 'GERENTE')).toBe('Desistência avisada')
		expect(rotuloDoTipo('AVISO_LGPD', 'GERENTE')).toBe('Aviso LGPD')
	})
})

const consulta = (texto: string) => new URLSearchParams(texto)
const contagem = (
	porTipo: Record<string, number>,
	naoLidasPorTipo?: Record<string, number>,
): Parameters<typeof seletoresDaCentral>[0]['contagem'] => ({
	total: Object.values(porTipo).reduce((a, b) => a + b, 0),
	naoLidas: Object.values(naoLidasPorTipo ?? {}).reduce((a, b) => a + b, 0),
	porTipo,
	naoLidasPorTipo,
})

describe('G02 · os filtros na URL', () => {
	it('sem nada, "Não lidas" e sem filtro', () => {
		expect(lerFiltrosDaCentral(consulta(''))).toEqual({ aba: 'nao-lidas', filtros: SEM_FILTRO })
	})

	it('lê aba, assunto, tipo e quem; valor desconhecido vale como todos', () => {
		expect(
			lerFiltrosDaCentral(
				consulta('aba=todas&assunto=documentos&tipo=DOCUMENTO_PARA_REVISAR&quem=CORRESPONDENTE'),
			),
		).toEqual({
			aba: 'todas',
			filtros: { assunto: 'documentos', tipo: 'DOCUMENTO_PARA_REVISAR', quem: 'CORRESPONDENTE' },
		})
		expect(lerFiltrosDaCentral(consulta('aba=x&assunto=y&quem=z'))).toEqual({
			aba: 'nao-lidas',
			filtros: SEM_FILTRO,
		})
	})

	it('o tipo só vale dentro do assunto escolhido', () => {
		expect(lerFiltrosDaCentral(consulta('tipo=DOCUMENTO_PARA_REVISAR')).filtros.tipo).toBeNull()
		expect(
			lerFiltrosDaCentral(consulta('assunto=financiamento&tipo=DOCUMENTO_PARA_REVISAR')).filtros.tipo,
		).toBeNull()
	})
})

describe('G02 · a interseção vira ?tipos=', () => {
	it('sem filtro, nenhum tipo: a leitura é a de sempre', () => {
		expect(tiposDoFiltro(SEM_FILTRO, 'GERENTE')).toBeNull()
		expect(caminhoDaCentral('nao-lidas', 50, null)).toBe('/notificacoes?naoLidas=true&limite=50')
	})

	it('assunto e quem age se cruzam', () => {
		const filtros: FiltrosDaCentral = { assunto: 'documentos', tipo: null, quem: 'CORRETOR' }
		expect(tiposDoFiltro(filtros, 'GERENTE')).toEqual(['PENDENCIA_DO_CORRESPONDENTE', 'FORMULARIO_LIBERADO'])
		expect(caminhoDaCentral('todas', 50, tiposDoFiltro(filtros, 'GERENTE'))).toBe(
			'/notificacoes?limite=50&tipos=PENDENCIA_DO_CORRESPONDENTE,FORMULARIO_LIBERADO',
		)
	})

	it('o tipo escolhido manda sozinho no assunto', () => {
		expect(
			tiposDoFiltro({ assunto: 'documentos', tipo: 'DOCUMENTO_PARA_REVISAR', quem: null }, 'GERENTE'),
		).toEqual(['DOCUMENTO_PARA_REVISAR'])
	})

	/** `tipos=` vazio seria a caixa inteira na API: a combinação sem tipo nenhum não leva `tipos`. */
	it('a interseção vazia é lista vazia, e o caminho não leva tipos', () => {
		const vazia = tiposDoFiltro({ assunto: 'documentos', tipo: null, quem: 'GERENTE' }, 'GERENTE')
		expect(vazia).toEqual([])
		expect(caminhoDaCentral('nao-lidas', 50, vazia)).toBe('/notificacoes?naoLidas=true&limite=50')
	})
})

describe('G02 · os seletores', () => {
	const doGerente = contagem(
		{ DOCUMENTO_PARA_REVISAR: 3, PENDENCIA_DO_CORRESPONDENTE: 2, PROCESSO_PARADO: 4 },
		{ DOCUMENTO_PARA_REVISAR: 1, PROCESSO_PARADO: 2 },
	)

	it('em "Todas", o Gerente vê assunto e quem age, com o total; tipo só com assunto', () => {
		const seletores = seletoresDaCentral({
			contagem: doGerente,
			aba: 'todas',
			filtros: SEM_FILTRO,
			papel: 'GERENTE',
		})
		expect(seletores.map(s => s.chave)).toEqual(['assunto', 'quem'])
		expect(seletores[0]?.opcoes).toEqual([
			{ id: '', rotulo: 'Todos os assuntos' },
			{ id: 'documentos', rotulo: 'Documentos · 5' },
			{ id: 'financiamento', rotulo: 'Financiamento · 4' },
		])
		expect(seletores[1]?.opcoes).toEqual([
			{ id: '', rotulo: 'Todos os responsáveis' },
			{ id: 'CORRETOR', rotulo: 'Corretor · 2' },
			{ id: 'CORRESPONDENTE', rotulo: 'Correspondente · 7' },
		])
	})

	/** Em "Não lidas" só o correspondente tem aviso: o "quem age" sobraria com uma opção e some. */
	it('em "Não lidas", os números são as não lidas', () => {
		const seletores = seletoresDaCentral({
			contagem: doGerente,
			aba: 'nao-lidas',
			filtros: SEM_FILTRO,
			papel: 'GERENTE',
		})
		expect(seletores.map(s => s.chave)).toEqual(['assunto'])
		expect(seletores[0]?.opcoes.slice(1)).toEqual([
			{ id: 'documentos', rotulo: 'Documentos · 1' },
			{ id: 'financiamento', rotulo: 'Financiamento · 2' },
		])
	})

	it('com assunto, o seletor de tipo aparece com os tipos dele', () => {
		const filtros: FiltrosDaCentral = { assunto: 'documentos', tipo: null, quem: null }
		const seletores = seletoresDaCentral({ contagem: doGerente, aba: 'todas', filtros, papel: 'GERENTE' })
		const tipo = seletores.find(s => s.chave === 'tipo')
		expect(seletores[0]?.rotulo).toBe('Documentos')
		expect(tipo?.opcoes).toEqual([
			{ id: '', rotulo: 'Todos os tipos' },
			{ id: 'DOCUMENTO_PARA_REVISAR', rotulo: 'Documento para revisar · 3' },
			{ id: 'PENDENCIA_DO_CORRESPONDENTE', rotulo: 'Pendência do correspondente · 2' },
		])
	})

	it('some o seletor que sobraria com uma opção só', () => {
		const doCorretor = contagem({ LEAD_ENVIADO: 2, FOLLOW_UP: 1 }, { LEAD_ENVIADO: 1 })
		expect(
			seletoresDaCentral({ contagem: doCorretor, aba: 'todas', filtros: SEM_FILTRO, papel: 'CORRETOR' }),
		).toEqual([])
	})

	/** A última não lida marcada zera a opção escolhida: o seletor com filtro valendo fica à vista. */
	it('a opção escolhida fica, mesmo zerada', () => {
		const filtros: FiltrosDaCentral = { assunto: null, tipo: null, quem: 'CORRETOR' }
		const seletores = seletoresDaCentral({ contagem: doGerente, aba: 'nao-lidas', filtros, papel: 'GERENTE' })
		const quem = seletores.find(s => s.chave === 'quem')
		expect(quem?.rotulo).toBe('Corretor')
		expect(quem?.escolhido).toBe('CORRETOR')
		expect(quem?.opcoes.map(o => o.id)).toEqual(['', 'CORRETOR', 'CORRESPONDENTE'])
	})

	it('com a API de antes do `naoLidasPorTipo`, as opções saem sem número na aba "Não lidas"', () => {
		const antiga = contagem({ DOCUMENTO_PARA_REVISAR: 3, PROCESSO_PARADO: 4 })
		const [assunto] = seletoresDaCentral({
			contagem: antiga,
			aba: 'nao-lidas',
			filtros: SEM_FILTRO,
			papel: 'GERENTE',
		})
		expect(assunto?.opcoes[1]).toEqual({ id: 'documentos', rotulo: 'Documentos' })
	})
})

describe('G02 · contagens do filtro', () => {
	const c = contagem({ DOCUMENTO_PARA_REVISAR: 3, PROCESSO_PARADO: 4 }, { DOCUMENTO_PARA_REVISAR: 1 })

	it('quantos há na aba: sem filtro, o da aba; com filtro, a soma dos tipos', () => {
		expect(quantosNaAba(c, 'todas', null)).toBe(7)
		expect(quantosNaAba(c, 'nao-lidas', ['DOCUMENTO_PARA_REVISAR', 'PROCESSO_PARADO'])).toBe(1)
		expect(quantosNaAba(c, 'todas', ['PROCESSO_PARADO'])).toBe(4)
		// a API de antes: 60 no filtro, 10 não lidas na caixa — o "Ver mais" não anda atrás de 60
		const antiga = { total: 60, naoLidas: 10, porTipo: { PROCESSO_PARADO: 60 } }
		expect(quantosNaAba(antiga, 'nao-lidas', ['PROCESSO_PARADO'])).toBe(10)
	})

	/** C-5: com filtro, as abas contam o que a lista do filtro tem (lista §2, "Contagem que não é a da lista"). */
	it('com filtro, as abas contam o filtro', () => {
		expect(contagemDasAbas(c, null)).toEqual({ total: 7, naoLidas: 1 })
		expect(contagemDasAbas(c, ['PROCESSO_PARADO'])).toEqual({ total: 4, naoLidas: 0 })
		// a API de antes não diz as não lidas por tipo: a aba "Não lidas" fica com o número de antes
		const antiga = { total: 9, naoLidas: 5, porTipo: { PROCESSO_PARADO: 4 } }
		expect(contagemDasAbas(antiga, ['PROCESSO_PARADO'])).toEqual({ total: 4, naoLidas: 5 })
	})

	it('o botão: as não lidas do filtro; `null` com a API antiga, que marcaria todas', () => {
		expect(naoLidasDoFiltro(c, ['DOCUMENTO_PARA_REVISAR', 'PROCESSO_PARADO'])).toBe(1)
		expect(naoLidasDoFiltro(c, [])).toBe(0)
		expect(naoLidasDoFiltro(contagem({ PROCESSO_PARADO: 4 }), ['PROCESSO_PARADO'])).toBeNull()
	})
})

describe('G02 · o vazio diz que foi o filtro', () => {
	it('sem filtro, nada a dizer', () => {
		expect(vazioDoFiltro('nao-lidas', SEM_FILTRO, 'GERENTE')).toBeNull()
	})

	it('assunto, tipo e quem age, em cada aba', () => {
		expect(
			vazioDoFiltro('nao-lidas', { assunto: 'documentos', tipo: null, quem: 'CORRESPONDENTE' }, 'GERENTE'),
		).toBe('Nenhuma notificação não lida em "Documentos" para o correspondente.')
		expect(
			vazioDoFiltro(
				'todas',
				{ assunto: 'documentos', tipo: 'DOCUMENTO_PARA_REVISAR', quem: null },
				'GERENTE',
			),
		).toBe('Nenhuma notificação em "Documento para revisar".')
		expect(vazioDoFiltro('todas', { assunto: null, tipo: null, quem: 'AVISO' }, 'GERENTE')).toBe(
			'Nenhuma notificação que seja só aviso.',
		)
	})
})
