import { cn } from '@/lib/utils'

export function SchoolMark({
  className,
  showName = false,
  name = 'Educa Baby e Kids',
}: {
  className?: string
  showName?: boolean
  name?: string
}) {
  return (
    <div className={cn('school-mark flex items-center gap-2.5', className)}>
      <img
        src="/educa-baby-kids-logo.png"
        alt={showName ? '' : name}
        className="size-12 shrink-0 object-contain"
        width="48"
        height="48"
      />
      <span aria-hidden="true" className="h-8 w-px shrink-0 bg-current opacity-20" />
      <img
        src="/educa-kids-logo.png"
        alt=""
        className="size-12 shrink-0 object-contain"
        width="48"
        height="48"
      />
      {showName && (
        <span className="text-sm font-semibold leading-tight text-foreground">{name}</span>
      )}
    </div>
  )
}
