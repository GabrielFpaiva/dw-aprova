import { describe, expect, it } from 'bun:test'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { QUEM_ATENDE_O_TITULAR } from '@/components/hub/gerente/rotulosDoPedido'
import { INTERVALO_DA_RELEITURA_MS, INTERVALO_DAS_LISTAS_DE_CHEGADA_MS } from './api'
import {
	ASSUNTOS_DA_CENTRAL,
	abasDaCentral,
	caminhoDaCentral,
	destinoDaNotificacao,
	intervaloDoSino,
	LIMITE_DA_CENTRAL,
	MAXIMO_DA_CENTRAL,
	marcadorDoSino,
	type NotificacaoDaCentral,
	proximoLimite,
	quemAge,
	rotuloDoTipo,
	TIPOS_DA_CENTRAL,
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
		expect(destinoDaNotificacao(item('lead', { tipo: 'LEAD_ENVIADO' }), 'CORRETOR')).toBe('/dwhub/leads')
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
