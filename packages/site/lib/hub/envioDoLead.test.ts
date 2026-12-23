import { describe, expect, it } from 'bun:test'
import { ErroDaApi } from './api'
import {
	agoraPeloServidor,
	avisoDaDistribuicao,
	avisoDoEnvio,
	avisoDoEnvioASi,
	avisoDoLote,
	avisoDosEnviosParaVoce,
	corretoresDoEnvio,
	corretoresQueCasam,
	type EnvioNaLinha,
	enviadosNoPrazo,
	envioComLinhaAtual,
	envioComLinhaVelha,
	linhaDoEnvioAberto,
	mensagemDaResposta,
	mensagemDoEnvio,
	notaDoEnvio,
	podeEnviarAgora,
	prazoRestante,
	respostaEncerraOEnvio,
	rotuloDoEnvio,
	seloDoEnvio,
	semResultadoDaBusca,
	situacaoNaTela,
	subtituloDoLote,
	temParaQuemEnviar,
	textoDoEnvio,
} from './envioDoLead'

const AGORA = new Date('2026-09-30T17:00:00.000Z') // 14:00 em Fortaleza
const depois = (ms: number) => new Date(AGORA.getTime() + ms)
const erro = (codigo: string) => new ErroDaApi(409, codigo)

describe('hub · envio do lead ao corretor (task 63)', () => {
	describe('A02: a situação do envio', () => {
		const aguardando = { situacao: 'AGUARDANDO' as const, corretor: 'Rafael Lima', expiraEm: depois(60_000) }

		it('aguardando mostra o corretor e até que horas; o prazo que passou na tela vira expirado', () => {
			expect(textoDoEnvio(aguardando, AGORA)).toBe('Aguardando Rafael Lima · até 14:01')
			expect(situacaoNaTela(aguardando, depois(59_999))).toBe('AGUARDANDO')
			expect(situacaoNaTela(aguardando, depois(60_000))).toBe('EXPIRADO')
			expect(textoDoEnvio(aguardando, depois(60_000))).toBe('Rafael Lima não respondeu a tempo')
		})

		/** Task 76: o envio vivo vira selo, com o tempo que falta; o respondido segue como texto. */
		it('o envio vivo é um selo de aviso com quem espera e o que falta do prazo', () => {
			expect(seloDoEnvio(aguardando, AGORA)).toEqual({
				rotulo: 'Aguardando Rafael Lima',
				apoio: 'Não alterar notificação • 1 min',
				tom: 'warn',
			})
			const curto = { ...aguardando, expiraEm: depois(35_000) }
			expect(seloDoEnvio(curto, AGORA)?.apoio).toBe('Não alterar notificação • 35 s')
			const longo = { ...aguardando, expiraEm: depois(4 * 60_000 + 10_000) }
			expect(seloDoEnvio(longo, AGORA)?.apoio).toBe('Não alterar notificação • 5 min')
		})

		it('o envio da distribuição automática diz com quem está, quanto falta e a tentativa (21/12)', () => {
			const daDistribuicao = { ...aguardando, distribuicao: { tentativa: 2, de: 3 } }
			const selo = seloDoEnvio(daDistribuicao, AGORA)
			expect(selo).toEqual({
				rotulo: 'Com Rafael Lima',
				apoio: 'Não alterar notificação • 1 min · 2 de 3',
				tom: 'warn',
			})
			// a linha da A02 junta o rótulo e o que vem depois do ponto: "Com Rafael Lima · 1 min · 2 de 3"
			expect(selo?.apoio.split(' • ').at(-1)).toBe('1 min · 2 de 3')
			expect(seloDoEnvio({ ...aguardando, distribuicao: null }, AGORA)?.rotulo).toBe('Aguardando Rafael Lima')
		})

		it('sem selo quando o prazo passou na tela, no recusado, no expirado e sem envio', () => {
			expect(seloDoEnvio(aguardando, depois(60_000))).toBeNull()
			expect(seloDoEnvio({ ...aguardando, situacao: 'RECUSADO' }, AGORA)).toBeNull()
			expect(seloDoEnvio({ ...aguardando, situacao: 'EXPIRADO' }, AGORA)).toBeNull()
			expect(seloDoEnvio(null, AGORA)).toBeNull()
		})

		it('recusado diz quem recusou; sem envio, nada', () => {
			expect(textoDoEnvio({ ...aguardando, situacao: 'RECUSADO' }, AGORA)).toBe('Rafael Lima recusou')
			expect(textoDoEnvio(null, AGORA)).toBeNull()
			expect(situacaoNaTela(null, AGORA)).toBeNull()
		})

		it('o expiraEm como texto (o JSON da API) vale o mesmo que Date', () => {
			expect(situacaoNaTela({ ...aguardando, expiraEm: depois(1).toISOString() }, AGORA)).toBe('AGUARDANDO')
		})

		it('pode enviar sem envio aguardando, ou quando o prazo passou na tela', () => {
			expect(podeEnviarAgora({ podeEnviar: true, envio: null }, AGORA)).toBe(true)
			expect(podeEnviarAgora({ podeEnviar: false, envio: aguardando }, AGORA)).toBe(false)
			expect(podeEnviarAgora({ podeEnviar: false, envio: aguardando }, depois(60_000))).toBe(true)
		})

		it('o lead com o corretor da distribuição avisa que enviar tira o lead dele (review da #439)', () => {
			const daDistribuicao = { ...aguardando, distribuicao: { tentativa: 2, de: 3 } }
			expect(avisoDaDistribuicao(daDistribuicao, AGORA)).toBe(
				`Este lead está com ${aguardando.corretor} pela distribuição automática. Enviar agora tira o lead dele e encerra a distribuição deste lead.`,
			)
			expect(avisoDaDistribuicao(aguardando, AGORA)).toBeNull()
			expect(avisoDaDistribuicao({ ...daDistribuicao, distribuicao: null }, AGORA)).toBeNull()
			expect(avisoDaDistribuicao(daDistribuicao, depois(60_000))).toBeNull()
			expect(avisoDaDistribuicao(null, AGORA)).toBeNull()
		})

		it('o rótulo é "Enviar" sem responsável e "Redistribuir" com', () => {
			expect(rotuloDoEnvio(null)).toBe('Enviar ao corretor')
			expect(rotuloDoEnvio('c1')).toBe('Redistribuir')
		})
	})

	describe('a busca do corretor', () => {
		const equipe = [
			{ id: 'a', nome: 'Rafael Lima', email: 'rafael@dw.com.br' },
			{ id: 'b', nome: 'Márcia Souza', email: 'marcia.souza@dw.com.br' },
			{ id: 'c', nome: 'Júlio César', email: 'julio@dw.com.br', creci: 'CRECI-PB 12345' },
		]

		it('sem texto, todos menos o responsável', () => {
			expect(corretoresQueCasam(equipe, '  ', 'a').map(c => c.id)).toEqual(['b', 'c'])
			expect(corretoresQueCasam(equipe, '').map(c => c.id)).toEqual(['a', 'b', 'c'])
		})

		it('pelo nome sem acento e sem caixa, pelo e-mail e pelo CRECI quando vier (task 64)', () => {
			expect(corretoresQueCasam(equipe, 'marcia').map(c => c.id)).toEqual(['b'])
			expect(corretoresQueCasam(equipe, 'JÚLIO').map(c => c.id)).toEqual(['c'])
			expect(corretoresQueCasam(equipe, 'rafael@').map(c => c.id)).toEqual(['a'])
			expect(corretoresQueCasam(equipe, '12345').map(c => c.id)).toEqual(['c'])
			expect(corretoresQueCasam(equipe, 'ninguém')).toEqual([])
		})
	})

	describe('as recusas do envio', () => {
		it('a linha velha relê e fecha: outro envio, fora da fila, lead que sumiu', () => {
			for (const codigo of ['ENVIO_EM_ANDAMENTO', 'LEAD_FORA_DA_FILA', 'LEAD_NAO_ENCONTRADO'])
				expect(envioComLinhaVelha(erro(codigo))).toBe(true)
			/**
			 * Segundo review da #192: o responsável que mudou com o diálogo aberto. Escolher outro corretor não
			 * resolve — o título e o subtítulo mentem —, e o novo responsável dava `JA_E_O_RESPONSAVEL` com o
			 * diálogo aberto e contradito. Os dois fecham e relêem.
			 */
			for (const codigo of ['RESPONSAVEL_MUDOU', 'JA_E_O_RESPONSAVEL'])
				expect(envioComLinhaVelha(erro(codigo))).toBe(true)
			expect(envioComLinhaVelha(erro('CORRETOR_INVALIDO'))).toBe(false)
			expect(envioComLinhaVelha(new Error('rede'))).toBe(false)
		})

		it('cada código tem o seu texto, e o desconhecido cai no genérico', () => {
			expect(mensagemDoEnvio(erro('ENVIO_EM_ANDAMENTO'))).toBe(
				'Este lead já foi enviado a um corretor, que ainda tem tempo para aceitar.',
			)
			expect(mensagemDoEnvio(erro('JA_E_O_RESPONSAVEL'))).toBe('Este corretor já é o responsável pelo lead.')
			expect(mensagemDoEnvio(erro('RESPONSAVEL_MUDOU'))).toBe(
				'Este lead mudou de corretor enquanto o diálogo estava aberto.',
			)
			expect(mensagemDoEnvio(erro('CORRETOR_INVALIDO'))).toBe(
				'Este corretor não está mais ativo. Escolha outro.',
			)
			expect(mensagemDoEnvio(erro('OUTRA_COISA'))).toBe(
				'Não foi possível enviar o lead agora. Tente de novo.',
			)
		})

		it('o aviso de sucesso diz o prazo', () => {
			expect(avisoDoEnvio('Rafael Lima')).toBe('Lead enviado a Rafael Lima. Ele tem 5 minutos para aceitar.')
		})
	})

	/** Task 118: a gerente se escolhe, e o lead é dela na hora, sem os 5 minutos. */
	describe('o envio da gerente a si mesma (task 118)', () => {
		const equipe = [
			{ id: 'a', nome: 'Rafael Lima', email: 'rafael@dw.com.br' },
			{ id: 'b', nome: 'Márcia Souza', email: 'marcia@dw.com.br' },
		]
		const voce = { id: 'g', nome: 'Gabriela Pires', email: 'gabriela@dw.com.br' }

		it('"Você (Nome)" é a primeira opção; sem `voce`, a lista é a de antes', () => {
			const opcoes = corretoresDoEnvio(equipe, voce, '', null)
			expect(opcoes.map(c => [c.id, c.nome, c.voce])).toEqual([
				['g', 'Você (Gabriela Pires)', true],
				['a', 'Rafael Lima', undefined],
				['b', 'Márcia Souza', undefined],
			])
			expect(corretoresDoEnvio(equipe, null, '', null)).toEqual(equipe)
			expect(corretoresDoEnvio(equipe, undefined, '', 'a').map(c => c.id)).toEqual(['b'])
		})

		it('a busca acha a própria pelo nome e pelo e-mail, sem acento e sem caixa', () => {
			expect(corretoresDoEnvio(equipe, voce, 'gabriela', null).map(c => c.id)).toEqual(['g'])
			expect(corretoresDoEnvio(equipe, voce, 'PIRES', null).map(c => c.id)).toEqual(['g'])
			expect(corretoresDoEnvio(equipe, voce, 'gabriela@', null).map(c => c.id)).toEqual(['g'])
			expect(corretoresDoEnvio(equipe, voce, 'ninguém', null)).toEqual([])
		})

		it('o lead que já é dela não a oferece (JA_E_O_RESPONSAVEL); a que já está na lista não repete', () => {
			expect(corretoresDoEnvio(equipe, voce, '', 'g').map(c => c.id)).toEqual(['a', 'b'])
			expect(corretoresDoEnvio([...equipe, voce], voce, '', null).map(c => c.id)).toEqual(['g', 'a', 'b'])
		})

		it('o "Enviar" existe com a própria gerente mesmo sem corretor ativo; sem ninguém, não', () => {
			expect(temParaQuemEnviar([], voce)).toBe(true)
			expect(temParaQuemEnviar(equipe, null)).toBe(true)
			expect(temParaQuemEnviar([], null)).toBe(false)
			expect(temParaQuemEnviar([], undefined)).toBe(false)
		})

		it('a recusa JA_E_O_RESPONSAVEL da própria diz "Este lead já é seu."; as outras e os outros corretores, como antes', () => {
			expect(mensagemDoEnvio(erro('JA_E_O_RESPONSAVEL'), true)).toBe('Este lead já é seu.')
			expect(mensagemDoEnvio(erro('JA_E_O_RESPONSAVEL'), false)).toBe(
				'Este corretor já é o responsável pelo lead.',
			)
			expect(mensagemDoEnvio(erro('JA_E_O_RESPONSAVEL'))).toBe('Este corretor já é o responsável pelo lead.')
			expect(mensagemDoEnvio(erro('CORRETOR_INVALIDO'), true)).toBe(
				'Este corretor não está mais ativo. Escolha outro.',
			)
		})

		it('os textos do diálogo sem "corretor" só quando a gerente é opção', () => {
			expect(semResultadoDaBusca(true)).toBe('Ninguém com esse nome ou e-mail.')
			expect(semResultadoDaBusca(false)).toBe('Nenhum corretor ativo com esse nome ou e-mail.')
			expect(subtituloDoLote(2, true)).toBe('2 leads marcados · cada um vai a quem você escolher')
			expect(subtituloDoLote(1, true)).toBe('1 lead marcado · cada um vai a quem você escolher')
			expect(subtituloDoLote(2, false)).toBe('2 leads marcados · cada um vai ao corretor escolhido')
		})

		it('a nota do diálogo e o aviso de sucesso dizem que o lead é dela, sem o prazo', () => {
			expect(notaDoEnvio(false, false)).toBe(
				'O corretor recebe um aviso e tem 5 minutos para aceitar. Sem resposta, o lead volta para a sua fila.',
			)
			expect(notaDoEnvio(true, false)).toBe('O lead passa a ser seu na hora.')
			expect(notaDoEnvio(true, true)).toBe('Os leads passam a ser seus na hora.')
			expect(avisoDoEnvioASi(1)).toBe('O lead agora é seu.')
			expect(avisoDoEnvioASi(3)).toBe('Os 3 leads agora são seus.')
		})

		it('o aviso do lote: os enviados e os que já eram do corretor, a si mesma ou a outro', () => {
			expect(avisoDoLote(1, 0, 'Rafael Lima', false)).toBe(avisoDoEnvio('Rafael Lima'))
			expect(avisoDoLote(2, 1, 'Rafael Lima', false)).toBe(
				'2 leads enviados a Rafael Lima. 1 já era de Rafael Lima.',
			)
			expect(avisoDoLote(0, 2, 'Rafael Lima', false)).toBe('2 já eram de Rafael Lima.')
			expect(avisoDoLote(1, 0, 'Gabriela Pires', true)).toBe('O lead agora é seu.')
			expect(avisoDoLote(2, 0, 'Gabriela Pires', true)).toBe('Os 2 leads agora são seus.')
			expect(avisoDoLote(2, 1, 'Gabriela Pires', true)).toBe('Os 2 leads agora são seus. 1 já era seu.')
			expect(avisoDoLote(0, 2, 'Gabriela Pires', true)).toBe('2 já eram seus.')
		})
	})

	describe('B02: os envios esperando o corretor', () => {
		it('só os que ainda estão no prazo pelo relógio da tela', () => {
			const enviados = [
				{ envioId: 'vivo', expiraEm: depois(1) },
				{ envioId: 'no limite', expiraEm: AGORA },
				{ envioId: 'passado', expiraEm: depois(-1).toISOString() },
			]
			expect(enviadosNoPrazo(enviados, AGORA).map(e => e.envioId)).toEqual(['vivo'])
		})

		it('o prazo em minutos e, no último minuto, em segundos', () => {
			expect(prazoRestante(depois(4 * 60_000 + 10_000), AGORA)).toBe('expira em 5 min')
			expect(prazoRestante(depois(60_000), AGORA)).toBe('expira em 1 min')
			expect(prazoRestante(depois(35_000), AGORA)).toBe('expira em 35 s')
			expect(prazoRestante(depois(-1), AGORA)).toBe('expirou')
		})

		it('a recusa do envio que acabou não deixa tentar de novo; a falha da rede e o 500 deixam (task 130.7)', () => {
			expect(respostaEncerraOEnvio(erro('ENVIO_EXPIRADO'))).toBe(true)
			expect(respostaEncerraOEnvio(erro('ENVIO_JA_RESPONDIDO'))).toBe(true)
			expect(respostaEncerraOEnvio(erro('ERRO_INTERNO'))).toBe(false)
			expect(respostaEncerraOEnvio(new TypeError('Failed to fetch'))).toBe(false)
		})

		it('as recusas do aceite e da recusa têm texto próprio', () => {
			expect(mensagemDaResposta(erro('ENVIO_EXPIRADO'))).toBe(
				'O prazo de 5 minutos deste envio acabou, e o lead saiu da sua lista.',
			)
			expect(mensagemDaResposta(erro('ENVIO_RETIRADO'))).toBe(
				'A gerente tirou este lead da distribuição e o enviou a outra pessoa. Ele saiu da sua lista.',
			)
			expect(mensagemDaResposta(erro('ENVIO_JA_RESPONDIDO'))).toBe('Este envio já foi respondido.')
			expect(mensagemDaResposta(erro('ENVIO_NAO_ENCONTRADO'))).toBe('Este envio não está mais com você.')
			expect(mensagemDaResposta(erro('LEAD_FORA_DA_FILA'))).toBe(
				'Este lead saiu da fila do Gerente: abriu negociação ou foi encerrado.',
			)
		})
	})

	/**
	 * Review da #189: o prazo contado no relógio do aparelho. Adiantado 5 min ou mais, o corretor nunca via
	 * envio nenhum; atrasado, o Gerente via "Aguardando" depois do fim. A base é o `agora` da leitura, e o
	 * tempo que passou desde a chegada dela, pelo relógio monotônico da tela.
	 */
	describe('o prazo pelo relógio do servidor', () => {
		const MIN = 60_000
		const doServidor = { servidorMs: AGORA.getTime(), recebidoEmMs: 1_000 }
		const adiantado = depois(10 * MIN)
		const atrasado = depois(-10 * MIN)

		it('o agora é o do servidor mais o que passou desde a chegada, ignorando o relógio do aparelho', () => {
			expect(agoraPeloServidor(doServidor, 1_000 + 30_000, adiantado)).toEqual(depois(30_000))
			expect(agoraPeloServidor(doServidor, 1_000 + 30_000, atrasado)).toEqual(depois(30_000))
		})

		it('sem o agora da API (a de antes), o relógio do aparelho', () => {
			expect(agoraPeloServidor(null, 5_000, adiantado)).toEqual(adiantado)
		})

		it('B02 com o aparelho 10 min adiantado: o envio com 4 min de prazo aparece, e com o prazo certo', () => {
			const enviados = [{ envioId: 'e1', expiraEm: depois(4 * MIN).toISOString() }]
			const agora = agoraPeloServidor(doServidor, 1_000, adiantado)
			expect(enviadosNoPrazo(enviados, agora)).toHaveLength(1)
			expect(prazoRestante(enviados[0]!.expiraEm, agora)).toBe('expira em 4 min')
			// e some quando o prazo passa no relógio do servidor, não no do aparelho
			expect(enviadosNoPrazo(enviados, agoraPeloServidor(doServidor, 1_000 + 4 * MIN, adiantado))).toEqual([])
		})

		it('A02 com o aparelho 10 min atrasado: o "Enviar" volta quando o prazo passa no servidor', () => {
			const linha = {
				podeEnviar: false,
				envio: { situacao: 'AGUARDANDO' as const, corretor: 'Rafael', expiraEm: depois(2 * MIN) },
			}
			expect(podeEnviarAgora(linha, agoraPeloServidor(doServidor, 1_000 + MIN, atrasado))).toBe(false)
			expect(podeEnviarAgora(linha, agoraPeloServidor(doServidor, 1_000 + 2 * MIN, atrasado))).toBe(true)
		})
	})

	/**
	 * Review da #192: o "Enviar lead" aberto se valia do lead na lista relida. Com a lista filtrada (a
	 * triagem da task 72, a aba, o corretor, a busca), o lead some dela sem sair da fila — triado por
	 * outro Gerente — e o diálogo fechava dizendo que ele saiu da fila ou foi enviado, as duas coisas falsas.
	 */
	describe('A02: o "Enviar lead" aberto numa releitura', () => {
		const aguardando = { situacao: 'AGUARDANDO' as const, corretor: 'Rafael Lima', expiraEm: depois(60_000) }
		interface Linha {
			id: string
			cliente: string
			podeEnviar?: boolean
			envio?: EnvioNaLinha | null
		}
		const guardada: Linha = { id: 'l1', podeEnviar: true, envio: null, cliente: 'Ana' }
		const aberto = { leadId: 'l1', linha: guardada }

		it('o lead ainda na lista vale pela linha relida: fecha se ela não pode mais', () => {
			const relida = { ...guardada, cliente: 'Ana Paula' }
			expect(linhaDoEnvioAberto(aberto, [relida], true, AGORA)).toBe(relida)
			expect(linhaDoEnvioAberto(aberto, [relida], false, AGORA)).toBe(relida)
			const enviada = { ...guardada, podeEnviar: false, envio: aguardando }
			expect(linhaDoEnvioAberto(aberto, [enviada], false, AGORA)).toBeNull()
			// o prazo que passou na tela devolve o "Enviar"
			expect(linhaDoEnvioAberto(aberto, [enviada], false, depois(60_000))).toBe(enviada)
			// a API de antes da task 63 não diz se pode
			expect(linhaDoEnvioAberto(aberto, [{ id: 'l1', cliente: 'Ana' }], true, AGORA)).toBeNull()
		})

		it('o lead que sumiu da fila inteira fecha o diálogo', () => {
			expect(linhaDoEnvioAberto(aberto, [], true, AGORA)).toBeNull()
		})

		it('o lead que só saiu da lista filtrada fica no diálogo, pela linha guardada: a API decide no envio', () => {
			expect(linhaDoEnvioAberto(aberto, [{ ...guardada, id: 'l2' }], false, AGORA)).toBe(guardada)
		})

		/**
		 * Segundo review da #192: a linha guardada era a de quando o diálogo abriu. O lead listado que ganhou
		 * corretor e depois saiu da lista deixava o diálogo com "sem corretor". A linha guardada é a última vista.
		 */
		it('cada releitura com o lead listado troca a linha guardada pela relida; sem ele, fica a última vista', () => {
			const comCorretor = { ...guardada, cliente: 'Ana · com B' }
			const depoisDaLeitura = envioComLinhaAtual(aberto, [comCorretor])
			expect(depoisDaLeitura.linha).toBe(comCorretor)
			expect(envioComLinhaAtual(depoisDaLeitura, [])).toBe(depoisDaLeitura)
			expect(linhaDoEnvioAberto(envioComLinhaAtual(depoisDaLeitura, []), [], false, AGORA)).toBe(comCorretor)
			// a mesma linha não troca o objeto: a tela não re-renderiza à toa
			expect(envioComLinhaAtual(depoisDaLeitura, [comCorretor])).toBe(depoisDaLeitura)
		})
	})
})

/**
 * Task 118 (C-6): a A02 da gerente que recebeu um envio de outra gerente diz onde aceitar. Os prazos vêm da API, o que
 * vence primeiro antes; o que venceu no relógio da tela sai da conta.
 */
describe('hub · o aviso dos envios para a gerente (task 118)', () => {
	const MIN = 60 * 1000
	it('um envio vivo: o prazo dele', () => {
		expect(avisoDosEnviosParaVoce([depois(3 * MIN)], AGORA)).toEqual({
			titulo: 'Um lead foi enviado a você',
			detalhe: 'Aceite até 14:03 no modo corretor.',
		})
	})

	it('dois ou mais: a contagem e o prazo do primeiro vivo; o vencido sai da conta', () => {
		expect(avisoDosEnviosParaVoce([depois(-MIN), depois(2 * MIN), depois(4 * MIN)], AGORA)).toEqual({
			titulo: '2 leads foram enviados a você',
			detalhe: 'O primeiro vence às 14:02. Aceite no modo corretor.',
		})
	})

	it('sem envio vivo, ou com a API de antes (sem o campo), nenhum aviso; o texto ISO do JSON vale', () => {
		expect(avisoDosEnviosParaVoce([], AGORA)).toBeNull()
		expect(avisoDosEnviosParaVoce(undefined, AGORA)).toBeNull()
		expect(avisoDosEnviosParaVoce([AGORA, depois(-MIN)], AGORA)).toBeNull()
		expect(avisoDosEnviosParaVoce([depois(MIN).toISOString()], AGORA)?.detalhe).toBe(
			'Aceite até 14:01 no modo corretor.',
		)
	})
})
