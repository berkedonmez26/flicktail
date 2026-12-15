import { createContext, PropsWithChildren, useContext } from 'react'
import { House, useHouse } from './use-house'

const HouseContext = createContext<House | null>(null)

export function HouseProvider({ children }: PropsWithChildren) {
  const house = useHouse()
  return <HouseContext.Provider value={house}>{children}</HouseContext.Provider>
}

export function useHouseContext(): House {
  const h = useContext(HouseContext)
  if (!h) throw new Error('HouseProvider is missing')
  return h
}
