import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile, readdir } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const guardian = id(1),
  otherGuardian = id(2),
  admin = id(3),
  cashier = id(4),
  kitchen = id(5),
  inactive = id(6)
const student = id(11),
  otherStudent = id(12),
  product = id(21),
  blockedProduct = id(22),
  slot = id(31)
const cardToken = 'opaque-card-token-with-32-random-characters'

test('migração e regras financeiras executadas em PostgreSQL embarcado (PGlite)', async (t) => {
  const db = new PGlite()
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
      create schema auth; create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);
      create function auth.uid() returns uuid language sql stable as
      $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
      grant usage on schema public,auth to authenticated,anon,service_role;
      grant execute on function auth.uid() to authenticated,anon,service_role;`)
    const migrations = (await readdir(new URL('../supabase/migrations/', import.meta.url)))
      .filter((f) => f.endsWith('.sql'))
      .sort()
    for (const file of migrations)
      await db.exec(
        await readFile(new URL(`../supabase/migrations/${file}`, import.meta.url), 'utf8'),
      )
    async function fixture() {
      await db.exec(`reset role; truncate public.profiles,public.students,public.products,public.pickup_slots,
        private.provider_events,private.audit_events,auth.users restart identity cascade;
        update private.operations_settings set sales_enabled=true,recharges_enabled=true;
        insert into auth.users select ('00000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,'user'||n||'@example.test',now() from generate_series(1,6) n;
        insert into public.profiles(id,display_name,role,active) values
          ('${guardian}','Família A','guardian',true),('${otherGuardian}','Família B','guardian',true),
          ('${admin}','Admin','admin',true),('${cashier}','Balcão','cashier',true),('${kitchen}','Cozinha','kitchen',true),('${inactive}','Inativo','guardian',false);
        insert into public.students(id,name,registration,class_name) values
          ('${student}','Aluno A','TEST-A','1º ano'),('${otherStudent}','Aluno B','TEST-B','2º ano');
        insert into public.guardian_students(profile_id,student_id,verified_by) values
          ('${guardian}','${student}','${admin}'),('${otherGuardian}','${otherStudent}','${admin}'),('${inactive}','${student}','${admin}');
        insert into public.wallets(student_id,balance_cents,daily_limit_cents) values ('${student}',10000,2500),('${otherStudent}',500,2500);
        insert into public.wallet_entries(student_id,kind,amount_cents,balance_after_cents,reference_id) values
          ('${student}','topup',10000,10000,'${id(81)}'),('${otherStudent}','topup',500,500,'${id(82)}');
        insert into public.products(id,name,category,price_cents,stock_remaining) values
          ('${product}','Produto A','Salgados',500,10),('${blockedProduct}','Produto B','Bebidas',600,10);
        insert into public.student_product_restrictions values ('${student}','${blockedProduct}');
        insert into public.pickup_slots(id,service_date,label,starts_at,cutoff_at,capacity) values
          ('${slot}',(now() at time zone 'America/Sao_Paulo')::date+1,'Manhã','09:30',
          (((now() at time zone 'America/Sao_Paulo')::date+1)+time '08:30') at time zone 'America/Sao_Paulo',2);
        insert into public.topups(id,student_id,requested_by,provider_payment_id,gross_cents)
          values('${id(91)}','${student}','${guardian}','pay_1',10000);`)
    }
    async function user<T>(uid: string, action: () => Promise<T>): Promise<T> {
      await db.query("select set_config('request.jwt.claim.sub',$1,false)", [uid])
      await db.exec('set role authenticated')
      try {
        return await action()
      } finally {
        await db.exec('reset role')
      }
    }
    async function service<T>(action: () => Promise<T>): Promise<T> {
      await db.exec('set role service_role')
      try {
        return await action()
      } finally {
        await db.exec('reset role')
      }
    }
    const place = async (
      uid = guardian,
      sid = student,
      qty = 2,
      key = id(101),
      pid = product,
      channel = 'preorder',
    ) =>
      user(uid, async () => {
        const result = await db.query<{ id: string }>(
          'select public.place_order($1,$2::jsonb,$3,$4,$5) as id',
          [
            sid,
            JSON.stringify([{ product_id: pid, quantity: qty }]),
            channel === 'pos' ? null : slot,
            channel,
            key,
          ],
        )
        return result.rows[0].id
      })
    const sellByCard = async (uid = cashier, token = cardToken, key = id(124)) =>
      user(uid, async () => {
        const result = await db.query<{ id: string }>(
          'select public.place_card_order($1,$2::jsonb,$3) as id',
          [token, JSON.stringify([{ product_id: product, quantity: 1 }]), key],
        )
        return result.rows[0].id
      })
    const issueFixtureCard = () =>
      db.query(
        "insert into private.student_cards(student_id,token_hash) values($1,encode(sha256(convert_to($2,'UTF8')),'hex'))",
        [student, cardToken],
      )
    const balance = async () =>
      (
        await db.query<{ balance_cents: number }>(
          'select balance_cents from public.wallets where student_id=$1',
          [student],
        )
      ).rows[0].balance_cents
    async function scenario(name: string, action: () => Promise<void>) {
      await t.test(name, async () => {
        await fixture()
        await action()
      })
    }

    await scenario(
      'RLS isola famílias, nega acesso inativo e oculta dinheiro da cozinha',
      async () => {
        const mine = await user(guardian, () => db.query('select student_id from public.wallets'))
        assert.deepEqual(mine.rows, [{ student_id: student }])
        assert.equal(
          (await user(otherGuardian, () => db.query('select * from public.students'))).rows.length,
          1,
        )
        assert.equal(
          (await user(kitchen, () => db.query('select * from public.students'))).rows.length,
          2,
        )
        assert.equal(
          (await user(kitchen, () => db.query('select * from public.wallets'))).rows.length,
          0,
        )
        assert.equal(
          (await user(inactive, () => db.query('select * from public.students'))).rows.length,
          0,
        )
        await db.exec('set role anon')
        try {
          await assert.rejects(db.query('select * from public.students'), /permission denied/)
        } finally {
          await db.exec('reset role')
        }
      },
    )
    await scenario(
      'cliente não altera saldo, papel, vínculos nem confirma pagamentos',
      async () => {
        await user(guardian, async () => {
          await assert.rejects(
            db.exec('update public.wallets set balance_cents=999999'),
            /permission denied/,
          )
          await assert.rejects(
            db.exec("update public.profiles set role='admin'"),
            /permission denied/,
          )
          await assert.rejects(
            db.exec(
              `insert into public.guardian_students values('${guardian}','${otherStudent}','${admin}',now())`,
            ),
            /permission denied/,
          )
          await assert.rejects(
            db.exec("select public.process_payment_received('evt','pay_1',10000,9801)"),
            /permission denied/,
          )
          await assert.rejects(
            db.exec("select private.credit_topup('evt','pay_1',10000,9801)"),
            /permission denied/,
          )
        })
        await assert.rejects(place(guardian, otherStudent), /Vínculo/)
        await assert.rejects(
          place(guardian, student, 1, id(101), product, 'pos'),
          /Leia a carteirinha/,
        )
      },
    )
    await scenario('checkout calcula preço no banco e debita/reserva uma única vez', async () => {
      const order = await place()
      assert.equal(Number(await balance()), 9000)
      assert.equal(await place(), order)
      assert.equal(Number(await balance()), 9000)
      assert.equal(
        (
          await db.query<{ stock_remaining: number }>(
            'select stock_remaining from public.products where id=$1',
            [product],
          )
        ).rows[0].stock_remaining,
        8,
      )
      assert.equal(
        (
          await db.query<{ reserved_count: number }>(
            'select reserved_count from public.pickup_slots',
          )
        ).rows[0].reserved_count,
        1,
      )
      assert.equal(
        (await db.query('select * from public.wallet_entries where kind=$1', ['purchase'])).rows
          .length,
        1,
      )
      await assert.rejects(place(guardian, student, 1), /reutilizada/)
      assert.equal(
        (await user(otherGuardian, () => db.query('select * from public.orders'))).rows.length,
        0,
      )
      assert.equal(
        (await user(otherGuardian, () => db.query('select * from public.order_items'))).rows.length,
        0,
      )
    })
    await scenario(
      'saldo, limite por data, estoque e produto bloqueado causam rollback',
      async () => {
        await assert.rejects(place(otherGuardian, otherStudent, 2), /Saldo insuficiente/)
        await assert.rejects(place(guardian, student, 1, id(102), blockedProduct), /bloqueado/)
        await assert.rejects(place(guardian, student, 11), /estoque/)
        await assert.rejects(place(guardian, student, 0), /Quantidade/)
        await place(guardian, student, 4)
        await assert.rejects(place(guardian, student, 2, id(102)), /Limite diário/)
        assert.equal(Number(await balance()), 8000)
        assert.equal((await db.query('select * from public.orders')).rows.length, 1)
        assert.equal(
          (
            await db.query<{ reserved_count: number }>(
              'select reserved_count from public.pickup_slots',
            )
          ).rows[0].reserved_count,
          1,
        )
      },
    )
    await scenario('capacidade e horário-limite são validados no servidor', async () => {
      await db.exec(`update public.pickup_slots set capacity=1`)
      await place(guardian, student, 1)
      await assert.rejects(place(guardian, student, 1, id(102)), /Intervalo indisponível/)
      await db.exec(`update public.pickup_slots set cutoff_at=now()-interval '1 minute'`)
      await assert.rejects(place(guardian, student, 1, id(103)), /Intervalo indisponível/)
      assert.equal(Number(await balance()), 9500)
    })
    await scenario(
      'cancelamento administrativo exige motivo e reverte exatamente uma vez',
      async () => {
        const order = await place()
        await assert.rejects(
          user(guardian, () =>
            db.query("select public.set_order_status($1,'cancelled','Pedido incorreto')", [order]),
          ),
          /Acesso negado/,
        )
        await assert.rejects(
          user(admin, () =>
            db.query("select public.set_order_status($1,'cancelled',null)", [order]),
          ),
          /não autorizada/,
        )
        await user(admin, () =>
          db.query("select public.set_order_status($1,'cancelled','Pedido incorreto')", [order]),
        )
        await user(admin, () =>
          db.query("select public.set_order_status($1,'cancelled','Pedido incorreto')", [order]),
        )
        assert.equal(Number(await balance()), 10000)
        assert.equal(
          (await db.query('select * from public.wallet_entries where kind=$1', ['reversal'])).rows
            .length,
          1,
        )
        assert.equal(
          (
            await db.query<{ reserved_count: number }>(
              'select reserved_count from public.pickup_slots',
            )
          ).rows[0].reserved_count,
          0,
        )
        assert.equal(
          (
            await db.query<{ stock_remaining: number }>(
              'select stock_remaining from public.products where id=$1',
              [product],
            )
          ).rows[0].stock_remaining,
          10,
        )
      },
    )
    await scenario('preparo e entrega têm ordem, papéis e proteção contra repetição', async () => {
      const order = await place()
      await assert.rejects(
        user(cashier, () => db.query("select public.set_order_status($1,'delivered')", [order])),
        /não autorizada/,
      )
      await user(kitchen, () => db.query("select public.set_order_status($1,'preparing')", [order]))
      await user(kitchen, () => db.query("select public.set_order_status($1,'ready')", [order]))
      await assert.rejects(
        user(kitchen, () => db.query("select public.set_order_status($1,'delivered')", [order])),
        /não autorizada/,
      )
      await user(cashier, () => db.query("select public.set_order_status($1,'delivered')", [order]))
      await user(cashier, () => db.query("select public.set_order_status($1,'delivered')", [order]))
      assert.equal(
        (await db.query("select * from private.audit_events where action='order.delivered'")).rows
          .length,
        1,
      )
      await assert.rejects(
        user(admin, () =>
          db.query("select public.set_order_status($1,'cancelled','Após entrega')", [order]),
        ),
        /não autorizada/,
      )
    })
    await scenario(
      'Pix credita bruto integral, deduplica evento e também o pagamento',
      async () => {
        await service(() =>
          db.exec("select public.process_payment_received('evt_1','pay_1',10000,9801)"),
        )
        await service(() =>
          db.exec("select public.process_payment_received('evt_1','pay_1',10000,9801)"),
        )
        await service(() =>
          db.exec("select public.process_payment_received('evt_2','pay_1',10000,9801)"),
        )
        assert.equal(Number(await balance()), 20000)
        assert.equal(
          (await db.query('select * from public.wallet_entries where reference_id=$1', [id(91)]))
            .rows.length,
          1,
        )
        await assert.rejects(db.exec('update public.wallet_entries set amount_cents=1'), /imutável/)
        await assert.rejects(db.exec('delete from private.audit_events'), /imutável/)
      },
    )
    await scenario(
      'divergência de Pix não credita e estorno bloqueia carteira para conferência',
      async () => {
        await assert.rejects(
          service(() =>
            db.exec("select public.process_payment_received('evt_bad','pay_1',9999,9801)"),
          ),
          /divergente/,
        )
        assert.equal(Number(await balance()), 10000)
        assert.equal((await db.query('select * from private.provider_events')).rows.length, 0)
        await service(() =>
          db.exec(
            "select public.record_payment_event('evt_confirmed','PAYMENT_CONFIRMED','pay_1',false)",
          ),
        )
        assert.equal(Number(await balance()), 10000)
        await service(() =>
          db.exec(
            "select public.record_payment_event('evt_refund','PAYMENT_REFUNDED','pay_1',true)",
          ),
        )
        await assert.rejects(place(), /bloqueados/)
        await assert.rejects(
          service(() =>
            db.exec("select public.process_payment_received('evt_late','pay_1',10000,9801)"),
          ),
          /conferência/,
        )
      },
    )
    await scenario('estorno anterior ao cadastro da recarga impede crédito tardio', async () => {
      await service(() =>
        db.exec(
          "select public.record_payment_event('evt_early','PAYMENT_REFUNDED','pay_future',true)",
        ),
      )
      await db.query(
        'insert into public.topups(student_id,requested_by,provider_payment_id,gross_cents) values($1,$2,$3,1000)',
        [student, guardian, 'pay_future'],
      )
      await assert.rejects(
        service(() =>
          db.exec("select public.process_payment_received('evt_late','pay_future',1000,950)"),
        ),
        /conferência/,
      )
      assert.equal(Number(await balance()), 10000)
    })
    await scenario(
      'limites e restrições só mudam pelo responsável vinculado ou admin',
      async () => {
        await assert.rejects(
          user(otherGuardian, () =>
            db.query('select public.set_student_policy($1,0,$2::uuid[])', [student, []]),
          ),
          /Vínculo/,
        )
        await user(guardian, () =>
          db.query('select public.set_student_policy($1,0,$2::uuid[])', [student, []]),
        )
        await assert.rejects(place(), /Limite diário/)
        await user(admin, () =>
          db.query('select public.set_student_policy($1,null,$2::uuid[])', [student, []]),
        )
        await place(guardian, student, 6)
        assert.equal(Number(await balance()), 7000)
      },
    )
    await scenario(
      'o QR é obrigatório na venda, aponta para a carteira e a revogação impede novo débito',
      async () => {
        await issueFixtureCard()
        await assert.rejects(
          place(cashier, student, 1, id(124), product, 'pos'),
          /Leia a carteirinha/,
        )
        await assert.rejects(
          user(cashier, () =>
            db.query('select private.checkout($1,$2::jsonb,null,$3,$4)', [
              student,
              '[]',
              'pos',
              id(124),
            ]),
          ),
          /permission denied/,
        )
        await assert.rejects(
          user(guardian, () => db.query('select public.resolve_student_card($1)', [cardToken])),
          /Acesso negado/,
        )
        await assert.rejects(sellByCard(guardian), /Acesso negado/)
        await assert.rejects(sellByCard(cashier, 'invalid-card'.repeat(3)), /Cartão inválido/)
        assert.equal(
          (
            await user(cashier, () =>
              db.query<{ id: string }>('select public.resolve_student_card($1) as id', [cardToken]),
            )
          ).rows[0].id,
          student,
        )
        const orderId = await sellByCard()
        assert.equal(await sellByCard(), orderId)
        assert.equal(Number(await balance()), 9500)
        await db.exec('update private.student_cards set revoked_at=now()')
        await assert.rejects(
          user(cashier, () => db.query('select public.resolve_student_card($1)', [cardToken])),
          /Cartão inválido/,
        )
        await assert.rejects(sellByCard(cashier, cardToken, id(126)), /Cartão inválido/)
        assert.equal(Number(await balance()), 9500)
      },
    )
    await scenario(
      'o bloqueio familiar impede vendas e reservas sem remover bloqueios financeiros',
      async () => {
        await issueFixtureCard()
        const changeBlock = (who: string, blocked: boolean) =>
          user(who, () =>
            db.query('select public.set_wallet_guardian_block($1,$2)', [student, blocked]),
          )
        await assert.rejects(changeBlock(otherGuardian, true), /Vínculo/)
        await assert.rejects(changeBlock(cashier, true), /Vínculo/)
        await changeBlock(guardian, true)
        await assert.rejects(place(), /carteira bloqueados/)
        await assert.rejects(sellByCard(), /carteira bloqueados/)
        assert.equal(Number(await balance()), 10000)

        await db.query('update public.wallets set blocked=true where student_id=$1', [student])
        await changeBlock(guardian, false)
        await assert.rejects(sellByCard(), /carteira bloqueados/)

        await db.query('update public.wallets set blocked=false where student_id=$1', [student])
        const orderId = await sellByCard()
        assert.deepEqual(
          (
            await user(guardian, () =>
              db.query('select channel,status from public.orders where id=$1', [orderId]),
            )
          ).rows,
          [{ channel: 'pos', status: 'delivered' }],
        )
        assert.deepEqual(
          (
            await user(otherGuardian, () =>
              db.query('select id from public.orders where id=$1', [orderId]),
            )
          ).rows,
          [],
        )
        assert.equal(Number(await balance()), 9500)
      },
    )
    await scenario(
      'recarga de teste exige carteira habilitada, vínculo e chave idempotente',
      async () => {
        const addCredit = (who: string, amount = 2000) =>
          user(who, () =>
            db.query('select public.add_wallet_test_credit($1,$2,$3)', [student, amount, id(125)]),
          )
        await assert.rejects(addCredit(guardian), /indisponível/)
        await db.query('update public.wallets set test_topups_enabled=true where student_id=$1', [
          student,
        ])
        await assert.rejects(addCredit(otherGuardian), /Vínculo/)
        await assert.rejects(addCredit(guardian, 20001), /entre 10 e 200/)
        await addCredit(guardian)
        await addCredit(guardian)
        await assert.rejects(addCredit(guardian, 3000), /Chave de recarga reutilizada/)
        assert.equal(Number(await balance()), 12000)
        assert.equal(
          Number(
            (
              await db.query(
                "select count(*) as n from public.wallet_entries where student_id=$1 and kind='topup' and amount_cents=2000",
                [student],
              )
            ).rows[0].n,
          ),
          1,
        )
      },
    )
    await scenario(
      'Pix vincula intenção, pagador e carteira, sem reemitir nem creditar em duplicidade',
      async () => {
        await db.query('update public.wallets set test_topups_enabled=true where student_id=$1', [
          student,
        ])
        await db.query(
          "insert into private.asaas_payers(profile_id,environment,customer_id) values($1,'sandbox','cus_fixture')",
          [guardian],
        )
        const begin = (actor = guardian, key = id(150), sid = student, amount = 2000) =>
          service(
            async () =>
              (
                await db.query<{
                  intent: {
                    reference: string
                    shouldIssue: boolean
                    amountCents: number
                    paymentStatus: string | null
                  }
                }>("select public.begin_pix_topup($1,$2,'sandbox',$3,$4) as intent", [
                  actor,
                  sid,
                  amount,
                  key,
                ])
              ).rows[0].intent,
          )
        await assert.rejects(begin(otherGuardian), /Vínculo/)
        await assert.rejects(
          user(guardian, () =>
            db.query("select public.begin_pix_topup($1,$2,'sandbox',2000,$3)", [
              guardian,
              student,
              id(150),
            ]),
          ),
          /permission denied/,
        )
        const first = await begin()
        assert.ok(first.shouldIssue)
        assert.deepEqual(await begin(guardian, id(151), student, 3000), {
          ...first,
          shouldIssue: false,
        })
        const bind = (customer: string, amount: number, paymentId = 'pay_cantina') =>
          service(() =>
            db.query("select public.link_pix_topup($1,'sandbox',$2,$3,$4) as id", [
              first.reference,
              paymentId,
              customer,
              amount,
            ]),
          )
        await assert.rejects(bind('cus_outro', 2000), /divergente/)
        await assert.rejects(bind('cus_fixture', 2001), /divergente/)
        const linked = await bind('cus_fixture', 2000)
        assert.deepEqual((await bind('cus_fixture', 2000)).rows, linked.rows)
        await assert.rejects(bind('cus_fixture', 2000, 'pay_outro'), /outra cobrança/)
        await service(async () => {
          const known = await db.query(
            "select public.is_pix_topup('pay_cantina','sandbox') as known, public.is_pix_topup('pay_cantina','production') as other",
          )
          assert.deepEqual(known.rows, [{ known: true, other: false }])
          await db.query(
            "select public.process_payment_received('asaas_evt_a','pay_cantina',2000,1900)",
          )
          await db.query(
            "select public.process_payment_received('asaas_evt_b','pay_cantina',2000,1900)",
          )
        })
        assert.equal(Number(await balance()), 12000)
        assert.equal((await begin()).paymentStatus, 'confirmed')
        assert.ok((await begin(guardian, id(152))).shouldIssue)
      },
    )
    await scenario(
      'todas as tabelas de aplicação têm RLS e RPCs públicas não elevam privilégio',
      async () => {
        const insecure = await db.query(
          "select relname from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname in ('public','private') and c.relkind='r' and not c.relrowsecurity",
        )
        assert.deepEqual(insecure.rows, [])
        const elevated = await db.query(
          "select proname from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.prosecdef",
        )
        assert.deepEqual(elevated.rows, [])
        assert.equal(
          (await db.query('select sum(balance_cents) as n from public.wallets')).rows[0].n,
          (await db.query('select sum(amount_cents) as n from public.wallet_entries')).rows[0].n,
        )
      },
    )
    await scenario(
      'gestão restrita, edição de estoque, emissão de carteirinhas e suspensão real de vendas',
      async () => {
        const manage = (uid: string, action: string, input: object = {}) =>
          user(
            uid,
            async () =>
              (
                await db.query<{ result: unknown }>(
                  'select public.admin_cantina($1,$2::jsonb) as result',
                  [action, JSON.stringify(input)],
                )
              ).rows[0].result,
          )
        await assert.rejects(manage(guardian, 'students'), /administrativo/)
        assert.equal(((await manage(admin, 'staff')) as unknown[]).length, 3)
        const input = {
          id: product,
          name: 'Produto A',
          category: 'Salgados',
          price_cents: 550,
          stock_delta: 4,
          reason: 'Reposição de estoque',
        }
        await assert.rejects(manage(admin, 'save_product', { ...input, reason: '' }), /motivo/)
        await manage(admin, 'save_product', input)
        assert.deepEqual(
          (
            await db.query('select price_cents,stock_remaining from public.products where id=$1', [
              product,
            ])
          ).rows,
          [{ price_cents: 550, stock_remaining: 14 }],
        )
        const cards = (await manage(admin, 'issue_cards', { students: [student] })) as {
          token: string
        }[]
        assert.equal(cards.length, 1)
        assert.equal(cards[0].token.length, 64)
        assert.deepEqual(await manage(admin, 'issue_cards', { students: [student] }), [])
        await manage(admin, 'settings', {
          sales_enabled: false,
          recharges_enabled: false,
          reason: 'Teste de pausa',
        })
        await assert.rejects(
          sellByCard(cashier, cards[0].token),
          /Vendas temporariamente suspensas/,
        )
        await db.query('update public.wallets set test_topups_enabled=true where student_id=$1', [
          student,
        ])
        await assert.rejects(
          user(guardian, () =>
            db.query('select public.add_wallet_test_credit($1,2000,$2)', [student, id(210)]),
          ),
          /Recargas temporariamente suspensas/,
        )
        await manage(admin, 'settings', {
          sales_enabled: true,
          recharges_enabled: true,
          reason: 'Retomar funcionamento',
        })
        await sellByCard(cashier, cards[0].token)
        await manage(admin, 'revoke_card', { student_id: student })
        await assert.rejects(sellByCard(cashier, cards[0].token, id(211)), /Cartão inválido/)
      },
    )
    await scenario(
      'estorno integral exige evento autenticado e admin, ajusta o razão uma única vez',
      async () => {
        await db.query(
          "insert into private.asaas_payers(profile_id,environment,customer_id) values($1,'production','cus_fixture')",
          [guardian],
        )
        const intent = (
          await service(() =>
            db.query<{ intent: { reference: string } }>(
              "select public.begin_pix_topup($1,$2,'production',2000,$3) as intent",
              [guardian, student, id(220)],
            ),
          )
        ).rows[0].intent
        const linked = (
          await service(() =>
            db.query<{ id: string }>(
              "select public.link_pix_topup($1,'production','pay_refund','cus_fixture',2000) as id",
              [intent.reference],
            ),
          )
        ).rows[0].id
        const settle = (uid = admin) =>
          user(uid, () =>
            db.query('select public.settle_pix_refund($1,$2)', [
              linked,
              'Estorno confirmado no Asaas',
            ]),
          )
        await assert.rejects(settle(guardian), /administrativo/)
        await assert.rejects(settle(), /Aguarde/)
        await service(() =>
          db.query("select public.process_payment_received('evt_credit','pay_refund',2000,1900)"),
        )
        await service(() =>
          db.query(
            "select public.record_payment_event('evt_refund','PAYMENT_REFUNDED','pay_refund',true)",
          ),
        )
        assert.equal(Number(await balance()), 12000)
        await settle()
        await settle()
        await service(() =>
          db.query(
            "select public.record_payment_event('evt_refund_replay','PAYMENT_REFUNDED','pay_refund',true)",
          ),
        )
        assert.equal(Number(await balance()), 10000)
        assert.deepEqual(
          (await db.query('select status from public.topups where id=$1', [linked])).rows,
          [{ status: 'refunded' }],
        )
        assert.equal(
          Number(
            (
              await db.query(
                "select count(*) as n from public.wallet_entries where kind='refund' and reference_id=$1",
                [linked],
              )
            ).rows[0].n,
          ),
          1,
        )
        assert.equal(
          (await db.query('select blocked from public.wallets where student_id=$1', [student]))
            .rows[0].blocked,
          false,
        )
      },
    )
    await scenario(
      'cadastro de pagador exige serviço, administrador e e-mail confirmado',
      async () => {
        const confirm = (actor = admin, email = 'user1@example.test') =>
          service(() =>
            db.query("select public.confirm_admin_payer($1,$2,'production','cus_new_payer',$3)", [
              actor,
              guardian,
              email,
            ]),
          )
        await assert.rejects(
          user(guardian, () => db.query('select public.admin_payer_registry()')),
          /administrativo/,
        )
        await assert.rejects(
          user(admin, () =>
            db.query(
              "select public.confirm_admin_payer($1,$2,'production','cus_new_payer','user1@example.test')",
              [admin, guardian],
            ),
          ),
          /permission denied/,
        )
        await assert.rejects(confirm(cashier), /administrativo/)
        await assert.rejects(confirm(admin, 'different@example.test'), /não confirmada/)
        await confirm()
        const result = await user(admin, () =>
          db.query<{ registry: { profile_id: string; production: boolean }[] }>(
            'select public.admin_payer_registry() as registry',
          ),
        )
        assert.ok(result.rows[0].registry.find((p) => p.profile_id === guardian)?.production)
      },
    )
    await scenario(
      'exportação financeira percorre todas as páginas e exclui carteira de teste',
      async () => {
        const date = (
          await db.query<{ day: string }>(
            "select ((now() at time zone 'America/Sao_Paulo')::date)::text as day",
          )
        ).rows[0].day
        await db.query('update public.wallets set test_topups_enabled=true where student_id=$1', [
          otherStudent,
        ])
        await db.query(
          "insert into public.orders(student_id,created_by,service_date,channel,status,total_cents,idempotency_key,request_hash) select $1,$2,$3,'pos','delivered',500,gen_random_uuid(),'export' from generate_series(1,501)",
          [student, cashier, date],
        )
        await db.query(
          "insert into public.orders(student_id,created_by,service_date,channel,status,total_cents,idempotency_key,request_hash) values ($1,$2,$3,'pos','delivered',500,gen_random_uuid(),'test-wallet')",
          [otherStudent, cashier, date],
        )
        const first = (uid = admin) =>
          user(uid, () =>
            db.query<{ report: { id: string; created_at: string }[] }>(
              "select public.admin_finance_export('orders',$1,$1) as report",
              [date],
            ),
          )
        await assert.rejects(first(guardian), /administrativo/)
        const batch = (await first()).rows[0].report
        assert.equal(batch.length, 500)
        const cursor = batch.at(-1)!
        const next = (
          await user(admin, () =>
            db.query<{ report: { id: string }[] }>(
              "select public.admin_finance_export('orders',$1,$1,$2,$3) as report",
              [date, cursor.created_at, cursor.id],
            ),
          )
        ).rows[0].report
        assert.equal(next.length, 1)
        assert.equal(new Set([...batch, ...next].map((o) => o.id)).size, 501)
      },
    )
  } finally {
    await db.close()
  }
})
