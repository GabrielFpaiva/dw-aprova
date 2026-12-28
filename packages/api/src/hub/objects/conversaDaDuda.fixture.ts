import type { ConversaDaDuda } from './painelDaDuda'

/** Uma conversa em que a Duda respondeu 9 s depois da pessoa, em 10/12/2026 às 10h de Fortaleza. */
export const conversaDaDuda = (dados: Partial<ConversaDaDuda> = {}): ConversaDaDuda => ({
	id: 'c1',
	nome: null,
	perfilNome: null,
	perfilUsername: null,
	estado: 'QUALIFICANDO',
	temLead: false,
	respostas: 0,
	temTelefone: false,
	anuncio: null,
	chamouEm: new Date('2026-12-10T13:00:00Z'),
	respondeuEm: new Date('2026-12-10T13:00:09Z'),
	ultimaDaPessoaEm: new Date('2026-12-10T13:00:00Z'),
	chamadoEm: null,
	chamadoMotivo: null,
	...dados,
})
