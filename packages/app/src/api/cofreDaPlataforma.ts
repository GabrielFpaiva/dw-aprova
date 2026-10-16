import { Capacitor } from '@capacitor/core'
import { type Cofre, cofreDoNavegador } from './cofre'
import { cofreNativo } from './cofreNativo'

export const cofreDaPlataforma = (): Cofre =>
	Capacitor.isNativePlatform() ? cofreNativo : cofreDoNavegador()
