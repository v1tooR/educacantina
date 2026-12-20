import * as React from 'react'

import { cn } from '@/lib/utils'

interface ScrollAreaXProps {
  children: React.ReactNode
  className?: string
}

/**
 * Área com rolagem horizontal e uma segunda barra no topo.
 *
 * Em tabelas longas, a barra de baixo fica fora da tela: para ver as colunas
 * da direita de uma linha qualquer seria preciso descer até o fim da lista
 * primeiro. A barra de cima resolve isso; as duas ficam sincronizadas.
 */
export function ScrollAreaX({ children, className }: ScrollAreaXProps) {
  const topRef = React.useRef<HTMLDivElement>(null)
  const bodyRef = React.useRef<HTMLDivElement>(null)
  const syncingFrom = React.useRef<'top' | 'body' | null>(null)

  const [contentWidth, setContentWidth] = React.useState(0)
  const [hasOverflow, setHasOverflow] = React.useState(false)

  React.useEffect(() => {
    const body = bodyRef.current
    if (!body) return

    const measure = () => {
      setContentWidth(body.scrollWidth)
      setHasOverflow(body.scrollWidth > body.clientWidth + 1)
    }

    const frame = requestAnimationFrame(measure)

    const observer = new ResizeObserver(measure)
    observer.observe(body)
    if (body.firstElementChild) observer.observe(body.firstElementChild)

    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
    }
  }, [children])

  // A flag evita que um scroll dispare o outro em cascata.
  function handleScroll(source: 'top' | 'body') {
    if (syncingFrom.current && syncingFrom.current !== source) return

    const from = source === 'top' ? topRef.current : bodyRef.current
    const to = source === 'top' ? bodyRef.current : topRef.current
    if (!from || !to) return

    syncingFrom.current = source
    to.scrollLeft = from.scrollLeft

    window.requestAnimationFrame(() => {
      syncingFrom.current = null
    })
  }

  return (
    <div className={cn('w-full', className)}>
      {hasOverflow && (
        <div
          ref={topRef}
          onScroll={() => handleScroll('top')}
          aria-hidden
          className="overflow-x-auto overflow-y-hidden"
        >
          <div style={{ width: contentWidth, height: 1 }} />
        </div>
      )}

      <div
        ref={bodyRef}
        onScroll={() => handleScroll('body')}
        className="relative w-full overflow-x-auto"
        tabIndex={hasOverflow ? 0 : undefined}
        role={hasOverflow ? 'region' : undefined}
        aria-label={hasOverflow ? 'Tabela com rolagem horizontal' : undefined}
      >
        {children}
      </div>
    </div>
  )
}
