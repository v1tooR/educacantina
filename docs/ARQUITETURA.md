# Arquitetura da fundação

## Organização

```text
src/
  App.tsx                 seleção explícita de modo
  Connected.tsx           acesso Supabase e perfil autorizado
  connected/             portal, cozinha e balcão ligados ao banco
  lib/environment.ts      validação do modo e das variáveis públicas
  lib/client.ts           cliente carregado apenas no acesso conectado
  domain/                 contratos e regras puras para demonstração/testes
  demo/                   telas e estado fictício; não são autorização real
  components/             diálogo acessível e ilustrações vetoriais
supabase/
  migrations/             schema, RLS e transações financeiras
  functions/asaas-webhook/ receptor testável + entrypoint Deno
  templates/              e-mail OTP
tests/                    domínio, SQL/RLS real em PGlite, webhook
scripts/check-ui.mjs      jornada no Chrome e capturas
```

Uma instalação atende uma escola/cantina. Não há multi-tenancy, SSO com a rematrícula ou consulta ao banco antigo. Para futuras instituições, decidir isolamento de dados antes de introduzir tenants. A chave de uma instalação nunca deve dar acesso aos dados de outra.

## Autoridade e fluxo

```mermaid
flowchart LR
    F[Responsável autenticado] -->|itens, aluno, intervalo, chave| RPC[RPC place_order]
    P[PDV autenticado] -->|QR e itens| QR[RPC place_card_order]
    QR -->|Validar carteirinha e identificar aluno| A
    RPC --> A[Autorizar vínculo e papel]
    A --> L[Travar carteira, intervalo e produtos]
    L --> V[Validar preço, saldo, limite, estoque e capacidade]
    V --> T[Uma transação: pedido, débito, razão e auditoria]
    T --> K[Cozinha: confirmado, preparo, pronto]
    K --> D[Balcão: conferir e entregar uma vez]
    AS[Asaas] -->|token e evento| WH[Webhook]
    WH --> CR[RPC exclusiva do backend]
    CR --> CT[Crédito bruto, evento e razão na mesma transação]
```

O modo conectado usa as RPCs para reservar, vender, preparar e entregar. A venda presencial registra o pedido como entregue na transação de compra. A publicação Realtime de `public.orders` aciona a atualização dos dados permitidos por RLS em cada sessão. A demonstração usa um motor em memória.

Valores do navegador não são autoridade. `place_order` recebe IDs/quantidades e deriva preços do catálogo; itens guardam nome/preço no momento do pedido. A conta permanece identificada pelo aluno. Um QR de cartão identifica, nunca autentica o responsável nem contém nome/CPF/saldo.

## Persistência e autorização

| Grupo      | Tabelas                                            | Acesso                                                                       |
| ---------- | -------------------------------------------------- | ---------------------------------------------------------------------------- |
| Identidade | `profiles`, `students`, `guardian_students`        | Perfil próprio, vínculos verificados e equipe conforme função                |
| Consumo    | `wallets`, `student_product_restrictions`          | Família vinculada; saldo visível a caixa/admin; cozinha sem saldo            |
| Catálogo   | `products`, `pickup_slots`                         | Usuários ativos; escrita de produto restrita ao admin por RLS                |
| Pedido     | `orders`, `order_items`                            | Família vinculada/equipe; mudanças por RPC                                   |
| Finanças   | `topups`, `wallet_entries`                         | Família vinculada/admin em leitura; nenhum cliente grava saldo/razão/recarga |
| Privado    | `provider_events`, `audit_events`, `student_cards` | Sem exposição pela Data API; mutações financeiras exclusivas do backend      |

Todas têm RLS. RPCs públicas são `SECURITY INVOKER`; implementação privilegiada fica em `private`, com `search_path` vazio e grants explícitos. Helpers de identidade consultam perfis administrados, nunca `user_metadata`. Funções de crédito só podem ser executadas por `service_role`; funções operacionais verificam `auth.uid()`, papel e vínculo no banco. A chave publicável sozinha não recebe acesso anônimo aos dados.

O cadastro/vínculo administrativo ainda não tem UI. Provisionar primeiro a conta Auth, depois o perfil e os vínculos via procedimento administrativo autenticado e auditado. Nenhum trigger converte um novo usuário público em funcionário ou responsável de uma criança.

## Garantias financeiras implementadas

1. Dinheiro em centavos inteiros: sem soma monetária em ponto flutuante no SQL.
2. Lock de carteira antes de consultar o saldo e o consumo diário. Intervalo é travado antes da reserva; produtos são travados por UUID em ordem para reduzir risco de deadlock.
3. Chave de confirmação única por ator e fingerprint canônico. Retry idêntico devolve o mesmo pedido; alteração de dados com a mesma chave é rejeitada.
4. Débito, pedido, linhas, estoque, capacidade, razão e auditoria confirmam juntos. Qualquer erro reverte tudo.
5. Consumo diário usa `service_date` em `America/Sao_Paulo`; agendamentos futuros entram no limite da data de retirada, não da data de compra.
6. Recarga concilia um `provider_payment_id` previamente cadastrado pelo backend. Evento e valor bruto precisam corresponder à recarga esperada.
7. `PAYMENT_RECEIVED` com Pix recebido é a confirmação aceita para liberar créditos. `PAYMENT_CONFIRMED` isolado não é considerado quitação nesta implementação conservadora.
8. Unicidade do evento e do lançamento por recarga protege contra retries e contra dois eventos distintos para o mesmo pagamento.
9. Razão e auditoria não permitem alteração/exclusão. Ajustes são novos lançamentos, não edição de histórico.

O saldo em `wallets` é uma projeção atualizada na mesma transação que a razão. Uma futura rotina de conciliação precisa comparar os dois e os dados do Asaas; divergências devem bloquear movimentação e abrir conferência. Esta fundação não implementa contabilidade de partidas dobradas nem substitui a contabilidade da cantina.

## Estados e políticas provisórias

```mermaid
stateDiagram-v2
    [*] --> Confirmado: pedido antecipado e débito
    Confirmado --> EmPreparo: cozinha/admin
    EmPreparo --> Pronto: cozinha/admin
    Pronto --> Entregue: balcão/admin após conferência
    Confirmado --> Cancelado: admin e motivo
    [*] --> Entregue: venda no PDV e débito
```

Cancelamento automático foi limitado a pedido **confirmado, ainda sem preparo**, pelo admin e com motivo de 5–500 caracteres. Devolve créditos, unidades e vaga uma vez. A UI demonstrativa não pede motivo porque não grava dados reais; a RPC exige motivo. Depois do preparo/entrega, a ação é negada até definir o procedimento com a escola.

Reembolso bancário, reembolso parcial e disputa não significam “cancelar pedido”. O webhook registra conferência e bloqueia a carteira associada quando identificável. Se o evento vier antes de existir a recarga, um crédito posterior desse pagamento também é negado. Resolução e lançamentos de ajuste ainda dependem de implementação; não existe ação automática para desbloquear saldo.

## Contratos das RPCs

| RPC                        | Chamador                                            | Entrada                                                                                                   |
| -------------------------- | --------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `place_order`              | responsável para `preorder`; caixa/admin para `pos` | `p_student_id`, `p_items: [{product_id,quantity}]`, `p_slot_id`, `p_channel`, `p_key: UUID`               |
| `set_order_status`         | cozinha/caixa/admin conforme transição              | `p_order_id`, `p_status`, `p_reason` opcional, obrigatório ao cancelar                                    |
| `set_student_policy`       | responsável vinculado/admin                         | `p_student_id`, `p_daily_limit_cents` (`null` = sem limite, `0` = bloqueio), `p_blocked_products: UUID[]` |
| `resolve_student_card`     | caixa/admin                                         | `p_token` opaco. Retorna o aluno quando a carteirinha está ativa                                          |
| `place_card_order`         | caixa/admin                                         | `p_token`, `p_items`, `p_key`. Confere a carteirinha e debita a venda da carteira vinculada               |
| `process_payment_received` | backend `service_role`                              | ID do evento, ID do pagamento, centavos brutos/líquidos                                                   |
| `record_payment_event`     | backend `service_role`                              | ID/tipo/pagamento e indicação de conferência/bloqueio                                                     |

`reference_id` da razão referencia logicamente pedido ou recarga, conforme `kind`. Só as transações privilegiadas escrevem nela. As próximas mutations administrativas devem ter auditoria de antes/depois e autorização; não ampliar grants genéricos para contornar erros de permissão.

## Design e entrega web

Paleta institucional: branco `#ffffff`, gelo `#f4f7fb`, azul `#173b76`, ciano `#42b5dc`, rosa `#e7adca` e texto de apoio `#536780`. Nunito Sans local, sem chamada a Google Fonts. O azul forte destaca a carteira; o restante prioriza leitura, limites e ações. Ilustrações SVG locais representam os produtos fictícios.

A navegação da demonstração usa barra inferior no celular. No balcão conectado, a câmera lê a carteirinha e a tela mostra o nome e a matrícula para a equipe conferir antes de registrar a venda.

CSS com tokens foi adotado nesta base. A lista de tecnologias da proposta menciona Tailwind; não há dependência dele nesta implementação. Se Tailwind for requisito de execução da equipe, incorporar no mesmo sistema de tokens antes de expandir as telas. Isso não altera funcionalidades contratadas.

Sem service worker nesta etapa: o manifesto é um ponto de partida. Não armazenar carteira, pedidos pessoais, OTP, respostas de Auth ou eventos financeiros em cache offline. Uma venda sem conexão deve falhar com instrução de atendimento, e nunca ser tratada como autorizada por saldo em cache.

## Testabilidade e próximos limites técnicos

Os testes PGlite executam SQL com papéis e policies em uma única conexão. A homologação conferiu os pedidos via PostgREST em sessões Auth distintas e recebeu eventos Realtime nos três perfis. Concorrência sob carga, deadlocks e retomada após falhas de infraestrutura precisam de testes antes do piloto. O entrypoint Deno é verificado separadamente do handler Node.

O repositório conectado usa tipos gerados do Supabase. A consulta traz até 100 pedidos ativos e 15 concluídos. A paginação da fila e do histórico fica para a próxima etapa da operação.
