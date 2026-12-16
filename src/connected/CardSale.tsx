import { useCallback, useEffect, useRef, useState } from 'react'
import { CardScanner } from '../components/CardScanner'
import { PurchasePanel } from './PurchasePanel'
import { loadCardAccount, type CantinaClient, type OperationData } from './repository'

type Card = { token: string; studentId: string }

export function CardSale({
  client,
  data,
  userId,
  reload,
}: {
  client: CantinaClient
  data: OperationData
  userId: string
  reload: () => Promise<void>
}) {
  const [card, setCard] = useState<Card>()
  const [loadingCard, setLoadingCard] = useState(false)
  const request = useRef<AbortController | null>(null)
  const [notice, setNotice] = useState<{ text: string; error?: boolean }>()
  const [account, setAccount] = useState<{
    card: Card
    data?: Awaited<ReturnType<typeof loadCardAccount>>
  }>()

  useEffect(() => () => request.current?.abort(), [])

  const readCard = useCallback(
    async (code: string) => {
      if (request.current) return
      const token = code.trim()
      if (token.length < 32 || token.length > 200) {
        setNotice({ text: 'Este QR code não identifica uma carteirinha da cantina.', error: true })
        return
      }
      const controller = new AbortController()
      request.current = controller
      setLoadingCard(true)
      setNotice(undefined)
      try {
        const { data: studentId, error } = await client
          .rpc('resolve_student_card', { p_token: token })
          .abortSignal(controller.signal)
        if (controller.signal.aborted) return
        if (error?.message === 'Cartão inválido.') {
          setNotice({ text: 'Carteirinha inválida ou desativada.', error: true })
        } else if (error || !studentId) {
          throw new Error('Unable to verify card')
        } else {
          setCard({ token, studentId })
        }
      } catch {
        if (!controller.signal.aborted)
          setNotice({
            text: 'Não foi possível conferir a carteirinha. Tente de novo.',
            error: true,
          })
      } finally {
        if (!controller.signal.aborted) setLoadingCard(false)
        request.current = null
      }
    },
    [client],
  )

  useEffect(() => {
    if (!card) return
    const controller = new AbortController()
    void loadCardAccount(client, card.studentId, controller.signal)
      .then((info) => {
        if (!controller.signal.aborted) setAccount({ card, data: info })
      })
      .catch(() => {
        if (!controller.signal.aborted) setAccount({ card })
      })
    return () => controller.abort()
  }, [card, client, data.orders])

  function finish(result: 'sold' | 'invalid' | 'next') {
    setCard(undefined)
    setAccount(undefined)
    setNotice(
      result === 'sold'
        ? { text: 'Venda concluída. O saldo foi descontado.' }
        : result === 'invalid'
          ? { text: 'Carteirinha inválida ou desativada. A venda não foi registrada.', error: true }
          : undefined,
    )
  }

  const info = account?.card === card ? account?.data : undefined
  return (
    <>
      {notice && (
        <p
          className={notice.error ? 'connected-error' : 'connected-success'}
          role={notice.error ? 'alert' : 'status'}
        >
          {notice.text}
        </p>
      )}
      {!card ? (
        <CardScanner locked={loadingCard} onRead={readCard} />
      ) : info ? (
        <PurchasePanel
          client={client}
          data={{ products: data.products, slots: [], restrictions: info.restrictions }}
          userId={userId}
          student={info.student}
          wallet={info.wallet}
          card={{ token: card.token, finish }}
          reload={reload}
        />
      ) : (
        <section className="connected-purchase">
          {account?.card === card ? (
            <p role="alert">Não foi possível carregar os dados do aluno.</p>
          ) : (
            <p role="status">Buscando os dados do aluno…</p>
          )}
          <button className="button secondary" onClick={() => finish('next')}>
            Voltar à leitura
          </button>
        </section>
      )}
    </>
  )
}
