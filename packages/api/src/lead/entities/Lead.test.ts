import { describe, expect, it } from 'bun:test'
import { EstadoLead, OrigemDoLead, TriagemDoLead } from '@lead/enums'
import { BaseError } from '@shared/types/BaseError'
import { Lead, podeEncerrarSemPossibilidade } from './Lead'

const CLIENTE_ID = '3f1a9c62-5b7e-4a2d-9c11-8de4f0a6b731'
const CORRETOR_ID = '9b2e7d41-6c3a-4f58-8e07-1a5b9c2d3e4f'

const novoLead = () => Lead.create({ clienteId: CLIENTE_ID })

const em = (estado: EstadoLead) => {
	const lead = novoLead()
	if (estado === EstadoLead.NOVO) return lead
	lead.registrarContato(EstadoLead.CONTATO_PENDENTE)
	if (estado === EstadoLead.CONTATO_PENDENTE) return lead
	lead.registrarContato(EstadoLead.CONTATO_REALIZADO)
	if (estado === EstadoLead.CONTATO_REALIZADO) return lead
	lead.registrarContato(EstadoLead.EM_AVALIACAO)
	return lead
}

describe('Lead', () => {
	describe('create', () => {
		it('nasce em NOVO', () => {
			expect(novoLead().estado).toBe(EstadoLead.NOVO)
		})

		it('guarda o cliente', () => {
			expect(novoLead().clienteId?.value).toBe(CLIENTE_ID)
		})

		it('nasce sem rastro de liberação', () => {
			const lead = novoLead()
			expect(lead.motivoLiberacao).toBeNull()
			expect(lead.liberadoPor).toBeNull()
			expect(lead.liberadoEm).toBeNull()
		})
	})

	describe('origem e observação', () => {
		it('nasce sem as duas quando não são informadas', () => {
			const lead = novoLead()
			expect(lead.origem).toBeNull()
			expect(lead.observacao).toBeNull()
		})

		it('guarda a origem e a observação do cadastro, sem os espaços das pontas', () => {
			const lead = Lead.create({
				clienteId: CLIENTE_ID,
				origem: OrigemDoLead.INSTAGRAM,
				observacao: '  quer 2 quartos, liga depois das 18h  ',
			})
			expect(lead.origem).toBe(OrigemDoLead.INSTAGRAM)
			expect(lead.observacao).toBe('quer 2 quartos, liga depois das 18h')
		})

		it('observação em branco vira nula', () => {
			expect(Lead.create({ clienteId: CLIENTE_ID, observacao: '   ' }).observacao).toBeNull()
		})

		it('as duas sobrevivem a restore e às transições', () => {
			const lead = Lead.restore({
				id: '5c0d7e1a-2b3f-4a6c-9d8e-7f1a2b3c4d5e',
				clienteId: CLIENTE_ID,
				estado: EstadoLead.NOVO,
				motivoLiberacao: null,
				liberadoPor: null,
				liberadoEm: null,
				origem: OrigemDoLead.INDICACAO,
				observacao: 'indicada pela irmã',
			})
			lead.liberar({ motivo: 'Crédito aprovado', usuarioId: CORRETOR_ID })
			expect(lead.origem).toBe(OrigemDoLead.INDICACAO)
			expect(lead.observacao).toBe('indicada pela irmã')
		})
	})

	describe('registrarContato', () => {
		it('percorre o fluxo até EM_AVALIACAO', () => {
			expect(em(EstadoLead.EM_AVALIACAO).estado).toBe(EstadoLead.EM_AVALIACAO)
		})

		it('recusa pular etapa', () => {
			const lead = novoLead()
			expect(() => lead.registrarContato(EstadoLead.EM_AVALIACAO)).toThrow(BaseError)
		})

		it('recusa levar a RECUPERADO, que exige motivo', () => {
			const lead = em(EstadoLead.EM_AVALIACAO)

			let capturado: unknown
			try {
				lead.registrarContato(EstadoLead.RECUPERADO)
			} catch (error) {
				capturado = error
			}

			expect((capturado as BaseError).code).toBe('LIBERACAO_EXIGE_MOTIVO')
		})

		it('de onde não há caminho para RECUPERADO, reclama do salto e não do motivo', () => {
			const lead = em(EstadoLead.NOVO)
			lead.encerrarSemPossibilidade()

			let capturado: unknown
			try {
				lead.registrarContato(EstadoLead.RECUPERADO)
			} catch (error) {
				capturado = error
			}

			expect((capturado as BaseError).code).toBe('TRANSICAO_INVALIDA')
		})
	})

	describe('voltarPelaDuda (D-29)', () => {
		const CORRETOR_QUE_ENCERROU = '8e1b5c3a-6d2f-4a97-b4e1-3c9d7f2a5b60'

		it('o SEM_POSSIBILIDADE volta à fila como NOVO', () => {
			const lead = em(EstadoLead.CONTATO_REALIZADO)
			lead.encerrarSemPossibilidade()
			lead.voltarPelaDuda()
			expect(lead.estado).toBe(EstadoLead.NOVO)
		})

		it('volta para o Gerente distribuir: sem responsável, sem triagem e sem delegação de quem o encerrou', () => {
			const em = new Date('2026-09-30T12:00:00Z')
			const lead = Lead.restore({
				id: '5c0d7e1a-2b3f-4a6c-9d8e-7f1a2b3c4d5e',
				clienteId: null,
				estado: EstadoLead.SEM_POSSIBILIDADE,
				motivoLiberacao: null,
				liberadoPor: null,
				liberadoEm: null,
				nome: 'Carla',
				telefone: '83998765432',
				responsavelId: CORRETOR_QUE_ENCERROU,
				triagem: TriagemDoLead.NOME_SUJO,
				triadaPor: CORRETOR_QUE_ENCERROU,
				triadaEm: em,
				triagemDelegadaA: CORRETOR_QUE_ENCERROU,
				triagemDelegadaEm: em,
			})
			lead.voltarPelaDuda()
			expect([lead.responsavelId, lead.triagem, lead.triadaPor, lead.triagemDelegadaA]).toEqual([
				null,
				null,
				null,
				null,
			])
		})

		it('de outro estado, recusa', () => {
			for (const estado of [EstadoLead.NOVO, EstadoLead.EM_AVALIACAO, EstadoLead.RECUPERADO]) {
				expect(() => em(estado).voltarPelaDuda()).toThrow('TRANSICAO_INVALIDA')
			}
		})
	})

	describe('encerrarSemPossibilidade', () => {
		it('sai de qualquer etapa do fluxo', () => {
			for (const estado of [
				EstadoLead.NOVO,
				EstadoLead.CONTATO_PENDENTE,
				EstadoLead.CONTATO_REALIZADO,
				EstadoLead.EM_AVALIACAO,
			]) {
				const lead = em(estado)
				lead.encerrarSemPossibilidade()
				expect(lead.estado).toBe(EstadoLead.SEM_POSSIBILIDADE)
			}
		})

		it('é retomável, porque a decisão é sobre agora e não sobre sempre', () => {
			const lead = em(EstadoLead.CONTATO_REALIZADO)
			lead.encerrarSemPossibilidade()

			lead.registrarContato(EstadoLead.CONTATO_PENDENTE)

			expect(lead.estado).toBe(EstadoLead.CONTATO_PENDENTE)
		})
	})

	describe('liberar', () => {
		it('recupera o lead a partir de qualquer etapa', () => {
			const lead = em(EstadoLead.NOVO)
			lead.liberar({ motivo: 'Cliente quitou a dívida e apresentou comprovante', usuarioId: CORRETOR_ID })
			expect(lead.estado).toBe(EstadoLead.RECUPERADO)
		})

		it('guarda motivo, autor e data', () => {
			const lead = em(EstadoLead.EM_AVALIACAO)
			lead.liberar({ motivo: 'Renda comprovada por fora', usuarioId: CORRETOR_ID })

			expect(lead.motivoLiberacao).toBe('Renda comprovada por fora')
			expect(lead.liberadoPor?.value).toBe(CORRETOR_ID)
			expect(lead.liberadoEm).toBeInstanceOf(Date)
		})

		it('recusa motivo vazio', () => {
			const lead = em(EstadoLead.EM_AVALIACAO)

			let capturado: unknown
			try {
				lead.liberar({ motivo: '   ', usuarioId: CORRETOR_ID })
			} catch (error) {
				capturado = error
			}

			expect((capturado as BaseError).code).toBe('MOTIVO_OBRIGATORIO')
		})

		it('não deixa liberar duas vezes, para o rastro não ser reescrito', () => {
			const lead = em(EstadoLead.EM_AVALIACAO)
			lead.liberar({ motivo: 'Primeiro motivo', usuarioId: CORRETOR_ID })

			expect(() => lead.liberar({ motivo: 'Segundo motivo', usuarioId: CORRETOR_ID })).toThrow(BaseError)
			expect(lead.motivoLiberacao).toBe('Primeiro motivo')
		})

		it('não recupera quem foi encerrado sem passar por contato de novo', () => {
			const lead = em(EstadoLead.NOVO)
			lead.encerrarSemPossibilidade()

			expect(() => lead.liberar({ motivo: 'Mudou de ideia', usuarioId: CORRETOR_ID })).toThrow(BaseError)
		})
	})

	describe('restore', () => {
		it('volta com o rastro que estava gravado', () => {
			const liberadoEm = new Date('2026-09-08T12:00:00Z')
			const lead = Lead.restore({
				id: '7c1d2e3f-4a5b-4c6d-8e9f-0a1b2c3d4e5f',
				clienteId: CLIENTE_ID,
				estado: EstadoLead.RECUPERADO,
				motivoLiberacao: 'Motivo gravado',
				liberadoPor: CORRETOR_ID,
				liberadoEm,
			})

			expect(lead.estado).toBe(EstadoLead.RECUPERADO)
			expect(lead.motivoLiberacao).toBe('Motivo gravado')
			expect(lead.liberadoEm).toEqual(liberadoEm)
		})
	})
	/**
	 * Task 60: o lead é a porta de entrada de todo cliente, e grava de onde ele veio uma vez só (decisão 4
	 * da supertask de 29/09). A `origem` é o canal; campanha, anúncio e link vêm da URL com UTM; o
	 * corretor de origem é o do link ou quem cadastrou.
	 */
	describe('origem comercial', () => {
		it('o lead do cadastro guarda o corretor de origem, sem campanha, anúncio nem link', () => {
			const lead = Lead.create({ clienteId: CLIENTE_ID, corretorOrigemId: CORRETOR_ID })
			expect(lead.corretorOrigemId?.value).toBe(CORRETOR_ID)
			expect(lead.campanha).toBeNull()
			expect(lead.anuncio).toBeNull()
			expect(lead.link).toBeNull()
			expect(lead.nome).toBeNull()
			expect(lead.telefone).toBeNull()
		})

		it('sem corretor de origem, fica nulo', () => {
			expect(novoLead().corretorOrigemId).toBeNull()
		})

		it('sobrevive às transições: nenhuma mexe na origem', () => {
			const lead = Lead.capturar({
				nome: 'Ana Souza',
				telefone: '83999998888',
				origem: OrigemDoLead.INSTAGRAM,
				campanha: 'lancamento-jardins',
				anuncio: 'video-01',
				link: 'https://dwimoveisjp.com.br/quero?utm_source=instagram',
				corretorOrigemId: CORRETOR_ID,
			})
			lead.registrarContato(EstadoLead.CONTATO_PENDENTE)
			lead.encerrarSemPossibilidade()
			expect(lead.origem).toBe(OrigemDoLead.INSTAGRAM)
			expect(lead.campanha).toBe('lancamento-jardins')
			expect(lead.anuncio).toBe('video-01')
			expect(lead.link).toBe('https://dwimoveisjp.com.br/quero?utm_source=instagram')
			expect(lead.corretorOrigemId?.value).toBe(CORRETOR_ID)
		})
	})

	/** A página de captura (task 61) pede nome e WhatsApp: o lead nasce antes do CPF, sem cliente. */
	describe('capturar', () => {
		it('nasce em NOVO, sem cliente, com o contato sem os espaços das pontas', () => {
			const lead = Lead.capturar({ nome: '  Ana Souza ', telefone: '83999998888' })
			expect(lead.estado).toBe(EstadoLead.NOVO)
			expect(lead.clienteId).toBeNull()
			expect(lead.nome).toBe('Ana Souza')
			expect(lead.telefone).toBe('83999998888')
		})

		it('campanha, anúncio e link em branco viram nulos', () => {
			const lead = Lead.capturar({
				nome: 'Ana Souza',
				telefone: '83999998888',
				campanha: '  ',
				anuncio: '',
				link: ' ',
			})
			expect(lead.campanha).toBeNull()
			expect(lead.anuncio).toBeNull()
			expect(lead.link).toBeNull()
			expect(lead.origem).toBeNull()
			expect(lead.corretorOrigemId).toBeNull()
		})

		it('recusa sem nome ou sem telefone: sem CPF, o contato é tudo o que o lead tem', () => {
			const codigo = (fn: () => unknown) => {
				try {
					fn()
				} catch (error) {
					return (error as BaseError).code
				}
				return null
			}
			expect(codigo(() => Lead.capturar({ nome: '   ', telefone: '83999998888' }))).toBe(
				'CONTATO_OBRIGATORIO',
			)
			expect(codigo(() => Lead.capturar({ nome: 'Ana Souza', telefone: '' }))).toBe('CONTATO_OBRIGATORIO')
		})

		it('volta do banco sem cliente', () => {
			const lead = Lead.restore({
				id: '5c0d7e1a-2b3f-4a6c-9d8e-7f1a2b3c4d5e',
				clienteId: null,
				estado: EstadoLead.NOVO,
				motivoLiberacao: null,
				liberadoPor: null,
				liberadoEm: null,
				nome: 'Ana Souza',
				telefone: '83999998888',
				campanha: 'lancamento-jardins',
				corretorOrigemId: CORRETOR_ID,
			})
			expect(lead.clienteId).toBeNull()
			expect(lead.nome).toBe('Ana Souza')
			expect(lead.campanha).toBe('lancamento-jardins')
			expect(lead.corretorOrigemId?.value).toBe(CORRETOR_ID)
		})
	})

	describe('responsável da captura (task 63)', () => {
		it('o lead da captura nasce sem responsável e o recebe no aceite', () => {
			const lead = Lead.capturar({ nome: 'Ana', telefone: '83999998888' })
			expect(lead.responsavelId).toBeNull()
			lead.receberResponsavel(CORRETOR_ID)
			expect(lead.responsavelId?.value).toBe(CORRETOR_ID)
		})

		it('o lead com cliente não tem responsável próprio: o dele é o do cliente', () => {
			expect(() => novoLead().receberResponsavel(CORRETOR_ID)).toThrow(
				expect.objectContaining({ code: 'RESPONSAVEL_E_DO_CLIENTE' }),
			)
		})

		it('restaura o responsável gravado', () => {
			const lead = Lead.restore({
				id: '7e6d5c4b-3a29-4817-9f6e-5d4c3b2a1908',
				clienteId: null,
				estado: EstadoLead.NOVO,
				motivoLiberacao: null,
				liberadoPor: null,
				liberadoEm: null,
				nome: 'Ana',
				telefone: '83999998888',
				responsavelId: CORRETOR_ID,
			})
			expect(lead.responsavelId?.value).toBe(CORRETOR_ID)
		})
	})
})

describe('Lead · triagem (task 62)', () => {
	const GERENTE_ID = '1d2c3b4a-5e6f-4a7b-8c9d-0e1f2a3b4c5d'
	const CORRESPONDENTE_ID = '7e6d5c4b-3a2f-4e1d-9c0b-a1b2c3d4e5f6'

	it('nasce sem triagem e sem delegação', () => {
		const lead = novoLead()
		expect(lead.triagem).toBeNull()
		expect(lead.triagemDescricao).toBeNull()
		expect(lead.triadaPor).toBeNull()
		expect(lead.triadaEm).toBeNull()
		expect(lead.triagemDelegadaA).toBeNull()
		expect(lead.triagemDelegadaEm).toBeNull()
	})

	it('grava o resultado, quem triou e quando', () => {
		const lead = novoLead()
		const antes = Date.now()
		lead.triar({
			triagem: TriagemDoLead.NOME_LIMPAVEL,
			descricao: '  dívida pequena  ',
			usuarioId: GERENTE_ID,
		})
		expect(lead.triagem).toBe(TriagemDoLead.NOME_LIMPAVEL)
		expect(lead.triagemDescricao).toBe('dívida pequena')
		expect(lead.triadaPor?.value).toBe(GERENTE_ID)
		expect(lead.triadaEm?.getTime()).toBeGreaterThanOrEqual(antes)
	})

	it('OUTRO exige a descrição', () => {
		const lead = novoLead()
		let codigo: string | undefined
		try {
			lead.triar({ triagem: TriagemDoLead.OUTRO, descricao: '   ', usuarioId: GERENTE_ID })
		} catch (erro) {
			codigo = (erro as BaseError).code
		}
		expect(codigo).toBe('DESCRICAO_OBRIGATORIA')
		expect(lead.triagem).toBeNull()
	})

	it('triar de novo sobrescreve, e a descrição em branco vira nula', () => {
		const lead = novoLead()
		lead.triar({ triagem: TriagemDoLead.OUTRO, descricao: 'mora fora', usuarioId: GERENTE_ID })
		lead.triar({ triagem: TriagemDoLead.NOME_LIMPO, descricao: '', usuarioId: CORRESPONDENTE_ID })
		expect(lead.triagem).toBe(TriagemDoLead.NOME_LIMPO)
		expect(lead.triagemDescricao).toBeNull()
		expect(lead.triadaPor?.value).toBe(CORRESPONDENTE_ID)
	})

	it('não muda o estado do lead', () => {
		const lead = em(EstadoLead.CONTATO_PENDENTE)
		lead.triar({ triagem: TriagemDoLead.NOME_SUJO, usuarioId: GERENTE_ID })
		expect(lead.estado).toBe(EstadoLead.CONTATO_PENDENTE)
	})

	it('delega a triagem a um correspondente', () => {
		const lead = novoLead()
		lead.delegarTriagem(CORRESPONDENTE_ID)
		expect(lead.triagemDelegadaA?.value).toBe(CORRESPONDENTE_ID)
		expect(lead.triagemDelegadaEm).toBeInstanceOf(Date)
	})

	it('delegar de novo troca o correspondente', () => {
		const lead = novoLead()
		const outro = '0f9e8d7c-6b5a-4c3d-8e2f-1a0b9c8d7e6f'
		lead.delegarTriagem(CORRESPONDENTE_ID)
		lead.delegarTriagem(outro)
		expect(lead.triagemDelegadaA?.value).toBe(outro)
	})

	it('triar encerra a delegação', () => {
		const lead = novoLead()
		lead.delegarTriagem(CORRESPONDENTE_ID)
		lead.triar({ triagem: TriagemDoLead.NOME_LIMPO, usuarioId: CORRESPONDENTE_ID })
		expect(lead.triagemDelegadaA).toBeNull()
		expect(lead.triagemDelegadaEm).toBeNull()
	})

	it('retomar encerra a delegação', () => {
		const lead = novoLead()
		lead.delegarTriagem(CORRESPONDENTE_ID)
		lead.retomarTriagem()
		expect(lead.triagemDelegadaA).toBeNull()
		expect(lead.triagemDelegadaEm).toBeNull()
	})

	it('retomar sem delegação é recusado: não há o que retomar', () => {
		const lead = novoLead()
		let codigo: string | undefined
		try {
			lead.retomarTriagem()
		} catch (erro) {
			codigo = (erro as BaseError).code
		}
		expect(codigo).toBe('TRIAGEM_NAO_DELEGADA')
	})

	it('volta do banco com a triagem e a delegação', () => {
		const em = new Date('2026-09-30T12:00:00Z')
		const lead = Lead.restore({
			id: '5c0d7e1a-2b3f-4a6c-9d8e-7f1a2b3c4d5e',
			clienteId: CLIENTE_ID,
			estado: EstadoLead.NOVO,
			motivoLiberacao: null,
			liberadoPor: null,
			liberadoEm: null,
			triagem: TriagemDoLead.CARTA_COM_OUTRO_CORRESPONDENTE,
			triagemDescricao: 'carta da Caixa com outra imobiliária',
			triadaPor: GERENTE_ID,
			triadaEm: em,
			triagemDelegadaA: CORRESPONDENTE_ID,
			triagemDelegadaEm: em,
		})
		expect(lead.triagem).toBe(TriagemDoLead.CARTA_COM_OUTRO_CORRESPONDENTE)
		expect(lead.triagemDescricao).toBe('carta da Caixa com outra imobiliária')
		expect(lead.triadaPor?.value).toBe(GERENTE_ID)
		expect(lead.triadaEm).toEqual(em)
		expect(lead.triagemDelegadaA?.value).toBe(CORRESPONDENTE_ID)
		expect(lead.triagemDelegadaEm).toEqual(em)
	})
})

describe('Lead · vínculo da captura ao cliente (task 75)', () => {
	const OUTRO_CLIENTE = '5d8e2a17-3c4b-4e69-9f10-2b7c6a1d8e35'
	const CORRESPONDENTE_ID = '1c7f3e92-4a6b-4d18-8c25-9e0b2f7a6d41'
	const capturado = (dados: { responsavelId?: string } = {}) => {
		const lead = Lead.capturar({
			nome: 'Maria da Captura',
			telefone: '83998765432',
			origem: OrigemDoLead.INSTAGRAM,
			campanha: 'lancamento',
			anuncio: 'video-1',
			link: 'https://dw.com.br/contato?utm_source=instagram',
			corretorOrigemId: CORRETOR_ID,
		})
		if (dados.responsavelId) lead.receberResponsavel(dados.responsavelId)
		return lead
	}
	const codigo = (fn: () => unknown) => {
		try {
			fn()
		} catch (erro) {
			return (erro as BaseError<string>).code
		}
		return null
	}

	describe('vincularAoCliente', () => {
		it('o lead da captura ganha o cliente e perde o responsável próprio, que passa ao cliente', () => {
			const lead = capturado({ responsavelId: CORRETOR_ID })

			lead.vincularAoCliente(CLIENTE_ID)

			expect(lead.clienteId?.value).toBe(CLIENTE_ID)
			expect(lead.responsavelId).toBeNull()
			expect(lead.nome).toBe('Maria da Captura')
			expect(lead.origem).toBe(OrigemDoLead.INSTAGRAM)
		})

		it('lead que já tem cliente não se vincula de novo', () => {
			expect(codigo(() => novoLead().vincularAoCliente(OUTRO_CLIENTE))).toBe('LEAD_JA_VINCULADO')
		})

		/**
		 * Review da #194 (decisão do Pablo, 30/09): o cliente que já tem corretor continua com ele no follow-up,
		 * que volta ao corretor de origem do lead. O corretor do link da captura não passa a ser o de origem de
		 * quem já é de outro corretor; o resto da chegada (canal, campanha, link) fica.
		 */
		it('cliente que já tem outro corretor: o corretor do link não vira o de origem, o resto da chegada fica', () => {
			const deOutro = capturado()
			deOutro.vincularAoCliente(CLIENTE_ID, { corretorDoClienteId: CORRESPONDENTE_ID })
			expect(deOutro.corretorOrigemId).toBeNull()
			expect(deOutro.origem).toBe(OrigemDoLead.INSTAGRAM)
			expect(deOutro.campanha).toBe('lancamento')
			expect(deOutro.link).toBe('https://dw.com.br/contato?utm_source=instagram')

			const doMesmo = capturado()
			doMesmo.vincularAoCliente(CLIENTE_ID, { corretorDoClienteId: CORRETOR_ID })
			expect(doMesmo.corretorOrigemId?.value).toBe(CORRETOR_ID)

			const semCorretor = capturado()
			semCorretor.vincularAoCliente(CLIENTE_ID, { corretorDoClienteId: null })
			expect(semCorretor.corretorOrigemId?.value).toBe(CORRETOR_ID)
		})
	})

	describe('fundir', () => {
		it('fica o lead do cliente, com a origem do mais antigo inteira e o contato da captura', () => {
			const doCliente = Lead.create({ clienteId: CLIENTE_ID, corretorOrigemId: CORRESPONDENTE_ID })
			const daCaptura = capturado()

			const { lead } = Lead.fundir(doCliente, daCaptura, { origemDaCaptura: true })

			expect(lead.id.value).toBe(doCliente.id.value)
			expect(lead.clienteId?.value).toBe(CLIENTE_ID)
			expect(lead.origem).toBe(OrigemDoLead.INSTAGRAM)
			expect(lead.campanha).toBe('lancamento')
			expect(lead.anuncio).toBe('video-1')
			expect(lead.link).toBe('https://dw.com.br/contato?utm_source=instagram')
			expect(lead.corretorOrigemId?.value).toBe(CORRETOR_ID)
			expect(lead.nome).toBe('Maria da Captura')
			expect(lead.telefone).toBe('83998765432')
			expect(lead.responsavelId).toBeNull()
		})

		it('com o lead do cliente mais antigo, a origem dele fica inteira, sem misturar campos', () => {
			const doCliente = Lead.create({
				clienteId: CLIENTE_ID,
				corretorOrigemId: CORRESPONDENTE_ID,
				observacao: 'veio pelo plantão',
			})

			const { lead } = Lead.fundir(doCliente, capturado(), { origemDaCaptura: false })

			expect(lead.corretorOrigemId?.value).toBe(CORRESPONDENTE_ID)
			expect(lead.origem).toBeNull()
			expect(lead.campanha).toBeNull()
			expect(lead.link).toBeNull()
			expect(lead.observacao).toBe('veio pelo plantão')
		})

		/**
		 * Review da #197: com o cliente que já tem corretor (Z), a fusão segue a regra do `vincularAoCliente`. A
		 * origem que aponta para Z fica (é a chegada real, e o follow-up vai a ele); nenhuma apontando, fica a do
		 * lead do cliente, sem o corretor de origem que não é Z — o follow-up cai no `cliente.corretor_id`.
		 */
		it('cliente com corretor: fica a origem que aponta para ele, e o corretor de origem que não é ele sai', () => {
			const transferido = Lead.create({ clienteId: CLIENTE_ID, corretorOrigemId: CORRESPONDENTE_ID })
			const pelaCaptura = Lead.fundir(transferido, capturado(), {
				origemDaCaptura: false,
				corretorDoClienteId: CORRETOR_ID,
			}).lead
			expect(pelaCaptura.corretorOrigemId?.value).toBe(CORRETOR_ID)
			expect(pelaCaptura.origem).toBe(OrigemDoLead.INSTAGRAM)
			expect(pelaCaptura.campanha).toBe('lancamento')

			const doMesmo = Lead.create({
				clienteId: CLIENTE_ID,
				origem: OrigemDoLead.INDICACAO,
				corretorOrigemId: CORRETOR_ID,
			})
			const peloCliente = Lead.fundir(doMesmo, capturado(), {
				origemDaCaptura: true,
				corretorDoClienteId: CORRETOR_ID,
			}).lead
			expect(peloCliente.origem).toBe(OrigemDoLead.INDICACAO)
			expect(peloCliente.corretorOrigemId?.value).toBe(CORRETOR_ID)

			const nenhuma = Lead.fundir(
				Lead.create({
					clienteId: CLIENTE_ID,
					origem: OrigemDoLead.INDICACAO,
					corretorOrigemId: CORRESPONDENTE_ID,
				}),
				capturado(),
				{ origemDaCaptura: false, corretorDoClienteId: '5d4c3b2a-1f0e-4d9c-8b7a-6f5e4d3c2b1a' },
			).lead
			expect(nenhuma.origem).toBe(OrigemDoLead.INDICACAO)
			expect(nenhuma.corretorOrigemId).toBeNull()
		})

		it('o estado é o mais adiantado do atendimento; o encerrado ou recuperado do cliente fica', () => {
			const daCaptura = capturado()
			daCaptura.registrarContato(EstadoLead.CONTATO_PENDENTE)
			daCaptura.registrarContato(EstadoLead.CONTATO_REALIZADO)

			const adiantado = Lead.fundir(em(EstadoLead.NOVO), daCaptura, { origemDaCaptura: true })
			expect(adiantado.lead.estado).toBe(EstadoLead.CONTATO_REALIZADO)
			expect(adiantado.estadoDaCaptura).toBe(true)

			const atras = Lead.fundir(em(EstadoLead.EM_AVALIACAO), daCaptura, { origemDaCaptura: true })
			expect(atras.lead.estado).toBe(EstadoLead.EM_AVALIACAO)
			expect(atras.estadoDaCaptura).toBe(false)

			const recuperado = novoLead()
			recuperado.liberar({ motivo: 'nome limpo', usuarioId: CORRETOR_ID })
			const fundido = Lead.fundir(recuperado, daCaptura, { origemDaCaptura: true })
			expect(fundido.lead.estado).toBe(EstadoLead.RECUPERADO)
			expect(fundido.lead.motivoLiberacao).toBe('nome limpo')
			expect(fundido.estadoDaCaptura).toBe(false)
		})

		/**
		 * Review da #194: "sem possibilidade" é decisão sobre aquele momento (a transição volta a
		 * `CONTATO_PENDENTE`). A pessoa que volta pela página de contato abriu um atendimento novo: mantido o
		 * encerramento, o lead fundido saía da fila do Gerente e da B01 e ninguém a chamava.
		 */
		it('o sem possibilidade do cliente cede ao atendimento da captura: a pessoa voltou', () => {
			const encerrado = novoLead()
			encerrado.encerrarSemPossibilidade()

			const novo = Lead.fundir(encerrado, capturado(), { origemDaCaptura: false })
			expect(novo.lead.estado).toBe(EstadoLead.NOVO)
			expect(novo.estadoDaCaptura).toBe(true)

			const daCaptura = capturado()
			daCaptura.registrarContato(EstadoLead.CONTATO_PENDENTE)
			expect(Lead.fundir(encerrado, daCaptura, { origemDaCaptura: false }).lead.estado).toBe(
				EstadoLead.CONTATO_PENDENTE,
			)
		})

		it('a triagem mais recente vale, e a delegação viva do cliente fica na frente da da captura', () => {
			const doCliente = novoLead()
			doCliente.triar({ triagem: TriagemDoLead.NOME_LIMPO, usuarioId: CORRETOR_ID })
			const daCaptura = capturado()
			daCaptura.delegarTriagem(CORRESPONDENTE_ID)
			const depois = new Date((doCliente.triadaEm as Date).getTime() + 1000)
			const restaurada = Lead.restore({
				...propsDe(daCaptura),
				triagem: TriagemDoLead.NOME_SUJO,
				triagemDescricao: 'protesto',
				triadaPor: CORRETOR_ID,
				triadaEm: depois,
			})

			const { lead } = Lead.fundir(doCliente, restaurada, { origemDaCaptura: true })

			expect(lead.triagem).toBe(TriagemDoLead.NOME_SUJO)
			expect(lead.triagemDescricao).toBe('protesto')
			expect(lead.triagemDelegadaA?.value).toBe(CORRESPONDENTE_ID)

			const semTriagemNova = Lead.fundir(doCliente, capturado(), { origemDaCaptura: true })
			expect(semTriagemNova.lead.triagem).toBe(TriagemDoLead.NOME_LIMPO)
		})

		it('só funde o lead da captura (sem cliente) no lead de um cliente', () => {
			expect(codigo(() => Lead.fundir(novoLead(), novoLead(), { origemDaCaptura: true }))).toBe(
				'LEAD_JA_VINCULADO',
			)
			expect(codigo(() => Lead.fundir(capturado(), capturado(), { origemDaCaptura: true }))).toBe(
				'LEAD_JA_VINCULADO',
			)
		})
	})

	describe('corrigirContato (pedido do titular)', () => {
		it('corrige o nome e o WhatsApp da captura e diz o que mudou de fato', () => {
			const lead = capturado()
			expect(lead.corrigirContato({ nome: 'Maria da Silva', telefone: '83998765432' })).toEqual(['nome'])
			expect(lead.nome).toBe('Maria da Silva')
			expect(lead.corrigirContato({ telefone: '83912345678' })).toEqual(['telefone'])
			expect(lead.telefone).toBe('83912345678')
		})

		it('o lead com cliente se corrige no cadastro do cliente, não aqui', () => {
			expect(codigo(() => novoLead().corrigirContato({ nome: 'Outro' }))).toBe('LEAD_JA_VINCULADO')
		})
	})

	/**
	 * Review da #194: o nome e o WhatsApp deixados na captura ficam no lead depois do vínculo, e a cópia dos
	 * dados os mostra. A correção do cliente os alcança; o lead que não veio da captura não ganha cópia.
	 */
	describe('corrigirCopiaDoContato (correção do cliente vinculado)', () => {
		it('troca a cópia que existe e diz o que mudou', () => {
			const vinculado = capturado()
			vinculado.vincularAoCliente(CLIENTE_ID)

			expect(vinculado.corrigirCopiaDoContato({ nome: 'Maria da Silva', telefone: '83998765432' })).toEqual([
				'nome',
			])
			expect(vinculado.nome).toBe('Maria da Silva')
			expect(vinculado.corrigirCopiaDoContato({ telefone: '83912345678' })).toEqual(['telefone'])
			expect(vinculado.telefone).toBe('83912345678')
		})

		it('o lead sem cópia (app, Hub) fica sem ela', () => {
			const doHub = novoLead()
			expect(doHub.corrigirCopiaDoContato({ nome: 'Ana', telefone: '83912345678' })).toEqual([])
			expect(doHub.nome).toBeNull()
			expect(doHub.telefone).toBeNull()
		})
	})
})

function propsDe(lead: Lead) {
	return {
		id: lead.id.value,
		clienteId: lead.clienteId?.value ?? null,
		estado: lead.estado,
		motivoLiberacao: lead.motivoLiberacao,
		liberadoPor: lead.liberadoPor?.value ?? null,
		liberadoEm: lead.liberadoEm,
		origem: lead.origem,
		campanha: lead.campanha,
		anuncio: lead.anuncio,
		link: lead.link,
		corretorOrigemId: lead.corretorOrigemId?.value ?? null,
		observacao: lead.observacao,
		nome: lead.nome,
		telefone: lead.telefone,
		responsavelId: lead.responsavelId?.value ?? null,
		triagem: lead.triagem,
		triagemDescricao: lead.triagemDescricao,
		triadaPor: lead.triadaPor?.value ?? null,
		triadaEm: lead.triadaEm,
		triagemDelegadaA: lead.triagemDelegadaA?.value ?? null,
		triagemDelegadaEm: lead.triagemDelegadaEm,
	}
}

describe('podeEncerrarSemPossibilidade', () => {
	it.each([
		[EstadoLead.NOVO, true],
		[EstadoLead.CONTATO_PENDENTE, true],
		[EstadoLead.CONTATO_REALIZADO, true],
		[EstadoLead.EM_AVALIACAO, true],
		[EstadoLead.RECUPERADO, false],
		[EstadoLead.SEM_POSSIBILIDADE, false],
	])('%s: %p', (estado, esperado) => {
		expect(podeEncerrarSemPossibilidade(estado)).toBe(esperado)
	})
})
