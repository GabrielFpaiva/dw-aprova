/**
 * O envio (task 63) usa a mesma régua da A02 conferida na escrita que a triagem (task 62): uma função só,
 * para as duas nunca divergirem. Quem chama já travou o que precisa: o aceite trava o cliente antes, que é
 * o recurso comum com a negociação que abre ao mesmo tempo (#151).
 */
export { exigirNaFilaDoGerente as garantirNaFilaDoGerente } from '../objects/filaDoGerente'
