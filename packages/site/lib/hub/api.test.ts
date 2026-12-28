import { describe, expect, it } from 'bun:test'
import {
	AVISO_DA_CONTA_DESATIVADA,
	acendeABarra,
	codigoDoErro,
	comecarReleituraSozinha,
	detalhesDoErro,
	deveRelerSozinha,
	ErroDaApi,
	encerraASessao,
	esquecerReleiturasSozinhas,
	estadoDoCache,
	estaRelendoSozinha,
	INTERVALO_DA_RELEITURA_MS,
	INTERVALO_DAS_LISTAS_DE_CHEGADA_MS,
	INTERVALO_MINIMO_AO_ABRIR_MS,
	INTERVALO_MINIMO_AO_VOLTAR_MS,
	intervaloDaReleitura,
	invalidaOCache,
	leitorComVazio,
	lerCorpo,
	lerPerfilSemCache,
	PRAZO_DA_LEITURA_DO_PERFIL_MS,
	releAposEscrita,
	releSozinha,
	reviverDatas,
	saidaDaResposta,
	VALIDADE_DA_LEITURA_MS,
} from './api'

const ler = (json: string) => JSON.parse(json, reviverDatas)

describe('hub · datas que chegam da API', () => {
	it('campo terminado em Em, Desde ou Acesso vira Date', () => {
		const corpo = ler('{"criadaEm":"2026-09-21T15:00:00.000Z","ultimoAcesso":"2026-09-20T10:00:00.000Z"}')
		expect(corpo.criadaEm).toBeInstanceOf(Date)
		expect(corpo.ultimoAcesso).toBeInstanceOf(Date)
	})

	it('o `em` sozinho das linhas do tempo e da auditoria também vira Date', () => {
		const corpo = ler('{"etapas":[{"etapa":"SIMULACAO","em":"2026-08-20T12:00:00.000Z"},{"em":null}]}')
		expect(corpo.etapas[0].em).toBeInstanceOf(Date)
		expect(corpo.etapas[1].em).toBeNull()
	})

	it('texto que só parece data, em campo que não é de data, continua texto', () => {
		expect(ler('{"descricao":"2026-08-20T12:00 foi o dia"}').descricao).toBe('2026-08-20T12:00 foi o dia')
	})
})

describe('hub · código do erro que a API devolve', () => {
	/** A API responde `{ error: 'CODIGO' }` (`toHttpResponse`, em `packages/api`). */
	it('lê o código de `error`', () => {
		expect(codigoDoErro({ error: 'CLIENTE_JA_CADASTRADO' })).toBe('CLIENTE_JA_CADASTRADO')
	})

	it('corpo sem código, ou que não é objeto, dá null', () => {
		expect(codigoDoErro(null)).toBeNull()
		expect(codigoDoErro({})).toBeNull()
		expect(codigoDoErro('erro')).toBeNull()
		expect(codigoDoErro({ error: 42 })).toBeNull()
	})
})

describe('hub · o que o erro da API traz além do código', () => {
	/** A API junta ao código os `publicDetails` do erro (`toHttpResponse`): o `clienteId` do 409 da A14. */
	it('devolve os campos que não são o código', () => {
		expect(detalhesDoErro({ error: 'CLIENTE_JA_CADASTRADO', clienteId: 'c1' })).toEqual({ clienteId: 'c1' })
	})

	it('corpo só com o código, ou que não é objeto, não tem detalhe', () => {
		expect(detalhesDoErro({ error: 'CLIENTE_FORA_DA_CARTEIRA' })).toEqual({})
		expect(detalhesDoErro(null)).toEqual({})
		expect(detalhesDoErro('erro')).toEqual({})
		expect(detalhesDoErro([1, 2])).toEqual({})
	})
})

describe('hub · o estado da leitura a partir do cache', () => {
	const dados = { unidades: ['A-101'] }
	const erro = new Error('API respondeu 500')

	it('sem dado e sem erro, carregando', () => {
		expect(estadoDoCache({ data: undefined, error: undefined, isValidating: true })).toEqual({
			estado: 'carregando',
		})
		expect(estadoDoCache({ data: undefined, error: undefined, isValidating: false })).toEqual({
			estado: 'carregando',
		})
	})

	/** Voltar a uma tela já lida, ou o `recarregar` depois de uma ação: o dado fica até o novo chegar. */
	it('com dado no cache, pronta — mesmo relendo por trás', () => {
		expect(estadoDoCache({ data: dados, error: undefined, isValidating: true })).toEqual({
			estado: 'pronta',
			dados,
		})
	})

	it('erro sem dado lido, erro', () => {
		expect(estadoDoCache({ data: undefined, error: erro, isValidating: false })).toEqual({
			estado: 'erro',
			erro,
		})
	})

	/**
	 * Auditoria de 29/09: a ação deu certo, a releitura que vem depois falhou, e a tela inteira virava
	 * "Não foi possível carregar" — a pessoa achava que a ação tinha falhado e repetia.
	 */
	it('releitura que falha não troca o dado lido pelo erro', () => {
		expect(estadoDoCache({ data: dados, error: erro, isValidating: false })).toEqual({
			estado: 'pronta',
			dados,
		})
	})

	/**
	 * O layout relê o perfil depois de uma falha e espera a releitura: se o erro antigo continuasse
	 * valendo durante ela, a splash sairia antes da resposta e o `ExigePapel` mandaria para
	 * sem-permissão.
	 */
	it('erro com nova tentativa em curso volta a carregando, ou mostra o dado que havia', () => {
		expect(estadoDoCache({ data: undefined, error: erro, isValidating: true })).toEqual({
			estado: 'carregando',
		})
		expect(estadoDoCache({ data: dados, error: erro, isValidating: true })).toEqual({
			estado: 'pronta',
			dados,
		})
	})

	/** A lista que mantém o recorte anterior ao trocar de aba ou filtro (`manterAoTrocar`). */
	it('trocando de recorte, o anterior fica na tela até o novo chegar', () => {
		const anterior = { unidades: ['B-202'] }
		expect(estadoDoCache({ data: undefined, error: undefined, isValidating: true, anterior })).toEqual({
			estado: 'pronta',
			dados: anterior,
		})
		expect(estadoDoCache({ data: dados, error: undefined, isValidating: false, anterior })).toEqual({
			estado: 'pronta',
			dados,
		})
	})

	/**
	 * Review da #227: com o `keepPreviousData`, o "Ver mais" da G02 que falhava deixava os 50 de antes
	 * como se fossem os 100, sem erro e sem o botão para tentar de novo.
	 */
	it('o recorte novo que falha é erro, e não o anterior como se fosse ele', () => {
		const anterior = { unidades: ['B-202'] }
		expect(estadoDoCache({ data: undefined, error: erro, isValidating: false, anterior })).toEqual({
			estado: 'erro',
			erro,
		})
		expect(estadoDoCache({ data: undefined, error: erro, isValidating: true, anterior })).toEqual({
			estado: 'carregando',
		})
	})
})

describe('hub · o que uma chamada faz com o cache', () => {
	it('leitura não invalida nada', () => {
		expect(invalidaOCache(undefined)).toBe(false)
		expect(invalidaOCache('GET')).toBe(false)
	})

	/** Depois de uma ação que deu certo, toda tela lida pode ter mudado: relê em vez de mostrar o velho. */
	it('escrita invalida', () => {
		expect(invalidaOCache('POST')).toBe(true)
		expect(invalidaOCache('PATCH')).toBe(true)
		expect(invalidaOCache('PUT')).toBe(true)
		expect(invalidaOCache('DELETE')).toBe(true)
	})

	/**
	 * Review da #256 (Codex): o Gerente que se rebaixa sai da D03, mas a escrita relia a D03 já com o papel
	 * novo, e o 403 podia trocar a tela pelo erro enquanto a saída carregava. A escrita que pede `semReler`
	 * não relê as telas abertas; quem pediu cuida do que vem depois.
	 */
	it('a escrita que pede para não reler não invalida', () => {
		expect(invalidaOCache('PATCH', true)).toBe(false)
		expect(invalidaOCache('PATCH', false)).toBe(true)
	})

	/**
	 * Auditoria de 29/09: o perfil (`/equipe/me`) não muda com as ações do Hub, e relê-lo a cada
	 * escrita só dava chance de a falha dele desmontar a tela pelo `ExigePapel`.
	 */
	it('a escrita relê as telas, não o perfil', () => {
		expect(releAposEscrita('/hub/corretor/negociacoes/n1')).toBe(true)
		expect(releAposEscrita('/hub/admin/clientes')).toBe(true)
		expect(releAposEscrita('/equipe/me')).toBe(false)
	})
})

/**
 * Anexo B, item 15: na reunião, corretor e correspondente usam o Hub ao mesmo tempo, e a escrita só
 * invalida o cache de quem escreveu. As telas do percurso releem sozinhas; o resto não.
 */
describe('hub · o que relê sozinho', () => {
	it('as visões gerais (as filas de cada papel)', () => {
		expect(releSozinha('/hub/corretor/visao-geral')).toBe(true)
		expect(releSozinha('/hub/correspondente/visao-geral')).toBe(true)
		expect(releSozinha('/hub/gerente/visao-geral')).toBe(true)
		expect(releSozinha('/hub/dono/visao-geral')).toBe(true)
		expect(releSozinha('/hub/correspondente/triagens')).toBe(true)
	})

	/**
	 * Task 29, frente 4: o cliente manda os documentos pelo app, e o corretor confere enquanto o Gerente olha. A fila,
	 * o cartão e o bloco da ficha releem sem F5.
	 */
	it('a fila das pré-aprovações e o bloco da ficha do cliente', () => {
		expect(releSozinha('/pre-aprovacoes')).toBe(true)
		expect(releSozinha('/pre-aprovacoes/c1')).toBe(true)
		expect(releSozinha('/pre-aprovacoes/documentos/d1/conferencia')).toBe(false)
	})

	/** Task 20: o filtro vai no caminho; a visão geral filtrada continua viva. */
	it('as visões gerais com o filtro de período ou de empreendimento', () => {
		expect(releSozinha('/hub/corretor/visao-geral?dias=7')).toBe(true)
		expect(releSozinha('/hub/correspondente/visao-geral?empreendimentoId=e1')).toBe(true)
	})

	/** Task 19: o corretor devolve um documento enquanto o correspondente olha o histórico do processo. */
	it('o histórico do processo da C02, como o processo', () => {
		expect(releSozinha('/hub/correspondente/processos/p1')).toBe(true)
		expect(releSozinha('/hub/correspondente/processos/p1/historico')).toBe(true)
	})

	it('a negociação, pelo corretor e pelo Gerente', () => {
		expect(releSozinha('/hub/corretor/negociacoes/n1')).toBe(true)
		expect(releSozinha('/hub/admin/negociacoes/n1')).toBe(true)
	})

	it('o processo do correspondente', () => {
		expect(releSozinha('/hub/correspondente/processos/p1')).toBe(true)
	})

	/** Task 66: a C04 do corretor lê o processo por outra rota; o correspondente pode simular ao mesmo tempo. */
	it('a C04 do corretor', () => {
		expect(releSozinha('/hub/corretor/processos/p1/simulacao')).toBe(true)
		expect(releSozinha('/hub/corretor/processos/p1')).toBe(false)
	})

	it('as listas de trabalho, em qualquer aba', () => {
		expect(releSozinha('/hub/corretor/clientes')).toBe(true)
		expect(releSozinha('/hub/corretor/clientes?aba=FINANCIAMENTO')).toBe(true)
		expect(releSozinha('/hub/admin/clientes')).toBe(true)
		expect(releSozinha('/hub/admin/clientes?aba=EM_NEGOCIACAO')).toBe(true)
		expect(releSozinha('/hub/admin/financiamentos')).toBe(true)
		expect(releSozinha('/hub/admin/financiamentos?etapa=EM_ANALISE')).toBe(true)
		// a A02 do Gerente (task 53): o corretor registra contato e libera enquanto o Gerente olha a fila
		expect(releSozinha('/hub/gerente/leads')).toBe(true)
		expect(releSozinha('/hub/dono/leads')).toBe(true)
		expect(releSozinha('/hub/gerente/leads?estado=CONTATO_PENDENTE&busca=Ana')).toBe(true)
		// a aba Tráfego (task 130.6)
		expect(releSozinha('/hub/gerente/trafego?mes=2026-11')).toBe(true)
		// a esteira (task 130.1), com o que a URL escolheu
		expect(releSozinha('/hub/gerente/esteira')).toBe(true)
		expect(releSozinha('/hub/gerente/esteira?mes=2026-11&corretores=23')).toBe(true)
		expect(intervaloDaReleitura('/hub/gerente/esteira')).toBe(INTERVALO_DA_RELEITURA_MS)
		// a B02 (task 63): o envio do Gerente tem 5 minutos para ser aceito
		expect(releSozinha('/hub/corretor/leads')).toBe(true)
		expect(releSozinha('/hub/corretor/leads?estado=NOVO')).toBe(true)
		// a fila do financeiro (task 69): o Gerente e o financeiro registram as mesmas vendas
		expect(releSozinha('/financeiros')).toBe(true)
		expect(releSozinha('/financeiros?etapa=NOTA_EMITIDA')).toBe(true)
		expect(releSozinha('/negociacoes/n1/financeiro')).toBe(false)
	})

	/** A tela do cliente do corretor lê o detalhe do cliente: a etapa muda com a ação do correspondente. */
	it('o detalhe do cliente', () => {
		expect(releSozinha('/hub/admin/clientes/c1')).toBe(true)
	})

	it('os documentos, dos dois lados', () => {
		expect(releSozinha('/clientes/c1/documentos')).toBe(true)
		expect(releSozinha('/hub/correspondente/documentos/d1')).toBe(true)
	})

	/** O perfil não muda com ação de ninguém, e a falha dele desmonta a tela pelo `ExigePapel` (#126). */
	it('o perfil não', () => {
		expect(releSozinha('/equipe/me')).toBe(false)
	})

	it('as leituras que só mudam por quem está na tela não', () => {
		for (const chave of [
			'/notificacoes/preferencias',
			'/regras-operacionais',
			'/hub/admin/imoveis',
			'/hub/admin/imoveis/e1?estado=DISPONIVEL',
			'/empreendimentos-admin/e1',
			'/empreendimentos-admin/e1/unidades',
			'/hub/admin/equipe',
			'/hub/admin/auditoria',
			'/hub/correspondente/disponibilidade',
			'/hub/corretor/interesses',
			'/hub/corretor/negociacao/nova?clienteId=c1',
			'/hub/admin/pedidos-do-titular/titulares?busca=ana',
		]) {
			expect({ chave, releSozinha: releSozinha(chave) }).toEqual({ chave, releSozinha: false })
		}
	})

	/** Um pedaço de outra leitura não herda a política dela. */
	it('só o caminho inteiro conta', () => {
		expect(releSozinha('/hub/admin/clientes/c1/interesses')).toBe(false)
		expect(releSozinha('/hub/admin/negociacoes/n1/historico')).toBe(false)
		expect(releSozinha('/hub/admin/clientes/c1/visitas')).toBe(false)
	})

	it('sem caminho, nada', () => {
		expect(releSozinha(null)).toBe(false)
	})
})

describe('hub · quando a leitura viva relê', () => {
	/** Uma tela aberta há uma volta inteira, desde a última releitura sozinha do caminho. */
	const aberta = { visivel: true, temDado: true, relendo: false, msDesdeAUltima: INTERVALO_DA_RELEITURA_MS }

	it('o intervalo é de uns 30 s, menor que a validade do cache', () => {
		expect(INTERVALO_DA_RELEITURA_MS).toBe(30_000)
		expect(INTERVALO_DA_RELEITURA_MS).toBeLessThan(VALIDADE_DA_LEITURA_MS)
	})

	it('no intervalo, com a aba à vista e o dado na tela', () => {
		expect(deveRelerSozinha('intervalo', aberta)).toBe(true)
	})

	/** Aba oculta não gasta a API; ao voltar, o foco relê. */
	it('com a aba oculta, não', () => {
		expect(deveRelerSozinha('intervalo', { ...aberta, visivel: false })).toBe(false)
		expect(deveRelerSozinha('foco', { ...aberta, visivel: false, msDesdeAUltima: 60_000 })).toBe(false)
	})

	/**
	 * Sem dado, a tela está no esqueleto ou no erro com "Tentar de novo": uma releitura sozinha
	 * trocaria o erro pelo esqueleto a cada 30 s.
	 */
	it('sem dado na tela, não', () => {
		expect(deveRelerSozinha('intervalo', { ...aberta, temDado: false })).toBe(false)
		expect(deveRelerSozinha('foco', { ...aberta, temDado: false, msDesdeAUltima: 60_000 })).toBe(false)
	})

	/**
	 * Review da #227: o sino não tem "Tentar de novo". Se a primeira leitura falhava, ele ficava apagado
	 * até um F5, e o lead de 5 minutos passava sem aviso.
	 */
	it('sem dado, sim, na leitura sem tela de erro (o sino)', () => {
		const semDado = { ...aberta, temDado: false, releSemDado: true }
		expect(deveRelerSozinha('intervalo', semDado)).toBe(true)
		expect(deveRelerSozinha('foco', { ...semDado, msDesdeAUltima: 60_000 })).toBe(true)
		expect(deveRelerSozinha('intervalo', { ...semDado, visivel: false })).toBe(false)
	})

	/** Uma releitura já em curso (a da escrita, a da aba) já traz o dado novo. */
	it('com outra releitura em curso, não', () => {
		expect(deveRelerSozinha('intervalo', { ...aberta, relendo: true })).toBe(false)
		expect(deveRelerSozinha('foco', { ...aberta, relendo: true, msDesdeAUltima: 60_000 })).toBe(false)
	})

	/**
	 * A mesma leitura montada em duas telas (o próximo passo e o painel da negociação, na B16) tem dois
	 * intervalos defasados: o segundo não relê o que o primeiro acabou de reler (releitura entre usuários).
	 */
	it('no intervalo, não se o caminho releu sozinho há menos de uma volta', () => {
		expect(deveRelerSozinha('intervalo', { ...aberta, msDesdeAUltima: 10_000 })).toBe(false)
		expect(deveRelerSozinha('foco', { ...aberta, msDesdeAUltima: 0 })).toBe(false)
	})

	/** O `setInterval` não bate no milissegundo: a tela sozinha não pula uma volta por atraso. */
	it('no intervalo, com a volta quase inteira', () => {
		expect(deveRelerSozinha('intervalo', { ...aberta, msDesdeAUltima: INTERVALO_DA_RELEITURA_MS - 20 })).toBe(
			true,
		)
	})

	/** Trocar de janela e voltar logo não relê de novo: foco e desfoco vêm aos pares. */
	it('ao voltar o foco, se a última foi há mais que o mínimo', () => {
		expect(deveRelerSozinha('foco', { ...aberta, msDesdeAUltima: INTERVALO_MINIMO_AO_VOLTAR_MS })).toBe(true)
		expect(deveRelerSozinha('foco', { ...aberta, msDesdeAUltima: INTERVALO_MINIMO_AO_VOLTAR_MS - 1 })).toBe(
			false,
		)
	})

	/**
	 * Voltar a uma tela lida há menos de `VALIDADE_DA_LEITURA_MS` mostrava o cache sem ir à API, e o
	 * intervalo recomeçava a cada montagem: quem ia e voltava da lista não via o lead novo sem F5.
	 */
	it('ao abrir a tela com o dado do cache, relê', () => {
		expect(deveRelerSozinha('abrir', { ...aberta, msDesdeAUltima: Number.POSITIVE_INFINITY })).toBe(true)
		expect(deveRelerSozinha('abrir', { ...aberta, msDesdeAUltima: INTERVALO_MINIMO_AO_ABRIR_MS })).toBe(true)
	})

	/** A primeira leitura (sem dado) ou a revalidação do SWR em curso já trazem o dado novo. */
	it('ao abrir sem dado ou já relendo, não', () => {
		expect(deveRelerSozinha('abrir', { ...aberta, temDado: false })).toBe(false)
		expect(deveRelerSozinha('abrir', { ...aberta, relendo: true })).toBe(false)
	})

	/** A mesma leitura montada por duas telas no mesmo render relê uma vez só. */
	it('ao abrir, não se outra tela acabou de reler o caminho', () => {
		expect(deveRelerSozinha('abrir', { ...aberta, msDesdeAUltima: 0 })).toBe(false)
	})

	it('no intervalo de uma lista de chegada, uma volta dela basta', () => {
		const volta = INTERVALO_DAS_LISTAS_DE_CHEGADA_MS
		expect(deveRelerSozinha('intervalo', { ...aberta, msDesdeAUltima: volta }, volta)).toBe(true)
		expect(deveRelerSozinha('intervalo', { ...aberta, msDesdeAUltima: volta - 20 }, volta)).toBe(true)
		expect(deveRelerSozinha('intervalo', { ...aberta, msDesdeAUltima: volta / 2 }, volta)).toBe(false)
	})
})

/**
 * Leads e clientes novos chegam pela ação de outra pessoa (o corretor que cadastra, o envio do
 * Gerente, o cliente que se cadastra pelo site): 30 s pareciam tela parada, e todo mundo dava F5.
 */
describe('hub · o intervalo de cada leitura viva', () => {
	it('as listas de leads e clientes releem entre 5 e 10 s', () => {
		expect(INTERVALO_DAS_LISTAS_DE_CHEGADA_MS).toBeGreaterThanOrEqual(5_000)
		expect(INTERVALO_DAS_LISTAS_DE_CHEGADA_MS).toBeLessThanOrEqual(10_000)
		for (const chave of [
			'/hub/corretor/leads',
			'/hub/corretor/leads?estado=NOVO',
			'/hub/dono/leads',
			'/hub/gerente/leads?estado=CONTATO_PENDENTE&busca=Ana',
			'/hub/corretor/clientes',
			'/hub/corretor/clientes?aba=FINANCIAMENTO',
			'/hub/admin/clientes',
			'/hub/admin/clientes?aba=EM_NEGOCIACAO&busca=Ana',
		])
			expect({ chave, ms: intervaloDaReleitura(chave) }).toEqual({
				chave,
				ms: INTERVALO_DAS_LISTAS_DE_CHEGADA_MS,
			})
	})

	/** O detalhe do cliente e as outras filas seguem na volta de 30 s. */
	it('as demais seguem em 30 s', () => {
		for (const chave of [
			'/hub/admin/clientes/c1',
			'/hub/admin/financiamentos',
			'/hub/dono/visao-geral',
			'/hub/corretor/negociacoes/n1',
			'/financeiros',
		])
			expect({ chave, ms: intervaloDaReleitura(chave) }).toEqual({ chave, ms: INTERVALO_DA_RELEITURA_MS })
	})

	/** O sino do corretor (task 23) relê na volta da B02: o lead enviado tem 5 minutos para o aceite. */
	it('a leitura que pede o próprio intervalo fica com ele', () => {
		expect(
			intervaloDaReleitura('/notificacoes?naoLidas=true&limite=1', INTERVALO_DAS_LISTAS_DE_CHEGADA_MS),
		).toBe(INTERVALO_DAS_LISTAS_DE_CHEGADA_MS)
		expect(intervaloDaReleitura('/notificacoes?naoLidas=true&limite=1')).toBe(INTERVALO_DA_RELEITURA_MS)
	})
})

describe('hub · a central de notificações relê sozinha (task 23)', () => {
	it('o sino e a lista da G02, em qualquer aba', () => {
		expect(releSozinha('/notificacoes?naoLidas=true&limite=1')).toBe(true)
		expect(releSozinha('/notificacoes?limite=50')).toBe(true)
		expect(releSozinha('/notificacoes')).toBe(true)
	})

	it('as preferências da G04 não: só mudam por quem está nela', () => {
		expect(releSozinha('/notificacoes/preferencias')).toBe(false)
	})
})

describe('hub · a resposta que encerra a sessão', () => {
	/** A API só responde 401 com `NAO_AUTENTICADO`: o token não vale mais (anexo B, item 44). */
	it('401 encerra: a pessoa vai ao login, em vez de ficar no "tente de novo"', () => {
		expect(encerraASessao(401)).toBe(true)
	})

	it('403, 404 e 5xx não: a sessão continua valendo', () => {
		for (const status of [200, 400, 403, 404, 409, 500, 502]) expect(encerraASessao(status)).toBe(false)
	})
})

/**
 * Task 106.9: a conta desativada recebe 403 `CONTA_DESATIVADA` de toda rota do Hub. Antes era o mesmo 401
 * da sessão vencida, e a pessoa voltava ao login sem saber por quê.
 */
describe('hub · para onde a resposta leva quem está no Hub', () => {
	const noHub = { saindo: null, pagina: '/dwhub/clientes' } as const

	it('401 leva ao login', () => {
		expect(saidaDaResposta(401, 'NAO_AUTENTICADO', noHub)).toBe('login')
	})

	it('403 CONTA_DESATIVADA leva ao aviso da conta desativada', () => {
		expect(saidaDaResposta(403, 'CONTA_DESATIVADA', noHub)).toBe('aviso')
		expect(AVISO_DA_CONTA_DESATIVADA).toBe('/dwhub/conta-desativada')
	})

	it('o 403 de papel e os outros erros não tiram a pessoa da tela', () => {
		expect(saidaDaResposta(403, 'NAO_AUTORIZADO', noHub)).toBeNull()
		expect(saidaDaResposta(403, null, noHub)).toBeNull()
		expect(saidaDaResposta(404, 'CONTA_DESATIVADA', noHub)).toBeNull()
		for (const status of [200, 400, 404, 409, 500, 502])
			expect(saidaDaResposta(status, null, noHub)).toBeNull()
	})

	/** Senão a tela do aviso, que lê `/equipe/me`, recarregaria sem fim e gravaria um `acesso_negado` por volta. */
	it('na própria tela do aviso, o 403 não redireciona de novo', () => {
		for (const pagina of ['/dwhub/conta-desativada', '/dwhub/conta-desativada/'])
			expect(saidaDaResposta(403, 'CONTA_DESATIVADA', { saindo: null, pagina })).toBeNull()
	})

	it('a mesma trava do 401: o primeiro que chega decide, e o outro não redireciona por cima', () => {
		expect(saidaDaResposta(403, 'CONTA_DESATIVADA', { ...noHub, saindo: 'login' })).toBeNull()
		expect(saidaDaResposta(401, 'NAO_AUTENTICADO', { ...noHub, saindo: 'aviso' })).toBeNull()
		expect(saidaDaResposta(403, 'CONTA_DESATIVADA', { ...noHub, saindo: 'aviso' })).toBeNull()
	})
})

/**
 * A leitura do perfil fora do `chamarApi` (task 106.9): a tela do aviso, a 05 e a porta provisória. A do
 * aviso não pode passar pelo redirecionamento do `chamarApi`, e as outras duas precisam ver o código.
 */
describe('hub · o perfil lido sem o cliente do Hub', () => {
	const sessao = async () => ({ token: 'tk', email: 'marina@dw.test' })
	const resposta = (status: number, corpo: unknown) => async () =>
		new Response(typeof corpo === 'string' ? corpo : JSON.stringify(corpo), { status })
	const ler = (buscar: () => Promise<Response>, outra = {}) =>
		lerPerfilSemCache({ base: 'https://api.test', sessao, buscar, ...outra })

	it('200 traz o perfil', async () => {
		expect(await ler(resposta(200, { nome: 'Marina', papel: 'CORRETOR' }))).toEqual({
			tipo: 'perfil',
			perfil: { nome: 'Marina', papel: 'CORRETOR' },
		})
	})

	it('manda o token da sessão para /equipe/me', async () => {
		const pedidos: [string, RequestInit][] = []
		await lerPerfilSemCache({
			base: 'https://api.test',
			sessao,
			buscar: async (url, init) => {
				pedidos.push([url, init])
				return new Response('{}', { status: 200 })
			},
		})
		expect(pedidos).toEqual([
			[
				'https://api.test/equipe/me',
				{ headers: { Authorization: 'Bearer tk' }, signal: expect.any(AbortSignal) },
			],
		])
	})

	/**
	 * §3: a leitura que não volta não prende o aviso no "Carregando…" para sempre. Estourado o prazo
	 * (15 s fora do teste), é falha, com "Tentar de novo" e "Sair".
	 */
	it('a leitura que não responde no prazo é falha', async () => {
		const parada = (_url: string, init: RequestInit) =>
			new Promise<Response>((_resolver, rejeitar) => {
				init.signal?.addEventListener('abort', () => rejeitar(init.signal?.reason))
			})
		expect(
			await lerPerfilSemCache({ base: 'https://api.test', sessao, buscar: parada, prazoMs: 20 }),
		).toEqual({
			tipo: 'falha',
			email: 'marina@dw.test',
		})
	})

	it('o prazo padrão é de 15 s', () => {
		expect(PRAZO_DA_LEITURA_DO_PERFIL_MS).toBe(15_000)
	})

	it('403 CONTA_DESATIVADA é a conta desativada, com o e-mail da sessão', async () => {
		expect(await ler(resposta(403, { error: 'CONTA_DESATIVADA' }))).toEqual({
			tipo: 'conta-desativada',
			email: 'marina@dw.test',
		})
	})

	it('sem sessão, ou com 401, é sem sessão', async () => {
		expect(await ler(resposta(200, {}), { sessao: async () => null })).toEqual({ tipo: 'sem-sessao' })
		expect(await ler(resposta(401, { error: 'NAO_AUTENTICADO' }))).toEqual({ tipo: 'sem-sessao' })
	})

	it('o 403 de papel, o 5xx, a página do 502, a rede e a URL faltando são falha', async () => {
		const falha = { tipo: 'falha', email: 'marina@dw.test' } as const
		expect(await ler(resposta(403, { error: 'NAO_AUTORIZADO' }))).toEqual(falha)
		expect(await ler(resposta(500, { error: 'ERRO_INESPERADO' }))).toEqual(falha)
		expect(await ler(resposta(502, '<html>Bad Gateway</html>'))).toEqual(falha)
		expect(await ler(resposta(200, '<html></html>'))).toEqual(falha)
		expect(
			await ler(async () => {
				throw new TypeError('Failed to fetch')
			}),
		).toEqual(falha)
		expect(await ler(resposta(200, {}), { base: undefined })).toEqual(falha)
	})
})

describe('hub · o corpo da resposta', () => {
	it('JSON vira objeto, com as datas revividas', () => {
		expect(lerCorpo('{"criadaEm":"2026-09-21T15:00:00.000Z"}', true)).toEqual({
			criadaEm: new Date('2026-09-21T15:00:00.000Z'),
		})
	})

	it('corpo vazio é null', () => {
		expect(lerCorpo('', true)).toBeNull()
		expect(lerCorpo('', false)).toBeNull()
	})

	/** O 502 do Render quando a API está subindo vem em HTML: o erro tem que continuar sendo da API. */
	it('erro que não é JSON (a página HTML de um 502) vira corpo nulo, não SyntaxError', () => {
		expect(lerCorpo('<!DOCTYPE html><html><body>Bad Gateway</body></html>', false)).toBeNull()
	})

	it('sucesso que não é JSON continua sendo erro', () => {
		expect(() => lerCorpo('<html></html>', true)).toThrow(SyntaxError)
	})
})

/**
 * A marca de "relendo sozinha" é do caminho, não da tela: a negociação da B16 é lida pelo próximo
 * passo e pelo painel, e a tela que não disparou a releitura via o `isValidating` do SWR, acendia a
 * barra do topo e ela piscava a cada 30 s e a cada foco (#127).
 */
describe('hub · a releitura sozinha e a barra do topo', () => {
	const NEGOCIACAO = '/hub/corretor/negociacoes/n1'

	it('toda tela que lê o caminho vê a releitura sozinha, e nenhuma acende a barra', () => {
		const terminar = comecarReleituraSozinha(NEGOCIACAO)
		// as duas montagens da B16 perguntam pelo caminho, não por uma marca própria
		for (const _tela of ['proximo passo', 'painel da negociacao']) {
			const sozinha = estaRelendoSozinha(NEGOCIACAO)
			expect(acendeABarra({ relendo: true, temDado: true, sozinha })).toBe(false)
		}
		terminar()
	})

	it('o fim da releitura (sucesso ou erro) desmarca o caminho', () => {
		const terminar = comecarReleituraSozinha(NEGOCIACAO)
		terminar()
		expect(estaRelendoSozinha(NEGOCIACAO)).toBe(false)
		expect(acendeABarra({ relendo: true, temDado: true, sozinha: estaRelendoSozinha(NEGOCIACAO) })).toBe(true)
	})

	it('a marca de um caminho não vale para outro (a troca de aba relê outra chave)', () => {
		const terminar = comecarReleituraSozinha('/hub/corretor/clientes')
		expect(estaRelendoSozinha('/hub/corretor/clientes?aba=FINANCIAMENTO')).toBe(false)
		expect(estaRelendoSozinha(null)).toBe(false)
		terminar()
	})

	/** A escrita relê tudo por causa de um clique: a barra acende mesmo com a releitura sozinha em curso. */
	it('uma escrita esquece a releitura sozinha em curso', () => {
		const terminar = comecarReleituraSozinha(NEGOCIACAO)
		esquecerReleiturasSozinhas()
		expect(estaRelendoSozinha(NEGOCIACAO)).toBe(false)
		terminar()
	})

	it('o fim de uma releitura não apaga a marca da seguinte', () => {
		const terminarPrimeira = comecarReleituraSozinha(NEGOCIACAO)
		esquecerReleiturasSozinhas()
		const terminarSegunda = comecarReleituraSozinha(NEGOCIACAO)
		terminarPrimeira()
		expect(estaRelendoSozinha(NEGOCIACAO)).toBe(true)
		terminarSegunda()
		expect(estaRelendoSozinha(NEGOCIACAO)).toBe(false)
	})

	it('sem dado na tela, ou sem releitura, a barra não acende', () => {
		expect(acendeABarra({ relendo: true, temDado: false, sozinha: false })).toBe(false)
		expect(acendeABarra({ relendo: false, temDado: true, sozinha: false })).toBe(false)
	})
})

/**
 * A leitura à parte que só acrescenta um painel (as triagens da C01, review da #187): a falha vira o
 * vazio, e não erro. Com erro e sem dado a leitura viva não relê sozinha (e o SWR não tenta de novo),
 * então o 404 da API de antes do deploy deixava o painel sumido até o F5, mesmo com a API nova no ar.
 */
describe('hub · leitura que vira vazio na falha', () => {
	it('a falha vira o vazio, e a releitura sozinha segue valendo', async () => {
		const ler = leitorComVazio({ leads: [] }, async () => {
			throw new ErroDaApi(404, null)
		})
		const lido = await ler('/hub/correspondente/triagens')
		expect(lido).toEqual({ leads: [] })
		const aberta = { visivel: true, relendo: false, msDesdeAUltima: INTERVALO_DA_RELEITURA_MS }
		expect(deveRelerSozinha('intervalo', { ...aberta, temDado: lido !== undefined })).toBe(true)
	})

	it('um 5xx com o painel já na tela não o apaga: o erro sobe e o SWR mantém o dado (review da #187)', async () => {
		const ler = leitorComVazio({ leads: [] }, async () => {
			throw new ErroDaApi(503, null)
		})
		await expect(ler('/hub/correspondente/triagens')).rejects.toBeInstanceOf(ErroDaApi)
	})

	it('a rede fora vira o vazio, como o 404 da API de antes', async () => {
		const ler = leitorComVazio({ leads: [] }, async () => {
			throw new TypeError('Failed to fetch')
		})
		expect(await ler('/x')).toEqual({ leads: [] })
	})

	it('o sucesso passa como veio', async () => {
		const ler = leitorComVazio<{ leads: string[] }>({ leads: [] }, async () => ({ leads: ['a'] }))
		expect(await ler('/x')).toEqual({ leads: ['a'] })
	})
})
